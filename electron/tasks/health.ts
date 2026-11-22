// Source health ("circuit breaker"). When an outside source keeps failing, or shows a
// "verify it's you" check, NextLead stops asking it for a while instead of hammering it:
// 6 hours the first time, doubling each time it opens again, at most 48 hours. One good
// answer closes it again. The owner can press "Test now" to try straight away.

import { getDb } from '../db'
import { log } from '../logger'
import { TASK_SOURCE_LABELS, type TaskSource } from '@shared/settings'

export const FAILURES_TO_OPEN = 5
const BASE_PAUSE_H = 6
const MAX_PAUSE_H = 48

export interface SourceHealth {
  source: string
  failures: number
  openUntil: string | null
  openedCount: number
  reason: string | null
  lastError: string | null
  updatedAt: string
}

type Alert = (title: string, body: string, source: string) => void
let alert: Alert = () => {}
/** main.ts plugs in desktop + Telegram alerts. */
export function setHealthAlert(fn: Alert): void {
  alert = fn
}

const now = () => new Date()

function row(source: string): SourceHealth | null {
  const r = getDb()
    .prepare(
      `SELECT source, failures, open_until AS openUntil, opened_count AS openedCount, reason, last_error AS lastError, updated_at AS updatedAt
       FROM source_health WHERE source = ?`
    )
    .get(source) as SourceHealth | undefined
  return r ?? null
}

function upsert(source: string, h: Partial<SourceHealth>): void {
  const cur = row(source) ?? { failures: 0, openUntil: null, openedCount: 0, reason: null, lastError: null }
  const next = { ...cur, ...h }
  getDb()
    .prepare(
      `INSERT INTO source_health (source, failures, open_until, opened_count, reason, last_error, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(source) DO UPDATE SET failures = excluded.failures, open_until = excluded.open_until,
         opened_count = excluded.opened_count, reason = excluded.reason, last_error = excluded.last_error, updated_at = excluded.updated_at`
    )
    .run(source, next.failures, next.openUntil, next.openedCount, next.reason, next.lastError)
}

const label = (s: string) => TASK_SOURCE_LABELS[s as TaskSource] ?? s

function open(source: string, reason: string, err: string): void {
  const cur = row(source)
  const openedCount = (cur?.openedCount ?? 0) + 1
  const hours = Math.min(MAX_PAUSE_H, BASE_PAUSE_H * 2 ** (openedCount - 1))
  const until = new Date(now().getTime() + hours * 3600_000).toISOString()
  upsert(source, { failures: 0, openUntil: until, openedCount, reason, lastError: err })
  log.warn(`Source paused: ${source} for ${hours} h (${reason})`)
  alert(`${label(source)} paused for ${hours} hours`, `${reason} NextLead will try again later by itself. You can press "Test now" in Jobs → Background work.`, source)
}

/** Is this source usable right now? */
export function isOpen(source: string): boolean {
  const h = row(source)
  return !!h?.openUntil && new Date(h.openUntil) > now()
}

/** When a paused source may be used again (null = not paused). */
export function openUntil(source: string): Date | null {
  const h = row(source)
  return h?.openUntil && new Date(h.openUntil) > now() ? new Date(h.openUntil) : null
}

export function recordSuccess(source: string): void {
  const h = row(source)
  if (!h) return
  if (h.failures === 0 && !h.openUntil && h.openedCount === 0) return
  // A good answer after the pause: close it and forget the doubling.
  upsert(source, { failures: 0, openUntil: null, openedCount: h.openUntil && new Date(h.openUntil) > now() ? h.openedCount : 0, reason: null })
}

/** A normal failure (timeout, odd answer). Opens after FAILURES_TO_OPEN in a row. */
export function recordFailure(source: string, error: string): void {
  const failures = (row(source)?.failures ?? 0) + 1
  if (failures >= FAILURES_TO_OPEN) open(source, `It failed ${failures} times in a row.`, error)
  else upsert(source, { failures, lastError: error })
}

/** A "verify it's you" / CAPTCHA / block page: pause at once. */
export function recordCheck(source: string, error: string): void {
  open(source, 'It asked NextLead to prove it is human.', error)
}

/** "Test now": clear the pause so the next task tries the source again. */
export function resetSource(source: string): void {
  upsert(source, { failures: 0, openUntil: null, reason: null })
}

export function listHealth(): SourceHealth[] {
  return getDb()
    .prepare(
      `SELECT source, failures, open_until AS openUntil, opened_count AS openedCount, reason, last_error AS lastError, updated_at AS updatedAt
       FROM source_health ORDER BY source`
    )
    .all() as SourceHealth[]
}
