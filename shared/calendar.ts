// Calendar link: today's meetings from the owner's own calendar (private iCal address),
// matched to leads by phone number, email or business name.

export interface CalendarMeeting {
  title: string
  /** ISO date-time, or YYYY-MM-DD for all-day events. */
  start: string
  end: string | null
  allDay: boolean
  location: string
  /** Video-call link found in the event (Meet / Zoom / Teams), if any. */
  joinUrl: string | null
  lead: { id: number; name: string; matchedBy: 'phone' | 'email' | 'name' } | null
}

export interface CalendarStatus {
  connected: boolean
  /** Which calendar the address belongs to, e.g. "Google Calendar". */
  source: string | null
  lastSync: string | null
  error: string | null
}

/** "Add to Google Calendar" link for a follow-up call or meeting (all-day on that date). */
export function googleCalendarLink(o: { title: string; date: string; details?: string; location?: string }): string {
  const d = o.date.replace(/-/g, '')
  const next = new Date(`${o.date}T12:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  const n = next.toISOString().slice(0, 10).replace(/-/g, '')
  const p = new URLSearchParams({ action: 'TEMPLATE', text: o.title, dates: `${d}/${n}`, details: o.details ?? '' })
  if (o.location) p.set('location', o.location)
  return `https://calendar.google.com/calendar/render?${p.toString()}`
}
