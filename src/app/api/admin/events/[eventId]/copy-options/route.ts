import { auth } from "@/lib/auth"
import { canManageEvent } from "@/lib/authz"
import { prisma } from "@/lib/prisma"
import { NextResponse } from "next/server"

export async function GET(_req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const session = await auth()
  const { eventId } = await params
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!(await canManageEvent(session, eventId))) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      assessmentSchema: { select: { id: true } },
      passportBackgroundRu: true,
      passportBackgroundEn: true,
      protocols: { select: { id: true, title: true, titleEn: true }, orderBy: { createdAt: "desc" } },
      documents: { select: { id: true, name: true, type: true, language: true }, orderBy: [{ order: "asc" }, { createdAt: "desc" }] },
    },
  })
  if (!event) return NextResponse.json({ error: "Event not found" }, { status: 404 })
  return NextResponse.json({
    hasAssessmentSchema: Boolean(event.assessmentSchema),
    hasPassportBackgrounds: Boolean(event.passportBackgroundRu || event.passportBackgroundEn),
    protocols: event.protocols,
    documents: event.documents,
  })
}
