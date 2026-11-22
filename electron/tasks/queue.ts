// Background work queue. Small jobs that are not part of a search (re-reading a rival's
// rating, checking a lead's ads, a website's age) wait here in the database, so they survive
// the app closing. One task runs at a time. Searches always go first: background work waits
// while a search runs (setting) and also queues behind searches for the hidden browsers.
//
// Each task kind talks to one outside source, and every source has a daily cap and a health
// record (health.ts). When a cap is reached, the task moves to tomorrow; when a source is
// paused, it waits until the pause ends. Failures retry after 1 min, 5 min, 30 min, then stop.

import { getDb } from '../db'
import { log } from '../logger'
import { getSettings } from '../settings'
import { PRIORITY, runWithPriority } from './lock'
import { holdAwake, releaseAwake } from './awake'
import { isOpen, openUntil, recordCheck, recordFailure, recordSuccess } from './health'
import type { TaskSource } from '@shared/settings'

export interface TaskRow {
  id: number
  kind: string
  businessId: number | null
  payload: Record<string, unknown>
  dedupeKey: string | null
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  attempts: number
  maxAttempts: number
  runAfter: string
  lastError: string | null
}

export interface TaskHandler {
  /** The outside source this kind uses (for caps and health). null = local work only. */
  source: TaskSource | null
  run: (task: TaskRow) => Promise<void>
}

/** Throw this when a source shows a "verify it's you" / CAPTCHA page: the source pauses at once. */
export class SourceCheckError extends Error {}
/** Throw this to retry later without counting it as a failure (e.g. "not signed in yet"). */
export class RetryLaterError extends Error {
  constructor(message: string, public minutes = 60) {
    super(message)
  }
}

const handlers = new Map<string, TaskHandler>()
export function registerTask(kind: string, handler: TaskHandler): void {
  handlers.set(kind, handler)
}

export const BACKOFF_MIN = [1, 5, 30]

// ---------- Time helpers (SQLite stores UTC 'YYYY-MM-DD HH:MM:SS') ----------

const sqlTime = (d: Date) => d.toISOString().slice(0, 19).replace('T', ' ')
/** Local calendar day, for daily caps. */
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function tomorrowMorning(): Date {
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(0, 5, 0, 0)
  return nextActiveStart(d)
}
const jitter = (ms: number) => Math.round(ms * (0.8 + Math.random() * 0.4))

// ---------- Daily usage ----------

export function usageToday(source: string): number {
  return (getDb().prepare('SELECT count FROM source_usage WHERE source = ? AND day = ?').pluck().get(source, localDay()) as number | undefined) ?? 0
}

/** Count one request to a source (used by searches too, so the meters are honest). */
export function bumpUsage(source: string, n = 1): void {
  getDb()
    .prepare('INSERT INTO source_usage (source, day, count) VALUES (?, ?, ?) ON CONFLICT(source, day) DO UPDATE SET count = count + excluded.count')
    .run(source, localDay(), n)
}

export function capFor(source: string): number {
  const s = getSettings()
  const cap = (s.tasks.caps as Record<string, number>)[source] ?? Infinity
  return source === 'maps_reviews' ? Math.min(cap, Math.max(1, s.reviews.dailyCap)) : cap
}

// ---------- Daytime only, spread across the day (R1.5) ----------

/** Is `d` inside the owner's working hours (Settings → tasks.activeFrom / activeTo)? */
export function inActiveHours(d = new Date()): boolean {
  const { activeFrom, activeTo } = getSettings().tasks
  const h = d.getHours() + d.getMinutes() / 60
  return activeFrom <= activeTo ? h >= activeFrom && h < activeTo : h >= activeFrom || h < activeTo
}

/** The next moment working hours start. */
export function nextActiveStart(d = new Date()): Date {
  const { activeFrom } = getSettings().tasks
  const n = new Date(d)
  n.setHours(Math.floor(activeFrom), Math.round((activeFrom % 1) * 60), 0, 0)
  if (n <= d) n.setDate(n.getDate() + 1)
  return n
}

/** Minutes to leave between two checks of the same source, so a day's cap is spread over the day. */
export function spreadMinutes(source: string): number {
  const { activeFrom, activeTo } = getSettings().tasks
  const span = ((activeTo - activeFrom + 24) % 24 || 24) * 60
  const cap = capFor(source)
  return Number.isFinite(cap) && cap > 0 ? Math.max(1, Math.min(60, span / cap)) : 1
}
const lastStart = new Map<string, number>()
export const underCap = (source: string) => usageToday(source) < capFor(source)

// ---------- Adding tasks ----------

export interface EnqueueOptions {
  businessId?: number | null
  payload?: Record<string, unknown>
  /** Same key = same task: added once while it waits. A finished one is queued again. */
  dedupeKey?: string
  runAfter?: Date
  maxAttempts?: number
}

