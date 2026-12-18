"use client"

import { useMemo, useState } from "react"
import { Search } from "lucide-react"
import { getLocalizedCompetency, getLocalizedEventName } from "@/lib/events"
import type { Locale } from "@/lib/i18n/dictionaries"

export interface SelectableEvent {
  id: string
  name: string
  nameEn?: string | null
  competency?: string | null
  competencyEn?: string | null
  eventStart?: string | null
}

interface EventSelectorProps {
  events: SelectableEvent[]
  value: string
  onChange: (eventId: string) => void
  locale: Locale
  label?: string
  placeholder: string
  className?: string
  selectClassName?: string
}

export function EventSelector({
  events,
  value,
  onChange,
  locale,
  label,
  placeholder,
  className = "",
  selectClassName = "w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500",
}: EventSelectorProps) {
  const [search, setSearch] = useState("")

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return events

    return events.filter((event) => {
      const haystack = [
        event.name,
        event.nameEn || "",
        event.competency || "",
        event.competencyEn || "",
      ]
        .join(" ")
        .toLowerCase()

      return haystack.includes(query)
    })
  }, [events, search])

  const options = useMemo(() => {
    if (!value || filteredEvents.some((event) => event.id === value)) {
      return filteredEvents
    }
    const selected = events.find((event) => event.id === value)
    return selected ? [selected, ...filteredEvents] : filteredEvents
  }, [events, filteredEvents, value])

  return (
    <div className={`space-y-2 ${className}`}>
      {label && (
        <label className="block text-sm font-medium text-gray-700">{label}</label>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              locale === "ru"
                ? "Поиск по мероприятию или компетенции..."
                : "Search by event or competency..."
            }
            className="h-10 w-full rounded-md border border-gray-300 bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
          />
        </div>
        <select
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={selectClassName}
        >
          <option value="">{placeholder}</option>
          {options.map((event) => {
            const eventName = getLocalizedEventName(event, locale)
            const competency = event.competency
              ? getLocalizedCompetency(
                  { name: event.name, nameEn: event.nameEn, competency: event.competency, competencyEn: event.competencyEn },
                  locale
                )
              : ""

            return (
              <option key={event.id} value={event.id}>
                {competency ? `${eventName} — ${competency}` : eventName}
              </option>
            )
          })}
        </select>
      </div>
    </div>
  )
}
