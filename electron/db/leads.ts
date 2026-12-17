// Saving businesses found on Google Maps, with dedupe by place and by phone number.

import { getSettings } from '../settings'
import { adsState, type AdCheck } from '../evidence'
import { getDb } from './index'
import { normalisePhone } from '../phone'
import { areaCityFromAddress, type MapsPlace } from '../scrapers/maps'
import type { LeadRow, PhoneType } from '@shared/leads'
import type { WebsiteAudit } from '@shared/website'
import { chainKey, leadQuality, type BusinessStatus } from '@shared/quality'
import type { CompanySize } from '@shared/size'

function parseList(json: string | null | undefined): string[] {
  if (!json) return []
  try {
    const v = JSON.parse(json)
    return Array.isArray(v) ? v.map(String) : []
  } catch {
    return []
  }
}

export interface SaveResult {
  businessId: number
  /** A brand-new business (not seen in any earlier search). */
  isNew: boolean
  /** It was already in the list from an earlier search. */
  alreadyInList: boolean
  /** It was newly linked to this search (false if this search already had it). */
  linked: boolean
}

interface BusinessRow {
  id: number
  first_search_id: number | null
}

function findExisting(place: MapsPlace, e164: string | null): BusinessRow | undefined {
  const db = getDb()
  if (place.placeId) {
    const r = db.prepare('SELECT id, first_search_id FROM businesses WHERE place_id = ?').get(place.placeId) as BusinessRow | undefined
    if (r) return r
  }
  if (place.dataId) {
    const r = db.prepare('SELECT id, first_search_id FROM businesses WHERE data_id = ?').get(place.dataId) as BusinessRow | undefined
    if (r) return r
  }
  if (e164) {
    return db
      .prepare('SELECT b.id, b.first_search_id FROM phones p JOIN businesses b ON b.id = p.business_id WHERE p.e164 = ?')
      .get(e164) as BusinessRow | undefined
  }
  return undefined
}

