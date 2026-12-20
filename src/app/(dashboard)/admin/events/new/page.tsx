"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"
import { competencyKey } from "@/lib/events"
import { instant, localInput } from "@/lib/event-time"
import { useI18n } from "@/lib/i18n/context"

type CopyDocument = { id: string; name: string; type: string; language: string }
type CopyProtocol = { id: string; title: string; titleEn?: string | null }

export default function NewEventPage() {
  const router = useRouter()
  const { t, locale } = useI18n()
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState("")

  const [formData, setFormData] = useState({
    name: "",
    nameEn: "",
    description: "",
    descriptionEn: "",
    competency: "",
    competencyEn: "",
    eventFormat: "OFFLINE" as "ONLINE" | "OFFLINE",
    location: "",
    timeZone: "Europe/Moscow",
    autoRegistration: true,
    registrationStart: "",
    registrationEnd: "",
    eventStart: "",
    eventEnd: "",
    maxTeamSize: 4,
    minTeamSize: 1,
  })

  type Preset = typeof formData & { id: string }
  const [presets, setPresets] = useState<Preset[]>([])
  const [copyFrom, setCopyFrom] = useState("")
  const [copyAssessmentSchema, setCopyAssessmentSchema] = useState(true)
  const [copyPassportBackgrounds, setCopyPassportBackgrounds] = useState(true)
  const [copyProtocols, setCopyProtocols] = useState<CopyProtocol[]>([])
  const [copyDocuments, setCopyDocuments] = useState<CopyDocument[]>([])
  const [protocolIds, setProtocolIds] = useState<string[]>([])
  const [documentIds, setDocumentIds] = useState<string[]>([])
  const [copyLoading, setCopyLoading] = useState(false)
  useEffect(() => {
    const source = new URLSearchParams(location.search).get("copyFrom")
    fetch("/api/events")
      .then((r) => r.json())
      .then((rows: Preset[]) => {
        setPresets(
          rows.filter(
            (item, index) =>
              rows.findIndex((x) => competencyKey(x.competency) === competencyKey(item.competency)) === index,
          ),
        )
        const item = rows.find((x) => x.id === source)
        if (item) {
          setCopyFrom(item.id)
          setFormData((prev) => ({ ...prev, ...fields(item), autoRegistration: false,
            timeZone:item.timeZone, minTeamSize:item.minTeamSize,maxTeamSize:item.maxTeamSize,
            eventFormat:item.eventFormat,location:item.location || "" }))
        }
      })
      .catch(() => setError(t.eventForm.createError))
  }, [t.eventForm.createError])

  useEffect(() => {
    setProtocolIds([])
    setDocumentIds([])
    setCopyProtocols([])
    setCopyDocuments([])
    if (!copyFrom) return
    let active = true
    setCopyLoading(true)
    Promise.all([
      fetch(`/api/admin/events/${copyFrom}/copy-options`).then(async (r) => { if (!r.ok) throw Error(); return r.json() }),
    ]).then(([data]) => {
      if (!active) return
      setCopyProtocols(data.protocols)
      setCopyDocuments(data.documents)
      setProtocolIds(data.protocols.map((item: CopyProtocol) => item.id))
      setDocumentIds([])
      setCopyAssessmentSchema(Boolean(data.hasAssessmentSchema))
      setCopyPassportBackgrounds(Boolean(data.hasPassportBackgrounds))
    }).catch(() => { if (active) setError(locale === "ru" ? "Не удалось загрузить состав мероприятия" : "Could not load event contents") })
      .finally(() => { if (active) setCopyLoading(false) })
    return () => { active = false }
  }, [copyFrom, locale])

  function fields(item?: Preset) {
    return {
      competency: item?.competency || "",
      competencyEn: item?.competencyEn || "",
      description: item?.description || "",
      descriptionEn: item?.descriptionEn || "",
    }
  }

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: type === "number" ? parseInt(value) || 0 : value,
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setIsLoading(true)

    try {
      const response = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formData,
          copyFrom,
          copyOptions: { copyAssessmentSchema, copyPassportBackgrounds, protocolIds, documentIds },
          registrationStart: instant(formData.registrationStart, formData.timeZone),
          registrationEnd: instant(formData.registrationEnd, formData.timeZone),
          eventStart: instant(formData.eventStart, formData.timeZone),
          eventEnd: instant(formData.eventEnd, formData.timeZone),
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || t.eventForm.createError)
      }

      const event = await response.json()
      router.push(`/admin/events/${event.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : t.eventForm.createError)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
        <Link href="/admin/events">
          <Button variant="ghost" size="icon">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t.eventForm.createTitle}</h1>
          <p className="text-gray-500 mt-1">{t.eventForm.createSubtitle}</p>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md text-sm">{error}</div>
      )}

      <form onSubmit={handleSubmit}>
        <Card>
          <CardHeader>
            <CardTitle>{t.eventForm.mainInfo}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label={`${t.events.eventName} *`}
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder={t.eventForm.eventNamePlaceholder}
              required
            />

            <Input
              label={locale === "ru" ? "Название мероприятия (EN)" : "Event name (EN)"}
              name="nameEn"
              value={formData.nameEn}
              onChange={handleChange}
              placeholder="Event name in English"
            />

            {copyFrom && (
              <p>
                {locale === "ru"
                  ? "Копия со схемой, протоколами и фонами паспортов. Укажите новые названия и даты."
                  : "Copy with assessment schema, protocols and passport backgrounds. Enter new names and dates."}
              </p>
            )}
            <label className="block">
              {t.events.competency}
              <select
                className="block w-full rounded border p-2"
                value={presets.find((x) => x.competency === formData.competency)?.id || ""}
                onChange={(e) => { setCopyFrom(e.target.value); setFormData({ ...formData, ...fields(presets.find((x) => x.id === e.target.value)) }) }}
              >
                <option value="">{locale === "ru" ? "Не копировать мероприятие" : "Do not copy an event"}</option>
                {presets.map((x) => (
                  <option key={x.id} value={x.id}>
                    {(locale === "en" && x.competencyEn) || x.competency}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">{locale === "ru" ? "Скопировать настройки из мероприятия" : "Copy settings from event"}
              <select className="mt-1 block w-full rounded-md border border-gray-300 bg-white p-2" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
                <option value="">{locale === "ru" ? "Не копировать" : "Do not copy"}</option>
                {presets.length > 0 && <optgroup label={locale === "ru" ? "Мероприятия" : "Events"}>{presets.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.competency}</option>)}</optgroup>}
              </select>
            </label>
            {copyFrom && <fieldset className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
              <legend className="px-1 font-semibold">{locale === "ru" ? "Что скопировать" : "Choose what to copy"}</legend>
              {copyLoading ? <p>{locale === "ru" ? "Загружаем состав…" : "Loading contents…"} </p> : <>
                <label className="flex items-center gap-2"><input type="checkbox" checked={copyAssessmentSchema} onChange={(e) => setCopyAssessmentSchema(e.target.checked)} />{locale === "ru" ? "Схему оценки, модули и критерии" : "Assessment schema, modules and criteria"}</label>
                <label className="flex items-center gap-2"><input type="checkbox" checked={copyPassportBackgrounds} onChange={(e) => setCopyPassportBackgrounds(e.target.checked)} />{locale === "ru" ? "Фоны паспортов RU и EN" : "Passport backgrounds RU and EN"}</label>
                <div><p className="mb-1 font-medium">{locale === "ru" ? "Протоколы" : "Protocols"}</p>
                  {copyProtocols.length ? copyProtocols.map((item) => <label key={item.id} className="flex items-center gap-2 py-1"><input type="checkbox" checked={protocolIds.includes(item.id)} onChange={(e) => setProtocolIds((ids) => e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />{item.title}{item.titleEn ? ` · ${item.titleEn}` : ""}</label>) : <p className="text-gray-500">{locale === "ru" ? "Нет протоколов" : "No protocols"}</p>}
                </div>
                <div><p className="mb-1 font-medium">{locale === "ru" ? "Документы" : "Documents"}</p>
                  {copyDocuments.length ? copyDocuments.map((item) => <label key={item.id} className="flex items-center gap-2 py-1"><input type="checkbox" checked={documentIds.includes(item.id)} onChange={(e) => setDocumentIds((ids) => e.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />{item.name} · {item.type} · {item.language}</label>) : <p className="text-gray-500">{locale === "ru" ? "Нет документов" : "No documents"}</p>}
                </div>
              </>}
            </fieldset>}
            <Input
              label={`${t.events.competency} *`}
              name="competency"
              value={formData.competency}
              onChange={handleChange}
              placeholder={t.eventForm.competencyPlaceholder}
              required
            />

            <Input
              label={locale === "ru" ? "Навык (EN)" : "Skill (EN)"}
              name="competencyEn"
              value={formData.competencyEn}
              onChange={handleChange}
              placeholder="Skill in English"
            />

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">{t.common.description}</label>
              <textarea
                name="description"
                value={formData.description}
                onChange={handleChange}
                rows={4}
                className="flex w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                placeholder={t.eventForm.descriptionPlaceholder}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {locale === "ru" ? "Описание (EN)" : "Description (EN)"}
              </label>
              <textarea
                name="descriptionEn"
                value={formData.descriptionEn}
                onChange={handleChange}
                rows={4}
                className="flex w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent"
                placeholder="Event description in English"
              />
            </div>
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>{t.eventForm.formatAndLocation || "Формат и место проведения"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t.eventForm.eventFormat || "Формат мероприятия"} *
              </label>
              <select
                name="eventFormat"
                value={formData.eventFormat}
                onChange={handleChange}
                className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#C41E3A]"
                required
              >
                <option value="OFFLINE">{t.eventForm.offline || "Очное"}</option>
                <option value="ONLINE">{t.eventForm.online || "Онлайн"}</option>
              </select>
            </div>

            {formData.eventFormat === "OFFLINE" && (
              <Input
                label={t.eventForm.location || "Место проведения"}
                name="location"
                value={formData.location}
                onChange={handleChange}
                placeholder={t.eventForm.locationPlaceholder || "Санкт-Петербург, ул. Примерная, д. 1"}
              />
            )}
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>{t.eventForm.dates}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block">
                {locale === "ru" ? "Часовой пояс" : "Time zone"}
                <select
                  className="block w-full border rounded p-2"
                  name="timeZone"
                  value={formData.timeZone}
                  onChange={handleChange}
                >
                  {["UTC", ...Intl.supportedValuesOf("timeZone")].map((zone) => (
                    <option key={zone}>{zone}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={formData.autoRegistration}
                  onChange={(e) => setFormData({ ...formData, autoRegistration: e.target.checked })}
                />
                {locale === "ru"
                  ? "Открывать и закрывать регистрацию по расписанию"
                  : "Open and close registration automatically"}
              </label>
              <Input
                label={`${t.events.registrationStart} *`}
                name="registrationStart"
                type="datetime-local"
                value={formData.registrationStart}
                onChange={handleChange}
                required
              />
              <Input
                label={`${t.events.registrationEnd} *`}
                name="registrationEnd"
                type="datetime-local"
                value={formData.registrationEnd}
                onChange={handleChange}
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={`${t.events.eventStart} *`}
                name="eventStart"
                type="datetime-local"
                value={formData.eventStart}
                onChange={handleChange}
                required
              />
              <Input
                label={`${t.events.eventEnd} *`}
                name="eventEnd"
                type="datetime-local"
                value={formData.eventEnd}
                onChange={handleChange}
                required
              />
            </div>
          </CardContent>
        </Card>

        <Card className="mt-6">
          <CardHeader>
            <CardTitle>{t.eventForm.teamSettings}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={t.eventForm.minTeamSize}
                name="minTeamSize"
                type="number"
                min={1}
                value={formData.minTeamSize}
                onChange={handleChange}
              />
              <Input
                label={t.eventForm.maxTeamSize}
                name="maxTeamSize"
                type="number"
                min={1}
                value={formData.maxTeamSize}
                onChange={handleChange}
              />
            </div>
          </CardContent>
        </Card>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Link href="/admin/events">
            <Button type="button" variant="outline" className="w-full sm:w-auto">
              {t.common.cancel}
            </Button>
          </Link>
          <Button type="submit" isLoading={isLoading} className="w-full sm:w-auto">
            {t.events.createEvent}
          </Button>
        </div>
      </form>
    </div>
  )
}
