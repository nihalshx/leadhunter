// Activity per day for the GitHub-style chart and the streak counter: every logged call and every
// recorded meeting counts as one. Local dates, so a call at 11 pm counts for that day.

import { getDb } from './db'
import { todayLocal } from './db/crm'
import type { ActivityData, ActivityDay } from '@shared/activity'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function getActivity(weeks = 53): ActivityData {
  const db = getDb()
  const today = todayLocal()
  const end = new Date(`${today}T12:00:00`)
  // Start on a Monday so the grid's columns are whole weeks.
  const start = new Date(end)
  start.setDate(start.getDate() - (weeks - 1) * 7 - ((end.getDay() + 6) % 7))
  const from = ymd(start)

  const calls = new Map<string, number>()
  for (const r of db
    .prepare(`SELECT date(at, 'localtime') AS d, COUNT(*) AS n FROM call_logs WHERE date(at, 'localtime') >= ? GROUP BY d`)
    .all(from) as { d: string; n: number }[])
    calls.set(r.d, r.n)
  const meetings = new Map<string, number>()
  for (const r of db
    .prepare(`SELECT date(started_at, 'localtime') AS d, COUNT(*) AS n FROM meetings WHERE status != 'failed' AND date(started_at, 'localtime') >= ? GROUP BY d`)
    .all(from) as { d: string; n: number }[])
    meetings.set(r.d, r.n)

  const days: ActivityDay[] = []
  for (const d = new Date(start); ymd(d) <= today; d.setDate(d.getDate() + 1)) {
    const key = ymd(d)
    days.push({ date: key, calls: calls.get(key) ?? 0, meetings: meetings.get(key) ?? 0 })
  }

  const count = (x: ActivityDay) => x.calls + x.meetings
  let longest = 0
  let run = 0
  let best: ActivityData['bestDay'] = null
  for (const x of days) {
    const c = count(x)
    run = c > 0 ? run + 1 : 0
    longest = Math.max(longest, run)
    if (c > 0 && (!best || c > best.count)) best = { date: x.date, count: c }
  }
  // The current streak survives until today ends: count back from today, or from yesterday if today is still empty.
  let current = 0
  let i = days.length - 1
  if (i >= 0 && count(days[i]) === 0) i--
  for (; i >= 0 && count(days[i]) > 0; i--) current++

  return {
    days,
    from,
    today,
    totals: {
      calls: days.reduce((s, x) => s + x.calls, 0),
      meetings: days.reduce((s, x) => s + x.meetings, 0),
      activeDays: days.filter((x) => count(x) > 0).length
    },
    currentStreak: current,
    longestStreak: longest,
    bestDay: best,
    todayCount: days.length ? count(days[days.length - 1]) : 0
  }
}
