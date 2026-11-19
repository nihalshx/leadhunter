// Schedules (ideas from n8n's Nod): repeat a search and report only the NEW businesses, or
// re-check your leads and report what changed. Runs while NextLead is open (it keeps running
// in the tray). A run missed while the laptop was off happens once when NextLead next starts.

import { getDb } from './db'
import { log } from './logger'
import { createJob } from './jobs/runner'
import { getSearchRecord } from './db/searches'
import { notifyAlways } from './desktop'
import { HOT_SCORE } from './today'
import type { NewSearchInput } from '@shared/jobs'
import { describeWhen, nextRun, type RecheckTarget, type ScheduleInput, type ScheduleRun, type ScheduleView } from '@shared/schedules'

const TICK_MS = 60_000

interface Row {
  id: number
  kind: 'search' | 'recheck'
  name: string
  input_json: string
  freq: ScheduleInput['freq']
  weekday: number
  monthday: number
  time: string
  enabled: number
  next_run_at: string | null
  last_run_at: string | null
}

function parse<T>(json: string | null): T | null {
  try {
    return json ? (JSON.parse(json) as T) : null
  } catch {
    return null
  }
}

function toInput(r: Row): ScheduleInput {
  const payload = parse<{ search?: NewSearchInput; recheck?: RecheckTarget }>(r.input_json) ?? {}
  return { kind: r.kind, name: r.name, freq: r.freq, weekday: r.weekday, monthday: r.monthday, time: r.time, enabled: !!r.enabled, ...payload }
}

function rows(): Row[] {
  return getDb().prepare('SELECT * FROM schedules ORDER BY id').all() as Row[]
}

function getRow(id: number): Row | undefined {
  return getDb().prepare('SELECT * FROM schedules WHERE id = ?').get(id) as Row | undefined
}

// ---------- Run summaries ----------

function runSummary(searchId: number): ScheduleRun {
  const db = getDb()
  const s = db.prepare('SELECT id, status, created_at, updated_at, options_json FROM searches WHERE id = ?').get(searchId) as any
  const recheck = parse<NewSearchInput>(s.options_json)?.kind === 'recheck'
  const n = (sql: string, ...a: unknown[]) => (db.prepare(sql).pluck().get(...a) as number) ?? 0
  const startedIso = new Date(s.created_at.replace(' ', 'T') + 'Z').toISOString()
  // Changes found during this run: from its start until the same schedule's next run (or now).
  const next = db
    .prepare('SELECT created_at FROM searches WHERE schedule_id = (SELECT schedule_id FROM searches WHERE id = ?) AND id > ? ORDER BY id LIMIT 1')
    .pluck()
    .get(searchId, searchId) as string | undefined
  const endIso = next ? new Date(next.replace(' ', 'T') + 'Z').toISOString() : new Date(Date.now() + 1000).toISOString()
  return {
    searchId,
    at: startedIso,
    status: s.status,
    newCount: recheck ? 0 : n('SELECT COUNT(*) FROM search_results WHERE search_id = ? AND already_in_list = 0', searchId),
    hotNew: recheck
      ? 0
      : n(
          `SELECT COUNT(*) FROM search_results sr JOIN lead_insights li ON li.business_id = sr.business_id
           WHERE sr.search_id = ? AND sr.already_in_list = 0 AND li.opportunity_score >= ?`,
          searchId,
          HOT_SCORE
        ),
    checked: n('SELECT COUNT(*) FROM search_results WHERE search_id = ?', searchId),
    changes: recheck
      ? n(
          `SELECT COUNT(*) FROM lead_changes WHERE business_id IN (SELECT business_id FROM search_results WHERE search_id = ?) AND at >= ? AND at <= ?`,
          searchId,
          startedIso,
          endIso
        )
      : 0
  }
}

function activeRun(scheduleId: number): number | null {
  return (
    (getDb()
      .prepare(`SELECT id FROM searches WHERE schedule_id = ? AND status IN ('queued', 'running', 'paused') ORDER BY id DESC LIMIT 1`)
      .pluck()
      .get(scheduleId) as number | undefined) ?? null
  )
}

