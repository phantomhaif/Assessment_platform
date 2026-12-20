import { test } from "node:test"
import assert from "node:assert/strict"
import { assignRanks } from "../src/lib/ranks"

test("shared second place skips third", () => {
  const rows = [100, 90, 90, 80].map((totalScore) => ({ rank: 0, totalScore }))
  assert.deepEqual(
    assignRanks(rows).map((row) => row.rank),
    [1, 2, 2, 4],
  )
})

import { competencyKey } from "../src/lib/events"
import { scheduledStage, instant, localInput, acceptsFiles } from "../src/lib/event-time"

test("competency variants in existing events share one ranking", () => {
  assert.equal(competencyKey("Бережливое производство "), competencyKey("бережливое  производство"))
  assert.notEqual(competencyKey("Сварка"), competencyKey("Роботизированная сварка"))
})

test("registration and modules use inclusive opening and exclusive deadline", () => {
  const start = instant("2026-12-20T13:00", "Europe/Moscow")
  const end = new Date(+start + 60000)
  assert.equal(start.toISOString(), "2026-12-20T10:00:00.000Z")
  assert.equal(localInput(start, "Europe/Moscow"), "2026-12-20T13:00")
  assert.equal(scheduledStage(start, end, new Date(+start - 1)), "DRAFT")
  assert.equal(scheduledStage(start, end, start), "REGISTRATION_OPEN")
  assert.equal(scheduledStage(start, end, end), "REGISTRATION_CLOSED")
  const m = { opensAt: start, dueAt: end }
  assert.equal(acceptsFiles(m, start), true)
  assert.equal(acceptsFiles(m, end), false)
  assert.equal(acceptsFiles({ opensAt: null, dueAt: null }), true)
  assert.throws(() => instant("2026-03-29T02:30", "Europe/Berlin"))
})
