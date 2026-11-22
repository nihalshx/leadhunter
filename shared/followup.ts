// Follow-up dates (and times) from everyday words in a call note: "call back next Thursday 4 pm",
// "try again in 3 days", "after 2/12" (day/month, as in India), "after Diwali evening".
// Uses chrono-node (MIT). Works offline, no AI. The UI always shows what was understood before saving.

import * as chrono from 'chrono-node'

export interface NoteDate {
  /** YYYY-MM-DD in the owner's local time. */
  date: string
  /** HH:MM (24 h) when a time was said, else undefined. */
  time?: string
  /** The words it came from, e.g. "next Thursday". */
  text: string
}

export interface Festival {
  /** Words that name it, e.g. ["diwali", "deepavali"]. */
  names: string[]
  /** Dates (YYYY-MM-DD), one per year; the owner keeps them up to date in Settings. */
  dates: string[]
}

export interface FollowUpOptions {
  /** Times for "morning", "afternoon", "evening", "night" (HH:MM). */
  dayparts?: Partial<Record<'morning' | 'afternoon' | 'evening' | 'night', string>>
  festivals?: Festival[]
}

export const DEFAULT_DAYPARTS = { morning: '10:00', afternoon: '15:00', evening: '18:00', night: '20:00' }

/**
 * Starter festival dates for India (check them each year in Settings → Reminders & startup). "after X" = the day after.
 * Dates for moon-calendar festivals move every year, so they are only a starting point.
 */
export const INDIA_FESTIVALS: Festival[] = [
  { names: ['diwali', 'deepavali'], dates: ['2026-11-08', '2027-10-29'] },
  { names: ['onam'], dates: ['2026-08-26', '2027-09-12'] },
  { names: ['pongal', 'sankranti', 'makar sankranti'], dates: ['2027-01-14', '2028-01-15'] },
  { names: ['eid', 'ramzan', 'ramadan', 'eid ul fitr', 'eid al fitr'], dates: ['2027-03-10', '2028-02-27'] },
  { names: ['bakrid', 'eid al adha'], dates: ['2026-05-27', '2027-05-17'] },
  { names: ['vishu'], dates: ['2027-04-14', '2028-04-14'] },
  { names: ['christmas', 'xmas'], dates: ['2026-12-25', '2027-12-25'] },
  { names: ['new year', 'new years', "new year's"], dates: ['2027-01-01', '2028-01-01'] },
  { names: ['holi'], dates: ['2027-03-22', '2028-03-11'] }
]

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const pad = (n: number) => String(n).padStart(2, '0')

const PAST = /\b(called|rang|spoke|talked|met|visited|was|were|did|had|went|since)\b[^.!?]*$/i
const DAYPART = /\b(morning|afternoon|evening|night|tonight)\b/i

function daypartTime(note: string, opts: FollowUpOptions): string | undefined {
  const m = note.match(DAYPART)
  if (!m) return undefined
  const k = m[1].toLowerCase() === 'tonight' ? 'night' : (m[1].toLowerCase() as keyof typeof DEFAULT_DAYPARTS)
  return opts.dayparts?.[k] ?? DEFAULT_DAYPARTS[k]
}

/** "after Diwali" / "after the new year" → the day after the next such date. */
function festivalDate(note: string, now: Date, festivals: Festival[]): NoteDate | null {
  const t = note.toLowerCase()
  const today = ymd(now)
  for (const f of festivals) {
    for (const name of [...f.names].sort((a, b) => b.length - a.length)) {
      const re = new RegExp(`\\b(after|post|once)\\s+(the\\s+)?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
      const m = t.match(re)
      if (!m) continue
      const next = [...f.dates].sort().find((d) => d >= today)
      if (!next) continue
      const d = new Date(`${next}T12:00:00`)
      d.setDate(d.getDate() + 1)
      return { date: ymd(d), text: m[0] }
    }
  }
  return null
}

/** The first future date mentioned in a note (today counts), with a time when one was said; or null. */
export function followUpFromNote(note: string, now = new Date(), opts: FollowUpOptions = {}): NoteDate | null {
  if (!note.trim()) return null
  const today = ymd(now)
  const limit = new Date(now)
  limit.setFullYear(limit.getFullYear() + 1)
  const fest = festivalDate(note, now, opts.festivals ?? INDIA_FESTIVALS)
  if (fest) {
    const time = daypartTime(note, opts) ?? clockTime(note, now)
    return time ? { ...fest, time } : fest
  }
  // en.GB reads 2/12 as 2 December (day first), like Indian dates.
  for (const r of chrono.en.GB.parse(note, now, { forwardDate: true })) {
    // "called on Monday", "spoke last week": about the past, not a follow-up.
    if (PAST.test(note.slice(Math.max(0, r.index - 24), r.index)) || /\blast\b|\bago\b/i.test(r.text)) continue
    const d = r.start.date()
    const date = ymd(d)
    if (date < today || d > limit) continue
    const time = r.start.isCertain('hour') ? `${pad(r.start.get('hour') ?? 0)}:${pad(r.start.get('minute') ?? 0)}` : daypartTime(note, opts)
    // A time alone ("at 4 pm") that has already passed today means tomorrow (chrono handles), keep as is.
    return time ? { date, time, text: r.text } : { date, text: r.text }
  }
  return null
}

function clockTime(note: string, now: Date): string | undefined {
  const r = chrono.en.GB.parse(note, now, { forwardDate: true }).find((x) => x.start.isCertain('hour'))
  return r ? `${pad(r.start.get('hour') ?? 0)}:${pad(r.start.get('minute') ?? 0)}` : undefined
}

/** "Thu 15 Jan 2027, 4:00 pm" for the confirm line. */
export function describeFollowUp(date: string, time?: string | null): string {
  const d = new Date(`${date}T${time ?? '12:00'}:00`)
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  if (!time) return day
  return `${day}, ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`
}
