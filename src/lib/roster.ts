import { audit, Conflict, type Tx } from "./event-management"

export async function rosterChanged(
  tx: Tx,
  eventId: string,
  actor: string,
  action: string,
  details: unknown,
  users: string[],
) {
  await audit(tx, eventId, actor, action, details)
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId } })
  if (event.passportPreparationStatus === "RUNNING") throw new Conflict("Дождитесь окончания подготовки паспортов")
  // Published documents remain historical records until the reissue policy is agreed.
  await tx.event.update({
    where: { id: eventId },
    data: { passportPreparationStatus: null, passportPreparationCompleted: 0 },
  })
  if (users.length)
    await tx.notification.createMany({
      data: users.map((userId) => ({
        userId,
        title: event.name,
        message: "Изменился состав команды или статус заявки. Проверьте данные мероприятия.",
        link: "/events/" + eventId,
      })),
    })
}

export async function detach(tx: Tx, eventId: string, userId: string) {
  const members = await tx.teamMember.findMany({ where: { userId, team: { eventId } } })
  await tx.teamMember.deleteMany({ where: { userId, team: { eventId } } })
  const assignments = await tx.expertAssignment.findMany({ where: { eventId, expertId: userId } })
  await tx.expertAssignment.deleteMany({ where: { eventId, expertId: userId } })
  const protocols = await tx.protocolAssignment.findMany({
    where: { userId, protocol: { eventId, signatures: { none: { userId } } } },
  })
  await tx.protocolAssignment.deleteMany({ where: { id: { in: protocols.map((p) => p.id) } } })
  return { members, assignments, protocols }
}

export async function candidate(tx: Tx, eventId: string, userId: string) {
  const app = await tx.application.findUnique({ where: { userId_eventId: { userId, eventId } } })
  if (app?.status !== "APPROVED") throw new Conflict("Нужна одобренная заявка")
  if (await tx.teamMember.findFirst({ where: { userId, team: { eventId } } }))
    throw new Conflict("Уже состоит в команде")
  return (app.approvedRole ?? app.requestedRole) === "EXPERT" ? ("EXPERT" as const) : ("MEMBER" as const)
}
