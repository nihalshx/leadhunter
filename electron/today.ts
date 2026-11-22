// "What to do today": follow-ups due and overdue, and hot new leads (score 70+ never called).
// Used by the Home screen, the tray menu and the morning notification.

import { getDb } from './db'
import { todayLocal } from './db/crm'
import { CLOSED_STATUSES } from '@shared/insights'
import type { TodayPlan } from '@shared/insights'

export const HOT_SCORE = 70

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
      .all() as TodayPlan['recentChanges']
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
