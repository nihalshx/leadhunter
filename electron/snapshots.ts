// Business snapshots: a small record of a lead's public signals at a moment in time (rating,
// review count, website up, ads running, Instagram activity). Comparing snapshots shows what
// changed ("got 30 new reviews", "started running ads"). A snapshot is only saved when
// something changed since the last one, and after a year old ones are thinned to one a month.

import { getDb } from './db'

export interface SnapshotFields {
  rating: number | null
  reviewCount: number | null
  latestReviewAt: string | null
  hasWebsite: boolean | null
  websiteReachable: boolean | null
  runningAds: boolean | null
  adlibActiveAds: number | null
  igActive: boolean | null
  igFollowers: number | null
}

export interface Snapshot extends SnapshotFields {
  id: number
  businessId: number
  takenAt: string
  source: string
}

export type SnapshotSource = 'search' | 'recheck' | 'rival_refresh' | 'reviews' | 'ads'

const KEYS: (keyof SnapshotFields)[] = ['rating', 'reviewCount', 'latestReviewAt', 'hasWebsite', 'websiteReachable', 'runningAds', 'adlibActiveAds', 'igActive', 'igFollowers']

const json = (s: unknown): Record<string, unknown> => {
  try {
    return s ? (JSON.parse(String(s)) as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}
const bool = (v: unknown): boolean | null => (v == null ? null : !!v)

const UNIT_DAYS: Record<string, number> = { minute: 0, hour: 0, day: 1, week: 7, month: 30, year: 365 }
/** "2 weeks ago" (as Google shows it) → an approximate date 'YYYY-MM-DD', counted back from `base`. */
export function approxDateFromAgo(when: string, base = new Date()): string | null {
  const m = when.toLowerCase().match(/(a|an|one|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago/)
  if (!m) return null
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1
  const d = new Date(base.getTime() - n * UNIT_DAYS[m[2]] * 86400_000)
  return d.toISOString().slice(0, 10)
}

/** What the database knows about a lead right now. */
export function currentFields(businessId: number): SnapshotFields | null {
  const db = getDb()
  const b = db.prepare('SELECT rating, review_count, website_url FROM businesses WHERE id = ?').get(businessId) as
    | { rating: number | null; review_count: number | null; website_url: string | null }
    | undefined
  if (!b) return null
  const wa = db.prepare('SELECT data_json FROM website_audits WHERE business_id = ?').pluck().get(businessId)
  const ig = db.prepare("SELECT status, data_json FROM instagram_audits WHERE business_id = ? AND status NOT IN ('not_checked')").get(businessId) as
    | { status: string; data_json: string }
    | undefined
  const rc = db.prepare("SELECT reviews_json, checked_at FROM review_checks WHERE business_id = ? AND status = 'ok'").get(businessId) as
    | { reviews_json: string; checked_at: string }
    | undefined
  const site = wa ? json(wa) : null
  const igData = ig ? json(ig.data_json) : null
  let latestReviewAt: string | null = null
  if (rc) {
    try {
      const base = new Date(rc.checked_at)
      const list = JSON.parse(rc.reviews_json) as { when?: string }[]
      latestReviewAt = list.map((r) => approxDateFromAgo(r.when ?? '', base)).filter((d): d is string => !!d).sort().pop() ?? null
    } catch {
      /* ignore */
    }
  }
  return {
    rating: b.rating ?? null,
    reviewCount: b.review_count ?? null,
    latestReviewAt,
    hasWebsite: !!b.website_url,
    websiteReachable: site ? bool(site.reachable) : null,
    runningAds: site ? bool(site.runningAds) : null,
    adlibActiveAds: null,
    igActive: igData && igData.inactive != null ? !igData.inactive : null,
    igFollowers: igData && typeof igData.followers === 'number' ? (igData.followers as number) : null
  }
}

function rowToSnapshot(r: Record<string, unknown>): Snapshot {
  return {
    id: r.id as number,
    businessId: r.business_id as number,
    takenAt: r.taken_at as string,
    source: r.source as string,
    rating: (r.rating as number | null) ?? null,
    reviewCount: (r.review_count as number | null) ?? null,
    latestReviewAt: (r.latest_review_at as string | null) ?? null,
    hasWebsite: bool(r.has_website),
    websiteReachable: bool(r.website_reachable),
    runningAds: bool(r.running_ads),
    adlibActiveAds: (r.adlib_active_ads as number | null) ?? null,
    igActive: bool(r.ig_active),
    igFollowers: (r.ig_followers as number | null) ?? null
  }
}

export function latestSnapshot(businessId: number): Snapshot | null {
  const r = getDb().prepare('SELECT * FROM business_snapshots WHERE business_id = ? ORDER BY taken_at DESC, id DESC LIMIT 1').get(businessId) as
    | Record<string, unknown>
    | undefined
  return r ? rowToSnapshot(r) : null
}

export function listSnapshots(businessId: number): Snapshot[] {
  return (getDb().prepare('SELECT * FROM business_snapshots WHERE business_id = ? ORDER BY taken_at, id').all(businessId) as Record<string, unknown>[]).map(
    rowToSnapshot
  )
}

/**
 * Save a snapshot of the lead's current signals. `extra` fills in values the database does not
 * hold (e.g. Ad Library counts). Unknown values (null) are carried over from the last snapshot.
 * Returns the new snapshot id, or null when nothing changed.
 */
export function takeSnapshot(businessId: number, source: SnapshotSource, extra: Partial<SnapshotFields> = {}): number | null {
  const now = currentFields(businessId)
  if (!now) return null
  const prev = latestSnapshot(businessId)
  const next: SnapshotFields = { ...now }
  for (const k of KEYS) {
    if (extra[k] !== undefined) (next as unknown as Record<string, unknown>)[k] = extra[k]
    if (next[k] == null && prev && prev[k] != null) (next as unknown as Record<string, unknown>)[k] = prev[k]
  }
  if (prev && KEYS.every((k) => prev[k] === next[k])) return null
  if (!prev && KEYS.every((k) => next[k] == null)) return null
  const b = (v: boolean | null) => (v == null ? null : v ? 1 : 0)
  return getDb()
    .prepare(
      `INSERT INTO business_snapshots (business_id, source, rating, review_count, latest_review_at, has_website, website_reachable, running_ads, adlib_active_ads, ig_active, ig_followers)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      businessId,
      source,
      next.rating,
      next.reviewCount,
      next.latestReviewAt,
      b(next.hasWebsite),
      b(next.websiteReachable),
      b(next.runningAds),
      next.adlibActiveAds,
      b(next.igActive),
      next.igFollowers
    ).lastInsertRowid as number
}

/** Snapshots for many leads at once (after a search). Returns how many were saved. */
export function takeSnapshots(businessIds: number[], source: SnapshotSource): number {
  const db = getDb()
  let n = 0
  db.transaction(() => {
    for (const id of businessIds) if (takeSnapshot(id, source) != null) n++
  })()
  return n
}

/** Keep everything from the last 12 months; before that, keep only the last snapshot of each month. */
export function compactSnapshots(): number {
  return getDb()
    .prepare(
      `DELETE FROM business_snapshots WHERE taken_at < datetime('now', '-12 months') AND id NOT IN (
         SELECT MAX(id) FROM business_snapshots WHERE taken_at < datetime('now', '-12 months')
         GROUP BY business_id, strftime('%Y-%m', taken_at))`
    )
    .run().changes
}
