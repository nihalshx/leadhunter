// Keeping hot leads fresh without loading many pages (R1).
//
// "Hot" = Call back or Interested, in an active sequence, in today's call list, or one of the
// top 30 by score. Only hot leads (plus their 3 closest rivals) are refreshed in the background;
// everything else is checked when the owner opens the lead and presses a button.
//
// - Ratings: re-run the original area search and only read the results list (one page load for
//   dozens of businesses). Signed out, Google's list shows the rating but not the review count.
// - Review counts and latest review dates: read in the spare Google account's window
//   (persist:reviews), only for hot leads and their rivals, at most once a week each, capped per day.

import { getDb } from './db'
import { todayLocal } from './db/crm'
import { getSearchRecord } from './db/searches'
import { log } from './logger'
import { getSettings } from './settings'
import { pickRivals, planRivalRefresh, registerRivalTasks } from './rivals'
import { activeSequenceLeads } from './sequences'
import { readLeadReviews } from './reviews'
import { takeSnapshot } from './snapshots'
import { BlockedError, planTiles, searchArea, type MapsPlace } from './scrapers/maps'
import { googleSignedIn, GoogleCheckError, NotSignedInError } from './scrapers/reviews'
import { openUntil } from './tasks/health'
import { enqueue, localDay, registerTask, RetryLaterError, SourceCheckError, nudgeTasks } from './tasks/queue'
import { CLOSED_STATUSES } from '@shared/insights'
import type { BBox } from '@shared/jobs'

/** How long a value counts as fresh (days). */
export const FRESH_DAYS = { maps: 7, adlibrary: 14, reviews: 30, hotReviews: 7 } as const
export const TOP_BY_SCORE = 30
export const RIVALS_PER_LEAD = 3

export function hotLeadIds(): number[] {
  const db = getDb()
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  const ids = new Set<number>()
  const add = (xs: number[]) => xs.forEach((x) => ids.add(x))
  add(db.prepare("SELECT business_id FROM crm WHERE status IN ('Call back', 'Interested')").pluck().all() as number[])
  add([...activeSequenceLeads()])
  add(
    db
      .prepare(`SELECT business_id FROM crm WHERE follow_up_date IS NOT NULL AND follow_up_date <= ? AND status NOT IN (${closed})`)
      .pluck()
      .all(todayLocal(), ...CLOSED_STATUSES) as number[]
  )
  add(
    db
      .prepare(
        `SELECT li.business_id FROM lead_insights li LEFT JOIN crm c ON c.business_id = li.business_id
         WHERE COALESCE(c.status, 'New') NOT IN (${closed}) ORDER BY li.opportunity_score DESC, li.business_id LIMIT ?`
      )
      .pluck()
      .all(...CLOSED_STATUSES, TOP_BY_SCORE) as number[]
  )
  const excluded = new Set(db.prepare('SELECT id FROM businesses WHERE excluded_reason IS NOT NULL').pluck().all() as number[])
  return [...ids].filter((id) => !excluded.has(id))
}

/** The closest rivals that are doing better (or simply nearest) for one lead. */
export function rivalsFor(businessId: number, n = RIVALS_PER_LEAD): number[] {
  return pickRivals(businessId).slice(0, n)
}

/** Hot leads and their rivals, each once (rivals shared by several leads are refreshed once). */
export function refreshTargets(): { hot: number[]; all: number[] } {
  const hot = hotLeadIds()
  const all = new Set(hot)
  for (const id of hot) for (const r of rivalsFor(id)) all.add(r)
  return { hot, all: [...all] }
}

const olderThan = (iso: string | null | undefined, days: number) => !iso || Date.now() - new Date(iso.endsWith('Z') || iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z').getTime() > days * 86400_000

/** ISO week key like 2026-W47 (one area refresh per search per week). */
export function weekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - day)
  const y = t.getUTCFullYear()
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400_000 + 1) / 7)
  return `${y}-W${String(w).padStart(2, '0')}`
}

/** Queue this round of background refreshes. Returns what was added. */
export async function planRefresh(): Promise<{ reviewChecks: number; areaRefreshes: number }> {
  const out = { reviewChecks: 0, areaRefreshes: 0 }
  planReengageChecks()
  if (!getSettings().tasks.hotRefresh) return out
  const db = getDb()
  const { hot, all } = refreshTargets()
  if (!all.length) return out

  // Review counts + dates: only with the spare Google account signed in.
  if (await googleSignedIn()) {
    const checked = db.prepare('SELECT checked_at FROM review_checks WHERE business_id = ?').pluck()
    for (const id of all) {
      if (!olderThan(checked.get(id) as string | undefined, FRESH_DAYS.hotReviews)) continue
      if (enqueue('review_count', { businessId: id, dedupeKey: `review_count:${id}` }) != null) out.reviewChecks++
    }
  }

  // Ratings for everyone in the hot leads' areas: one list page per search, once a week.
  const searches = db
    .prepare(
      `SELECT DISTINCT b.first_search_id FROM businesses b WHERE b.first_search_id IS NOT NULL AND b.id IN (${hot.map(() => '?').join(',') || 'NULL'})`
    )
    .pluck()
    .all(...hot) as number[]
  for (const sid of searches.slice(0, 5)) {
    const rec = getSearchRecord(sid)
    if (!rec || rec.input.kind === 'recheck' || !Number.isFinite(rec.input.lat) || !Number.isFinite(rec.input.lng)) continue
    if (enqueue('area_refresh', { payload: { searchId: sid }, dedupeKey: `area_refresh:${sid}:${weekKey()}` }) != null) out.areaRefreshes++
  }
  const rivalRefreshes = planRivalRefresh(hot)
  if (rivalRefreshes) log.info(`Rival refresh planned: ${rivalRefreshes} place pages`)
  if (out.reviewChecks || out.areaRefreshes) {
    log.info(`Background refresh planned: ${out.reviewChecks} review checks, ${out.areaRefreshes} area refreshes`)
    nudgeTasks()
  }
  return out
}