export function addPhone(businessId: number, raw: string | null, region: string, source: 'maps' | 'website'): void {
  const phone = normalisePhone(raw, region)
  if (!phone) return
  const db = getDb()
  const hasPrimary = db.prepare('SELECT 1 FROM phones WHERE business_id = ? AND is_primary = 1').get(businessId)
  // e164 is unique across the app: a number already attached to any business is not added again.
  db.prepare(
    'INSERT OR IGNORE INTO phones (business_id, raw, e164, type, source, is_primary) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(businessId, phone.raw, phone.e164, phone.type, source, hasPrimary ? 0 : 1)
}

/** Save (or update) a place for a search. Never touches CRM status/notes of existing leads. */
export function savePlace(searchId: number, place: MapsPlace, region: string): SaveResult {
  const db = getDb()
  return db.transaction((): SaveResult => {
    const phone = normalisePhone(place.phone, region)
    const existing = findExisting(place, phone?.e164 ?? null)
    let businessId: number
    let isNew = false
    if (existing) {
      businessId = existing.id
      db.prepare(
        `UPDATE businesses SET
           place_id = COALESCE(place_id, ?), data_id = COALESCE(data_id, ?),
           category = COALESCE(?, category), address = COALESCE(?, address), area = COALESCE(?, area),
           city = COALESCE(?, city), lat = COALESCE(?, lat), lng = COALESCE(?, lng),
           rating = COALESCE(?, rating), review_count = COALESCE(?, review_count),
           hours_json = COALESCE(?, hours_json), website_url = COALESCE(?, website_url),
           updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        place.placeId, place.dataId, place.category, place.address, place.area, place.city, place.lat, place.lng,
        place.rating, place.reviewCount, place.hours ? JSON.stringify(place.hours) : null, place.website, businessId
      )
    } else {
      isNew = true
      const res = db
        .prepare(
          `INSERT INTO businesses (place_id, data_id, name, category, address, area, city, lat, lng, maps_url,
             rating, review_count, hours_json, website_url, first_search_id, country)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          place.placeId, place.dataId, place.name, place.category, place.address, place.area, place.city,
          place.lat, place.lng, place.mapsUrl, place.rating, place.reviewCount,
          place.hours ? JSON.stringify(place.hours) : null, place.website, searchId, region.toUpperCase()
        )
      businessId = Number(res.lastInsertRowid)
      db.prepare('INSERT OR IGNORE INTO crm (business_id) VALUES (?)').run(businessId)
    }
    addPhone(businessId, place.phone, region, 'maps')
    if (place.complete) setBusinessStatus(businessId, place.closed ?? 'open')

    const alreadyInList = !isNew && !!existing && existing.first_search_id !== searchId
    const link = db
      .prepare(
        'INSERT OR IGNORE INTO search_results (search_id, business_id, already_in_list, details_done) VALUES (?, ?, ?, ?)'
      )
      .run(searchId, businessId, alreadyInList ? 1 : 0, place.complete ? 1 : 0)
    return { businessId, isNew, alreadyInList, linked: link.changes > 0 }
  })()
}

/** Update a business from its place page (backup path). */
export function applyPlaceDetails(
  searchId: number,
  businessId: number,
  d: { name: string; category: string; address: string; phone: string; website: string; rating: number | null; reviewCount: number | null; hours: Record<string, string[]> | null; newLabel?: boolean; closed?: BusinessStatus | null },
  region: string
): void {
  const db = getDb()
  db.transaction(() => {
    db.prepare(
      `UPDATE businesses SET
         name = CASE WHEN ? <> '' THEN ? ELSE name END,
         category = COALESCE(NULLIF(?, ''), category), address = COALESCE(NULLIF(?, ''), address),
         area = COALESCE(area, ?), city = COALESCE(city, ?),
         website_url = COALESCE(NULLIF(?, ''), website_url), rating = COALESCE(?, rating),
         review_count = COALESCE(?, review_count), hours_json = COALESCE(?, hours_json), updated_at = datetime('now')
       WHERE id = ?`
    ).run(d.name, d.name, d.category, d.address, areaCityFromAddress(d.address).area, areaCityFromAddress(d.address).city, d.website, d.rating, d.reviewCount, d.hours ? JSON.stringify(d.hours) : null, businessId)
    addPhone(businessId, d.phone, region, 'maps')
    if (d.newLabel) db.prepare("UPDATE businesses SET radar_kind = COALESCE(radar_kind, 'recently_opened') WHERE id = ?").run(businessId)
    setBusinessStatus(businessId, d.closed ?? 'open')
    markDetailsDone(searchId, businessId)
  })()
}

/** Open / temporarily closed / permanently closed, as Google Maps shows it. */
export function setBusinessStatus(businessId: number, status: BusinessStatus): void {
  getDb().prepare('UPDATE businesses SET business_status = ? WHERE id = ?').run(status, businessId)
}

export function markDetailsDone(searchId: number, businessId: number): void {
  getDb().prepare('UPDATE search_results SET details_done = 1 WHERE search_id = ? AND business_id = ?').run(searchId, businessId)
}

export function pendingDetails(searchId: number): { businessId: number; mapsUrl: string; name: string }[] {
  return getDb()
    .prepare(
      `SELECT b.id AS businessId, b.maps_url AS mapsUrl, b.name FROM search_results sr
       JOIN businesses b ON b.id = sr.business_id
       WHERE sr.search_id = ? AND sr.details_done = 0 ORDER BY b.id`
    )
    .all(searchId) as { businessId: number; mapsUrl: string; name: string }[]
}

export function detailsCounts(searchId: number): { done: number; total: number } {
  const r = getDb()
    .prepare('SELECT COUNT(*) AS total, COALESCE(SUM(details_done), 0) AS done FROM search_results WHERE search_id = ?')
    .get(searchId) as { total: number; done: number }
  return r
}

/** Remove a business from a search (e.g. it failed the filters after its details loaded). */
export function unlinkFromSearch(searchId: number, businessId: number): void {
  const db = getDb()
  db.transaction(() => {
    db.prepare('DELETE FROM search_results WHERE search_id = ? AND business_id = ?').run(searchId, businessId)
    const stillUsed = db.prepare('SELECT 1 FROM search_results WHERE business_id = ?').get(businessId)
    const touched = db.prepare("SELECT 1 FROM crm WHERE business_id = ? AND (status <> 'New' OR notes <> '')").get(businessId)
    if (!stillUsed && !touched) db.prepare('DELETE FROM businesses WHERE id = ?').run(businessId)
  })()
}

export function getBusinessForFilter(businessId: number): {
  name: string
  category: string | null
  website: string | null
  rating: number | null
  reviewCount: number | null
  hasPhone: boolean
  closed: BusinessStatus | null
} {
  return getDb()
    .prepare(
      `SELECT name, category, website_url AS website, rating, review_count AS reviewCount,
         CASE WHEN business_status IN ('temporarily_closed', 'permanently_closed') THEN business_status END AS closed,
         EXISTS(SELECT 1 FROM phones WHERE business_id = b.id) AS hasPhone
       FROM businesses b WHERE id = ?`
    )
    .get(businessId) as any
}

interface LeadDbRow {
  id: number
  company_size: CompanySize | null
  size_points: number | null
  size_reasons_json: string | null
  radar_kind: string | null
  est_low: number | null
  est_cur: string | null
  est_conf: string | null
  adlib: string | null
  adtr: string | null
  excluded_reason: string | null
  name: string
  category: string | null
  area: string | null
  city: string | null
  address: string | null
  website_url: string | null
  rating: number | null
  review_count: number | null
  maps_url: string | null
  created_at: string
  status: string | null
  follow_up_date: string | null
  score: number | null
  e164: string | null
  raw: string | null
  type: PhoneType | null
  search_ids: string | null
  new_search_ids: string | null
  niches: string | null
  audit_json: string | null
  email_count: number
  social_count: number
  has_ig: number
  ig_state: string | null
  poster_score: number | null
  callable: number | null
  business_status: string | null
}

/** "ok|0" from the ad_checks subquery → an AdCheck. */
function adRow(v: string | null): AdCheck | null {
  if (!v) return null
  const [status, n] = v.split('|')
  return { status: status as AdCheck['status'], activeAds: n === '' ? null : Number(n), url: null, checkedAt: '' }
}

export function listLeads(): LeadRow[] {
  const rows = getDb()
    .prepare(
      `SELECT b.id, b.name, b.category, b.area, b.city, b.address, b.website_url, b.rating, b.review_count,
         b.maps_url, b.created_at, b.excluded_reason, b.radar_kind, b.business_status, c.status,
         (SELECT status || '|' || COALESCE(active_ads, '') FROM ad_checks WHERE business_id = b.id AND source = 'adlibrary') AS adlib,
         le.low AS est_low, le.currency AS est_cur, le.confidence AS est_conf,
         (SELECT status || '|' || COALESCE(active_ads, '') FROM ad_checks WHERE business_id = b.id AND source = 'adstransparency') AS adtr, c.follow_up_date, li.opportunity_score AS score, li.company_size, li.size_points, li.size_reasons_json,
         p.e164, p.raw, p.type, wa.data_json AS audit_json,
         (SELECT COUNT(*) FROM emails WHERE business_id = b.id) AS email_count,
         (SELECT COUNT(*) FROM socials WHERE business_id = b.id) AS social_count,
         EXISTS(SELECT 1 FROM socials WHERE business_id = b.id AND platform = 'instagram') AS has_ig,
         (SELECT status || '|' || COALESCE(json_extract(data_json, '$.inactive'), '') FROM instagram_audits WHERE business_id = b.id) AS ig_state,
         (SELECT ai_score FROM instagram_audits WHERE business_id = b.id) AS poster_score,
         li.callable AS callable,
         (SELECT GROUP_CONCAT(search_id) FROM search_results WHERE business_id = b.id) AS search_ids,
         (SELECT GROUP_CONCAT(search_id) FROM search_results WHERE business_id = b.id AND already_in_list = 0) AS new_search_ids,
         (SELECT GROUP_CONCAT(DISTINCT s.niche) FROM search_results sr JOIN searches s ON s.id = sr.search_id
            WHERE sr.business_id = b.id AND COALESCE(json_extract(s.options_json, '$.kind'), 'search') != 'recheck') AS niches
       FROM businesses b
       LEFT JOIN crm c ON c.business_id = b.id
       LEFT JOIN lead_insights li ON li.business_id = b.id
       LEFT JOIN website_audits wa ON wa.business_id = b.id
       LEFT JOIN lead_estimates le ON le.business_id = b.id
       LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id ORDER BY is_primary DESC, id LIMIT 1)
       ORDER BY b.id DESC`
    )
    .all() as LeadDbRow[]
  // Names that appear 3+ times in the list are chains / franchises (head office decides).
  const sameName = new Map<string, number>()
  for (const r of rows) {
    const k = chainKey(r.name)
    if (k) sameName.set(k, (sameName.get(k) ?? 0) + 1)
  }
  const est = getSettings().estimate
  const hidden = (cat: string | null) => est.hideMoney || est.hiddenNiches.some((n) => n.trim() && (cat ?? '').toLowerCase().includes(n.trim().toLowerCase()))
  return rows.map((r) => {
    const phone = r.e164 ? normalisePhone(r.e164) : null
    let audit: { reachable?: boolean; viewport?: boolean; runningAds?: boolean } | null = null
    try {
      audit = r.audit_json ? JSON.parse(r.audit_json) : null
    } catch {
      audit = null
    }
    const websiteStatus: LeadRow['websiteStatus'] = !r.website_url ? 'none' : !audit ? 'not_checked' : audit.reachable ? 'ok' : 'down'
    const callable = r.callable == null ? !!r.e164 : !!r.callable
    const phoneType = r.type === 'unknown' && phone ? phone.type : r.type
    const businessStatus = (r.business_status as BusinessStatus | null) ?? null
    const quality = leadQuality({
      score: r.score,
      callable,
      phoneType,
      rating: r.rating,
      reviewCount: r.review_count,
      businessStatus,
      excluded: !!r.excluded_reason,
      sameNameCount: sameName.get(chainKey(r.name)) ?? 1,
      size: r.company_size
    })
    return {
      quality: quality.grade,
      qualityReasons: quality.reasons,
      size: r.company_size ?? null,
      sizePoints: r.size_points ?? 0,
      sizeReasons: parseList(r.size_reasons_json),
      businessStatus,
      websiteStatus,
      excludedReason: r.excluded_reason ?? null,
      radarKind: r.radar_kind ?? null,
      estimateLow: r.est_conf === 'high' && r.est_low != null && !hidden(r.category) ? r.est_low : null,
      estimateCurrency: r.est_cur ?? null,
      mobileFriendly: websiteStatus === 'ok' ? !!audit?.viewport : null,
      runningAds: websiteStatus === 'ok' ? !!audit?.runningAds : null,
      adsState: adsState({ website: websiteStatus === 'ok' ? (audit as WebsiteAudit) : null, adLibrary: adRow(r.adlib), adsTransparency: adRow(r.adtr) }),
      emailCount: r.email_count,
      socialCount: r.social_count,
      posterScore: r.poster_score,
      callable,
      instagramStatus: !r.has_ig ? 'none' : r.ig_state?.startsWith('checked|') ? (r.ig_state.endsWith('|1') ? 'inactive' : 'active') : 'link',
      id: r.id,
      name: r.name,
      category: r.category,
      area: r.area,
      city: r.city,
      address: r.address,
      phoneDisplay: phone?.display ?? r.raw,
      phoneE164: r.e164,
      // Re-check numbers saved as "unknown" with the current rules.
      phoneType,
      websiteUrl: r.website_url,
      rating: r.rating,
      reviewCount: r.review_count,
      mapsUrl: r.maps_url,
      status: r.status ?? 'New',
      followUpDate: r.follow_up_date,
      score: r.score,
      searchIds: r.search_ids ? r.search_ids.split(',').map(Number) : [],
      newSearchIds: r.new_search_ids ? r.new_search_ids.split(',').map(Number) : [],
      niches: r.niches ?? '',
      createdAt: r.created_at
    }
  })
}

/** Delete leads for good (with their calls, audits and saved images). */
export function deleteLeads(ids: number[]): number {
  const db = getDb()
  const del = db.prepare('DELETE FROM businesses WHERE id = ?')
  let n = 0
  db.transaction(() => {
    for (const id of ids) n += del.run(id).changes
  })()
  return n
}

export function setStatusForLeads(ids: number[], status: string): void {
  const db = getDb()
  db.transaction(() => {
    for (const id of ids) {
      db.prepare('INSERT OR IGNORE INTO crm (business_id) VALUES (?)').run(id)
      const before = db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(id) as string | null
      db.prepare("UPDATE crm SET status = ?, updated_at = datetime('now') WHERE business_id = ?").run(status, id)
      if (before !== status) db.prepare('INSERT INTO status_changes (business_id, from_status, to_status) VALUES (?, ?, ?)').run(id, before, status)
    }
  })()
}
