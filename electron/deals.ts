// Deals won: what you sold, the one-time amount and the monthly retainer. Powers the revenue
// numbers on Home and "which business types and areas convert best".

import { getDb } from './db'
import { todayLocal, updateCrm } from './db/crm'
import type { Deal, RevenueSummary } from '@shared/deals'

interface Row {
  business_id: number
  services_json: string
  one_time: number
  monthly: number
  months: number | null
  start_date: string
  notes: string
}

const toDeal = (r: Row): Deal => {
  let services: string[] = []
  try {
    services = JSON.parse(r.services_json)
  } catch {
    services = []
  }
  return {
    businessId: r.business_id,
    services,
    oneTime: r.one_time,
    monthly: r.monthly,
    months: r.months,
    startDate: r.start_date,
    notes: r.notes
  }
}

export function getDeal(businessId: number): Deal | null {
  const r = getDb().prepare('SELECT * FROM deals WHERE business_id = ?').get(businessId) as Row | undefined
  return r ? toDeal(r) : null
}

const money = (n: unknown) => Math.max(0, Math.min(1e10, Math.round(Number(n) || 0)))

/** Save the deal and mark the lead as Won. */
export function saveDeal(d: Deal): Deal {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(d.startDate) ? d.startDate : todayLocal()
  const months = d.months == null || d.months === ('' as unknown) ? null : Math.max(1, Math.min(120, Math.round(Number(d.months)) || 1))
  const services = (Array.isArray(d.services) ? d.services : [])
    .map((s) => String(s).slice(0, 80))
    .filter(Boolean)
    .slice(0, 20)
  getDb()
    .prepare(
      `INSERT INTO deals (business_id, services_json, one_time, monthly, months, start_date, notes) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(business_id) DO UPDATE SET services_json = excluded.services_json, one_time = excluded.one_time, monthly = excluded.monthly,
         months = excluded.months, start_date = excluded.start_date, notes = excluded.notes, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`
    )
    .run(d.businessId, JSON.stringify(services), money(d.oneTime), money(d.monthly), months, start, String(d.notes ?? '').slice(0, 2000))
  const status = getDb().prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(d.businessId)
  if (status !== 'Won') updateCrm(d.businessId, { status: 'Won', followUpDate: null })
  return getDeal(d.businessId)!
}

export function deleteDeal(businessId: number): void {
  getDb().prepare('DELETE FROM deals WHERE business_id = ?').run(businessId)
}

// ---------- Revenue ----------

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
/** Is the retainer running in month `key` (YYYY-MM)? */
function runsIn(deal: Deal, key: string): boolean {
  if (!deal.monthly) return false
  const start = deal.startDate.slice(0, 7)
  if (key < start) return false
  if (deal.months == null) return true
  const [y, m] = start.split('-').map(Number)
  const end = new Date(y, m - 1 + deal.months - 1, 1)
  return key <= monthKey(end)
}

export function revenueSummary(): RevenueSummary {
  const db = getDb()
  const deals = (db.prepare("SELECT d.* FROM deals d JOIN crm c ON c.business_id = d.business_id WHERE c.status = 'Won'").all() as Row[]).map(toDeal)
  const now = new Date()
  const thisKey = monthKey(now)
  const months: RevenueSummary['months'] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const key = monthKey(d)
    months.push({
      month: key,
      label: d.toLocaleDateString('en-IN', { month: 'short' }),
      oneTime: deals.filter((x) => x.startDate.slice(0, 7) === key).reduce((s, x) => s + x.oneTime, 0),
      recurring: deals.filter((x) => runsIn(x, key)).reduce((s, x) => s + x.monthly, 0)
    })
  }
  const cur = months[months.length - 1]
  // Everything earned so far: one-time + each retainer month from its start until now (or its end).
  let allTime = 0
  for (const x of deals) {
    if (x.startDate.slice(0, 7) <= thisKey) allTime += x.oneTime
    if (x.monthly) {
      const [y, m] = x.startDate.split('-').map(Number)
      for (let k = 0; k < 240; k++) {
        const key = monthKey(new Date(y, m - 1 + k, 1))
        if (key > thisKey || !runsIn(x, key)) break
        allTime += x.monthly
      }
    }
  }

  // Conversion by business type and by area.
  const rows = db
    .prepare(
      `SELECT b.id, COALESCE(NULLIF(TRIM(b.category), ''), 'Other') AS type, COALESCE(NULLIF(TRIM(b.area), ''), NULLIF(TRIM(b.city), ''), 'Unknown') AS area, c.status
       FROM businesses b LEFT JOIN crm c ON c.business_id = b.id`
    )
    .all() as {
    id: number
    type: string
    area: string
    status: string | null
  }[]
  const value = new Map(deals.map((x) => [x.businessId, x.oneTime + x.monthly * (x.months ?? 12)]))
  const group = (kind: 'type' | 'area') => {
    const m = new Map<string, { leads: number; won: number; revenue: number }>()
    for (const r of rows) {
      const k = kind === 'type' ? r.type : r.area
      const g = m.get(k) ?? { leads: 0, won: 0, revenue: 0 }
      g.leads++
      if (r.status === 'Won') {
        g.won++
        g.revenue += value.get(r.id) ?? 0
      }
      m.set(k, g)
    }
    return [...m.entries()].map(([name, g]) => ({
      kind,
      name,
      ...g,
      rate: g.leads ? g.won / g.leads : 0
    }))
  }
  const best = [...group('type'), ...group('area')]
    .filter((g) => g.won > 0 && g.leads >= 3)
    .sort((a, b) => b.revenue - a.revenue || b.rate - a.rate)
    .slice(0, 6)

  return {
    thisMonth: cur.oneTime + cur.recurring,
    mrr: deals.filter((x) => runsIn(x, thisKey)).reduce((s, x) => s + x.monthly, 0),
    allTime,
    wonCount: (db.prepare("SELECT COUNT(*) FROM crm WHERE status = 'Won'").pluck().get() as number) ?? 0,
    months,
    best
  }
}