// ---------- Applying a list-only refresh ----------

/** Update ratings (and review counts when Google shows them) for businesses we already have. */
export function applyListRefresh(places: Pick<MapsPlace, 'placeId' | 'rating' | 'reviewCount'>[]): number {
  const db = getDb()
  const find = db.prepare('SELECT id, rating, review_count FROM businesses WHERE place_id = ?')
  const upd = db.prepare("UPDATE businesses SET rating = COALESCE(?, rating), review_count = COALESCE(?, review_count), updated_at = datetime('now') WHERE id = ?")
  let changed = 0
  db.transaction(() => {
    for (const p of places) {
      if (!p.placeId) continue
      const b = find.get(p.placeId) as { id: number; rating: number | null; review_count: number | null } | undefined
      if (!b) continue
      if ((p.rating != null && p.rating !== b.rating) || (p.reviewCount != null && p.reviewCount !== b.review_count)) {
        upd.run(p.rating, p.reviewCount, b.id)
        changed++
      }
      takeSnapshot(b.id, 'rival_refresh')
    }
  })()
  return changed
}

// ---------- Task handlers ----------

/** Part C: before a Not now / Unreachable lead comes back, check its website, ads and reviews again. */
export function planReengageChecks(): number {
  const db = getDb()
  const ids = db
    .prepare(
      `SELECT business_id FROM crm WHERE status IN ('Not now', 'Unreachable') AND follow_up_date IS NOT NULL
         AND follow_up_date BETWEEN date('now', 'localtime') AND date('now', 'localtime', '+1 day')`
    )
    .pluck()
    .all() as number[]
  let n = 0
  for (const id of ids) if (enqueue('recheck_lead', { businessId: id, dedupeKey: `recheck_lead:${id}:${localDay()}` }) != null) n++
  return n
}

export function registerRefreshTasks(): void {
  registerTask('recheck_lead', {
    source: 'website',
    run: async (t) => {
      if (t.businessId == null) return
      const { auditWebsite, noWebsiteAudit } = await import('./scrapers/website')
      const { saveWebsiteAudit } = await import('./db/audits')
      const { scoreBusiness } = await import('./db/crm')
      const db = getDb()
      const b = db.prepare('SELECT website_url, country FROM businesses WHERE id = ?').get(t.businessId) as { website_url: string | null; country: string | null } | undefined
      if (!b) return
      const audit = b.website_url ? await auditWebsite(b.website_url, t.businessId) : noWebsiteAudit()
      saveWebsiteAudit(t.businessId, audit, b.country || getSettings().scraping.defaultRegion)
      takeSnapshot(t.businessId, 'recheck')
      scoreBusiness(t.businessId)
    }
  })
  registerTask('review_count', {
    source: 'maps_reviews',
    run: async (t) => {
      if (t.businessId == null) return
      if (!(await googleSignedIn())) throw new RetryLaterError('Sign in to Google (Settings → Google reviews) for review data.', 24 * 60)
      try {
        const r = await readLeadReviews(t.businessId)
        if (r.status === 'error') throw new RetryLaterError(r.error || 'Reading reviews failed', 6 * 60)
      } catch (err) {
        // readLeadReviews already paused the source on a Google check; just wait for the pause.
        if (err instanceof GoogleCheckError) {
          const until = openUntil('maps_reviews')
          throw new RetryLaterError(err.message, until ? Math.ceil((until.getTime() - Date.now()) / 60_000) : 6 * 60)
        }
        if (err instanceof NotSignedInError) throw new RetryLaterError(err.message, 24 * 60)
        throw err
      }
    }
  })

  registerTask('area_refresh', {
    source: 'maps',
    run: async (t) => {
      const rec = getSearchRecord(Number(t.payload.searchId))
      if (!rec || !Number.isFinite(rec.input.lat) || !Number.isFinite(rec.input.lng)) return
      const { lat, lng } = rec.input
      const bbox: BBox = rec.input.bbox ?? [lat - 0.02, lat + 0.02, lng - 0.02, lng + 0.02]
      const tile = planTiles(bbox, { lat, lng }, false)[0]
      const places: MapsPlace[] = []
      try {
        await searchArea(rec.input.niche, tile, {
          want: 120,
          checkpoint: () => {},
          log: (m) => log.info(`[area refresh ${rec.id}] ${m}`),
          onPlaces: (ps) => {
            places.push(...ps)
            return places.length
          }
        })
      } catch (err) {
        if (err instanceof BlockedError) throw new SourceCheckError(err.message)
        throw err
      }
      const changed = applyListRefresh(places)
      log.info(`Area refresh for “${rec.input.niche}” (${localDay()}): ${places.length} in the list, ${changed} changed`)
    }
  })
}

let timer: NodeJS.Timeout | null = null
export function startRefreshPlanner(): void {
  registerRefreshTasks()
  registerRivalTasks()
  const run = () => void planRefresh().catch((err) => log.warn('Planning background refresh failed', err))
  setTimeout(run, 60_000)
  if (timer) clearInterval(timer)
  timer = setInterval(run, 2 * 3600_000)
}