export function listSchedules(): ScheduleView[] {
  const db = getDb()
  return rows().map((r) => {
    const input = toInput(r)
    const runIds = db.prepare('SELECT id FROM searches WHERE schedule_id = ? ORDER BY id DESC LIMIT 10').pluck().all(r.id) as number[]
    return {
      ...input,
      id: r.id,
      when: describeWhen(input),
      nextRunAt: r.enabled ? r.next_run_at : null,
      lastRunAt: r.last_run_at,
      activeSearchId: activeRun(r.id),
      runs: runIds.map(runSummary)
    }
  })
}

// ---------- Create / change ----------

function validate(raw: ScheduleInput): ScheduleInput {
  const input = { ...raw }
  if (input.kind === 'search' && input.fromSearchId) {
    const rec = getSearchRecord(input.fromSearchId)
    if (!rec || rec.input.kind === 'recheck') throw new Error('That search no longer exists.')
    input.search = { ...rec.input, kind: 'search' }
    delete input.fromSearchId
  }
  const name = input.name.trim().slice(0, 80)
  if (!name) throw new Error('Give the schedule a name.')
  if (!['daily', 'weekly', 'monthly'].includes(input.freq)) throw new Error('Choose how often it runs.')
  if (!/^\d{2}:\d{2}$/.test(input.time)) throw new Error('Choose a time, e.g. 09:00.')
  if (input.kind === 'search' && !input.search?.niche) throw new Error('Choose which search to repeat.')
  if (input.kind === 'recheck' && !input.recheck) throw new Error('Choose which leads to re-check.')
  return {
    ...input,
    name,
    weekday: Math.min(6, Math.max(0, Math.round(input.weekday))),
    monthday: Math.min(28, Math.max(1, Math.round(input.monthday)))
  }
}

