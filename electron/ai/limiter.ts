// Keeps AI use under the free-tier limits: requests per minute (in memory) and
// requests per day (saved, so restarting the app doesn't reset the count).
// Google resets daily quotas at midnight Pacific time, so "today" is the Pacific date.

import { getDb } from '../db'
import { getSettings } from '../settings'

const USAGE_KEY = 'ai_usage'

interface Usage {
  day: string
  count: number
  /** Google told us the daily quota is used up (until this Pacific day ends). */
  exhaustedDay: string | null
}

export class DailyLimitError extends Error {
  constructor(message = 'The daily AI limit is reached. The rest uses template pitches; run pending AI reviews tomorrow.') {
    super(message)
  }
}

export function pacificDay(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function readUsage(): Usage {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(USAGE_KEY) as { value: string } | undefined
  const today = pacificDay()
  let u: Usage = { day: today, count: 0, exhaustedDay: null }
  try {
    if (row) u = { ...u, ...JSON.parse(row.value) }
  } catch {
    // start fresh
  }
  if (u.day !== today) u = { day: today, count: 0, exhaustedDay: u.exhaustedDay === today ? today : null }
  return u
}

function writeUsage(u: Usage): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(USAGE_KEY, JSON.stringify(u))
}

const recent: number[] = []
let waiting = 0
let chain: Promise<unknown> = Promise.resolve()

export function usageToday(): { used: number; limit: number; exhausted: boolean; waiting: number } {
  const u = readUsage()
  return { used: u.count, limit: getSettings().ai.requestsPerDay, exhausted: u.exhaustedDay === pacificDay(), waiting }
}

export function markDailyQuotaExhausted(): void {
  const u = readUsage()
  u.exhaustedDay = pacificDay()
  writeUsage(u)
}

export function isExhausted(): boolean {
  const u = readUsage()
  return u.exhaustedDay === pacificDay() || u.count >= getSettings().ai.requestsPerDay
}

/** Wait for a free slot (one request at a time, spaced to the per-minute limit), then count it. */
export function acquire(shouldStop: () => boolean = () => false): Promise<void> {
  waiting++
  const run = async () => {
    try {
      const { requestsPerMinute, requestsPerDay } = getSettings().ai
      const rpm = Math.max(1, requestsPerMinute)
      for (;;) {
        if (shouldStop()) throw new Error('stopped')
        if (isExhausted()) throw new DailyLimitError()
        const now = Date.now()
        while (recent.length && now - recent[0] > 60_000) recent.shift()
        if (recent.length < rpm) break
        await new Promise((r) => setTimeout(r, Math.min(1000, 60_000 - (now - recent[0]) + 50)))
      }
      recent.push(Date.now())
      const u = readUsage()
      u.count++
      writeUsage(u)
      if (u.count > requestsPerDay) throw new DailyLimitError()
    } finally {
      waiting--
    }
  }
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  return next
}

export function aiWaiting(): number {
  return waiting
}
