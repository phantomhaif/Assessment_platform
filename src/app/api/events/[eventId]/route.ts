import { cleanCompetency } from "@/lib/events"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { locked, audit, Conflict, syncRegistration } from "@/lib/event-management"
import { scheduledStage } from "@/lib/event-time"
import { z } from "zod"
import { canManageEvent } from "@/lib/authz"

export async function GET(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params

    await syncRegistration(eventId)
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      include: {
        _count: {
          select: {
            teams: true,
            applications: true,
          },
        },
        assessmentSchema: {
          select: {
            id: true,
            name: true,
          },
        },
        teams: {
          where: {
            rank: { not: null },
          },
          orderBy: { rank: "asc" },
          select: {
            id: true,
            name: true,
            rank: true,
            totalScore: true,
            members: {
              include: {
                user: {
                  select: {
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
          },
        },
      },
    })

    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 })
    }

    return NextResponse.json(event)
  } catch (error) {
    console.error("Error fetching event:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { eventId } = await params

    if (!(await canManageEvent(session, eventId))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const body = z
      .object({
        name: z.string().trim().min(1),
        nameEn: z.string(),
        competency: z.string().transform(cleanCompetency).pipe(z.string().min(1)),
        competencyEn: z.string().transform(cleanCompetency),
        description: z.string(),
        descriptionEn: z.string(),
        location: z.string(),
        eventFormat: z.enum(["ONLINE", "OFFLINE"]),
        minTeamSize: z.number().int().positive(),
        maxTeamSize: z.number().int().positive(),
        registrationStart: z.coerce.date(),
        registrationEnd: z.coerce.date(),
        eventStart: z.coerce.date(),
        eventEnd: z.coerce.date(),
        autoRegistration: z.boolean(),
        timeZone: z.string(),
        status: z.enum(["DRAFT", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "IN_PROGRESS", "SCORING"]),
      })
      .partial()
      .strict()
      .parse(await req.json())
    const actor = session.user.id
    const event = await locked(eventId, async (tx) => {
      const old = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
      const next = { ...old, ...body }
      if (body.timeZone) new Intl.DateTimeFormat("en", { timeZone: body.timeZone })
      if (
        !next.timeZone ||
        next.minTeamSize > next.maxTeamSize ||
        (next.registrationStart >= next.registrationEnd &&
          (next.autoRegistration || +old.registrationStart !== +next.registrationStart || +old.registrationEnd !== +next.registrationEnd)) ||
        next.eventStart > next.eventEnd
      )
        throw new Conflict("Проверьте даты и размер команды")
      if (body.status && ["RESULTS_PUBLISHED", "ARCHIVED"].includes(old.status))
        throw new Conflict("Сначала согласуйте снятие итогов")
      if (body.status) body.autoRegistration = false
      else if (next.autoRegistration && ["DRAFT", "REGISTRATION_OPEN", "REGISTRATION_CLOSED"].includes(old.status))
        body.status = scheduledStage(next.registrationStart, next.registrationEnd)
      const updated = await tx.event.update({ where: { id: eventId }, data: body })
      if (old.competency !== updated.competency || old.competencyEn !== updated.competencyEn)
        await audit(tx, eventId, actor, "competency", {
          from: [old.competency, old.competencyEn],
          to: [updated.competency, updated.competencyEn],
        })
      if (body.status || old.autoRegistration !== updated.autoRegistration)
        await audit(tx, eventId, actor, "stage", {
          from: old.status,
          to: updated.status,
          auto: updated.autoRegistration,
        })
      return updated
    })
    return NextResponse.json(event)
  } catch (error) {
    if (error instanceof Conflict || error instanceof RangeError || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 400 })
    console.error("Error updating event:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (session.user.role !== "ADMIN") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { eventId } = await params

    await prisma.event.delete({
      where: { id: eventId },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Error deleting event:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
