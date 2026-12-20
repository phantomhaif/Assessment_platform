import { auth } from "@/lib/auth"
import { canManageEvent } from "@/lib/authz"
import { prisma } from "@/lib/prisma"
import { audit, locked } from "@/lib/event-management"
import { z } from "zod"

export async function GET(req: Request) {
  const session = await auth()
  if (!session?.user?.id) return new Response(null, { status: 401 })
  const id = new URL(req.url).searchParams.get("eventId")
  if (id && !(await canManageEvent(session, id))) return new Response(null, { status: 403 })
  const rows = await prisma.event.findMany({
    where: id
      ? { id }
      : {
          applications: { some: { userId: session.user.id, status: { in: ["PENDING", "APPROVED"] } } },
          status: { not: "ARCHIVED" },
        },
    orderBy: { eventStart: "desc" },
    select: {
      id: true,
      name: true,
      nameEn: true,
      competency: true,
      competencyEn: true,
      timeZone: true,
      assessmentSchema: {
        select: {
          modules: {
            where: id ? {} : { opensAt: { not: null } },
            orderBy: { order: "asc" },
            select: {
              id: true,
              code: true,
              name: true,
              nameEn: true,
              opensAt: true,
              dueAt: true,
            },
          },
        },
      },
    },
  })
  return Response.json(rows)
}

export async function PATCH(req: Request) {
  const session = await auth()
  const data = z
    .object({
      eventId: z.string(),
      id: z.string(),
      opensAt: z.coerce.date().nullable(),
      dueAt: z.coerce.date().nullable(),
    })
    .safeParse(await req.json())
  if (!data.success) return new Response(null, { status: 400 })
  const { eventId, id, opensAt, dueAt } = data.data
  if (!session?.user?.id || !(await canManageEvent(session, eventId))) return new Response(null, { status: 403 })
  if ((opensAt || dueAt) && !(opensAt && dueAt && opensAt < dueAt)) return new Response(null, { status: 400 })
  const actor = session.user.id
  return locked(eventId, async (tx) => {
    const old = await tx.assessmentModule.findFirst({ where: { id, schema: { eventId } } })
    if (!old) return new Response(null, { status: 404 })
    await tx.assessmentModule.update({ where: { id }, data: { opensAt, dueAt } })
    await audit(tx, eventId, actor, "schedule", { id, from: [old.opensAt, old.dueAt], to: [opensAt, dueAt] })
    return Response.json({ ok: true })
  })
}
