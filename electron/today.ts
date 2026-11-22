// "What to do today": follow-ups due and overdue, and hot new leads (score 70+ never called).
// Used by the Home screen, the tray menu and the morning notification.

import { todosDue } from './notes'
import { getDb } from './db'
import { todayLocal } from './db/crm'
import { CLOSED_STATUSES, OPEN_STATUSES, SERVICES } from '@shared/insights'
import { getSettings } from './settings'
import type { TodayPlan, TodayTask } from '@shared/insights'

export const HOT_SCORE = 70

/** Part C tasks for today: re-engage (Not now / Unreachable dates), stuck proposals, renewals. */
export function todayTasks(): TodayTask[] {
  const db = getDb()
  const today = todayLocal()
  const c = getSettings().crm
  const out: TodayTask[] = []
  for (const r of db
    .prepare(
      `SELECT b.id, b.name, cr.status FROM crm cr JOIN businesses b ON b.id = cr.business_id
       WHERE cr.status IN ('Not now', 'Unreachable') AND cr.follow_up_date IS NOT NULL AND cr.follow_up_date <= ? AND b.excluded_reason IS NULL ORDER BY cr.follow_up_date`
    )
    .all(today) as { id: number; name: string; status: string }[])
    out.push({
      kind: r.status === 'Not now' ? 'reengage' : 'unreachable_retry',
      businessId: r.id,
      name: r.name,
      text: r.status === 'Not now' ? 'Re-engage: the date they asked for has come' : 'One more try (was unreachable)'
    })
  for (const r of db
    .prepare(
      `SELECT bid AS id, name FROM (
         SELECT b.id AS bid, b.name, COALESCE((SELECT MAX(at) FROM status_changes WHERE business_id = b.id AND to_status = 'Proposal sent'), replace(cr.updated_at, ' ', 'T') || 'Z') AS sent
         FROM crm cr JOIN businesses b ON b.id = cr.business_id WHERE cr.status = 'Proposal sent' AND b.excluded_reason IS NULL)
       WHERE sent <= strftime('%Y-%m-%dT%H:%M:%fZ','now', ?) AND NOT EXISTS (SELECT 1 FROM call_logs cl WHERE cl.business_id = bid AND cl.at > sent)`
    )
    .all(`-${c.proposalStaleDays} days`) as { id: number; name: string }[])
    out.push({ kind: 'proposal', businessId: r.id, name: r.name, text: `Follow up on proposal (no reply for ${c.proposalStaleDays}+ days)` })
  for (const r of db
    .prepare(
      `SELECT b.id, b.name, d.services_json, date(d.start_date, '+' || d.months || ' months') AS ends FROM deals d JOIN businesses b ON b.id = d.business_id
       WHERE d.monthly > 0 AND d.months IS NOT NULL AND date(d.start_date, '+' || d.months || ' months') BETWEEN ? AND date(?, ?)`
    )
    .all(today, today, `+${c.renewalDays} days`) as { id: number; name: string; services_json: string; ends: string }[]) {
    let have: string[] = []
    try {
      have = JSON.parse(r.services_json)
    } catch {
      have = []
    }
    const extra = SERVICES.filter((s) => !have.some((h) => h.toLowerCase().includes(s.split(' ')[0].toLowerCase()))).slice(0, 2)
    out.push({ kind: 'renewal', businessId: r.id, name: r.name, text: `Renewal / upsell call — retainer ends ${r.ends}${extra.length ? `; they don't have: ${extra.join(', ')}` : ''}` })
  }
  for (const t of todosDue()) out.push({ kind: 'todo', businessId: 0, noteId: t.noteId, name: 'To-do', text: `${t.text}${t.due.length > 10 ? ` (${t.due.slice(11, 16)})` : ''}` })
  return out
}

/** Open leads with no follow-up date and no active sequence (Part C: every open lead needs a next step). */
export function leadsWithoutNextStep(limit = 10): { id: number; name: string; status: string }[] {
  const open = OPEN_STATUSES.map(() => '?').join(',')
  return getDb()
    .prepare(
      `SELECT b.id, b.name, cr.status FROM crm cr JOIN businesses b ON b.id = cr.business_id
       WHERE cr.status IN (${open}) AND cr.follow_up_date IS NULL AND b.excluded_reason IS NULL
         AND b.id NOT IN (SELECT business_id FROM sequence_runs WHERE status = 'active') ORDER BY cr.updated_at DESC LIMIT ?`
    )
    .all(...OPEN_STATUSES, limit) as { id: number; name: string; status: string }[]
}

export function todayPlan(): TodayPlan {
  const db = getDb()
  const today = todayLocal()
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  const n = (sql: string, ...args: unknown[]) => (db.prepare(sql).pluck().get(...args) as number) ?? 0
  const hotSql = `FROM lead_insights li JOIN businesses b ON b.id = li.business_id JOIN crm c ON c.business_id = b.id
     WHERE li.callable = 1 AND c.status = 'New' AND li.opportunity_score >= ? AND b.excluded_reason IS NULL`
  return {
    overdue: n(`SELECT COUNT(*) FROM crm WHERE follow_up_date IS NOT NULL AND follow_up_date < ? AND status NOT IN (${closed}) AND business_id IN (SELECT id FROM businesses WHERE excluded_reason IS NULL)`, today, ...CLOSED_STATUSES),
    dueToday: n(`SELECT COUNT(*) FROM crm WHERE follow_up_date = ? AND status NOT IN (${closed}) AND business_id IN (SELECT id FROM businesses WHERE excluded_reason IS NULL)`, today, ...CLOSED_STATUSES),
    hotNew: n(`SELECT COUNT(*) ${hotSql}`, HOT_SCORE),
    hotLeads: db
      .prepare(`SELECT b.id, b.name, b.area, li.opportunity_score AS score ${hotSql} ORDER BY li.opportunity_score DESC, b.id LIMIT 5`)
      .all(HOT_SCORE) as TodayPlan['hotLeads'],
    changes: n(`SELECT COUNT(*) FROM lead_changes WHERE good_for_us = 1 AND seen = 0 AND at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-14 days')`),
    recentChanges: db
      .prepare(
        `SELECT lc.id, lc.business_id AS businessId, b.name, lc.text, lc.opener FROM lead_changes lc JOIN businesses b ON b.id = lc.business_id
         LEFT JOIN crm c ON c.business_id = b.id LEFT JOIN lead_insights li ON li.business_id = b.id
         WHERE lc.good_for_us = 1 AND lc.seen = 0 AND lc.at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-14 days')
           AND b.excluded_reason IS NULL AND COALESCE(c.status, 'New') NOT IN ('Won', 'Lost')
         ORDER BY COALESCE(li.opportunity_score, 0) DESC, lc.id DESC LIMIT 8`
      )
      .all() as TodayPlan['recentChanges'],
    tasks: todayTasks(),
    noNextStep: leadsWithoutNextStep()
  }
}

/** One sentence for notifications and the tray, or null when there is nothing to do. */
export function todaySentence(p: TodayPlan = todayPlan()): string | null {
  const parts: string[] = []
  const due = p.overdue + p.dueToday
  if (due) parts.push(`${due} follow-up${due === 1 ? '' : 's'} to call today${p.overdue ? ` (${p.overdue} overdue)` : ''}`)
  if (p.hotNew) parts.push(`${p.hotNew} hot new lead${p.hotNew === 1 ? '' : 's'} (score ${HOT_SCORE}+)`)
  if (p.changes) parts.push(`${p.changes} change${p.changes === 1 ? '' : 's'} on your leads (new reasons to call)`)
  return parts.length ? parts.join(' · ') : null
}
