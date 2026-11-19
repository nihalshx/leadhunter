// Competitor comparison from your own data: similar businesses near a lead (same type, or found
// by the same search) and which of them is doing better online. Nothing is fetched.

import { getDb } from './db'
import type { CompetitorComparison, CompetitorFacts } from '@shared/competitors'
import type { WebsiteAudit } from '@shared/website'

interface Row {
  id: number
  name: string
  category: string | null
  area: string | null
  lat: number | null
  lng: number | null
  rating: number | null
  review_count: number | null
  website_url: string | null
  wa: string | null
  ig_status: string | null
  ig: string | null
}

const parse = <T>(t: string | null, fallback: T): T => {
  try {
    return t ? (JSON.parse(t) as T) : fallback
  } catch {
    return fallback
  }
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

function facts(r: Row, distanceKm: number): CompetitorFacts {
  const audit = parse<WebsiteAudit | null>(r.wa, null)
  const ig = parse<{ inactive?: boolean; followers?: number | null }>(r.ig, {})
  const live = !!audit && audit.hasWebsite && audit.reachable
  const f: CompetitorFacts = {
    id: r.id,
    name: r.name,
    area: r.area,
    distanceKm: Math.round(distanceKm * 10) / 10,
    rating: r.rating,
    reviewCount: r.review_count,
    hasWebsite: !!r.website_url && (!audit || live),
    mobileFriendly: audit ? (live ? !!audit.viewport : false) : null,
    runningAds: audit ? (live ? !!audit.runningAds : false) : null,
    instagramActive: r.ig_status === 'checked' ? !ig.inactive : null,
    instagramFollowers: r.ig_status === 'checked' ? (ig.followers ?? null) : null,
    strength: 0
  }
  // 0–100: a simple, explainable "how strong is their online presence".
  f.strength =
    (f.hasWebsite ? 25 : 0) +
    (f.mobileFriendly ? 10 : 0) +
    (f.runningAds ? 20 : 0) +
    (f.instagramActive ? 15 : 0) +
    (f.rating != null ? Math.max(0, Math.min(15, (f.rating - 3.5) * 10)) : 0) +
    (f.reviewCount != null ? Math.min(15, Math.log10(f.reviewCount + 1) * 6.5) : 0)
  f.strength = Math.round(f.strength)
  return f
}

const SELECT = `SELECT b.id, b.name, b.category, COALESCE(NULLIF(b.area, ''), b.city) AS area, b.lat, b.lng, b.rating, b.review_count, b.website_url,
  wa.data_json AS wa, ig.status AS ig_status, ig.data_json AS ig
  FROM businesses b LEFT JOIN website_audits wa ON wa.business_id = b.id LEFT JOIN instagram_audits ig ON ig.business_id = b.id`

const plural = (type: string) => (/s$/i.test(type) ? type : /y$/i.test(type) ? type.replace(/y$/i, 'ies') : type + 's')

export function compareCompetitors(businessId: number): CompetitorComparison | null {
  const db = getDb()
  const me = db.prepare(`${SELECT} WHERE b.id = ?`).get(businessId) as Row | undefined
  if (!me) return null
  // Similar = same category, or found by the same search as this lead.
  const similar = db
    .prepare(
      `${SELECT} WHERE b.id != ? AND b.lat IS NOT NULL AND b.lng IS NOT NULL AND (
         (b.category IS NOT NULL AND LOWER(b.category) = LOWER(?)) OR
         b.id IN (SELECT business_id FROM search_results WHERE search_id IN (SELECT search_id FROM search_results WHERE business_id = ?)))`
    )
    .all(businessId, me.category ?? '', businessId) as Row[]
  const lead = facts(me, 0)
  const { distanceKm: _d, ...leadOut } = lead
  const here = me.lat != null && me.lng != null ? { lat: me.lat, lng: me.lng } : null
  let radius = 3
  let near: CompetitorFacts[] = []
  if (here) {
    const all = similar.map((r) => facts(r, km(here, { lat: r.lat!, lng: r.lng! })))
    for (radius of [3, 5, 10, 20]) {
      near = all.filter((c) => c.distanceKm <= radius)
      if (near.length >= 4) break
    }
  }
  near.sort((a, b) => b.strength - a.strength || (b.reviewCount ?? 0) - (a.reviewCount ?? 0))
  const better = near.filter((c) => c.strength > lead.strength + 5)
  const best = better[0] ?? null
  const avg = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null)
    return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null
  }
  const pct = (n: number) => (near.length ? Math.round((n / near.length) * 100) : 0)
  const type = (me.category || 'business').toLowerCase()
  const place = me.area || 'your area'

  const gaps: string[] = []
  if (best) {
    if (best.hasWebsite && !lead.hasWebsite) gaps.push('has a website')
    else if (best.mobileFriendly && lead.hasWebsite && lead.mobileFriendly === false) gaps.push('has a mobile-friendly website')
    if (best.runningAds && !lead.runningAds) gaps.push('runs online ads')
    if (best.instagramActive && !lead.instagramActive) gaps.push('posts on Instagram regularly')
    if (best.reviewCount != null && lead.reviewCount != null && best.reviewCount >= Math.max(20, lead.reviewCount * 2))
      gaps.push(`has ${best.reviewCount} Google reviews (you have ${lead.reviewCount})`)
    else if (best.rating != null && lead.rating != null && best.rating - lead.rating >= 0.3) gaps.push(`is rated ${best.rating.toFixed(1)} (you are ${lead.rating.toFixed(1)})`)
  }
  const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`)
  return {
    lead: leadOut,
    best,
    others: near.filter((c) => c.id !== best?.id).slice(0, 5),
    area: {
      count: near.length,
      radiusKm: radius,
      label: `${plural(type)} within ${radius} km`,
      avgRating: avg(near.map((c) => c.rating)),
      avgReviews: avg(near.map((c) => c.reviewCount)) == null ? null : Math.round(avg(near.map((c) => c.reviewCount))!),
      withWebsite: pct(near.filter((c) => c.hasWebsite).length),
      runningAds: pct(near.filter((c) => c.runningAds).length),
      instagramActive: pct(near.filter((c) => c.instagramActive).length)
    },
    gaps,
    pitchNamed: best && gaps.length ? `Nearby, ${best.name} ${list(gaps.slice(0, 2))}. We can help ${me.name} catch up and get ahead.` : null,
    pitchAnonymous:
      best && gaps.length ? `One of the busiest ${plural(type)} near ${place} ${list(gaps.slice(0, 2)).replace(/\(you have \d+\)|\(you are [\d.]+\)/g, '').replace(/\s{2,}/g, ' ').replace(/\s+,/g, ',').trim()} — that's where many new ${/dent|clinic|doctor|hospital|health/i.test(type) ? 'patients' : 'customers'} look first.` : null
  }
}
