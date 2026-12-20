import { audit, locked, Conflict } from "@/lib/event-management"
import { candidate, rosterChanged } from "@/lib/roster"
import { z } from "zod"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { canManageEvent } from "@/lib/authz"

export async function GET(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params

    const teams = await prisma.team.findMany({
      where: { eventId },
      include: {
        members: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                organization: true,
                photo: true,
              },
            },
          },
        },
        _count: {
          select: { scores: true },
        },
      },
      orderBy: { number: "asc" },
    })

    return NextResponse.json(teams)
  } catch (error) {
    console.error("Error fetching teams:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

type Context = { params: Promise<{ eventId: string }> }
const teamInput = z.object({
  name: z.string().trim().min(1).max(300),
  number: z.number().int().positive().max(2147483647).optional(),
  memberIds: z.array(z.string()).default([]),
})

async function mutate(req: NextRequest, { params }: Context) {
  const { eventId } = await params
  const session = await auth()
  if (!session?.user?.id || !(await canManageEvent(session, eventId)))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const actor = session.user.id
  try {
    const body = req.method === "DELETE" ? { teamId: req.nextUrl.searchParams.get("teamId") } : await req.json()
    return await locked(eventId, async (tx) => {
      const teams = await tx.team.findMany({
        where: { eventId },
        orderBy: [{ number: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      })
      if (req.method === "PATCH" && body.renumber === true) {
        for (const [i, t] of teams.entries())
          if (t.number !== i + 1) await tx.team.update({ where: { id: t.id }, data: { number: i + 1 } })
        await audit(
          tx,
          eventId,
          actor,
          "renumber",
          teams.map((t, i) => ({ id: t.id, from: t.number, to: i + 1 })),
        )
        return NextResponse.json({ success: true })
      }
      const current = req.method === "POST" ? undefined : teams.find((t) => t.id === body.teamId)
      if (!current && req.method !== "POST") throw new Conflict("Команда не найдена")
      if (current && req.method === "DELETE") {
        const before = await tx.team.findUniqueOrThrow({
          where: { id: current.id },
          include: {
            members: true,
            _count: { select: { scores: true, files: true, skillPassports: true, photos: true } },
          },
        })
        if (Object.values(before._count).some(Boolean))
          throw new Conflict("Нельзя удалить команду с работами, фото, паспортами или оценками")
        await tx.team.delete({ where: { id: current.id } })
        await rosterChanged(
          tx,
          eventId,
          actor,
          "deleteTeam",
          before,
          before.members.map((m) => m.userId),
        )
        return NextResponse.json({ success: true })
      }
      const {
        name,
        memberIds,
        number = teams.reduce((max, t) => Math.max(max, t.number ?? 0), 0) + 1,
      } = teamInput.parse(body)
      if (
        teams.some(
          (t) => t.id !== current?.id && (t.name.trim().toLowerCase() === name.toLowerCase() || t.number === number),
        )
      )
        throw new Conflict("Название или номер уже заняты / Name or number already used")
      if (current) {
        const result = await tx.team.update({ where: { id: current.id }, data: { name, number } })
        await rosterChanged(tx, eventId, actor, "editTeam", { from: current, to: result }, [])
        return NextResponse.json(result)
      }
      if (new Set(memberIds).size !== memberIds.length) throw new Conflict("Повтор участника")
      const members = []
      for (const userId of memberIds) members.push({ userId, role: await candidate(tx, eventId, userId) })
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
      if (members.filter((m) => m.role === "MEMBER").length > event.maxTeamSize)
        throw new Conflict("Превышен размер команды")
      const created = await tx.team.create({
        data: { eventId, name, number, members: { create: members } },
        include: { members: true },
      })
      await rosterChanged(tx, eventId, actor, "createTeam", created, memberIds)
      return NextResponse.json(created, { status: 201 })
    })
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    throw error
  }
}

export { mutate as POST, mutate as DELETE, mutate as PATCH }
