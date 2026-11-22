// Follow-up sequences: planned touches (Day 1 WhatsApp → Day 3 call → Day 7 WhatsApp…) for a lead.
// NextLead never sends anything itself: due steps show in the Call Tracker, where you open
// WhatsApp with the message filled in and press Send, or make the call.
// A sequence stops on its own when the lead replies (status becomes Interested, Meeting set,
// Won, Not interested or Lost); logging a call ticks off a call step that is due.

import { getDb } from './db'
import { todayLocal } from './db/crm'
import { onEvent } from './events'
import { normalisePhone } from './phone'
import { getSettings } from './settings'
import { CLOSED_STATUSES } from '@shared/insights'
import { SEQUENCE_STOP_STATUSES, type Sequence, type SequenceRunView, type SequenceStep, type SequenceTask } from '@shared/sequences'

const parse = <T>(t: string | null, fallback: T): T => {
  try {
    return t ? (JSON.parse(t) as T) : fallback
  } catch {
    return fallback
  }
}

/** YYYY-MM-DD plus n days. */
function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const x = new Date(y, m - 1, d + n, 12)
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`
}
const dueOf = (start: string, step: SequenceStep) => addDays(start, Math.max(1, step.day) - 1)

function cleanSteps(steps: unknown): SequenceStep[] {
  const list = (Array.isArray(steps) ? steps : [])
    .map((s) => ({
      day: Math.max(1, Math.min(90, Math.round(Number((s as SequenceStep).day)) || 1)),
      kind: (s as SequenceStep).kind === 'call' ? ('call' as const) : (s as SequenceStep).kind === 'scan_report' ? ('scan_report' as const) : ('whatsapp' as const),
      text: String((s as SequenceStep).text ?? '').slice(0, 1000)
    }))
    .slice(0, 10)
  return list.sort((a, b) => a.day - b.day)
}

// ---------- Sequences ----------

export function listSequences(): Sequence[] {
  const rows = getDb()
    .prepare(
      `SELECT s.id, s.name, s.steps_json, (SELECT COUNT(*) FROM sequence_runs r WHERE r.sequence_id = s.id AND r.status = 'active') AS active
       FROM sequences s ORDER BY s.id`
    )
    .all() as { id: number; name: string; steps_json: string; active: number }[]
  return rows.map((r) => ({ id: r.id, name: r.name, steps: parse<SequenceStep[]>(r.steps_json, []), active: r.active }))
}

export function saveSequence(input: { id?: number | null; name: string; steps: SequenceStep[] }): Sequence[] {
  const name = String(input.name ?? '').trim().slice(0, 80) || 'Follow-up'
  const steps = cleanSteps(input.steps)
  if (!steps.length) throw new Error('Add at least one step.')
  const db = getDb()
  if (input.id) db.prepare('UPDATE sequences SET name = ?, steps_json = ? WHERE id = ?').run(name, JSON.stringify(steps), input.id)
  else db.prepare('INSERT INTO sequences (name, steps_json) VALUES (?, ?)').run(name, JSON.stringify(steps))
  // Runs past the new last step are finished.
  if (input.id) db.prepare("UPDATE sequence_runs SET status = 'done', updated_at = datetime('now') WHERE sequence_id = ? AND status = 'active' AND step >= ?").run(input.id, steps.length)
  return listSequences()
}

export function deleteSequence(id: number): Sequence[] {
  getDb().prepare('DELETE FROM sequences WHERE id = ?').run(id)
  return listSequences()
}

// ---------- Runs ----------

/** Put leads on a sequence starting today. Leads already closed (Won, Lost, Not interested) are skipped. */
export function startSequence(businessIds: number[], sequenceId: number): { started: number; skipped: number } {
  const db = getDb()
  if (!db.prepare('SELECT 1 FROM sequences WHERE id = ?').get(sequenceId)) throw new Error('That sequence was deleted.')
  let started = 0
  let skipped = 0
  db.transaction(() => {
    for (const id of businessIds) {
      const status = db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(id) as string | undefined
      if (status && CLOSED_STATUSES.includes(status)) {
        skipped++
        continue
      }
      db.prepare("UPDATE sequence_runs SET status = 'stopped', stop_reason = 'Started another sequence', updated_at = datetime('now') WHERE business_id = ? AND status = 'active'").run(id)
      db.prepare('INSERT INTO sequence_runs (business_id, sequence_id, start_date) VALUES (?, ?, ?)').run(id, sequenceId, todayLocal())
      started++
    }
  })()
  return { started, skipped }
}

export function stopSequence(businessId: number, reason = 'Stopped by you'): void {
  getDb()
    .prepare("UPDATE sequence_runs SET status = 'stopped', stop_reason = ?, updated_at = datetime('now') WHERE business_id = ? AND status = 'active'")
    .run(reason, businessId)
}

/** Stop sequences of leads whose new status means they replied or are closed. */
export function stopForStatus(businessIds: number[], status: string): void {
  if (!SEQUENCE_STOP_STATUSES.includes(status)) return
  for (const id of businessIds) stopSequence(id, `Status changed to ${status}`)
}

interface RunRow {
  id: number
  business_id: number
  sequence_id: number
  start_date: string
  step: number
  status: 'active' | 'done' | 'stopped'
  stop_reason: string | null
  history_json: string
  name: string
  steps_json: string
}
const RUN_SELECT = 'SELECT r.*, s.name, s.steps_json FROM sequence_runs r JOIN sequences s ON s.id = r.sequence_id'

function toView(r: RunRow): SequenceRunView {
  const steps = parse<SequenceStep[]>(r.steps_json, [])
  const history = parse<{ step: number; at: string; result: 'done' | 'skipped' }[]>(r.history_json, [])
  return {
    id: r.id,
    businessId: r.business_id,
    sequenceId: r.sequence_id,
    sequenceName: r.name,
    startDate: r.start_date,
    status: r.status,
    stopReason: r.stop_reason,
    step: r.step,
    steps: steps.map((s, i) => {
      const h = history.find((x) => x.step === i)
      return { ...s, due: dueOf(r.start_date, s), result: h?.result ?? null, at: h?.at ?? null }
    })
  }
}

/** The lead's current sequence, or the last one it was on. */
export function getRun(businessId: number): SequenceRunView | null {
  const r = getDb().prepare(`${RUN_SELECT} WHERE r.business_id = ? ORDER BY (r.status = 'active') DESC, r.id DESC LIMIT 1`).get(businessId) as RunRow | undefined
  return r ? toView(r) : null
}

/** Tick off (or skip) the step that is next; the sequence finishes after its last step. */
export function completeStep(runId: number, result: 'done' | 'skipped' = 'done'): SequenceRunView | null {
  const db = getDb()
  const r = db.prepare(`${RUN_SELECT} WHERE r.id = ?`).get(runId) as RunRow | undefined
  if (!r || r.status !== 'active') return r ? toView(r) : null
  const steps = parse<SequenceStep[]>(r.steps_json, [])
  const history = parse<{ step: number; at: string; result: string }[]>(r.history_json, [])
  history.push({ step: r.step, at: new Date().toISOString(), result })
  const next = r.step + 1
  db.prepare("UPDATE sequence_runs SET step = ?, status = ?, history_json = ?, updated_at = datetime('now') WHERE id = ?").run(
    next,
    next >= steps.length ? 'done' : 'active',
    JSON.stringify(history),
    runId
  )
  return toView(db.prepare(`${RUN_SELECT} WHERE r.id = ?`).get(runId) as RunRow)
}

function fill(text: string, v: { name: string; area: string | null; pitch: string | null }): string {
  const a = getSettings().agency
  const owner = a.ownerName.trim()
  const agency = a.agencyName.trim()
  const pitch = v.pitch?.trim() || `Hi! This is ${owner || 'us'}${agency ? ` from ${agency}` : ''}. We help businesses like ${v.name} get more customers online. Could I share a couple of quick ideas?`
  return text
    .replace(/\{name\}/g, v.name)
    .replace(/\{area\}/g, v.area ?? '')
    .replace(/\{owner\}/g, owner)
    .replace(/\{agency\}/g, agency)
    .replace(/\{pitch\}/g, pitch)
    .replace(/—\s*,\s*/g, '— ')
    .replace(/[\s,—-]+$/g, '')
    .trim()
}

/** Steps due today or earlier, oldest first. */
export function tasksDue(): SequenceTask[] {
  const today = todayLocal()
  const rows = getDb()
    .prepare(
      `${RUN_SELECT.replace('SELECT r.*, s.name, s.steps_json', `SELECT r.*, s.name, s.steps_json, b.name AS biz, COALESCE(NULLIF(b.area, ''), b.city) AS area, COALESCE(li.opportunity_score, 0) AS score,
         c.status AS lead_status, li.pitch_whatsapp, p.e164, p.raw, p.type`)}
       JOIN businesses b ON b.id = r.business_id
       LEFT JOIN crm c ON c.business_id = b.id
       LEFT JOIN lead_insights li ON li.business_id = b.id
       LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL ORDER BY is_primary DESC, id LIMIT 1)
       WHERE r.status = 'active' AND b.excluded_reason IS NULL`
    )
    .all() as (RunRow & { biz: string; area: string | null; score: number; lead_status: string | null; pitch_whatsapp: string | null; e164: string | null; raw: string | null; type: string | null })[]
  const out: SequenceTask[] = []
  for (const r of rows) {
    const steps = parse<SequenceStep[]>(r.steps_json, [])
    const step = steps[r.step]
    if (!step) continue
    const due = dueOf(r.start_date, step)
    if (due > today) continue
    const n = r.e164 ? normalisePhone(r.e164) : null
    const type = r.type === 'unknown' && n ? n.type : r.type
    out.push({
      runId: r.id,
      businessId: r.business_id,
      name: r.biz,
      area: r.area,
      score: r.score,
      status: r.lead_status ?? 'New',
      sequenceName: r.name,
      stepIndex: r.step,
      stepCount: steps.length,
      kind: step.kind,
      text: fill(step.text, { name: r.biz, area: r.area, pitch: r.pitch_whatsapp }),
      due,
      phoneE164: r.e164,
      phoneDisplay: n?.display ?? r.raw,
      mobile: type === 'mobile'
    })
  }
  return out.sort((a, b) => a.due.localeCompare(b.due) || b.score - a.score)
}

/** Leads on an active sequence (to keep them out of "New leads to call"). */
export function activeSequenceLeads(): Set<number> {
  return new Set(getDb().prepare("SELECT business_id FROM sequence_runs WHERE status = 'active'").pluck().all() as number[])
}

let listening = false
export function listenForSequenceEvents(): void {
  if (listening) return
  listening = true
  onEvent('lead.status_changed', ({ businessId, to }) => stopForStatus([businessId], to))
}

/** A call logged while a call step is due counts as doing that step; a closing outcome stops the sequence. */
export function afterCallLogged(businessId: number): void {
  const status = getDb().prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(businessId) as string | undefined
  if (status && SEQUENCE_STOP_STATUSES.includes(status)) return stopForStatus([businessId], status)
  const task = tasksDue().find((t) => t.businessId === businessId && t.kind === 'call')
  if (task) completeStep(task.runId, 'done')
}
