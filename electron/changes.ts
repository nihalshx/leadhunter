// What changed on a lead since its last check: a fresh reason to call (website went down,
// stopped running ads, Instagram went quiet…). Recorded whenever a lead's website or
// Instagram is checked again — by a re-check schedule, a new search or "Check now".

import { getDb } from './db'
import { emitEvent } from './events'
import type { WebsiteAudit } from '@shared/website'
import type { AdsState } from '@shared/insights'
import type { LeadChange } from '@shared/schedules'

interface Change {
  kind: string
  text: string
  /** true = a new opportunity for the agency; false = the lead fixed something. */
  good: boolean
}

function parse<T>(json: string | null | undefined): T | null {
  if (!json) return null
  try {
    return JSON.parse(json) as T
  } catch {
    return null
  }
}

function record(businessId: number, changes: Change[]): void {
  if (!changes.length) return
  const db = getDb()
  const add = db.prepare('INSERT INTO lead_changes (business_id, kind, text, good_for_us) VALUES (?, ?, ?, ?)')
  for (const c of changes) {
    add.run(businessId, c.kind, c.text, c.good ? 1 : 0)
    emitEvent('lead.changed', { businessId, kind: c.kind, text: c.text, goodForUs: c.good })
  }
}

/** The website audit saved before this one (call before overwriting it). */
export function previousWebsiteAudit(businessId: number): WebsiteAudit | null {
  const r = getDb().prepare('SELECT data_json FROM website_audits WHERE business_id = ?').get(businessId) as { data_json: string } | undefined
  return parse<WebsiteAudit>(r?.data_json)
}

/** Ads changes in three states (R3): only a real check can say "stopped". */
export function adsChanges(before: AdsState, after: AdsState): Change[] {
  if (before !== 'running' && after === 'running') return [{ kind: 'started_ads', text: 'Started running ads', good: true }]
  if (before === 'running' && after === 'none_found') return [{ kind: 'stopped_ads', text: 'No active ads found any more (stopped running ads)', good: true }]
  return []
}

/** Record ads changes for a lead (used by the Ad Library / Ads Transparency checks). */
export function recordAdsChange(businessId: number, before: AdsState, after: AdsState): void {
  record(businessId, adsChanges(before, after))
}

export function websiteChanges(before: WebsiteAudit | null, after: WebsiteAudit): Change[] {
  if (!before) return []
  // A blocked check (bot wall) tells us nothing new.
  if (after.blocked || before.blocked) return []
  const out: Change[] = []
  if (!before.hasWebsite && after.hasWebsite) out.push({ kind: 'new_website', text: 'Now has a website', good: false })
  if (before.hasWebsite && before.reachable && after.hasWebsite && !after.reachable) {
    out.push({ kind: 'website_down', text: "Website wasn't working when re-checked", good: true })
  }
  if (before.hasWebsite && !before.reachable && after.reachable) out.push({ kind: 'website_up', text: 'Website is working again', good: false })
  if (before.reachable && after.reachable) {
    if (!before.runningAds && after.runningAds) out.push({ kind: 'started_ads', text: 'Started running ads (Meta Pixel / Google Ads found)', good: true })
    // A removed pixel only makes ads "unknown" (R3): "stopped running ads" needs an ad check (adsChanges).
    if (!before.viewport && after.viewport) out.push({ kind: 'mobile_fixed', text: 'Website is now mobile-friendly', good: false })
    // Only when both builders were recognised: "Custom / unknown" can just mean the check saw less.
    const known = (c: string | undefined) => !!c && !/unknown/i.test(c)
    if (known(before.cms) && known(after.cms) && before.cms !== after.cms) out.push({ kind: 'redesign', text: `Website rebuilt (${before.cms} → ${after.cms})`, good: false })
  }
  return out
}

export function recordWebsiteChanges(businessId: number, before: WebsiteAudit | null, after: WebsiteAudit): void {
  record(businessId, websiteChanges(before, after))
}

interface IgState {
  status: string
  inactive?: boolean
  followers?: number | null
  lastPostAt?: string | null
}

export function previousInstagram(businessId: number): IgState | null {
  const r = getDb().prepare('SELECT status, data_json FROM instagram_audits WHERE business_id = ?').get(businessId) as
    | { status: string; data_json: string }
    | undefined
  if (!r) return null
  return { status: r.status, ...(parse<Omit<IgState, 'status'>>(r.data_json) ?? {}) }
}

export function instagramChanges(before: IgState | null, after: IgState): Change[] {
  if (!before || before.status !== 'checked' || after.status !== 'checked') return []
  const out: Change[] = []
  if (!before.inactive && after.inactive) out.push({ kind: 'instagram_quiet', text: 'Instagram went quiet (no post in 90 days)', good: true })
  if (before.inactive && !after.inactive) out.push({ kind: 'instagram_active', text: 'Posting on Instagram again', good: false })
  const a = before.followers ?? 0
  const b = after.followers ?? 0
  if (a >= 200 && b >= a * 1.3) out.push({ kind: 'followers_up', text: `Instagram followers grew from ${a} to ${b}`, good: false })
  return out
}

export function recordInstagramChanges(businessId: number, before: IgState | null, after: IgState): void {
  record(businessId, instagramChanges(before, after))
}

// ---------- Reading ----------

export function listChanges(opts: { businessId?: number; days?: number; limit?: number } = {}): LeadChange[] {
  const where: string[] = []
  const args: unknown[] = []
  if (opts.businessId) where.push('lc.business_id = ?'), args.push(opts.businessId)
  if (opts.days) where.push(`lc.at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`), args.push(`-${opts.days} days`)
  const rows = getDb()
    .prepare(
      `SELECT lc.id, lc.business_id, b.name, lc.at, lc.kind, lc.text, lc.good_for_us, lc.seen
       FROM lead_changes lc JOIN businesses b ON b.id = lc.business_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY lc.id DESC LIMIT ?`
    )
    .all(...args, opts.limit ?? 100) as any[]
  return rows.map((r) => ({
    id: r.id,
    businessId: r.business_id,
    name: r.name,
    at: r.at,
    kind: r.kind,
    text: r.text,
    goodForUs: !!r.good_for_us,
    seen: !!r.seen
  }))
}

export function markChangesSeen(ids?: number[]): void {
  if (!ids) getDb().prepare('UPDATE lead_changes SET seen = 1 WHERE seen = 0').run()
  else {
    const st = getDb().prepare('UPDATE lead_changes SET seen = 1 WHERE id = ?')
    for (const id of ids) st.run(id)
  }
}

/** Changes found since a time (used to summarise a re-check run). */
export function countChangesSince(iso: string): number {
  return (getDb().prepare('SELECT COUNT(*) FROM lead_changes WHERE at >= ?').pluck().get(iso) as number) ?? 0
}