/** Add a task. Returns its id, or null when the same task is already waiting. */
export function enqueue(kind: string, opts: EnqueueOptions = {}): number | null {
  const db = getDb()
  const runAfter = sqlTime(opts.runAfter ?? new Date())
  const payload = JSON.stringify(opts.payload ?? {})
  if (opts.dedupeKey) {
    const cur = db.prepare('SELECT id, status FROM tasks WHERE dedupe_key = ?').get(opts.dedupeKey) as { id: number; status: string } | undefined
    if (cur && (cur.status === 'queued' || cur.status === 'running')) return null
    if (cur) {
      db.prepare(
        `UPDATE tasks SET kind = ?, business_id = ?, payload_json = ?, status = 'queued', attempts = 0, max_attempts = ?, run_after = ?, last_error = NULL, updated_at = datetime('now') WHERE id = ?`
      ).run(kind, opts.businessId ?? null, payload, opts.maxAttempts ?? 3, runAfter, cur.id)
      return cur.id
    }
  }
  return db
    .prepare('INSERT INTO tasks (kind, business_id, payload_json, dedupe_key, max_attempts, run_after) VALUES (?, ?, ?, ?, ?, ?)')
    .run(kind, opts.businessId ?? null, payload, opts.dedupeKey ?? null, opts.maxAttempts ?? 3, runAfter).lastInsertRowid as number
}

// ---------- Running ----------

function toRow(r: Record<string, unknown>): TaskRow {
  let payload: Record<string, unknown> = {}
  try {
    payload = JSON.parse(String(r.payload_json || '{}'))
  } catch {
    /* keep empty */
  }
  return {
    id: r.id as number,
    kind: r.kind as string,
    businessId: (r.business_id as number | null) ?? null,
    payload,
    dedupeKey: (r.dedupe_key as string | null) ?? null,
    status: r.status as TaskRow['status'],
    attempts: r.attempts as number,
    maxAttempts: r.max_attempts as number,
    runAfter: r.run_after as string,
    lastError: (r.last_error as string | null) ?? null
  }
}

function setStatus(id: number, fields: { status: TaskRow['status']; runAfter?: Date; lastError?: string | null; attempts?: number }): void {
  getDb()
    .prepare(
      `UPDATE tasks SET status = ?, run_after = COALESCE(?, run_after), last_error = COALESCE(?, last_error), attempts = COALESCE(?, attempts), updated_at = datetime('now') WHERE id = ?`
    )
    .run(fields.status, fields.runAfter ? sqlTime(fields.runAfter) : null, fields.lastError ?? null, fields.attempts ?? null, id)
}

/**
 * Pick the next ready task and mark it running (in one transaction). Tasks whose source is paused
 * or out of quota today are moved to when they can run, so they don't block the others.
 */
export function claimNext(): TaskRow | null {
  const db = getDb()
  return db.transaction(() => {
    const ready = db.prepare("SELECT * FROM tasks WHERE status = 'queued' AND run_after <= ? ORDER BY run_after, id LIMIT 50").all(sqlTime(new Date())) as Record<string, unknown>[]
    for (const r of ready) {
      const t = toRow(r)
      const h = handlers.get(t.kind)
      if (!h) continue // registered later (or by a newer version)
      if (h.source) {
        const until = openUntil(h.source)
        if (until) {
          setStatus(t.id, { status: 'queued', runAfter: until })
          continue
        }
        if (!underCap(h.source)) {
          setStatus(t.id, { status: 'queued', runAfter: tomorrowMorning() })
          continue
        }
        if (!inActiveHours()) {
          setStatus(t.id, { status: 'queued', runAfter: nextActiveStart() })
          continue
        }
        const last = lastStart.get(h.source)
        if (last && Date.now() - last < spreadMinutes(h.source) * 60_000) continue
        lastStart.set(h.source, Date.now())
      }
      setStatus(t.id, { status: 'running' })
      return { ...t, status: 'running' as const }
    }
    return null
  })()
}

