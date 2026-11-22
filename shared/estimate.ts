// "Money left on the table" (Feature 3) with the safety rules of R2. Pure functions only.
//
// Comparison first ("rivals nearby get about 3× more new reviews a month"); money only at high
// confidence; pitches use only the low end; never "you are losing". Ratios are guesses until
// calibrated from the owner's own clients.

export interface EstimateInput {
  /** Matched as a whole word against the lead's category / search niche, e.g. "dental". */
  niche: string
  /** ISO-2, e.g. IN. */
  country: string
  /** Average value of one customer (one visit / order), in that country's currency. */
  avgValue: number
  /** How many customers out of 100 leave a Google review (low / high guess). */
  reviewsPer100Low: number
  reviewsPer100High: number
  /** Starter value shipped with the app (not the owner's own number). */
  starter?: boolean
}

/** India starter values: clearly marked guesses, replaced by calibration from your clients. */
export const INDIA_STARTER_INPUTS: EstimateInput[] = [
  { niche: 'dental', country: 'IN', avgValue: 2500, reviewsPer100Low: 2, reviewsPer100High: 5, starter: true },
  { niche: 'salon', country: 'IN', avgValue: 800, reviewsPer100Low: 2, reviewsPer100High: 5, starter: true },
  { niche: 'gym', country: 'IN', avgValue: 1500, reviewsPer100Low: 2, reviewsPer100High: 5, starter: true },
  { niche: 'restaurant', country: 'IN', avgValue: 600, reviewsPer100Low: 1, reviewsPer100High: 3, starter: true },
  { niche: 'clinic', country: 'IN', avgValue: 700, reviewsPer100Low: 2, reviewsPer100High: 5, starter: true },
  { niche: 'real estate', country: 'IN', avgValue: 50000, reviewsPer100Low: 3, reviewsPer100High: 8, starter: true },
  { niche: 'coaching', country: 'IN', avgValue: 6000, reviewsPer100Low: 3, reviewsPer100High: 8, starter: true }
]

export type SpeedMethod = 'dates' | 'snapshots' | 'lifetime'
export interface ReviewSpeed {
  perMonth: number
  method: SpeedMethod
}

export interface SpeedSource {
  /** Approximate review dates (YYYY-MM-DD), newest reviews as read from Google. */
  reviewDates?: string[]
  /** How many reviews were read at most (the list is cut there). */
  readLimit?: number
  /** When the reviews were read (ISO). */
  readAt?: string | null
  /** Review count over time, oldest first. */
  snapshots?: { at: string; reviewCount: number | null }[]
  lifetimeCount?: number | null
  oldestReviewAt?: string | null
}

const DAY = 86400_000
const months = (ms: number) => ms / (30 * DAY)

/** Reviews per month from the best source available. null = not enough data. */
export function reviewSpeed(s: SpeedSource, now = Date.now()): ReviewSpeed | null {
  // 1. Review dates: last 90 days ÷ 3 (or, when every review read is recent, read count ÷ months covered).
  if (s.reviewDates && s.reviewDates.length && s.readAt) {
    const base = new Date(s.readAt).getTime()
    const ts = s.reviewDates.map((d) => new Date(d).getTime()).filter(Number.isFinite)
    if (ts.length) {
      const oldest = Math.min(...ts)
      const capped = s.readLimit != null && ts.length >= s.readLimit
      if (capped && base - oldest < 90 * DAY) return { perMonth: ts.length / Math.max(0.5, months(base - oldest)), method: 'dates' }
      return { perMonth: ts.filter((t) => base - t <= 90 * DAY).length / 3, method: 'dates' }
    }
  }
  if (s.reviewDates && s.readAt && s.reviewDates.length === 0) return { perMonth: 0, method: 'dates' }
  // 2. Two snapshots at least 30 days apart.
  const snaps = (s.snapshots ?? []).filter((x) => x.reviewCount != null)
  if (snaps.length >= 2) {
    const last = snaps[snaps.length - 1]
    const first = [...snaps].reverse().find((x) => new Date(last.at).getTime() - new Date(x.at).getTime() >= 30 * DAY)
    if (first) {
      const m = months(new Date(last.at).getTime() - new Date(first.at).getTime())
      return { perMonth: Math.max(0, (last.reviewCount! - first.reviewCount!) / m), method: 'snapshots' }
    }
  }
  // 3. Lifetime reviews ÷ months since the oldest review (lower confidence).
  if (s.lifetimeCount != null && s.oldestReviewAt) {
    const m = months(now - new Date(s.oldestReviewAt).getTime())
    if (m >= 1) return { perMonth: s.lifetimeCount / m, method: 'lifetime' }
  }
  return null
}

