"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { FileSpreadsheet, Upload, Eye, Search } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import { getLocalizedCompetency, getLocalizedEventName } from "@/lib/events"

export default function AdminSchemasPage() {
  const { t, locale } = useI18n()
  const [events, setEvents] = useState<any[]>([])
  const [search, setSearch] = useState("")
  const [isLoading, setIsLoading] = useState(true)

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return events
    return events.filter((event) =>
      [event.name, event.nameEn || "", event.competency || "", event.competencyEn || ""]
        .join(" ")
        .toLowerCase()
        .includes(query)
    )
  }, [events, search])

  useEffect(() => {
    fetchEvents()
  }, [])

  const fetchEvents = async () => {
    try {
      const response = await fetch("/api/events")
      if (response.ok) {
        const data = await response.json()
        setEvents(data)
      }
    } catch (error) {
      console.error("Error fetching events:", error)
    } finally {
      setIsLoading(false)
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.schemasAdmin.title}</h1>
        <p className="text-gray-500 mt-1">{t.schemasAdmin.subtitle}</p>
      </div>

      {events.length > 0 && (
        <div className="relative max-w-md">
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
      )}

      {filteredEvents.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <FileSpreadsheet className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <p className="text-gray-500">{t.schemasAdmin.noEvents}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredEvents.map((event) => (
            <Card key={event.id}>
              <CardHeader>
                <CardTitle className="text-lg">{getLocalizedEventName(event, locale)}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-gray-500 mb-4">{getLocalizedCompetency(event, locale)}</p>

                {event.assessmentSchema ? (
                  <div className="space-y-2">
                    <p className="text-green-600 text-sm font-medium">
                      {t.schemasAdmin.schemaLoaded}
                    </p>
                    <Link href={`/admin/events/${event.id}/schema`}>
                      <Button variant="outline" className="w-full">
                        <Eye className="h-4 w-4 mr-2" />
                        {t.schemasAdmin.viewSchema}
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <Link href={`/admin/events/${event.id}/schema`}>
                    <Button className="w-full">
                      <Upload className="h-4 w-4 mr-2" />
                      {t.schemasAdmin.uploadSchema}
                    </Button>
                  </Link>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