export function saveSchedule(id: number | null, raw: ScheduleInput): ScheduleView[] {
  const s = validate(raw)
  const payload = JSON.stringify(s.kind === 'search' ? { search: s.search } : { recheck: s.recheck })
  const next = nextRun(s, new Date()).toISOString()
  const db = getDb()
  if (id) {
    db.prepare(
      `UPDATE schedules SET name = ?, input_json = ?, freq = ?, weekday = ?, monthday = ?, time = ?, enabled = ?, next_run_at = ? WHERE id = ?`
    ).run(s.name, payload, s.freq, s.weekday, s.monthday, s.time, s.enabled ? 1 : 0, next, id)
  } else {
    db.prepare(
      `INSERT INTO schedules (kind, name, input_json, freq, weekday, monthday, time, enabled, next_run_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(s.kind, s.name, payload, s.freq, s.weekday, s.monthday, s.time, s.enabled ? 1 : 0, next)
  }
  log.info(`Schedule saved: ${s.name} (${describeWhen(s)})`)
  return listSchedules()
}

export function setScheduleEnabled(id: number, enabled: boolean): ScheduleView[] {
  const r = getRow(id)
  if (!r) return listSchedules()
  // Turning it back on: the next run is the next one from now (no burst of missed runs).
  const next = enabled ? nextRun(toInput(r), new Date()).toISOString() : r.next_run_at
  getDb().prepare('UPDATE schedules SET enabled = ?, next_run_at = ? WHERE id = ?').run(enabled ? 1 : 0, next, id)
  return listSchedules()
}

export function deleteSchedule(id: number): ScheduleView[] {
  // Past runs stay in Jobs and Leads; they just lose their link to the schedule.
  getDb().prepare('DELETE FROM schedules WHERE id = ?').run(id)
  return listSchedules()
}

// ---------- Running ----------

function startRun(r: Row, reason: string): number | null {
  const input = toInput(r)
  const active = activeRun(r.id)
  if (active) {
    log.info(`Schedule "${r.name}" skipped (${reason}): its previous run #${active} is not finished`)
    return null
  }
  let job
  if (input.kind === 'search' && input.search) {
    job = createJob({ ...input.search, kind: 'search' }, { scheduleId: r.id })
  } else if (input.kind === 'recheck' && input.recheck) {
    const t = input.recheck
    job = createJob(
      {
        niche: `Re-check: ${r.name}`,
        locationText: t.scope === 'search' ? 'leads from one search' : 'your open leads',
        resolvedName: '',
        lat: 0,
        lng: 0,
        bbox: [0, 0, 0, 0] as unknown as NewSearchInput['bbox'],
        maxResults: t.maxLeads,
        area: 'normal',
        stages: { website: true, instagram: t.instagram, ai: t.ai },
        filters: {} as NewSearchInput['filters'],
        kind: 'recheck',
        recheck: t
      },
      { scheduleId: r.id }
    )
  } else return null
  getDb().prepare('UPDATE schedules SET last_run_at = ? WHERE id = ?').run(new Date().toISOString(), r.id)
  log.info(`Schedule "${r.name}" started run #${job.id} (${reason})`)
  return job.id
}

export function runScheduleNow(id: number): ScheduleView[] {
  const r = getRow(id)
  if (!r) throw new Error('That schedule no longer exists.')
  if (activeRun(id)) throw new Error('This schedule is already running. Open Jobs to see it.')
  startRun(r, 'Run now')
  return listSchedules()
}

function tick(): void {
  const now = new Date()
  for (const r of rows()) {
    if (!r.enabled || !r.next_run_at || new Date(r.next_run_at) > now) continue
    // Whatever happens, move to the next slot from now (a missed run happens once, not many times).
    getDb().prepare('UPDATE schedules SET next_run_at = ? WHERE id = ?').run(nextRun(toInput(r), now).toISOString(), r.id)
    try {
      startRun(r, 'scheduled')
    } catch (err) {
      log.error(`Schedule "${r.name}" could not start`, err)
      notifyAlways('A schedule could not start', `${r.name}: ${(err as Error).message}`, '/schedules')
    }
  }
}

/**
 * Called by the job runner when a search finishes. Returns true when it was a scheduled run
 * (and the owner was told about it), so the runner skips its plain "search finished" alert.
 */
export function scheduledRunFinished(searchId: number): boolean {
  try {
    const scheduleId = getDb().prepare('SELECT schedule_id FROM searches WHERE id = ?').pluck().get(searchId) as number | null
    if (!scheduleId) return false
    const r = getRow(scheduleId)
    const rec = getSearchRecord(searchId)
    if (!r || !rec) return true
    const sum = runSummary(searchId)
    if (rec.input.kind === 'recheck') {
      notifyAlways(
        sum.changes ? `${sum.changes} change${sum.changes === 1 ? '' : 's'} on your leads` : 'Re-check finished',
        sum.changes ? `${r.name}: ${sum.checked} leads re-checked. See what changed — fresh reasons to call.` : `${r.name}: ${sum.checked} leads re-checked, nothing important changed.`,
        '/schedules'
      )
    } else {
      notifyAlways(
        sum.newCount ? `${sum.newCount} new business${sum.newCount === 1 ? '' : 'es'} found` : 'No new businesses this time',
        `${r.name}${sum.hotNew ? ` — ${sum.hotNew} hot (score ${HOT_SCORE}+)` : ''}`,
        sum.newCount ? `/leads?search=${searchId}&new=1` : '/schedules'
      )
    }
    return true
  } catch (err) {
    log.warn('Scheduled run summary failed', err)
    return false
  }
}

export function initSchedules(): void {
  // Fill in next-run times that are missing (e.g. after restoring a backup).
  for (const r of rows()) {
    if (!r.next_run_at) getDb().prepare('UPDATE schedules SET next_run_at = ? WHERE id = ?').run(nextRun(toInput(r), new Date()).toISOString(), r.id)
  }
  setTimeout(tick, 30_000) // catch up on a run missed while the laptop was off
  setInterval(tick, TICK_MS).unref?.()
}

