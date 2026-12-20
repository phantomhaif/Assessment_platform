import { formatInTimeZone, fromZonedTime } from "date-fns-tz"

export function localInput(value: Date | string, zone: string) {
  return formatInTimeZone(value, zone, "yyyy-MM-dd'T'HH:mm")
}

export function instant(value: string, zone: string) {
  const result = fromZonedTime(value, zone)
  if (!Number.isFinite(+result) || localInput(result, zone) !== value) {
    throw new RangeError("Invalid local time")
  }
  return result
}

export function scheduledStage(start: Date, end: Date, now = new Date()) {
  if (now < start) return "DRAFT"
  return now < end ? "REGISTRATION_OPEN" : "REGISTRATION_CLOSED"
}

export function acceptsFiles(module: { opensAt: Date | null; dueAt: Date | null }, now = new Date()) {
  return (!module.opensAt || module.opensAt <= now) && (!module.dueAt || now < module.dueAt)
}
