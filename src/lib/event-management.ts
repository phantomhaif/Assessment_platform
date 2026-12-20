import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { scheduledStage } from "./event-time"

export type Tx = Prisma.TransactionClient
export class Conflict extends Error {}

export async function locked<T>(eventId: string, work: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM events WHERE id = ${eventId} FOR UPDATE`
      if (!rows.length) throw new Conflict("Мероприятие не найдено")
      return work(tx)
    },
    { timeout: 30000 },
  )
}

export function audit(tx: Tx, eventId: string, actorId: string, action: string, details: unknown) {
  return tx.eventAudit.create({ data: { eventId, actorId, action, details: JSON.parse(JSON.stringify(details)) } })
}

// Reconcile at read time and again under the event lock when accepting applications.
export async function syncRegistration(id?: string) {
  const now = new Date()
  const due = await prisma.event.findMany({
    where: {
      id,
      autoRegistration: true,
      OR: [
        { status: "DRAFT", registrationStart: { lte: now } },
        { status: "REGISTRATION_OPEN", registrationEnd: { lte: now } },
      ],
    },
    select: { id: true },
  })
  for (const event of due)
    await locked(event.id, async (tx) => {
      const row = await tx.event.findUniqueOrThrow({ where: { id: event.id } })
      if (!row.autoRegistration || !["DRAFT", "REGISTRATION_OPEN"].includes(row.status)) return
      const status = scheduledStage(row.registrationStart, row.registrationEnd)
      if (status === row.status) return
      await tx.event.update({ where: { id: event.id }, data: { status } })
      await audit(tx, event.id, "system", "registration", { from: row.status, to: status })
    })
}

export type CopyOptions = {
  copyAssessmentSchema: boolean
  copyPassportBackgrounds: boolean
  protocolIds: string[]
  documentIds: string[]
}

export async function cloneConfiguration(tx: Tx, sourceId: string, eventId: string, options: CopyOptions) {
  const source = await tx.event.findUniqueOrThrow({
    where: { id: sourceId },
    include: {
      protocols: { where: { id: { in: options.protocolIds } } },
      assessmentSchema: {
        include: {
          skillGroups: true,
          modules: {
            include: {
              subCriteria: { include: { criteria: true } },
            },
          },
        },
      },
    },
  })
  const documentIds = new Set(options.documentIds)
  const documents = options.documentIds.length
    ? await tx.eventDocument.findMany({ where: { id: { in: options.documentIds }, eventId: sourceId } })
    : []
  if (documents.length !== documentIds.size) throw new Error("Some selected documents do not belong to source event")
  await tx.event.update({
    where: { id: eventId },
    data: {
      ...(options.copyPassportBackgrounds ? { passportBackgroundRu: source.passportBackgroundRu, passportBackgroundEn: source.passportBackgroundEn } : {}),
      protocols: options.protocolIds.length ? { create: source.protocols.map(({ title, titleEn, content, contentEn }) => ({
          title,
          titleEn,
          content,
          contentEn,
        })) } : undefined,
      documents: documents.length ? { create: documents.map(({ name, type, language, access, fileUrl, version, order }) => ({ name, type, language, access, fileUrl, version, order })) } : undefined,
    },
  })
  const schema = source.assessmentSchema
  if (!schema || !options.copyAssessmentSchema) return
  const copy = await tx.assessmentSchema.create({
    data: {
      eventId,
      name: schema.name,
      totalMaxScore: schema.totalMaxScore,
      skillGroups: {
        create: schema.skillGroups.map(({ number, name, nameEn, maxScore }) => ({ number, name, nameEn, maxScore })),
      },
    },
    include: { skillGroups: true },
  })
  const ids = new Map(schema.skillGroups.map((g) => [g.id, copy.skillGroups.find((c) => c.number === g.number)!.id]))
  for (const m of schema.modules) {
    await tx.assessmentModule.create({
      data: {
        schemaId: copy.id,
        code: m.code,
        name: m.name,
        nameEn: m.nameEn,
        maxScore: m.maxScore,
        order: m.order,
        subCriteria: {
          create: m.subCriteria.map((sub) => ({
            code: sub.code,
            name: sub.name,
            order: sub.order,
            criteria: {
              create: sub.criteria.map((c) => ({
                skillGroupId: c.skillGroupId ? ids.get(c.skillGroupId) : null,
                type: c.type,
                description: c.description,
                verificationMethod: c.verificationMethod,
                maxScore: c.maxScore,
                judgementOptions: c.judgementOptions ?? Prisma.DbNull,
                order: c.order,
              })),
            },
          })),
        },
      },
    })
  }
}
