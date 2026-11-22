// Reading and writing searches (jobs) and their log lines.

import { getDb } from './index'
import {
  EMPTY_COUNTS,
  type JobAttention,
  type JobCounts,
  type JobLogLine,
  type JobStage,
  type JobStatus,
  type JobView,
  type NewSearchInput,
  type SearchArea
} from '@shared/jobs'

interface SearchRow {
  schedule_id: number | null
  id: number
  niche: string
  location_text: string
  resolved_name: string | null
  lat: number | null
  lng: number | null
  bbox_json: string | null
  max_results: number
  options_json: string
  status: JobStatus
  stage: JobStage | null
  counts_json: string
  progress_json: string
  attention_json: string | null
  error: string | null
  created_at: string
  updated_at: string
}

export interface SearchRecord {
  id: number
  input: NewSearchInput
  status: JobStatus
  stage: JobStage | null
  counts: JobCounts
  progress: Record<string, any>
}

function parse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

function toView(r: SearchRow): JobView {
  const options = parse<Partial<NewSearchInput>>(r.options_json, {})
  return {
    kind: options.kind === 'recheck' ? 'recheck' : 'search',
    scheduleId: r.schedule_id ?? null,
    id: r.id,
    niche: r.niche,
    locationText: r.location_text,
    resolvedName: r.resolved_name,
    maxResults: r.max_results,
    area: (options.area ?? 'normal') as SearchArea,
    status: r.status,
    stage: r.stage,
    counts: { ...EMPTY_COUNTS, ...parse<Partial<JobCounts>>(r.counts_json, {}) },
    attention: parse<JobAttention | null>(r.attention_json, null),
    error: r.error,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

export function insertSearch(input: NewSearchInput, scheduleId: number | null = null): number {
  const res = getDb()
    .prepare(
      `INSERT INTO searches (niche, location_text, resolved_name, lat, lng, bbox_json, max_results, options_json, status, stage, schedule_id, country)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', 'geocode', ?, ?)`
    )
    .run(
      input.niche,
      input.locationText,
      input.resolvedName,
      input.lat,
      input.lng,
      JSON.stringify(input.bbox),
      input.maxResults,
      JSON.stringify(input),
      scheduleId,
      input.country ? input.country.toUpperCase() : null
    )
  return Number(res.lastInsertRowid)
}

function row(id: number): SearchRow | undefined {
  return getDb().prepare('SELECT * FROM searches WHERE id = ?').get(id) as SearchRow | undefined
}

export function getJobView(id: number): JobView | null {
  const r = row(id)
  return r ? toView(r) : null
}

export function listJobViews(): JobView[] {
  return (getDb().prepare('SELECT * FROM searches ORDER BY id DESC LIMIT 200').all() as SearchRow[]).map(toView)
}

export function getSearchRecord(id: number): SearchRecord | null {
  const r = row(id)
  if (!r) return null
  return {
    id: r.id,
    input: parse<NewSearchInput>(r.options_json, {} as NewSearchInput),
    status: r.status,
    stage: r.stage,
    counts: { ...EMPTY_COUNTS, ...parse<Partial<JobCounts>>(r.counts_json, {}) },
    progress: parse<Record<string, any>>(r.progress_json, {})
  }
}

export function updateSearch(
  id: number,
  patch: Partial<{
    status: JobStatus
    stage: JobStage | null
    counts: JobCounts
    progress: Record<string, any>
    attention: JobAttention | null
    error: string | null
  }>
): void {
  const sets: string[] = []
  const values: unknown[] = []
  if (patch.status !== undefined) sets.push('status = ?'), values.push(patch.status)
  if (patch.stage !== undefined) sets.push('stage = ?'), values.push(patch.stage)
  if (patch.counts !== undefined) sets.push('counts_json = ?'), values.push(JSON.stringify(patch.counts))
  if (patch.progress !== undefined) sets.push('progress_json = ?'), values.push(JSON.stringify(patch.progress))
  if (patch.attention !== undefined) sets.push('attention_json = ?'), values.push(patch.attention ? JSON.stringify(patch.attention) : null)
  if (patch.error !== undefined) sets.push('error = ?'), values.push(patch.error)
  if (!sets.length) return
  sets.push("updated_at = datetime('now')")
  getDb()
    .prepare(`UPDATE searches SET ${sets.join(', ')} WHERE id = ?`)
    .run(...values, id)
}

export function nextQueuedSearch(): number | null {
  const r = getDb().prepare("SELECT id FROM searches WHERE status = 'queued' ORDER BY id LIMIT 1").get() as
    | { id: number }
    | undefined
  return r?.id ?? null
}

/** Jobs that were running when the app closed or crashed. */
export function markInterruptedJobs(): number[] {
  const ids = (getDb().prepare("SELECT id FROM searches WHERE status = 'running'").all() as { id: number }[]).map((r) => r.id)
  for (const id of ids) {
    updateSearch(id, {
      status: 'paused',
      attention: { kind: 'interrupted', message: 'This search stopped when the app closed. Press Resume to continue where it left off.' }
    })
  }
  return ids
}

export function insertJobLog(searchId: number, level: JobLogLine['level'], message: string): JobLogLine {
  const res = getDb().prepare('INSERT INTO job_logs (search_id, level, message) VALUES (?, ?, ?)').run(searchId, level, message)
  return getDb()
    .prepare('SELECT id, search_id AS searchId, at, level, message FROM job_logs WHERE id = ?')
    .get(res.lastInsertRowid) as JobLogLine
}

export function listJobLogs(searchId: number, limit = 300): JobLogLine[] {
  return (
    getDb()
      .prepare(
        'SELECT id, search_id AS searchId, at, level, message FROM job_logs WHERE search_id = ? ORDER BY id DESC LIMIT ?'
      )
      .all(searchId, limit) as JobLogLine[]
  ).reverse()
}

export function countSearchResults(searchId: number): number {
  return getDb().prepare('SELECT COUNT(*) FROM search_results WHERE search_id = ?').pluck().get(searchId) as number
}