export const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b)
  if (!v.length) return 0
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

/** 2 significant figures: 43712 → 44000. */
export function round2(n: number): number {
  if (!Number.isFinite(n) || n === 0) return 0
  const p = Math.pow(10, Math.floor(Math.log10(Math.abs(n))) - 1)
  return Math.round(n / p) * p
}

export interface RivalFacts {
  id: number
  name: string
  rating: number | null
  reviewCount: number | null
  speed: ReviewSpeed | null
  hasWebsite?: boolean
}
export interface LeadEstimateFacts {
  name: string
  rating: number | null
  reviewCount: number | null
  speed: ReviewSpeed | null
  hasWebsite?: boolean
}
export interface Ratio {
  /** Reviews per 100 customers. */
  low: number
  high: number
  /** Answers from your own clients behind this ratio (0 = default guess). */
  calibratedFrom: number
}

export type EstimateConfidence = 'high' | 'medium' | 'low'
export interface Estimate {
  /** Money range per month (low end is what pitches may say). */
  low: number
  high: number
  currency: string
  confidence: EstimateConfidence
  /** Money is shown only at high confidence (R2). */
  showMoney: boolean
  method: SpeedMethod
  comparison: { leadPerMonth: number; benchmarkPerMonth: number; ratio: number | null; rivals: number }
  reasons: string[]
  /** Each number used, for "How is this worked out?". */
  working: string[]
}
export type EstimateResult = Estimate | { skipped: string }

const r1 = (n: number) => Math.round(n * 10) / 10

/** Clip the gap at 3× the lead's own volume. Floor: half a review a month, so a quiet lead still compares. */
export const CLIP_TIMES = 3

export function estimateGap(args: {
  lead: LeadEstimateFacts
  rivals: RivalFacts[]
  input: Pick<EstimateInput, 'avgValue'> | null
  ratio: Ratio | null
  currency: string
}): EstimateResult {
  const { lead, input, ratio, currency } = args
  if (!input || !ratio || !(input.avgValue > 0)) return { skipped: 'No estimate inputs for this kind of business and country yet' }
  if (!lead.speed || (lead.speed.method === 'lifetime' && (lead.reviewCount ?? 0) < 5)) return { skipped: 'Not enough review data for this lead yet' }
  const rivals = args.rivals.filter((r) => r.speed)
  if (rivals.length < 2) return { skipped: 'Fewer than 2 nearby competitors with review data' }

  const top3 = [...rivals].sort((a, b) => b.speed!.perMonth - a.speed!.perMonth).slice(0, 3)
  const bench = median(top3.map((r) => r.speed!.perMonth))
  const leadRpm = lead.speed.perMonth
  if (bench <= leadRpm) return { skipped: 'Nearby competitors are not getting more reviews than this lead' }

  const customers = (rpm: number, per100: number) => (rpm * 100) / per100
  const floorRpm = Math.max(leadRpm, 0.5)
  const gapAt = (per100: number) => {
    const gap = (customers(bench, per100) - customers(leadRpm, per100)) * input.avgValue
    const cap = CLIP_TIMES * customers(floorRpm, per100) * input.avgValue
    return Math.min(gap, cap)
  }
  // Fewer customers per review (high ratio) → the low end; more (low ratio) → the high end.
  const low = round2(gapAt(ratio.high))
  const high = round2(gapAt(ratio.low))
  if (low <= 0) return { skipped: 'No gap found' }

  const dated = (m?: SpeedMethod) => m === 'dates' || m === 'snapshots'
  const datedRivals = rivals.filter((r) => dated(r.speed!.method)).length
  const confidence: EstimateConfidence =
    lead.speed.method === 'lifetime' || !dated(lead.speed.method) || datedRivals < 2
      ? 'low'
      : ratio.calibratedFrom >= 3 && datedRivals >= 3
        ? 'high'
        : 'medium'

  const best = top3[0]
  const reasons: string[] = []
  const stars = (r: number | null) => (r != null ? `${r.toFixed(1)}★` : '?★')
  reasons.push(`Rival: ${stars(best.rating)} / ${best.reviewCount ?? '?'} reviews vs ${lead.name}'s ${stars(lead.rating)} / ${lead.reviewCount ?? '?'}`)
  const withSite = args.rivals.filter((r) => r.hasWebsite).length
  if (lead.hasWebsite === false && withSite) reasons.push(`${withSite} of ${args.rivals.length} nearby competitors have a website`)

  const ratioX = leadRpm > 0 ? bench / leadRpm : null
  const methodWord: Record<SpeedMethod, string> = { dates: 'review dates (last 90 days)', snapshots: 'review count change over time', lifetime: 'lifetime reviews (rough)' }
  const working = [
    `${lead.name}: about ${r1(leadRpm)} new reviews a month (from ${methodWord[lead.speed.method]})`,
    `Top ${top3.length} nearby competitors: ${top3.map((r) => `${r.name} ${r1(r.speed!.perMonth)}`).join(', ')} → middle value ${r1(bench)} a month`,
    `Customers per review: ${ratio.low}–${ratio.high} reviews per 100 customers${ratio.calibratedFrom ? ` (calibrated from ${ratio.calibratedFrom} of your clients)` : ' (starting guess)'}`,
    `Average customer value: ${input.avgValue}`,
    `Gap = (competitor customers − lead customers) × value, capped at ${CLIP_TIMES}× the lead's own volume, rounded`
  ]
  return {
    low,
    high: Math.max(low, high),
    currency,
    confidence,
    showMoney: confidence === 'high',
    method: lead.speed.method,
    comparison: { leadPerMonth: r1(leadRpm), benchmarkPerMonth: r1(bench), ratio: ratioX != null ? r1(ratioX) : null, rivals: rivals.length },
    reasons,
    working
  }
}

