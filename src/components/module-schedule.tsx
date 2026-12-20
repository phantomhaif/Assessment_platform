"use client"

import { useEffect, useState } from "react"
import { instant, localInput } from "@/lib/event-time"
import { useI18n } from "@/lib/i18n/context"
import { Button } from "@/components/ui/button"

type Named = { id: string; name: string; nameEn: string | null }
type Entry = Named & {
  timeZone: string
  competency: string
  competencyEn: string | null
  assessmentSchema: null | {
    modules: (Named & { code: string; opensAt: string | null; dueAt: string | null })[]
  }
}

export function ModuleSchedule({ eventId }: { eventId?: string }) {
  const { locale } = useI18n()
  const ru = locale === "ru"
  const [rows, setRows] = useState<Entry[]>([])
  const [error, setError] = useState(false)
  useEffect(() => {
    fetch("/api/module-schedule" + (eventId ? "?eventId=" + eventId : ""))
      .then(async (r) => {
        if (!r.ok) throw Error()
        setRows(await r.json())
      })
      .catch(() => setError(true))
  }, [eventId])
  const name = (item: Named) => (!ru && item.nameEn) || item.name
  if (error) return <p role="alert">{ru ? "Расписание недоступно" : "Schedule unavailable"}</p>
  return (
    <>
      {rows
        .filter((row) => row.assessmentSchema?.modules.length)
        .map((row) => (
          <section className="space-y-3 rounded-xl border border-blue-400/40 p-4" key={row.id}>
            <h2 className="font-semibold">
              {ru ? "Сдача модулей" : "Submission schedule"} · {name(row)} ·{" "}
              {(!ru && row.competencyEn) || row.competency} ({row.timeZone})
            </h2>
            {row.assessmentSchema?.modules.map((m) => {
              const start = m.opensAt ? localInput(m.opensAt, row.timeZone) : ""
              const end = m.dueAt ? localInput(m.dueAt, row.timeZone) : ""
              return (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm">
                  <strong>
                    {m.code} · {name(m)}
                  </strong>
                  {eventId ? (
                    <form
                      className="flex flex-wrap items-end gap-3"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        const data = new FormData(e.currentTarget)
                        const date = (key: string) =>
                          data.get(key) ? instant(String(data.get(key)), row.timeZone) : null
                        try {
                          const res = await fetch("/api/module-schedule", {
                            method: "PATCH",
                            body: JSON.stringify({ eventId, id: m.id, opensAt: date("start"), dueAt: date("end") }),
                          })
                          if (!res.ok) throw Error()
                          alert(ru ? "Расписание сохранено" : "Schedule saved")
                        } catch {
                          alert(ru ? "Проверьте оба срока и повторите" : "Check both dates and retry")
                        }
                      }}
                    >
                      <label>
                        {ru ? "Открытие" : "Opens"}
                        <input
                          className="block border p-2 rounded"
                          type="datetime-local"
                          name="start"
                          defaultValue={start}
                        />
                      </label>
                      <label>
                        {ru ? "Срок сдачи" : "Deadline"}
                        <input
                          className="block border p-2 rounded"
                          type="datetime-local"
                          name="end"
                          defaultValue={end}
                        />
                      </label>
                      <Button type="submit">{ru ? "Сохранить" : "Save"}</Button>
                    </form>
                  ) : (
                    <span>
                      {start.replace("T", " ")} — {end.replace("T", " ")}
                    </span>
                  )}
                </div>
              )
            })}
          </section>
        ))}
    </>
  )
}
