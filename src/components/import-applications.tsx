"use client"
import { useRef, useState } from "react"
import { Download, Upload } from "lucide-react"
import { useI18n } from "@/lib/i18n/context"
import { Button } from "@/components/ui/button"

export function ImportApplications({ eventId, refresh }: { eventId: string; refresh: () => void }) {
  const { locale } = useI18n()
  const ru = locale === "ru"
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)
  async function template() {
    const { Workbook } = await import("exceljs")
    const book = new Workbook()
    book.addWorksheet("Participants").addRow(["Email", "Фамилия", "Имя", "Организация"])
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]))
    a.download = "participants.xlsx"
    a.click()
    URL.revokeObjectURL(a.href)
  }
  async function upload(file: File) {
    setBusy(true)
    setMessage("")
    try {
      if (file.size > 5000000) throw Error("5 MB")
      const { Workbook } = await import("exceljs")
      const book = new Workbook()
      await book.xlsx.load(await file.arrayBuffer())
      const sheet = book.worksheets[0]
      const rows: object[] = []
      const headers = ["Email", "Фамилия", "Имя", "Организация"]
      if (
        !sheet ||
        headers.some(
          (h, i) =>
            sheet
              .getRow(1)
              .getCell(i + 1)
              .text.trim() !== h,
        )
      )
        throw Error(headers.join(", "))
      sheet.eachRow((row, i) => {
        if (i === 1) return
        const [email, lastName, firstName, organization] = headers.map((_, j) => row.getCell(j + 1).text.trim())
        rows.push({ email, lastName, firstName, organization })
      })
      if (!rows.length || rows.length > 500) throw Error("1–500")
      if (
        !confirm((ru ? "Создать заявки на рассмотрение? Строк: " : "Import pending applications? Rows: ") + rows.length)
      )
        return
      const res = await fetch(`/api/events/${eventId}/applications/import`, {
        method: "POST",
        body: JSON.stringify(rows),
      })
      const data = await res.json()
      if (!res.ok) throw Error(data.error)
      setMessage(
        ru
          ? `Заявок: ${data.added}. Новых профилей: ${data.created}. Пропущено: ${data.skipped}.`
          : `Applications: ${data.added}. New profiles: ${data.created}. Skipped: ${data.skipped}.`,
      )
      refresh()
    } catch (e) {
      setMessage((ru ? "Ошибка импорта: " : "Import failed: ") + String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <details className="my-3 text-sm">
      <summary className="cursor-pointer">Excel · {ru ? "Импорт участников" : "Import participants"}</summary>
      <p className="my-2">
        {ru
          ? "До 500 строк. Повторные email, несовпадения ФИО и существующие заявки пропускаются. Новые пользователи задают пароль через восстановление."
          : "Up to 500 rows. Duplicate emails, name conflicts and existing applications are skipped. New users set their password via password reset."}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={template}>
          <Download className="mr-2 h-4 w-4" />
          {ru ? "Скачать шаблон" : "Download template"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          isLoading={busy}
          onClick={() => fileInputRef.current?.click()}
        >
          {!busy && <Upload className="mr-2 h-4 w-4" />}
          {ru ? "Выберите файл" : "Choose file"}
        </Button>
        <input
          ref={fileInputRef}
          className="hidden"
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void upload(file)
            e.target.value = ""
          }}
        />
      </div>
      {message && (
        <p role="status" className="mt-2 text-sm text-[#b8c5d5]">
          {message}
        </p>
      )}
    </details>
  )
}
