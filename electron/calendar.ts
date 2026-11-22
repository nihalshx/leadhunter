// Calendar link (idea from Yogurt): read the owner's own calendar through its private iCal address
// (Google Calendar → Settings → "Secret address in iCal format"; Outlook and Apple iCloud have the same).
// Read-only and free: NextLead downloads the .ics file every 10 minutes, shows today's meetings on
// Home and links each meeting to a lead when the phone number, email or business name matches.

import { net } from 'electron'
import ICAL from 'ical.js'
import { getDb } from './db'
import { getSecret, setSecret } from './settings'
import { log } from './logger'
import type { CalendarMeeting, CalendarStatus } from '@shared/calendar'

const CACHE_MS = 10 * 60_000
let cache: { at: number; text: string } | null = null
let lastSync: string | null = null
let lastError: string | null = null

function sourceOf(url: string): string {
  const host = (() => {
    try {
      return new URL(url.replace(/^webcal:/i, 'https:')).hostname
    } catch {
      return ''
    }
  })()
  if (host.endsWith('google.com')) return 'Google Calendar'
  if (/outlook|office|live\.com/.test(host)) return 'Outlook'
  if (host.endsWith('icloud.com')) return 'Apple iCloud'
  return host || 'Calendar'
}

async function download(url: string): Promise<string> {
  const res = await net.fetch(url.replace(/^webcal:/i, 'https:'), {
    headers: { accept: 'text/calendar, */*' },
    signal: AbortSignal.timeout(20_000)
  })
  if (res.status === 404 || res.status === 401 || res.status === 403) {
    throw new Error('The calendar address was not accepted. Copy the secret iCal address again from your calendar settings.')
  }
  if (!res.ok) throw new Error(`The calendar did not answer (error ${res.status}). Try again later.`)
  const text = await res.text()
  if (text.length > 15_000_000) throw new Error('This calendar is too big to read.')
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That address is not an iCal calendar. Use the address that ends in .ics.')
  return text
}

async function calendarText(force = false): Promise<string | null> {
  const url = await getSecret('calendarUrl')
  if (!url) return null
  if (!force && cache && Date.now() - cache.at < CACHE_MS) return cache.text
  try {
    const text = await download(url)
    cache = { at: Date.now(), text }
    lastSync = new Date().toISOString()
    lastError = null
    return text
  } catch (err) {
    lastError = (err as Error).message || 'Could not read the calendar.'
    log.warn(`Calendar: ${lastError}`)
    return cache?.text ?? null
  }
}

// ---------- Matching meetings to leads ----------

interface LeadIndex {
  phones: Map<string, { id: number; name: string }>
  emails: Map<string, { id: number; name: string }>
  names: { id: number; name: string; lc: string }[]
}

function leadIndex(): LeadIndex {
  const db = getDb()
  const phones = new Map<string, { id: number; name: string }>()
  for (const r of db.prepare('SELECT p.e164, b.id, b.name FROM phones p JOIN businesses b ON b.id = p.business_id').all() as { e164: string; id: number; name: string }[]) {
    const d = r.e164.replace(/\D/g, '')
    if (d.length >= 8) phones.set(d.slice(-10), { id: r.id, name: r.name })
  }
  const emails = new Map<string, { id: number; name: string }>()
  for (const r of db.prepare('SELECT e.email, b.id, b.name FROM emails e JOIN businesses b ON b.id = e.business_id').all() as { email: string; id: number; name: string }[]) {
    emails.set(r.email.toLowerCase(), { id: r.id, name: r.name })
  }
  const names = (db.prepare('SELECT id, name FROM businesses').all() as { id: number; name: string }[])
    .map((r) => ({ ...r, lc: r.name.toLowerCase().trim() }))
    .filter((r) => r.lc.length >= 5)
    .sort((a, b) => b.lc.length - a.lc.length)
  return { phones, emails, names }
}

function matchLead(text: string, idx: LeadIndex): CalendarMeeting['lead'] {
  for (const m of text.matchAll(/\+?\d[\d\s().-]{7,}\d/g)) {
    const d = m[0].replace(/\D/g, '')
    const hit = d.length >= 8 ? idx.phones.get(d.slice(-10)) : undefined
    if (hit) return { ...hit, matchedBy: 'phone' }
  }
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) {
    const hit = idx.emails.get(m[0].toLowerCase())
    if (hit) return { ...hit, matchedBy: 'email' }
  }
  const lc = text.toLowerCase()
  const hit = idx.names.find((n) => lc.includes(n.lc))
  return hit ? { id: hit.id, name: hit.name, matchedBy: 'name' } : null
}

