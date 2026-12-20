"use client"

import { useRef, useState, useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Users, Plus, UserPlus } from "lucide-react"
import { TeamTools, MemberPicker } from "@/components/team-tools"
import { useI18n } from "@/lib/i18n/context"
import { getLocalizedEventName } from "@/lib/events"
import { EventSelector } from "@/components/ui/event-selector"

interface Team {
  id: string
  name: string
  number: number | null
  members: {
    id: string
    role: string
    user: {
      id: string
      firstName: string
      lastName: string
      organization: string | null
      photo: string | null
    }
  }[]
  event: {
    id: string
    name: string
    nameEn?: string | null
  }
}

export default function AdminTeamsPage() {
  const [events, setEvents] = useState<any[]>([])
  const [selectedEventId, setSelectedEventId] = useState("")
  const activeEvent = useRef("")
  const [teams, setTeams] = useState<Team[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [memberIds, setMemberIds] = useState<string[]>([])
  const [newTeamName, setNewTeamName] = useState("")
  const { t, locale } = useI18n()

  useEffect(() => {
    fetchEvents()
  }, [])

  useEffect(() => {
    if (selectedEventId) {
      fetchTeams()
    }
  }, [selectedEventId])

  const fetchEvents = async () => {
    try {
      const response = await fetch("/api/events")
      if (response.ok) {
        const data = await response.json()
        setEvents(data)
      }
    } catch (error) {
      console.error("Error fetching events:", error)
    }
  }

  const fetchTeams = async () => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/events/${selectedEventId}/teams`)
      if (response.ok) {
        const data = await response.json()
        if (activeEvent.current !== selectedEventId) return
        setTeams(data)
      }
    } catch (error) {
      console.error("Error fetching teams:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const createTeam = async () => {
    if (!newTeamName.trim() || !selectedEventId) return

    try {
      const response = await fetch(`/api/events/${selectedEventId}/teams`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newTeamName,
          memberIds,
        }),
      })

      if (response.ok) {
        setNewTeamName("")
        setMemberIds([])
        setShowCreateForm(false)
        fetchTeams()
      } else alert((await response.json()).error)
    } catch (error) {
      console.error("Error creating team:", error)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t.teams.title}</h1>
          <p className="text-gray-500 mt-1">{t.teams.subtitle}</p>
        </div>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-end">
            <div className="flex-1">
              <EventSelector
                events={events}
                value={selectedEventId}
                onChange={(id) => {
                  activeEvent.current = id
                  setSelectedEventId(id)
                  setTeams([])
                  setShowCreateForm(false)
                  setMemberIds([])
                }}
                locale={locale}
                label={t.nav.events}
                placeholder={t.applications.selectEvent}
              />
            </div>
            {selectedEventId && (
              <Button onClick={() => setShowCreateForm(true)} className="w-full md:w-auto">
                <Plus className="h-4 w-4 mr-2" />
                {t.teams.createTeam}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {teams.length > 0 && <TeamTools eventId={selectedEventId} refresh={fetchTeams} />}
      {showCreateForm && (
        <Card>
          <CardHeader>
            <CardTitle>{t.teams.newTeam}</CardTitle>
          </CardHeader>
          <CardContent>
            <MemberPicker
              key={selectedEventId}
              eventId={selectedEventId}
              teams={teams}
              ids={memberIds}
              change={setMemberIds}
            />
            <div className="flex flex-col gap-3 sm:flex-row">
              <Input
                placeholder={t.teams.teamNamePlaceholder}
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                className="flex-1"
              />
              <Button onClick={createTeam} className="w-full sm:w-auto">
                {t.common.create}
              </Button>
              <Button variant="outline" onClick={() => setShowCreateForm(false)} className="w-full sm:w-auto">
                {t.common.cancel}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!selectedEventId ? (
        <Card>
          <CardContent className="p-12 text-center text-gray-500">{t.teams.selectEventToView}</CardContent>
        </Card>
      ) : isLoading ? (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600"></div>
        </div>
      ) : teams.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <Users className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">{t.teams.noTeams}</h3>
            <p className="text-gray-500">{t.teams.createFirstTeam}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((team) => (
            <Card key={team.id}>
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  {team.number && (
                    <span className="bg-red-100 text-red-700 px-2 py-0.5 rounded text-sm">#{team.number}</span>
                  )}
                  {team.name}
                </CardTitle>
                <TeamTools team={team} eventId={selectedEventId} refresh={fetchTeams} />
              </CardHeader>
              <CardContent>
                {team.members.length === 0 ? (
                  <p className="text-gray-500 text-sm">{t.teams.noMembers}</p>
                ) : (
                  <ul className="space-y-2">
                    {[...team.members]
                      .sort((a, b) => (a.role === "EXPERT" ? -1 : b.role === "EXPERT" ? 1 : 0))
                      .map((member) => {
                        const isExpert = member.role === "EXPERT"
                        return (
                          <li
                            key={member.id}
                            className={`flex items-center gap-2 text-sm rounded-md p-1.5 ${
                              isExpert ? "border border-amber-500/30 bg-amber-500/10" : ""
                            }`}
                          >
                            {member.user.photo ? (
                              <a
                                href={member.user.photo}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="shrink-0"
                              >
                                <img src={member.user.photo} alt="" className="h-[42px] w-8 rounded-md object-cover" />
                              </a>
                            ) : (
                              <div className="h-[42px] w-8 shrink-0 rounded-md bg-gray-100 flex items-center justify-center text-[10px] text-gray-500">
                                {locale === "ru" ? "Нет" : "No"}
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                <Link
                                  href={`/admin/users/${member.user.id}/profile`}
                                  className={
                                    isExpert ? "text-amber-300 hover:underline" : "text-[#C41E3A] hover:underline"
                                  }
                                >
                                  {member.user.lastName} {member.user.firstName}
                                </Link>
                                {isExpert && (
                                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                                    {locale === "ru" ? "Эксперт" : "Expert"}
                                  </span>
                                )}
                              </div>
                              {member.user.organization && (
                                <p className="text-gray-500 text-xs">{member.user.organization}</p>
                              )}
                            </div>
                          </li>
                        )
                      })}
                  </ul>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full mt-4"
                  onClick={() => location.assign(`/${locale}/admin/events/${selectedEventId}/teams#${team.id}`)}
                >
                  <UserPlus className="h-4 w-4 mr-2" />
                  {t.teams.addMember}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
