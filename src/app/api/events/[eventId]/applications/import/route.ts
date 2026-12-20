import { auth } from "@/lib/auth"
import { canManageEvent } from "@/lib/authz"
import { locked, audit } from "@/lib/event-management"
import { z } from "zod"
import { randomBytes } from "node:crypto"
import { hash } from "bcryptjs"

const schema = z
  .array(
    z.object({
      email: z.string().trim().email().toLowerCase(),
      firstName: z.string().trim().min(1).max(150),
      lastName: z.string().trim().min(1).max(150),
      organization: z.string().trim().max(300).optional(),
    }),
  )
  .min(1)
  .max(500)

export async function POST(req: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const session = await auth()
  const { eventId } = await params
  if (!session?.user?.id || !(await canManageEvent(session, eventId))) return new Response(null, { status: 403 })
  const actor = session.user.id
  const parsed = schema.safeParse(await req.json())
  if (!parsed.success)
    return Response.json(
      {
        error:
          "Проверьте заголовки, email и ФИО. До 500 строк. Строка: " +
          (Number(parsed.error.issues[0]?.path[0]) + 2 || "—"),
      },
      { status: 400 },
    )
  const rows = parsed.data
  const emails = [...new Set(rows.map((r) => r.email))]
  const passwordHash = await hash(randomBytes(32).toString("hex"), 12)
  return locked(eventId, async (tx) => {
    const existing = await tx.user.findMany({
      where: { email: { in: emails, mode: "insensitive" } },
      select: { id: true, email: true, firstName: true, lastName: true },
    })
    const known = new Map(existing.map((u) => [u.email.toLowerCase(), u]))
    const unique = rows.filter(
      (row, i) => emails.indexOf(row.email) >= 0 && rows.findIndex((x) => x.email === row.email) === i,
    )
    const fresh = unique.filter((r) => !known.has(r.email))
    if (fresh.length && session.user.role !== "ADMIN")
      return Response.json({ error: "Только администратор может создавать новые профили" }, { status: 403 })
    const created = await tx.user.createManyAndReturn({
      data: fresh.map((r) => ({ ...r, passwordHash })),
      select: { id: true, email: true, firstName: true, lastName: true },
    })
    for (const user of created) known.set(user.email, user)
    const candidates = unique.flatMap((row) => {
      const u = known.get(row.email)!
      if ([u.firstName, u.lastName].join(" ").toLowerCase() !== [row.firstName, row.lastName].join(" ").toLowerCase())
        return []
      return [{ eventId, userId: u.id }]
    })
    const added = await tx.application.createManyAndReturn({
      data: candidates,
      skipDuplicates: true,
      select: { id: true, userId: true },
    })
    await audit(tx, eventId, actor, "import", { added, created: created.map((u) => u.id) })
    return Response.json({ added: added.length, created: created.length, skipped: rows.length - added.length })
  })
}
