// Weekly report: calls, meetings, new leads, leads moved forward, proposals and money won —
// this week (so far) or last week, next to the week before. Shown on Home and sent on Monday
// mornings (desktop note + Telegram, if switched on).

import { getDb } from './db'
import { getActivity } from './activity'
import { formatMoney } from '@shared/money'
import { getSettings } from './settings'
import type { WeekNumbers, WeeklyReport } from '@shared/report'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12)

function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
  return addDays(x, -((x.getDay() + 6) % 7))
}

function numbers(from: string, to: string): WeekNumbers {
  const db = getDb()
  const n = (sql: string, ...a: unknown[]) => (db.prepare(sql).pluck().get(...a) as number | null) ?? 0
  const inRange = (col: string) => `date(${col}, 'localtime') BETWEEN ? AND ?`
  // A lead "became X" this week: a status change to X, or a call logged with that outcome (older data).
  const became = (status: string) =>
    n(
      `SELECT COUNT(*) FROM (SELECT business_id FROM status_changes WHERE to_status = ? AND ${inRange('at')}
         UNION SELECT business_id FROM call_logs WHERE outcome = ? AND ${inRange('at')})`,
      status,
      from,
      to,
      status,
      from,
      to
    )
  const deals = db.prepare(`SELECT COALESCE(SUM(one_time), 0) AS o, COALESCE(SUM(monthly), 0) AS m FROM deals WHERE ${inRange('created_at')}`).get(from, to) as { o: number; m: number }
  const prop = db.prepare(`SELECT COUNT(*) AS c, COALESCE(SUM(one_time + monthly), 0) AS v FROM proposals WHERE ${inRange('created_at')}`).get(from, to) as { c: number; v: number }
  return {
    calls: n(`SELECT COUNT(*) FROM call_logs WHERE ${inRange('at')}`, from, to),
    meetings: n(`SELECT COUNT(*) FROM meetings WHERE status != 'failed' AND ${inRange('started_at')}`, from, to),
    activeDays: n(
      `SELECT COUNT(*) FROM (SELECT date(at, 'localtime') AS d FROM call_logs WHERE ${inRange('at')} UNION SELECT date(started_at, 'localtime') FROM meetings WHERE status != 'failed' AND ${inRange('started_at')})`,
      from,
      to,
      from,
      to
    ),
    newLeads: n(`SELECT COUNT(*) FROM businesses WHERE excluded_reason IS NULL AND ${inRange('created_at')}`, from, to),
    searches: n(`SELECT COUNT(*) FROM searches WHERE ${inRange('created_at')}`, from, to),
    interested: became('Interested'),
    meetingSet: became('Meeting set'),
    won: became('Won'),
    proposals: prop.c,
    proposalValue: prop.v,
    wonOneTime: deals.o,
    wonMonthly: deals.m
  }
}

const money = (n: number) => formatMoney(n, getSettings().agency.currency)

const fmtDay = (s: string, opts: Intl.DateTimeFormatOptions) => new Date(s + 'T12:00').toLocaleDateString('en-IN', opts)