/** The safe sentence that leads (R2.1): "Rivals nearby get about 3× more new reviews a month (14 vs 4)". */
export function comparisonSentence(e: Estimate): string {
  const { ratio, benchmarkPerMonth, leadPerMonth } = e.comparison
  if (ratio != null && ratio >= 1.5) return `Rivals nearby get about ${Math.round(ratio)}× more new reviews a month (${Math.round(benchmarkPerMonth)} vs ${Math.round(leadPerMonth)})`
  return `Rivals nearby get more new reviews a month (${r1(benchmarkPerMonth)} vs ${r1(leadPerMonth)})`
}

/** Real reviews-per-100-customers from a client's answer. */
export function ratioFromClient(reviewsPerMonth: number, customersPerMonth: number): number | null {
  if (!(customersPerMonth > 0) || !(reviewsPerMonth >= 0)) return null
  return (reviewsPerMonth * 100) / customersPerMonth
}

/**
 * The ratio to use for a niche: the median of 3+ client answers (±25 %), else the inputs' guess.
 * Owner checks ("too high" / "too low") nudge it by 10 % each, within half to double.
 */
export function ratioFor(input: EstimateInput, clientRatios: number[], feedback: { tooHigh: number; tooLow: number } = { tooHigh: 0, tooLow: 0 }): Ratio {
  const nudge = Math.min(2, Math.max(0.5, Math.pow(1.1, feedback.tooHigh) * Math.pow(0.9, feedback.tooLow)))
  const real = clientRatios.filter((x) => x > 0)
  if (real.length >= 3) {
    const m = median(real) * nudge
    return { low: r1(m * 0.75), high: r1(m * 1.25), calibratedFrom: real.length }
  }
  return { low: r1(input.reviewsPer100Low * nudge), high: r1(input.reviewsPer100High * nudge), calibratedFrom: 0 }
}

/** Find the inputs row for a lead: same country, niche word in the category or search niche. */
export function findInput(inputs: EstimateInput[], country: string, ...texts: (string | null | undefined)[]): EstimateInput | null {
  const hay = texts.filter(Boolean).join(' ').toLowerCase()
  const rows = inputs.filter((i) => i.country.toUpperCase() === country.toUpperCase() && i.niche.trim())
  // Longest niche first ("dental clinic" before "clinic").
  rows.sort((a, b) => b.niche.length - a.niche.length)
  return rows.find((i) => new RegExp(`(?<![\\p{L}])${i.niche.trim().toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(hay)) ?? null
}
