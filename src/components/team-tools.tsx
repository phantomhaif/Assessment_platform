"use client"
import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/lib/i18n/context"

type Team = {
  id: string
  name: string
  number?: number | null
  members: { id: string; role: string; user: { id: string } }[]
}
type Applicant = {
  status: string
  approvedRole: string | null
  requestedRole: string
  user: { id: string; firstName: string; lastName: string; middleName?: string; organization?: string }
}

export function MemberPicker({
  eventId,
  teams,
  ids,
  change,
}: {
  eventId: string
  teams: Team[]
  ids: string[]
  change: (ids: string[]) => void
}) {
  const { locale } = useI18n()
  const [query, setQuery] = useState("")
  const [apps, setApps] = useState<Applicant[]>([])
  useEffect(() => {
    let active = true
    fetch(`/api/events/${eventId}/applications`)
      .then((r) => r.json())
      .then((data) => {
        if (active && Array.isArray(data)) setApps(data.filter((a) => a.status === "APPROVED"))
      })
      .catch(() => setApps([]))
    return () => {
      active = false
    }
  }, [eventId])
  const occupied = new Set(teams.flatMap((t) => t.members.map((m) => m.user.id)))
  const name = (u: Applicant["user"]) => [u.lastName, u.firstName, u.middleName].filter(Boolean).join(" ")
  const options = apps.filter(
    ({ user }) =>
      !occupied.has(user.id) &&
      !ids.includes(user.id) &&
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) => name(user).toLowerCase().includes(word)),
  )
  return (
    <div className="mb-4 space-y-2 text-sm">
      {apps
        .filter((a) => ids.includes(a.user.id))
        .map(({ user }) => (
          <button
            type="button"
            className="mr-2 rounded border p-2"
            key={user.id}
            onClick={() => change(ids.filter((id) => id !== user.id))}
          >
            {name(user)} ×
          </button>
        ))}
      <input
        className="w-full rounded border p-2"
        placeholder={
          locale === "ru"
            ? "Свободные участники и эксперты · поиск по ФИО"
            : "Available members and experts · search by name"
        }
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="max-h-44 overflow-auto">
        {options.map((a) => (
          <button
            className="block w-full text-left p-2 hover:underline"
            key={a.user.id}
            type="button"
            onClick={() => {
              change([...ids, a.user.id])
              setQuery("")
            }}
          >
            ＋ {name(a.user)} · {a.user.organization}{" "}
            {(a.approvedRole ?? a.requestedRole) === "EXPERT" && (locale === "ru" ? " · Эксперт" : " · Expert")}
          </button>
        ))}
      </div>
    </div>
  )
}

export function TeamTools({ team, eventId, refresh }: { team?: Team; eventId: string; refresh: () => void }) {
  const { locale } = useI18n()
  const ru = locale === "ru"
  const [open, setOpen] = useState(false)
  async function save(data: object) {
    try {
      const res = await fetch(`/api/events/${eventId}/teams`, { method: "PATCH", body: JSON.stringify(data) })
      if (!res.ok) throw Error((await res.json()).error)
      setOpen(false)
      refresh()
    } catch (error) {
      alert(String(error))
    }
  }
  if (!team)
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          if (confirm(ru ? "Перенумеровать команды с 1 в текущем порядке?" : "Renumber all teams starting at 1?"))
            void save({ renumber: true })
        }}
      >
        {ru ? "Перенумеровать" : "Renumber"}
      </Button>
    )
  return (
    <div className="my-2 text-sm">
      <button className="underline" onClick={() => setOpen(!open)}>
        {ru ? "Изменить название и номер" : "Edit name and number"}
      </button>
      {open && (
        <form
          className="my-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            void save({ teamId: team.id, name: form.get("name"), number: Number(form.get("number")) })
          }}
        >
          <input required name="name" className="border rounded p-2 min-w-0" defaultValue={team.name} />
          <input
            required
            name="number"
            className="border rounded p-2 w-20"
            type="number"
            min={1}
            defaultValue={team.number ?? ""}
          />
          <Button size="sm" type="submit">
            {ru ? "Сохранить" : "Save"}
          </Button>
        </form>
      )}
    </div>
  )
}
