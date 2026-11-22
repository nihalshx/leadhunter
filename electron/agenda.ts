// The Calendar page's data (D2): read from leads, sequences, deals, the owner's iCal calendar and
// note to-dos. Moving an item changes the lead / to-do it came from.

import { getDb } from './db'
import { updateCrm } from './db/crm'
import { meetingsInRange } from './calendar'
import { CLOSED_STATUSES } from '@shared/insights'
import type { CalItem } from '@shared/agenda'
import type { SequenceStep } from '@shared/sequences'

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00`)
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const localYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const hm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

/** Everything between `from` and `to` (inclusive, YYYY-MM-DD). */
export async function calendarItems(from: string, to: string): Promise<CalItem[]> {
  const db = getDb()
  const out: CalItem[] = []
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  for (const r of db
    .prepare(
      `SELECT b.id, b.name, c.status, c.follow_up_date AS d, c.follow_up_at AS at FROM crm c JOIN businesses b ON b.id = c.business_id
       WHERE c.follow_up_date BETWEEN ? AND ? AND c.status NOT IN (${closed}) AND b.excluded_reason IS NULL`
    )
    .all(from, to, ...CLOSED_STATUSES) as { id: number; name: string; status: string; d: string; at: string | null }[]) {
    const kind = r.status === 'Meeting set' ? 'meeting' : r.status === 'Not now' || r.status === 'Unreachable' ? 'reengage' : 'callback'
    const prefix = kind === 'meeting' ? 'Meeting' : kind === 'reengage' ? (r.status === 'Not now' ? 'Re-engage' : 'One more try') : 'Call'
    out.push({ id: `lead:${r.id}`, kind, title: `${prefix}: ${r.name}`, date: r.d, time: r.at ? r.at.slice(11, 16) : null, businessId: r.id, movable: true })
  }
  // Sequence steps (every step date in range, not only the next one).
  for (const r of db
    .prepare(
      `SELECT sr.id, sr.business_id, sr.start_date, sr.step, s.name AS seq, s.steps_json, b.name FROM sequence_runs sr JOIN sequences s ON s.id = sr.sequence_id
       JOIN businesses b ON b.id = sr.business_id WHERE sr.status = 'active' AND b.excluded_reason IS NULL`
    )
    .all() as { id: number; business_id: number; start_date: string; step: number; seq: string; steps_json: string; name: string }[]) {
    let steps: SequenceStep[] = []
    try {
      steps = JSON.parse(r.steps_json)
    } catch {
      steps = []
    }
    steps.forEach((st, i) => {
      if (i < r.step) return
      const date = addDays(r.start_date, Math.max(1, st.day) - 1)
      if (date < from || date > to) return
      out.push({ id: `seq:${r.id}:${i}`, kind: 'sequence', title: `${st.kind === 'call' ? 'Call' : st.kind === 'scan_report' ? 'Scan report' : 'WhatsApp'}: ${r.name} (${r.seq})`, date, time: null, businessId: r.business_id, movable: false })
    })
  }
  // Renewals: 30 days before a retainer ends.
  for (const r of db
    .prepare(
      `SELECT b.id, b.name, date(d.start_date, '+' || d.months || ' months') AS ends FROM deals d JOIN businesses b ON b.id = d.business_id
       WHERE d.monthly > 0 AND d.months IS NOT NULL AND date(d.start_date, '+' || d.months || ' months', '-30 days') BETWEEN ? AND ?`
    )
    .all(from, to) as { id: number; name: string; ends: string }[])
    out.push({ id: `renewal:${r.id}`, kind: 'renewal', title: `Renewal call: ${r.name} (ends ${r.ends})`, date: addDays(r.ends, -30), time: null, businessId: r.id, movable: false })
  // Note to-dos with dates.
  for (const r of db
    .prepare(`SELECT t.id, t.note_id, t.text, t.due_at, t.done, t.business_id FROM note_todos t WHERE substr(t.due_at, 1, 10) BETWEEN ? AND ?`)
    .all(from, to) as { id: number; note_id: number; text: string; due_at: string; done: number; business_id: number | null }[])
    out.push({
      id: `todo:${r.id}`,
      kind: 'todo',
      title: r.text,
      date: r.due_at.slice(0, 10),
      time: r.due_at.length > 10 ? r.due_at.slice(11, 16) : null,
      noteId: r.note_id,
      todoId: r.id,
      businessId: r.business_id,
      done: !!r.done,
      movable: true
    })
  // The owner's calendar (read-only).
  const days = Math.round((new Date(`${to}T12:00:00`).getTime() - new Date(`${from}T12:00:00`).getTime()) / 86400_000) + 1
  const meetings = await meetingsInRange(new Date(`${from}T00:00:00`), days)
  meetings.forEach((m, i) => {
    const s = m.allDay ? null : new Date(m.start)
    out.push({
      id: `ical:${i}:${m.start}`,
      kind: 'ical',
      title: m.title,
      date: m.allDay ? m.start.slice(0, 10) : localYmd(s!),
      time: s ? hm(s) : null,
      endTime: m.end ? hm(new Date(m.end)) : null,
      businessId: m.lead?.id ?? null,
      movable: false,
      url: m.joinUrl
    })
  })
  return out.sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
}

export interface MoveResult {
  /** What to call to undo. */
  undo: { id: string; date: string; time: string | null }
}

/** Drag-and-drop: reschedule a lead follow-up or a to-do. Returns how to undo. */
export function moveCalendarItem(id: string, date: string, time: string | null): MoveResult {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (time && !/^\d{2}:\d{2}$/.test(time))) throw new Error('Bad date')
  const db = getDb()
  const [kind, raw] = id.split(':')
  const n = Number(raw)
  if (kind === 'lead') {
    const r = db.prepare('SELECT follow_up_date AS d, follow_up_at AS at FROM crm WHERE business_id = ?').get(n) as { d: string | null; at: string | null }
    updateCrm(n, { followUpDate: date, followUpTime: time })
    return { undo: { id, date: r.d ?? date, time: r.at ? r.at.slice(11, 16) : null } }
  }
  if (kind === 'todo') {
    const r = db.prepare('SELECT due_at FROM note_todos WHERE id = ?').pluck().get(n) as string | null
    setTodoDue(n, time ? `${date}T${time}` : date)
    return { undo: { id, date: (r ?? date).slice(0, 10), time: r && r.length > 10 ? r.slice(11, 16) : null } }
  }
  throw new Error('This item can’t be moved here.')
}

/** Change a to-do's date (also in the note text, so the note and Calendar agree). */
export function setTodoDue(todoId: number, due: string | null): void {
  const db = getDb()
  db.prepare('UPDATE note_todos SET due_at = ? WHERE id = ?').run(due, todoId)
  const t = db.prepare('SELECT note_id, block_id FROM note_todos WHERE id = ?').get(todoId) as { note_id: number; block_id: string } | undefined
  if (!t) return
  const note = db.prepare('SELECT content_json FROM notes WHERE id = ?').pluck().get(t.note_id) as string
  try {
    const doc = JSON.parse(note) as { blocks?: { id: string; text: string; due?: string | null }[] }
    const b = doc.blocks?.find((x) => x.id === t.block_id)
    if (b) {
      b.due = due
      b.text = b.text.replace(/\s*@\S+(\s+\d{1,2}(:\d{2})?\s*(am|pm))?\s*$/i, '').trimEnd()
      db.prepare("UPDATE notes SET content_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(doc), t.note_id)
    }
  } catch {
    /* leave the note as is */
  }
}

export function setTodoDone(todoId: number, done: boolean): void {
  const db = getDb()
  db.prepare('UPDATE note_todos SET done = ? WHERE id = ?').run(done ? 1 : 0, todoId)
  const t = db.prepare('SELECT note_id, block_id FROM note_todos WHERE id = ?').get(todoId) as { note_id: number; block_id: string } | undefined
  if (!t) return
  const note = db.prepare('SELECT content_json FROM notes WHERE id = ?').pluck().get(t.note_id) as string
  try {
    const doc = JSON.parse(note) as { blocks?: { id: string; checked?: boolean }[] }
    const b = doc.blocks?.find((x) => x.id === t.block_id)
    if (b) {
      b.checked = done
      db.prepare("UPDATE notes SET content_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(doc), t.note_id)
    }
  } catch {
    /* ignore */
  }
}
