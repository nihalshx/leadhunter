// Money estimate (Feature 3) for one lead: gathers the lead's and nearby competitors' review
// speed from our own data, applies the estimate inputs and calibration, and saves the result.
// Nothing is fetched here.

import type { EstimateView } from '@shared/api'
import { getDb } from './db'
import { getSettings } from './settings'
import { approxDateFromAgo } from './snapshots'
import { DEFAULT_COUNTRY, currencyForCountry, formatMoney } from '@shared/money'
import {
  comparisonSentence,
  estimateGap,
  findInput,
  ratioFor,
  ratioFromClient,
  reviewSpeed,
  type Estimate,
  type EstimateResult,
  type ReviewSpeed,
  type RivalFacts
} from '@shared/estimate'

export type { EstimateView } from '@shared/api'

const READ_LIMIT = 20
const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const R = 6371
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}

/** Reviews per month for one business from our own data (review dates, then snapshots). */
export function speedFor(businessId: number): ReviewSpeed | null {
  const db = getDb()
  const rc = db.prepare("SELECT reviews_json, checked_at FROM review_checks WHERE business_id = ? AND status IN ('ok', 'no_reviews')").get(businessId) as
    | { reviews_json: string; checked_at: string }
    | undefined
  let reviewDates: string[] | undefined
  if (rc) {
    try {
      const list = JSON.parse(rc.reviews_json) as { when?: string }[]
      reviewDates = list.map((r) => approxDateFromAgo(r.when ?? '', new Date(rc.checked_at))).filter((d): d is string => !!d)
    } catch {
      reviewDates = undefined
    }
  }
  const snapshots = (
    db.prepare('SELECT taken_at AS at, review_count AS reviewCount FROM business_snapshots WHERE business_id = ? AND review_count IS NOT NULL ORDER BY taken_at').all(businessId) as {
      at: string
      reviewCount: number
    }[]
  ).map((s) => ({ ...s, at: s.at.replace(' ', 'T') + 'Z' }))
  return reviewSpeed({ reviewDates, readLimit: READ_LIMIT, readAt: rc?.checked_at ?? null, snapshots })
}

interface BizRow {
  id: number
  name: string
  category: string | null
  lat: number | null
  lng: number | null
  rating: number | null
  review_count: number | null
  website_url: string | null
  country: string | null
}

/** Same category, within 3 km (5, then 10 km if fewer than 3). Never the lead itself or excluded ones. */
export function competitorsFor(me: BizRow): BizRow[] {
  if (me.lat == null || me.lng == null || !me.category) return []
  const d = 10 / 111 // ~10 km in degrees of latitude
  const all = getDb()
    .prepare(
      `SELECT id, name, category, lat, lng, rating, review_count, website_url, country FROM businesses
       WHERE id != ? AND excluded_reason IS NULL AND LOWER(category) = LOWER(?) AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`
    )
    .all(me.id, me.category, me.lat - d, me.lat + d, me.lng - d * 1.2, me.lng + d * 1.2) as BizRow[]
  const here = { lat: me.lat, lng: me.lng }
  const withKm = all.map((r) => ({ r, k: km(here, { lat: r.lat!, lng: r.lng! }) }))
  for (const radius of [3, 5, 10]) {
    const near = withKm.filter((x) => x.k <= radius)
    if (near.length >= 3 || radius === 10) return near.map((x) => x.r)
  }
  return []
}

function nicheTexts(id: number): string {
  return (
    (getDb()
      .prepare(
        `SELECT GROUP_CONCAT(DISTINCT s.niche) FROM search_results sr JOIN searches s ON s.id = sr.search_id WHERE sr.business_id = ?`
      )
      .pluck()
      .get(id) as string | null) ?? ''
  )
}

function calibration(niche: string, country: string): { ratios: number[]; tooHigh: number; tooLow: number } {
  const rows = getDb()
    .prepare('SELECT customers_per_month AS c, reviews_per_month AS r, verdict FROM estimate_calibrations WHERE LOWER(niche) = LOWER(?) AND UPPER(country) = UPPER(?)')
    .all(niche, country) as { c: number | null; r: number | null; verdict: string | null }[]
  return {
    ratios: rows.filter((x) => !x.verdict && x.c && x.r != null).map((x) => ratioFromClient(x.r!, x.c!)!).filter((x) => x != null),
    tooHigh: rows.filter((x) => x.verdict === 'too_high').length,
    tooLow: rows.filter((x) => x.verdict === 'too_low').length
  }
}