const JOIN = /https:\/\/(?:meet\.google\.com|[\w.-]*zoom\.us|teams\.microsoft\.com|teams\.live\.com)\/[^\s<>"')]+/i

// ---------- Reading events ----------

function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Meetings from the start of today for `days` days, sorted by start time. */
export function meetingsFromText(text: string, days = 1, now = new Date()): CalendarMeeting[] {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + Math.max(1, days))
  const root = new ICAL.Component(ICAL.parse(text))
  for (const tz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(tz)
    } catch {
      /* ignore broken time zones */
    }
  }

  const masters = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const ve of root.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(ve)
    if (ve.getFirstPropertyValue('status') === 'CANCELLED' && !ev.isRecurrenceException()) continue
    if (ev.isRecurrenceException()) exceptions.push(ev)
    else masters.set(ev.uid, ev)
  }
  for (const ex of exceptions) masters.get(ex.uid)?.relateException(ex)

  const idx = leadIndex()
  const out: CalendarMeeting[] = []
  const add = (ev: ICAL.Event, start: ICAL.Time, end: ICAL.Time | null) => {
    const s = start.toJSDate()
    const e = end ? end.toJSDate() : null
    const allDay = start.isDate
    // All-day events: compare by date; timed events: overlap with the window.
    if (allDay ? !(localYmd(s) >= localYmd(from) && localYmd(s) < localYmd(to)) : !(s < to && (e ?? s) >= from)) return
    if (ev.component.getFirstPropertyValue('status') === 'CANCELLED') return
    const attendees = ev.attendees.map((a) => `${a.getParameter('cn') ?? ''} ${String(a.getFirstValue() ?? '').replace(/^mailto:/i, '')}`).join(' ')
    const description = ev.description ?? ''
    const location = ev.location ?? ''
    const blob = [ev.summary, description, location, attendees].join('\n')
    out.push({
      title: (ev.summary ?? '(no title)').slice(0, 200),
      start: allDay ? localYmd(s) : s.toISOString(),
      end: e && !allDay ? e.toISOString() : null,
      allDay,
      location: location.slice(0, 200),
      joinUrl: blob.match(JOIN)?.[0] ?? null,
      lead: matchLead(blob, idx)
    })
  }

  for (const ev of masters.values()) {
    if (!ev.isRecurring()) {
      add(ev, ev.startDate, ev.endDate)
      continue
    }
    const it = ev.iterator()
    for (let i = 0, next = it.next(); next && i < 5000; i++, next = it.next()) {
      if (next.toJSDate() >= to) break
      const occ = ev.getOccurrenceDetails(next)
      if (occ.endDate.toJSDate() < from && !occ.startDate.isDate) continue
      add(occ.item, occ.startDate, occ.endDate)
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start))
}

/** Calendar meetings in a date range (D2 Calendar page). */
export async function meetingsInRange(from: Date, days: number): Promise<CalendarMeeting[]> {
  const text = await calendarText()
  if (!text) return []
  try {
    return meetingsFromText(text, days, from)
  } catch {
    return []
  }
}

export async function todaysMeetings(days = 1): Promise<CalendarMeeting[]> {
  const text = await calendarText()
  if (!text) return []
  try {
    return meetingsFromText(text, days)
  } catch (err) {
    lastError = 'This calendar file could not be read.'
    log.warn('Calendar parse failed', err)
    return []
  }
}

export async function calendarStatus(): Promise<CalendarStatus> {
  const url = await getSecret('calendarUrl')
  return { connected: !!url, source: url ? sourceOf(url) : null, lastSync, error: url ? lastError : null }
}

/** Save the address after checking it really is a calendar. */
export async function connectCalendar(url: string): Promise<CalendarStatus> {
  const u = url.trim()
  if (!/^(https|webcal):\/\//i.test(u) && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/i.test(u)) throw new Error('Paste the full calendar address (it starts with https:// or webcal://).')
  const text = await download(u)
  meetingsFromText(text) // throws if the file can't be read
  await setSecret('calendarUrl', u)
  cache = { at: Date.now(), text }
  lastSync = new Date().toISOString()
  lastError = null
  return calendarStatus()
}

export async function disconnectCalendar(): Promise<CalendarStatus> {
  await setSecret('calendarUrl', null)
  cache = null
  lastSync = null
  lastError = null
  return calendarStatus()
}
