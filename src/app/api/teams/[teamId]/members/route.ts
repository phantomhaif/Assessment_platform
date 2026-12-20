import { locked, Conflict } from "@/lib/event-management"
import { canManageEvent } from "@/lib/authz"
import { candidate, rosterChanged } from "@/lib/roster"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"

export async function GET(req: NextRequest, { params }: { params: Promise<{ teamId: string }> }) {
  try {
    const { teamId } = await params

    const members = await prisma.teamMember.findMany({
      where: { teamId },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            organization: true,
          },
        },
      },
    })

    return NextResponse.json(members)
  } catch (error) {
    console.error("Error fetching team members:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

async function mutate(req: NextRequest, { params }: { params: Promise<{ teamId: string }> }) {
  const session = await auth()
  const { teamId } = await params
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { eventId: true } })
  if (!team || !session?.user?.id || !(await canManageEvent(session, team.eventId)))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const actor = session.user.id
  const { eventId } = team
  const { memberId, userId } =
    req.method === "DELETE" ? { memberId: req.nextUrl.searchParams.get("memberId") } : await req.json()
  try {
    return await locked(eventId, async (tx) => {
      const before =
        req.method === "POST" ? null : await tx.teamMember.findFirst({ where: { id: memberId || "", teamId } })
      if (req.method !== "POST" && !before) throw new Conflict("Участник не найден")
      let after = null
      if (req.method !== "DELETE") {
        if (typeof userId !== "string") throw new Conflict("Выберите участника")
        const role = await candidate(tx, eventId, userId)
        if (before && before.role !== role) throw new Conflict("Выберите человека с той же ролью")
        if (!before && role === "MEMBER") {
          const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
          if ((await tx.teamMember.count({ where: { teamId, role } })) >= event.maxTeamSize)
            throw new Conflict("Команда заполнена")
        }
        after = await tx.teamMember.create({ data: { teamId, userId, role } })
      }
      if (before) await tx.teamMember.delete({ where: { id: before.id } })
      const users = [before, after].flatMap((m) => (m ? [m.userId] : []))
      await rosterChanged(tx, eventId, actor, "membership", { before, after }, users)
      return NextResponse.json(after || { success: true })
    })
  } catch (error) {
    if (error instanceof Conflict) return NextResponse.json({ error: error.message }, { status: 409 })
    throw error
  }
}
export { mutate as POST, mutate as DELETE, mutate as PATCH }