/** Work out and save the estimate for one lead. */
export function computeEstimate(businessId: number): EstimateResult {
  const db = getDb()
  const s = getSettings()
  const save = (r: EstimateResult, extra: { currency?: string; inputs?: unknown } = {}) => {
    const e = 'skipped' in r ? null : r
    db.prepare(
      `INSERT INTO lead_estimates (business_id, low, high, currency, method, confidence, skipped, inputs_json, reasons_json, result_json, computed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT(business_id) DO UPDATE SET low = excluded.low, high = excluded.high, currency = excluded.currency, method = excluded.method,
         confidence = excluded.confidence, skipped = excluded.skipped, inputs_json = excluded.inputs_json, reasons_json = excluded.reasons_json,
         result_json = excluded.result_json, computed_at = excluded.computed_at`
    ).run(
      businessId,
      e?.low ?? null,
      e?.high ?? null,
      extra.currency ?? null,
      e?.method ?? null,
      e?.confidence ?? null,
      'skipped' in r ? r.skipped : null,
      JSON.stringify(extra.inputs ?? null),
      JSON.stringify(e?.reasons ?? []),
      JSON.stringify(r)
    )
    return r
  }
  if (!s.estimate.enabled) return save({ skipped: 'Estimates are switched off in Settings' })
  const me = db.prepare('SELECT id, name, category, lat, lng, rating, review_count, website_url, country FROM businesses WHERE id = ?').get(businessId) as BizRow | undefined
  if (!me) return { skipped: 'Lead not found' }
  const country = (me.country || s.scraping.defaultRegion || DEFAULT_COUNTRY).toUpperCase()
  const currency = currencyForCountry(country)
  const input = findInput(s.estimate.inputs, country, me.category, nicheTexts(businessId))
  if (!input) return save({ skipped: `No estimate inputs for this kind of business in ${country} yet (Settings → Estimate inputs)` }, { currency })
  const speed = speedFor(businessId)
  if (!speed) return save({ skipped: 'Not enough review data for this lead yet' }, { currency })
  const cal = calibration(input.niche, country)
  const ratio = ratioFor(input, cal.ratios, cal)
  const rivals: RivalFacts[] = competitorsFor(me).map((r) => ({
    id: r.id,
    name: r.name,
    rating: r.rating,
    reviewCount: r.review_count,
    speed: speedFor(r.id),
    hasWebsite: !!r.website_url
  }))
  const r = estimateGap({
    lead: { name: me.name, rating: me.rating, reviewCount: me.review_count, speed, hasWebsite: !!me.website_url },
    rivals,
    input,
    ratio,
    currency
  })
  return save(r, { currency, inputs: { niche: input.niche, country, avgValue: input.avgValue, ratio } })
}

function moneyHidden(category: string | null, niches: string): boolean {
  const s = getSettings().estimate
  if (s.hideMoney) return true
  const hay = `${category ?? ''} ${niches}`.toLowerCase()
  return s.hiddenNiches.some((n) => n.trim() && hay.includes(n.trim().toLowerCase()))
}

export function getEstimate(businessId: number): EstimateView {
  const db = getDb()
  const row = db.prepare('SELECT result_json, computed_at, inputs_json FROM lead_estimates WHERE business_id = ?').get(businessId) as
    | { result_json: string; computed_at: string; inputs_json: string | null }
    | undefined
  let result: EstimateResult | null = null
  try {
    result = row ? (JSON.parse(row.result_json) as EstimateResult) : null
  } catch {
    result = null
  }
  const b = db.prepare('SELECT category FROM businesses WHERE id = ?').get(businessId) as { category: string | null } | undefined
  const e = result && !('skipped' in result) ? (result as Estimate) : null
  const money = !!e && e.showMoney && !moneyHidden(b?.category ?? null, nicheTexts(businessId))
  let calibratedFrom = 0
  try {
    calibratedFrom = (JSON.parse(row?.inputs_json ?? 'null')?.ratio?.calibratedFrom as number) ?? 0
  } catch {
    calibratedFrom = 0
  }
  return {
    result,
    computedAt: row?.computed_at ?? null,
    money,
    lowText: e ? formatMoney(e.low, e.currency) : null,
    rangeText: e ? `${formatMoney(e.low, e.currency)}–${formatMoney(e.high, e.currency)}` : null,
    comparison: e ? comparisonSentence(e) : null,
    calibratedFrom
  }
}

