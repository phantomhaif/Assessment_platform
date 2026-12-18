"use client"

import { useState, useEffect, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card"
import { FileText, Upload, Download, Trash2, X, ArrowUp, ArrowDown } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import { getLocalizedEventName } from "@/lib/events"
import { EventSelector } from "@/components/ui/event-selector"

export default function AdminDocumentsPage() {
  const { t, locale } = useI18n()
  const [events, setEvents] = useState<any[]>([])
  const [selectedEventId, setSelectedEventId] = useState("")
  const [documents, setDocuments] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [showUploadForm, setShowUploadForm] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [isReordering, setIsReordering] = useState(false)
  const [uploadForm, setUploadForm] = useState({
    name: "",
    type: "OTHER",
    language: "RU",
    access: ["PARTICIPANTS"] as string[],
  })
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [autoFilledName, setAutoFilledName] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetchEvents()
  }, [])

  useEffect(() => {
    if (selectedEventId) {
      fetchDocuments()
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

  const fetchDocuments = async () => {
    setIsLoading(true)
    try {
      const response = await fetch(`/api/events/${selectedEventId}/documents`)
      if (response.ok) {
        const data = await response.json()
        setDocuments(data)
      }
    } catch (error) {
      console.error("Error fetching documents:", error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedFile || !uploadForm.name) return

    setIsUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", selectedFile)
      formData.append("name", uploadForm.name)
      formData.append("type", uploadForm.type)
      formData.append("language", uploadForm.language)
      formData.append("access", JSON.stringify(uploadForm.access))

      const response = await fetch(`/api/events/${selectedEventId}/documents`, {
        method: "POST",
        body: formData,
      })

      if (response.ok) {
        setShowUploadForm(false)
        setUploadForm({ name: "", type: "OTHER", language: "RU", access: ["PARTICIPANTS"] })
        setSelectedFile(null)
        setAutoFilledName("")
        fetchDocuments()
      }
    } catch (error) {
      console.error("Error uploading document:", error)
    } finally {
      setIsUploading(false)
    }
  }

  const handleDelete = async (documentId: string) => {
    if (!confirm(t.documentsAdmin.deleteConfirm)) return

    try {
      const response = await fetch(
        `/api/events/${selectedEventId}/documents?documentId=${documentId}`,
        { method: "DELETE" }
      )
      if (response.ok) {
        fetchDocuments()
      }
    } catch (error) {
      console.error("Error deleting document:", error)
    }
  }

  const handleMoveDocument = async (documentId: string, direction: "up" | "down") => {
    const currentIndex = documents.findIndex((doc) => doc.id === documentId)
    const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1

    if (currentIndex === -1 || targetIndex < 0 || targetIndex >= documents.length) {
      return
    }

    const reordered = [...documents]
    const [movedDocument] = reordered.splice(currentIndex, 1)
    reordered.splice(targetIndex, 0, movedDocument)

    setDocuments(reordered)
    setIsReordering(true)

    try {
      const response = await fetch(`/api/events/${selectedEventId}/documents`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedIds: reordered.map((doc) => doc.id) }),
      })

      if (!response.ok) {
        throw new Error("Reorder error")
      }
    } catch (error) {
      console.error("Error reordering documents:", error)
      fetchDocuments()
    } finally {
      setIsReordering(false)
    }
  }

  const documentTypes: Record<string, string> = {
    REGULATION: t.documents.types.regulation,
    SMP: t.documents.types.smp,
    INFRASTRUCTURE: t.documents.types.infrastructure,
    SCHEDULE: t.documents.types.schedule,
    OTHER: t.documents.types.other,
  }

  const accessTypes: Record<string, string> = {
    PUBLIC: t.documents.access.public,
    PARTICIPANTS: t.documents.access.participants,
    EXPERTS: t.documents.access.experts,
    ORGANIZERS: t.documents.access.organizers,
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t.documentsAdmin.title}</h1>
          <p className="text-gray-500 mt-1">{t.documentsAdmin.subtitle}</p>
        </div>
      </div>

      <Card>
        <CardContent className="p-4">
          <EventSelector
            events={events}
            value={selectedEventId}
            onChange={setSelectedEventId}
            locale={locale}
            label={t.nav.events}
            placeholder={t.documentsAdmin.selectEvent}
          />
        </CardContent>
      </Card>

      {!selectedEventId ? (
        <Card>
          <CardContent className="p-12 text-center text-gray-500">
            {t.documentsAdmin.selectEventToView}
          </CardContent>
        </Card>
      ) : (
        <>
          {showUploadForm && (
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <CardTitle>{t.documentsAdmin.uploadDocument}</CardTitle>
                <Button variant="ghost" size="icon" onClick={() => setShowUploadForm(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleUpload} className="space-y-4">
                  <Input
                    label={t.documentsAdmin.documentName}
                    value={uploadForm.name}
                    onChange={(e) => setUploadForm({ ...uploadForm, name: e.target.value })}
                    required
                  />
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        {t.documentsAdmin.documentType}
                      </label>
                      <select
                        value={uploadForm.type}
                        onChange={(e) => setUploadForm({ ...uploadForm, type: e.target.value })}
                        className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                      >
                        {Object.entries(documentTypes).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        {locale === "ru" ? "Язык документа" : "Document language"}
                      </label>
                      <select
                        value={uploadForm.language}
                        onChange={(e) => setUploadForm({ ...uploadForm, language: e.target.value })}
                        className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                      >
                        <option value="RU">{locale === "ru" ? "Русский" : "Russian"}</option>
                        <option value="EN">{locale === "ru" ? "Английский" : "English"}</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        {t.documentsAdmin.accessLevel}
                      </label>
                      <div className="space-y-2">
                        {Object.entries(accessTypes).map(([value, label]) => (
                          <div key={value} className="flex items-center">
                            <input
                              type="checkbox"
                              id={`access-${value}`}
                              checked={uploadForm.access.includes(value)}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setUploadForm({ ...uploadForm, access: [...uploadForm.access, value] })
                                } else {
                                  setUploadForm({ ...uploadForm, access: uploadForm.access.filter(a => a !== value) })
                                }
                              }}
                              className="h-4 w-4 text-red-600 rounded focus:ring-red-500"
                            />
                            <label htmlFor={`access-${value}`} className="ml-2 text-sm text-gray-700">
                              {label}
                            </label>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {t.documentsAdmin.file}
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      onChange={(e) => {
                        const file = e.target.files?.[0] || null
                        setSelectedFile(file)
                        if (file) {
                          const defaultName = file.name.replace(/\.[^/.]+$/, "") || file.name
                          setUploadForm((prev) => {
                            if (!prev.name.trim() || prev.name === autoFilledName) {
                              return { ...prev, name: defaultName }
                            }
                            return prev
                          })
                          setAutoFilledName(defaultName)
                        }
                      }}
                      className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-red-50 file:text-red-700 hover:file:bg-red-100"
                      required
                    />
                  </div>
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <Button type="button" variant="outline" onClick={() => setShowUploadForm(false)} className="w-full sm:w-auto">
                      {t.common.cancel}
                    </Button>
                    <Button type="submit" disabled={isUploading} className="w-full sm:w-auto">
                      {isUploading ? t.documentsAdmin.uploading : t.common.upload}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>{t.documentsAdmin.eventDocuments}</CardTitle>
              {!showUploadForm && (
                <Button onClick={() => setShowUploadForm(true)} className="w-full sm:w-auto">
                  <Upload className="h-4 w-4 mr-2" />
                  {t.documentsAdmin.uploadDocument}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600"></div>
                </div>
              ) : documents.length === 0 ? (
                <div className="text-center py-8">
                  <FileText className="h-12 w-12 text-gray-300 mx-auto mb-4" />
                  <p className="text-gray-500">{t.documentsAdmin.noDocuments}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc: any) => (
                    <div
                      key={doc.id}
                    className="flex flex-col gap-3 rounded-lg bg-gray-50 p-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                      <div className="flex items-start gap-3">
                        <FileText className="h-5 w-5 text-gray-400" />
                        <div>
                          <p className="font-medium">{doc.name}</p>
                          <p className="text-sm text-gray-500">
                            {documentTypes[doc.type]} • {Array.isArray(doc.access) ? doc.access.map((a: string) => accessTypes[a]).join(", ") : accessTypes[doc.access]} • {t.events.version} {doc.version}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 self-end sm:self-auto">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isReordering || documents[0]?.id === doc.id}
                          onClick={() => handleMoveDocument(doc.id, "up")}
                          aria-label={locale === "ru" ? "Переместить выше" : "Move up"}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isReordering || documents[documents.length - 1]?.id === doc.id}
                          onClick={() => handleMoveDocument(doc.id, "down")}
                          aria-label={locale === "ru" ? "Переместить ниже" : "Move down"}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <a href={doc.fileUrl} target="_blank" rel="noopener noreferrer">
                          <Button variant="ghost" size="sm">
                            <Download className="h-4 w-4" />
                          </Button>
                        </a>
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(doc.id)}>
                          <Trash2 className="h-4 w-4 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