/** Run one claimed task and record the result. Never throws. */
export async function runTask(t: TaskRow): Promise<'done' | 'retry' | 'failed'> {
  const h = handlers.get(t.kind)!
  try {
    // Usage is counted where the request is made (scrapers / handlers), so searches count too.
    await runWithPriority(PRIORITY.background, () => h.run(t))
    if (h.source) recordSuccess(h.source)
    setStatus(t.id, { status: 'done', lastError: null })
    getDb().prepare('UPDATE tasks SET last_error = NULL WHERE id = ?').run(t.id)
    return 'done'
  } catch (err) {
    const msg = (err as Error)?.message || String(err)
    if (err instanceof RetryLaterError) {
      setStatus(t.id, { status: 'queued', runAfter: new Date(Date.now() + err.minutes * 60_000), lastError: msg })
      return 'retry'
    }
    if (err instanceof SourceCheckError && h.source) {
      recordCheck(h.source, msg)
      setStatus(t.id, { status: 'queued', runAfter: openUntil(h.source) ?? new Date(Date.now() + 6 * 3600_000), lastError: msg })
      return 'retry'
    }
    if (h.source) recordFailure(h.source, msg)
    const attempts = t.attempts + 1
    log.warn(`Background task ${t.kind} #${t.id} failed (attempt ${attempts}): ${msg}`)
    if (attempts >= t.maxAttempts) {
      setStatus(t.id, { status: 'failed', attempts, lastError: msg })
      return 'failed'
    }
    const wait = BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] * 60_000
    setStatus(t.id, { status: 'queued', attempts, lastError: msg, runAfter: new Date(Date.now() + jitter(wait)) })
    return 'retry'
  }
}

/** After a crash, tasks that were running go back in the queue. */
export function recoverTasks(): number {
  return getDb().prepare("UPDATE tasks SET status = 'queued', updated_at = datetime('now') WHERE status = 'running'").run().changes
}

export function retryFailed(): number {
  return getDb().prepare("UPDATE tasks SET status = 'queued', attempts = 0, run_after = datetime('now'), updated_at = datetime('now') WHERE status = 'failed'").run().changes
}

/** Drop finished tasks older than 30 days so the table stays small. */
export function pruneTasks(): void {
  getDb().prepare("DELETE FROM tasks WHERE status IN ('done', 'cancelled') AND updated_at < datetime('now', '-30 days')").run()
}

// ---------- Loop ----------

let timer: NodeJS.Timeout | null = null
let busy = false
let searchRunning: () => boolean = () => false
let onChange: () => void = () => {}

function canRun(): boolean {
  const t = getSettings().tasks
  if (t.paused) return false
  if (t.pauseDuringSearch && searchRunning()) return false
  return true
}

/** Run ready tasks one after another until none is ready (or work is paused). */
export async function drain(max = Infinity): Promise<number> {
  if (busy) return 0
  busy = true
  let n = 0
  try {
    while (n < max && canRun()) {
      const t = claimNext()
      if (!t) break
      holdAwake('background work')
      onChange()
      await runTask(t)
      n++
      onChange()
    }
  } finally {
    busy = false
    releaseAwake('background work')
  }
  return n
}

export function startTaskQueue(opts: { isSearchRunning: () => boolean; onChange?: () => void }): void {
  searchRunning = opts.isSearchRunning
  onChange = opts.onChange ?? (() => {})
  const n = recoverTasks()
  if (n) log.info(`Background work: ${n} task(s) were interrupted and will run again`)
  pruneTasks()
  if (timer) clearInterval(timer)
  timer = setInterval(() => void drain().catch((err) => log.error('Background work loop failed', err)), 30_000)
  setTimeout(() => void drain().catch(() => undefined), 10_000)
}

/** Ask the loop to look now (e.g. right after adding a task). */
export function nudgeTasks(): void {
  setTimeout(() => void drain().catch(() => undefined), 50)
}

// ---------- Summary for the Background work panel ----------

export interface TaskSummary {
  queued: number
  running: number
  failed: number
  doneToday: number
  byKind: { kind: string; queued: number; failed: number }[]
  lastError: { kind: string; message: string; at: string } | null
}

export function taskSummary(): TaskSummary {
  const db = getDb()
  const c = (status: string) => db.prepare('SELECT COUNT(*) FROM tasks WHERE status = ?').pluck().get(status) as number
  const byKind = db
    .prepare(
      `SELECT kind, SUM(status = 'queued') AS queued, SUM(status = 'failed') AS failed FROM tasks
       WHERE status IN ('queued', 'failed', 'running') GROUP BY kind ORDER BY kind`
    )
    .all() as { kind: string; queued: number; failed: number }[]
  const last = db
    .prepare("SELECT kind, last_error AS message, updated_at AS at FROM tasks WHERE last_error IS NOT NULL ORDER BY updated_at DESC LIMIT 1")
    .get() as TaskSummary['lastError'] | undefined
  return {
    queued: c('queued'),
    running: c('running'),
    failed: c('failed'),
    doneToday: db.prepare("SELECT COUNT(*) FROM tasks WHERE status = 'done' AND date(updated_at, 'localtime') = date('now', 'localtime')").pluck().get() as number,
    byKind,
    lastError: last ?? null
  }
}

/** Tests only. */
export function _resetQueueForTests(): void {
  handlers.clear()
  lastStart.clear()
  busy = false
}
// isOpen is re-exported for callers that only import the queue.
export { isOpen }