export function weeklyReport(offset = 0): WeeklyReport {
  const today = new Date()
  const start = addDays(mondayOf(today), -7 * Math.max(0, Math.min(52, offset)))
  const end = offset === 0 ? new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12) : addDays(start, 6)
  const days = Math.round((end.getTime() - start.getTime()) / 86400000)
  const from = ymd(start)
  const to = ymd(end)
  const now = numbers(from, to)
  const before = numbers(ymd(addDays(start, -7)), ymd(addDays(start, -7 + days)))
  const best = getDb()
    .prepare(`SELECT date(at, 'localtime') AS d, COUNT(*) AS c FROM call_logs WHERE date(at, 'localtime') BETWEEN ? AND ? GROUP BY d ORDER BY c DESC, d LIMIT 1`)
    .get(from, to) as { d: string; c: number } | undefined
  const followUpsNextWeek = (getDb()
    .prepare(`SELECT COUNT(*) FROM crm WHERE follow_up_date BETWEEN ? AND ? AND status NOT IN ('Won', 'Lost', 'Not interested')`)
    .pluck()
    .get(ymd(addDays(end, 1)), ymd(addDays(end, 7))) as number) ?? 0
  const streak = getActivity(8).currentStreak
  const sameMonth = start.getMonth() === end.getMonth()
  const label = `${fmtDay(from, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })}–${fmtDay(to, { day: 'numeric', month: 'short' })}`

  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`
  const change = (a: number, b: number) => (b === 0 ? (a > 0 ? ' (up from 0)' : '') : a === b ? ' (same as the week before)' : ` (${a > b ? 'up' : 'down'} from ${b})`)
  const highlights: string[] = []
  highlights.push(`${plural(now.calls, 'call')} logged${change(now.calls, before.calls)}${now.activeDays ? ` on ${plural(now.activeDays, 'day')}` : ''}.`)
  if (now.meetings) highlights.push(`${plural(now.meetings, 'meeting')} recorded.`)
  const moved = [now.interested && `${now.interested} interested`, now.meetingSet && `${plural(now.meetingSet, 'meeting')} set`, now.won && `${now.won} won`].filter(Boolean)
  if (moved.length) highlights.push(`Leads moved forward: ${moved.join(', ')}.`)
  if (now.wonOneTime || now.wonMonthly)
    highlights.push(`New business: ${[now.wonOneTime && `${money(now.wonOneTime)} one-time`, now.wonMonthly && `${money(now.wonMonthly)}/month`].filter(Boolean).join(' + ')}.`)
  if (now.proposals) highlights.push(`${plural(now.proposals, 'proposal')} sent${now.proposalValue ? ` (${money(now.proposalValue)})` : ''}.`)
  if (now.newLeads) highlights.push(`${plural(now.newLeads, 'new lead')} found${now.searches ? ` in ${plural(now.searches, 'search')}` : ''}.`)
  if (best && best.c > 1) highlights.push(`Best day: ${fmtDay(best.d, { weekday: 'long' })} with ${best.c} calls.`)
  if (streak > 1) highlights.push(`Current streak: ${streak} days in a row.`)
  if (followUpsNextWeek) highlights.push(`${plural(followUpsNextWeek, 'follow-up')} planned for the next 7 days.`)
  // Part C: why leads were lost, and won vs lost by kind of business (last 90 days).
  const reasons = getDb()
    .prepare(
      `SELECT lost_reason AS r, COUNT(*) AS n FROM crm WHERE lost_reason IS NOT NULL AND status IN ('Lost', 'Not interested', 'Not now')
         AND updated_at >= datetime('now', '-90 days') GROUP BY lost_reason ORDER BY n DESC LIMIT 3`
    )
    .all() as { r: string; n: number }[]
  if (reasons.length) highlights.push(`Top reasons for no (90 days): ${reasons.map((x) => `${x.r.toLowerCase()} (${x.n})`).join(', ')}.`)
  const byNiche = getDb()
    .prepare(
      `SELECT COALESCE(b.category, 'Other') AS niche, SUM(c.status = 'Won') AS won, SUM(c.status IN ('Lost', 'Not interested')) AS lost
       FROM crm c JOIN businesses b ON b.id = c.business_id WHERE c.updated_at >= datetime('now', '-90 days') AND c.status IN ('Won', 'Lost', 'Not interested')
       GROUP BY niche ORDER BY won DESC, lost DESC LIMIT 3`
    )
    .all() as { niche: string; won: number; lost: number }[]
  if (byNiche.length) highlights.push(`Won vs lost by kind (90 days): ${byNiche.map((x) => `${x.niche} ${x.won}–${x.lost}`).join(', ')}.`)

  const title = offset === 0 ? `This week so far (${label})` : `Your week (${label})`
  return {
    offset,
    from,
    to,
    label,
    now,
    before,
    bestDay: best ? { date: best.d, calls: best.c } : null,
    streak,
    followUpsNextWeek,
    highlights,
    text: `NextLead — ${title}\n${highlights.map((h) => `• ${h}`).join('\n')}`
  }
}