/** One line for pitches: low end only, "could", "about", offer the working (R2.5). */
export function estimatePitchLine(businessId: number): string | null {
  if (!getSettings().estimate.pitchLine) return null
  const v = getEstimate(businessId)
  const e = v.result && !('skipped' in v.result) ? v.result : null
  if (!e || !v.money) return null
  const more = e.comparison.ratio != null && e.comparison.ratio >= 1.5 ? `about ${Math.round(e.comparison.ratio)}× more new reviews` : 'more new reviews'
  return `From what I can see online, similar businesses nearby get ${more} a month — as a rough estimate, that could be at least ${v.lowText} a month in customers choosing them. Happy to show you how I worked it out.`
}

/** Re-work every saved estimate (after the inputs changed). */
export function recomputeAllEstimates(): number {
  const ids = getDb().prepare('SELECT id FROM businesses WHERE excluded_reason IS NULL').pluck().all() as number[]
  let n = 0
  getDb().transaction(() => {
    for (const id of ids) if (!('skipped' in computeEstimate(id))) n++
  })()
  return n
}

/** A client answered "about N customers a month": a real ratio for this niche (R2.3). */
export function calibrateFromClient(businessId: number, customersPerMonth: number): { saved: boolean; niche: string | null; answers: number } {
  const db = getDb()
  const s = getSettings()
  const me = db.prepare('SELECT category, country FROM businesses WHERE id = ?').get(businessId) as { category: string | null; country: string | null } | undefined
  if (!me || !(customersPerMonth > 0)) return { saved: false, niche: null, answers: 0 }
  const country = (me.country || s.scraping.defaultRegion || DEFAULT_COUNTRY).toUpperCase()
  const input = findInput(s.estimate.inputs, country, me.category, nicheTexts(businessId))
  const speed = speedFor(businessId)
  if (!input || !speed) return { saved: false, niche: input?.niche ?? null, answers: 0 }
  db.prepare('INSERT INTO estimate_calibrations (niche, country, business_id, customers_per_month, reviews_per_month) VALUES (?, ?, ?, ?, ?)').run(
    input.niche,
    country,
    businessId,
    customersPerMonth,
    speed.perMonth
  )
  recomputeAllEstimates()
  return { saved: true, niche: input.niche, answers: calibration(input.niche, country).ratios.length }
}

/** Owner check on the "Test on businesses you know" screen (R2.6). */
export function recordEstimateVerdict(businessId: number, verdict: 'too_high' | 'ok' | 'too_low'): void {
  const db = getDb()
  const inputs = db.prepare('SELECT inputs_json FROM lead_estimates WHERE business_id = ?').pluck().get(businessId) as string | undefined
  let niche: string | null = null
  let country: string | null = null
  try {
    const x = JSON.parse(inputs ?? 'null')
    niche = x?.niche ?? null
    country = x?.country ?? null
  } catch {
    /* ignore */
  }
  if (!niche || !country) return
  db.prepare('INSERT INTO estimate_calibrations (niche, country, business_id, verdict) VALUES (?, ?, ?, ?)').run(niche, country, businessId, verdict)
  recomputeAllEstimates()
}

/** Up to 10 leads with an estimate, for the owner to check against businesses they know. */
export function estimateTestList(): { id: number; name: string; area: string | null; view: EstimateView }[] {
  const rows = getDb()
    .prepare(
      `SELECT b.id, b.name, b.area FROM lead_estimates e JOIN businesses b ON b.id = e.business_id
       WHERE e.low IS NOT NULL AND b.excluded_reason IS NULL ORDER BY e.confidence = 'high' DESC, e.low DESC LIMIT 10`
    )
    .all() as { id: number; name: string; area: string | null }[]
  return rows.map((r) => ({ ...r, view: getEstimate(r.id) }))
}
