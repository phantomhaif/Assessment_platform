// Run only inside a disposable app container sharing the isolated PostgreSQL network namespace.
// Uses synthetic rows and expects a fresh database. Never point at a live instance.
const assert = require("node:assert/strict")
const db = new (require("@prisma/client").PrismaClient)()
const url = "http://127.0.0.1:3000/api/"
const password = require("crypto").randomUUID()
async function main() {
  assert.equal(process.env.DATABASE_URL, "postgresql://postgres@127.0.0.1:5432/stage2qa")
  const email = password + "@example.invalid"
  const user = await db.user.create({
    data: {
      email,
      passwordHash: await require("bcryptjs").hash(password, 6),
      firstName: "QA",
      lastName: "Admin",
      role: "ADMIN",
    },
  })
  const csrf = await fetch(url + "auth/csrf")
  const { csrfToken } = await csrf.json()
  const cookies = (r) =>
    r.headers
      .getSetCookie()
      .map((x) => x.split(";")[0])
      .join("; ")
  const login = await fetch(url + "auth/callback/credentials", {
    method: "POST",
    headers: { cookie: cookies(csrf) },
    body: new URLSearchParams({ email, password, csrfToken }),
    redirect: "manual",
  })
  async function api(path, method = "GET", body, status = 200) {
    const res = await fetch(url + path, {
      method,
      headers: { cookie: cookies(login), "content-type": "application/json" },
      body: JSON.stringify(body),
    })
    if (res.status !== status)
      throw Error(
        method + " " + path + " expected " + status + " got " + res.status + " " + (await res.text()).slice(0, 100),
      )
    return res.json()
  }
  const now = Date.now(),
    start = new Date(now - 60000),
    end = new Date(now + 600000)
  const form = {
    name: "QA",
    competency: "Бережливое производство ",
    registrationStart: start,
    registrationEnd: end,
    eventStart: start,
    eventEnd: end,
    autoRegistration: true,
    timeZone: "Europe/Moscow",
  }
  const e = await api("events", "POST", form, 201)
  assert.equal(e.status, "REGISTRATION_OPEN")
  const root = "events/" + e.id
  const legacy = await db.event.create({
    data: { ...form, autoRegistration: false, registrationStart: end, registrationEnd: start },
  })
  await api("events/" + legacy.id, "PATCH", { competency: "Corrected", registrationStart: end, registrationEnd: start })
  await api("events/" + legacy.id, "PATCH", { autoRegistration: true }, 400)
  const timed = await db.event.create({ data: { ...form, status: "DRAFT" } })
  assert.equal((await api("events/" + timed.id)).status, "REGISTRATION_OPEN")
  await db.event.update({ where: { id: timed.id }, data: { registrationEnd: new Date(now - 1) } })
  await api("events/" + timed.id + "/applications", "POST", {}, 409)
  assert.equal((await api("events/" + timed.id)).status, "REGISTRATION_CLOSED")
  const apps = root + "/applications"
  await api(apps, "POST", { agreedToRegulation: true }, 201)
  const users = [1, 2, 3].map((i) => ({
    firstName: "Demo",
    lastName: String(i),
    email: password + i + "@example.invalid",
  }))
  const imported = await api(apps + "/import", "POST", [...users, users[1]])
  assert.equal(imported.added, 3)
  assert.equal((await api(apps + "/import", "POST", users)).added, 0)
  const all = await api(apps)
  await api(apps, "PATCH", { applicationIds: all.map((a) => a.id), status: "APPROVED" })
  await api(apps, "DELETE")
  await api(apps, "POST", { agreedToRegulation: true }, 201)
  console.log("OK import, approvals, withdrawal, reapply")
  const [a, b, c] = all.filter((x) => x.userId !== user.id)
  const teams = root + "/teams"
  const expert = await db.user.create({
    data: { email: "expert" + email, passwordHash: "disabled", firstName: "QA", lastName: "Expert" },
  })
  await api(apps + "/manual", "POST", { userId: expert.id, requestedRole: "EXPERT" }, 201)
  const team = await api(teams, "POST", { name: "Demo", memberIds: [a.userId] }, 201)
  await api(teams, "POST", { name: "Duplicate", memberIds: [a.userId] }, 409)
  const addedExpert = await api("teams/" + team.id + "/members", "POST", { userId: expert.id })
  assert.equal(addedExpert.role, "EXPERT")
  await api("teams/" + team.id + "/members?memberId=" + addedExpert.id, "DELETE")
  const race = await Promise.allSettled(
    ["Alpha", "Beta"].map((name) => api(teams, "POST", { name, memberIds: [c.userId] }, 201)),
  )
  assert.equal(race.filter((x) => x.status === "fulfilled").length, 1)
  await api(teams, "PATCH", { teamId: team.id, name: "Demo A", number: 9 })
  await api(teams, "PATCH", { renumber: true })
  assert.deepEqual(
    (await api(teams)).map((x) => x.number),
    [1, 2],
  )
  const schema = await db.assessmentSchema.create({
    data: { eventId: e.id, name: "Schema", skillGroups: { create: { number: 1, name: "Group", maxScore: 5 } } },
    include: { skillGroups: true },
  })
  const mod = await db.assessmentModule.create({
    data: {
      schemaId: schema.id,
      code: "A",
      name: "module",
      maxScore: 5,
      subCriteria: {
        create: {
          name: "Sub",
          code: "A1",
          criteria: {
            create: { type: "M", description: "Measure", maxScore: 5, skillGroupId: schema.skillGroups[0].id },
          },
        },
      },
    },
    include: { subCriteria: { include: { criteria: true } } },
  })
  await api("module-schedule", "PATCH", { id: mod.id, eventId: e.id, opensAt: start, dueAt: end })
  assert((await api("module-schedule")).some((r) => r.id === e.id))
  await db.score.create({
    data: { teamId: team.id, criterionId: mod.subCriteria[0].criteria[0].id, value: 4, expertId: user.id },
  })
  await db.teamFile.create({
    data: { teamId: team.id, uploadedById: a.userId, moduleCode: "A", fileName: "test", fileUrl: "qa", fileSize: 2 },
  })
  await api("teams/" + team.id + "/members", "PATCH", { memberId: team.members[0].id, userId: b.userId })
  await api(root, "PATCH", { status: "SCORING" })
  await api(root, "PATCH", { status: "REGISTRATION_OPEN" })
  const updated = await db.team.findUnique({
    where: { id: team.id },
    include: { members: true, scores: true, files: true },
  })
  assert.equal(updated.members[0].userId, b.userId)
  assert.equal(updated.scores[0].value, 4)
  assert.equal(updated.files.length, 1)
  await api(apps, "PATCH", { applicationId: b.id, status: "PENDING" })
  assert.equal(await db.teamMember.count({ where: { teamId: team.id } }), 0)
  console.log("OK locking, replacement, stage rollback, schedule, roster, files and scores")
  await db.protocol.create({ data: { eventId: e.id, title: "test", content: "test" } })
  const copy = await api("events", "POST", { ...form, copyFrom: e.id, autoRegistration: false }, 201)
  const copied = await db.event.findUnique({
    where: { id: copy.id },
    include: {
      applications: true,
      teams: true,
      protocols: true,
      assessmentSchema: {
        include: { modules: { include: { subCriteria: { include: { criteria: true } } } }, skillGroups: true },
      },
    },
  })
  assert.equal(copied.applications.length + copied.teams.length, 0)
  assert.equal(copied.protocols.length, 1)
  const group = copied.assessmentSchema.skillGroups[0].id
  assert.notEqual(group, schema.skillGroups[0].id)
  assert.equal(copied.assessmentSchema.modules[0].subCriteria[0].criteria[0].skillGroupId, group)
  await db.event.update({ where: { id: e.id }, data: { status: "RESULTS_PUBLISHED", competency: form.competency } })
  await db.team.update({ where: { id: team.id }, data: { totalScore: 4 } })
  await db.event.update({
    where: { id: copy.id },
    data: { status: "RESULTS_PUBLISHED", teams: { create: { name: "Demo A", totalScore: 5 } } },
  })
  await api(root, "PATCH", { status: "DRAFT" }, 400)
  const query = "rankings?competency=" + encodeURIComponent(form.competency.toLowerCase())
  assert.equal((await api(query))[0].totalScore, 9)
  assert.equal((await api(query + "&period=event&eventId=" + copy.id))[0].totalScore, 5)
  console.log(
    "OK independent schema, protocol, normalized and single-event rankings, audits",
    await db.eventAudit.count(),
  )
}
main()
  .catch((e) => {
    console.error(e.message.slice(-350))
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
