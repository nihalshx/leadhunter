// Pipeline board data: every lead grouped by status, with deal / proposal values.

import { getDb } from './db'
import { normalisePhone } from './phone'
import { CRM_STATUSES } from '@shared/leads'
import type { PipelineCard, PipelineColumn, PipelineQuery } from '@shared/pipeline'

export function pipeline(q: PipelineQuery = {}): PipelineColumn[] {
  const where: string[] = []
  const args: unknown[] = []
  const text = String(q.search ?? '').trim()
  if (text) {
    where.push("(b.name LIKE ? OR IFNULL(b.area, '') LIKE ? OR IFNULL(b.category, '') LIKE ? OR IFNULL(b.city, '') LIKE ?)")
    const like = `%${text}%`
    args.push(like, like, like, like)
  }
  if (q.searchId) {
    where.push('b.id IN (SELECT business_id FROM search_results WHERE search_id = ?)')
    args.push(Number(q.searchId))
  }
  const rows = getDb()
    .prepare(
      `SELECT b.id, b.name, COALESCE(NULLIF(b.area, ''), b.city) AS area, b.category, COALESCE(li.opportunity_score, 0) AS score,
         COALESCE(c.status, 'New') AS status, c.follow_up_date, c.updated_at, p.e164, p.raw,
         d.one_time AS d_one, d.monthly AS d_month, d.months AS d_months,
         (SELECT one_time + 12 * monthly FROM proposals WHERE business_id = b.id ORDER BY id DESC LIMIT 1) AS p_value,
         (SELECT s.name FROM sequence_runs r JOIN sequences s ON s.id = r.sequence_id WHERE r.business_id = b.id AND r.status = 'active' LIMIT 1) AS seq
       FROM businesses b
       LEFT JOIN crm c ON c.business_id = b.id
       LEFT JOIN lead_insights li ON li.business_id = b.id
       LEFT JOIN deals d ON d.business_id = b.id
       LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL ORDER BY is_primary DESC, id LIMIT 1)
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY score DESC, b.id`
    )
    .all(...args) as any[]
  const limit = Math.max(10, Math.min(500, Number(q.limit) || 60))
  const cols = new Map<string, PipelineColumn>(CRM_STATUSES.map((s) => [s, { status: s, count: 0, value: 0, cards: [] }]))
  for (const r of rows) {
    const col = cols.get(r.status) ?? cols.get('New')!
    const deal = r.d_one != null ? r.d_one + r.d_month * (r.d_months ?? 12) : null
    const value = deal ?? r.p_value ?? 0
    col.count++
    col.value += value
    if (col.cards.length >= limit) continue
    const card: PipelineCard = {
      id: r.id,
      name: r.name,
      area: r.area,
      category: r.category,
      score: r.score,
      followUpDate: r.follow_up_date,
      phoneDisplay: r.e164 ? (normalisePhone(r.e164)?.display ?? r.raw) : null,
      value,
      valueKind: deal != null ? 'deal' : r.p_value != null ? 'proposal' : null,
      sequence: r.seq,
      updatedAt: r.updated_at
    }
    col.cards.push(card)
  }
  return [...cols.values()]
}
