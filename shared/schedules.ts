// Schedules: repeat a search, or re-check your leads, on a timetable (ideas from n8n's Nod).

import type { NewSearchInput } from './jobs'

export type ScheduleFreq = 'daily' | 'weekly' | 'monthly'
export type ScheduleKind = 'search' | 'recheck'

/** Which leads a re-check looks at again. */
export interface RecheckTarget {
  /** 'open' = every lead not Won / Lost / Not interested; 'search' = the leads from one search. */
  scope: 'open' | 'search'
  searchId: number | null
  instagram: boolean
  ai: boolean
  /** Longest-unchecked first, at most this many per run (re-checks are slow and polite). */
  maxLeads: number
}

export interface ScheduleInput {
  kind: ScheduleKind
  name: string
  freq: ScheduleFreq
  /** 0 = Sunday … 6 = Saturday (weekly). */
  weekday: number
  /** 1–28 (monthly). */
  monthday: number
  /** HH:MM, local time. */
  time: string
  enabled: boolean
  search?: NewSearchInput
  /** Create a "repeat a search" schedule from an earlier search (its settings are copied). */
  fromSearchId?: number
  recheck?: RecheckTarget
}

export interface ScheduleRun {
  searchId: number
  at: string
  status: string
  /** Search: businesses that weren't in your list before. Re-check: leads looked at. */
  newCount: number
  hotNew: number
  checked: number
  changes: number
}

export interface ScheduleView extends ScheduleInput {
  id: number
  /** "Every Monday at 09:00" */
  when: string
  nextRunAt: string | null
  lastRunAt: string | null
  /** A run that is queued, running or paused right now. */
  activeSearchId: number | null
  runs: ScheduleRun[]
}

export interface LeadChange {
  id: number
  businessId: number
  name: string
  at: string
  kind: string
  text: string
  /** A new reason to call (website went down, Instagram went quiet…). */
  goodForUs: boolean
  seen: boolean
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function describeWhen(s: Pick<ScheduleInput, 'freq' | 'weekday' | 'monthday' | 'time'>): string {
  const at = `at ${s.time}`
  if (s.freq === 'daily') return `Every day ${at}`
  if (s.freq === 'weekly') return `Every ${WEEKDAYS[s.weekday] ?? 'Monday'} ${at}`
  const n = s.monthday
  const suffix = n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'
  return `Every month on the ${n}${suffix} ${at}`
}

/** The next time a schedule is due, strictly after `from` (local time). */
export function nextRun(s: Pick<ScheduleInput, 'freq' | 'weekday' | 'monthday' | 'time'>, from: Date): Date {
  const [h, m] = (s.time || '09:00').split(':').map((x) => Number(x) || 0)
  const d = new Date(from)
  d.setSeconds(0, 0)
  d.setHours(h, m)
  if (s.freq === 'daily') {
    if (d <= from) d.setDate(d.getDate() + 1)
    return d
  }
  if (s.freq === 'weekly') {
    const target = Math.min(6, Math.max(0, s.weekday))
    let add = (target - d.getDay() + 7) % 7
    if (add === 0 && d <= from) add = 7
    d.setDate(d.getDate() + add)
    return d
  }
  const day = Math.min(28, Math.max(1, s.monthday))
  d.setDate(day)
  if (d <= from) {
    d.setDate(1)
    d.setMonth(d.getMonth() + 1)
    d.setDate(day)
  }
  return d
}
