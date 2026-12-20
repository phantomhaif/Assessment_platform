import { locked, audit, Conflict, syncRegistration } from "@/lib/event-management"
import { detach, rosterChanged } from "@/lib/roster"
import { scheduledStage } from "@/lib/event-time"
import { z } from "zod"
import { NextRequest, NextResponse } from "next/server"
import { auth } from "@/lib/auth"
import { prisma } from "@/lib/prisma"
import { canManageEvent, isAdmin } from "@/lib/authz"

const eventApplicationRoles = ["PARTICIPANT", "EXPERT"] as const
type EventApplicationRole = (typeof eventApplicationRoles)[number]

function normalizeApplicationRole(value: unknown): EventApplicationRole {
  return value === "EXPERT" ? "EXPERT" : "PARTICIPANT"
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { eventId } = await params

    // For admin / managing organizer - return all applications
    if (isAdmin(session.user.role) || (await canManageEvent(session, eventId))) {
      const applications = await prisma.application.findMany({
        where: { eventId },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              middleName: true,
              lastName: true,
              email: true,
              organization: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      })
      return NextResponse.json(applications)
    }

    // For regular users - return only their application
    const application = await prisma.application.findUnique({
      where: {
        userId_eventId: {
          userId: session.user.id,
          eventId,
        },
      },
    })

    return NextResponse.json(application)
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("Error fetching applications:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { eventId } = await params
    const body = await req.json()

    await syncRegistration(eventId)
    const userId = session.user.id
    const application = await locked(eventId, async (tx) => {
      const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
      const status =
        event.autoRegistration && ["DRAFT", "REGISTRATION_OPEN", "REGISTRATION_CLOSED"].includes(event.status)
          ? scheduledStage(event.registrationStart, event.registrationEnd)
          : event.status
      if (status !== "REGISTRATION_OPEN") throw new Conflict("Регистрация закрыта")
      const where = { userId_eventId: { userId, eventId } }
      const old = await tx.application.findUnique({ where })
      if (old && old.status !== "WITHDRAWN") throw new Conflict("Заявка уже существует")
      const data = {
        userId,
        eventId,
        agreedToRegulation: body.agreedToRegulation === true,
        requestedRole: normalizeApplicationRole(body.requestedRole),
        status: "PENDING" as const,
        approvedRole: null,
        comment: null,
        createdAt: new Date(),
      }
      const result = await tx.application.upsert({ where, create: data, update: data })
      await audit(tx, eventId, userId, "apply", { old, result })
      return result
    })
    return NextResponse.json(application, { status: 201 })
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("Error creating application:", error)
    return NextResponse.json({ error: "Ошибка подачи заявки" }, { status: 500 })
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

    const input = await req.json()
    const ids = z
      .array(z.string())
      .min(1)
      .parse(input.applicationIds ?? [input.applicationId])
    const status = z.enum(["APPROVED", "REJECTED", "PENDING", "WITHDRAWN"]).parse(input.status)
    const actor = session.user.id
    const updated = await locked(eventId, async (tx) => {
      const apps = await tx.application.findMany({
        where: { eventId, id: { in: ids } },
        include: { user: { select: { role: true } } },
      })
      if (apps.length !== ids.length) throw new Conflict("Обновите список заявок")
      const results = []
      for (const app of apps) {
        if ((input.applicationIds || ["APPROVED", "REJECTED"].includes(status)) && app.status !== "PENDING")
          throw new Conflict("Статус заявки уже изменился")
        const role = normalizeApplicationRole(input.roles?.[app.id] ?? input.approvedRole ?? app.requestedRole)
        const removed =
          app.status === "APPROVED" && status !== "APPROVED" ? await detach(tx, eventId, app.userId) : null
        const result = await tx.application.update({
          where: { id: app.id },
          data: { status, approvedRole: status === "APPROVED" ? role : null, comment: input.comment },
        })
        if (
          status === "APPROVED" &&
          !["ADMIN", "ORGANIZER"].includes(app.user.role) &&
          (role === "EXPERT" || app.user.role === "GUEST")
        )
          await tx.user.update({ where: { id: app.userId }, data: { role } })
        if (removed) await rosterChanged(tx, eventId, actor, "detach", removed, [app.userId])
        results.push(result)
      }
      await audit(tx, eventId, actor, "decision", { from: apps, to: results })
      return results
    })
    return NextResponse.json(input.applicationIds ? updated : updated[0])
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("Error updating application:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const session = await auth()
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { eventId } = await params

    const userId = session.user.id
    await locked(eventId, async (tx) => {
      const app = await tx.application.findUnique({
        where: { userId_eventId: { eventId, userId } },
        include: { event: { select: { status: true } } },
      })
      if (
        !app ||
        !["PENDING", "APPROVED"].includes(app.status) ||
        ["RESULTS_PUBLISHED", "ARCHIVED"].includes(app.event.status)
      )
        throw new Conflict("Отзыв заявки недоступен")
      const removed = await detach(tx, eventId, userId)
      await tx.application.update({ where: { id: app.id }, data: { status: "WITHDRAWN", approvedRole: null } })
      await rosterChanged(tx, eventId, userId, "withdraw", { app, removed }, [userId])
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof Conflict || error instanceof z.ZodError)
      return NextResponse.json({ error: error.message }, { status: 409 })
    console.error("Error deleting application:", error)
    return NextResponse.json({ error: "Internal error" }, { status: 500 })
  }
}
