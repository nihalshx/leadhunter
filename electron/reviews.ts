// Google reviews for leads: read the latest reviews (one lead, or many in the background),
// work out what they say, save it, and re-score the lead. One run at a time, with human-like
// pauses and a daily cap.

import { takeSnapshot } from './snapshots'
import { recordCheck, recordFailure, recordSuccess } from './tasks/health'
import { bumpUsage } from './tasks/queue'
import { BrowserWindow } from 'electron'
import { getDb } from './db'
import { scoreBusiness } from './db/crm'
import { log } from './logger'
import { getSettings } from './settings'
import { reviewInsights } from './reviewInsights'
import { randomBetween, sleep } from './scrapers/browser'
import { GoogleCheckError, NotSignedInError, readGoogleReviews, reviewsCapReached } from './scrapers/reviews'
import type { LeadReviews, ReviewInsights, ReviewItem, ReviewRunState } from '@shared/reviews'

const parse = <T>(t: string | null | undefined, fallback: T): T => {
  try {
    return t ? (JSON.parse(t) as T) : fallback
  } catch {
    return fallback
  }
}

export function getLeadReviews(businessId: number): LeadReviews {
  const r = getDb().prepare('SELECT * FROM review_checks WHERE business_id = ?').get(businessId) as
    | { status: LeadReviews['status']; error: string | null; reviews_json: string; insights_json: string | null; checked_at: string }
    | undefined
  if (!r) return { status: 'none', checkedAt: null, error: null, reviews: [], insights: null }
  return { status: r.status, checkedAt: r.checked_at, error: r.error, reviews: parse<ReviewItem[]>(r.reviews_json, []), insights: parse<ReviewInsights | null>(r.insights_json, null) }
}

function save(businessId: number, status: 'ok' | 'no_reviews' | 'error', reviews: ReviewItem[], insights: ReviewInsights | null, error: string | null): void {
  getDb()
    .prepare(
      `INSERT INTO review_checks (business_id, status, error, reviews_json, insights_json, checked_at) VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       ON CONFLICT(business_id) DO UPDATE SET status = excluded.status, error = excluded.error, reviews_json = excluded.reviews_json,
         insights_json = excluded.insights_json, checked_at = excluded.checked_at`
    )
    .run(businessId, status, error, JSON.stringify(reviews), insights ? JSON.stringify(insights) : null)
  if (status !== 'error') takeSnapshot(businessId, 'reviews')
}

/** Read and analyse one lead's reviews. Throws NotSignedInError / GoogleCheckError (the run stops on those). */
export async function readLeadReviews(businessId: number): Promise<LeadReviews> {
  const b = getDb().prepare('SELECT name, category, maps_url FROM businesses WHERE id = ?').get(businessId) as
    | { name: string; category: string | null; maps_url: string | null }
    | undefined
  if (!b) throw new Error('This lead no longer exists.')
  if (!b.maps_url) {
    save(businessId, 'error', [], null, 'No Google Maps link for this lead.')
    return getLeadReviews(businessId)
  }
  try {
    const r = await readGoogleReviews(b.maps_url, 20)
    // Signed in, Google shows the real review count and stars: keep the lead's numbers up to date.
    if (r.total != null) getDb().prepare('UPDATE businesses SET review_count = ? WHERE id = ?').run(r.total, businessId)
    if (r.avg != null) getDb().prepare('UPDATE businesses SET rating = ? WHERE id = ?').run(r.avg, businessId)
    recordSuccess('maps_reviews')
    bumpUsage('maps_reviews')
    if (!r.reviews.length) save(businessId, 'no_reviews', [], null, null)
    else save(businessId, 'ok', r.reviews, await reviewInsights(b.name, b.category, r.reviews), null)
  } catch (err) {
    if (err instanceof GoogleCheckError) recordCheck('maps_reviews', err.message)
    if (err instanceof NotSignedInError || err instanceof GoogleCheckError) throw err
    recordFailure('maps_reviews', (err as Error).message)
    log.warn(`Reading reviews failed for ${b.name}`, (err as Error).message)
    save(businessId, 'error', [], null, (err as Error).message.slice(0, 300))
  }
  scoreBusiness(businessId)
  return getLeadReviews(businessId)
}

// ---------- Background run ----------

let state: ReviewRunState = { running: false, done: 0, total: 0, current: null, message: null }
let stopRequested = false

function emit(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('reviews:state', state)
  }
}
const set = (patch: Partial<ReviewRunState>) => {
  state = { ...state, ...patch }
  emit()
}

export const reviewRunState = () => state
export function stopReviewRun(): void {
  stopRequested = true
}

/** Read reviews for these leads, one by one in the background. */
export function startReviewRun(ids: number[]): ReviewRunState {
  if (state.running) return state
  const list = [...new Set(ids.map(Number).filter(Boolean))]
  if (!list.length) return state
  stopRequested = false
  set({ running: true, done: 0, total: list.length, current: null, message: null })
  void (async () => {
    for (const id of list) {
      if (stopRequested) {
        set({ message: 'Stopped.' })
        break
      }
      if (reviewsCapReached()) {
        set({ message: `Today's limit of ${getSettings().reviews.dailyCap} review checks is reached (Settings → Google reviews). Continue tomorrow.` })
        break
      }
      const name = (getDb().prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(id) as string | undefined) ?? 'Lead'
      set({ current: name })
      try {
        await readLeadReviews(id)
      } catch (err) {
        set({ message: (err as Error).message })
        break
      }
      set({ done: state.done + 1 })
      if (state.done < list.length && !stopRequested) {
        const { minDelaySec, maxDelaySec } = getSettings().reviews
        await sleep(randomBetween(minDelaySec, maxDelaySec))
      }
    }
    set({ running: false, current: null, message: state.message ?? `Read reviews for ${state.done} lead${state.done === 1 ? '' : 's'}.` })
  })()
  return state
}
