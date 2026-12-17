// Saving website audits, and reading everything about one lead for the detail screen.

import { chainKey, leadQuality } from '@shared/quality'
import type { CompanySize } from '@shared/size'
import { queueImageHash } from '../images'
import { suggestUnreachable } from './crm'
import { getDb } from './index'
import { previousWebsiteAudit, recordWebsiteChanges } from '../changes'
import { addPhone } from './leads'
import { normalisePhone } from '../phone'
import { getCrm, getInsights, listCallLogs } from './crm'
import { getLeadInstagram } from './instagram'
import type { LeadDetail, LeadPhone, PhoneType } from '@shared/leads'
import type { SocialLink, WebsiteAudit } from '@shared/website'

export function saveWebsiteAudit(businessId: number, audit: WebsiteAudit, region: string, opts: { keepAiReview?: boolean } = {}): void {
  const db = getDb()
  db.transaction(() => {
    recordWebsiteChanges(businessId, previousWebsiteAudit(businessId), audit)
    // A re-check without AI keeps the earlier AI design review instead of wiping it.
    const aiReset = opts.keepAiReview ? '' : ', ai_score = NULL, ai_issues_json = NULL, ai_summary = NULL, ai_pending = 0'
    db.prepare(
      `INSERT INTO website_audits (business_id, data_json, desktop_shot, mobile_shot, audited_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(business_id) DO UPDATE SET data_json = excluded.data_json, desktop_shot = excluded.desktop_shot,
         mobile_shot = excluded.mobile_shot, audited_at = excluded.audited_at${aiReset}`
    ).run(businessId, JSON.stringify(audit), audit.desktopShot, audit.mobileShot)
    // Replace what an earlier check of this website found.
    db.prepare('DELETE FROM emails WHERE business_id = ?').run(businessId)
    db.prepare('DELETE FROM socials WHERE business_id = ?').run(businessId)
    const addEmail = db.prepare('INSERT OR IGNORE INTO emails (business_id, email, source_url) VALUES (?, ?, ?)')
    for (const email of audit.emails) addEmail.run(businessId, email, audit.finalUrl)
    const addSocial = db.prepare('INSERT OR IGNORE INTO socials (business_id, platform, url, handle) VALUES (?, ?, ?, ?)')
    for (const s of audit.socials) addSocial.run(businessId, s.platform, s.url, s.handle)
    for (const tel of audit.phonesFound) addPhone(businessId, tel, region, 'website')
  })()
  if (audit.reachable) queueImageHash(businessId, 'web')
}

export function markWebsiteDone(searchId: number, businessId: number): void {
  getDb().prepare('UPDATE search_results SET website_done = 1 WHERE search_id = ? AND business_id = ?').run(searchId, businessId)
}

export function pendingWebsiteAudits(searchId: number): { businessId: number; name: string; websiteUrl: string | null; auditedAt: string | null }[] {
  return getDb()
    .prepare(
      `SELECT b.id AS businessId, b.name, b.website_url AS websiteUrl, wa.audited_at AS auditedAt
       FROM search_results sr JOIN businesses b ON b.id = sr.business_id
       LEFT JOIN website_audits wa ON wa.business_id = b.id
       WHERE sr.search_id = ? AND sr.website_done = 0 ORDER BY b.id`
    )
    .all(searchId) as any[]
}

export function websiteCounts(searchId: number): { done: number; total: number } {
  return getDb()
    .prepare('SELECT COUNT(*) AS total, COALESCE(SUM(website_done), 0) AS done FROM search_results WHERE search_id = ?')
    .get(searchId) as { done: number; total: number }
}

function parse<T>(json: string | null, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

export function getLeadDetail(id: number): LeadDetail | null {
  const db = getDb()
  const b = db
    .prepare(
      `SELECT b.*, c.status, c.follow_up_date, c.follow_up_at, c.notes, c.lost_reason, c.lost_note, c.decision_maker, c.budget FROM businesses b LEFT JOIN crm c ON c.business_id = b.id WHERE b.id = ?`
    )
    .get(id) as any
  if (!b) return null
  const phones = (
    db.prepare('SELECT raw, e164, type, source, is_primary FROM phones WHERE business_id = ? ORDER BY is_primary DESC, id').all(id) as any[]
  ).map((p): LeadPhone => {
    const n = p.e164 ? normalisePhone(p.e164) : null
    return {
      e164: p.e164,
      display: n?.display ?? p.raw,
      type: (p.type === 'unknown' && n ? n.type : p.type) as PhoneType,
      source: p.source,
      isPrimary: !!p.is_primary
    }
  })
  const audit = db.prepare('SELECT data_json, ai_score, ai_issues_json, ai_summary, ai_pending FROM website_audits WHERE business_id = ?').get(id) as
    | { data_json: string; ai_score: number | null; ai_issues_json: string | null; ai_summary: string | null; ai_pending: number }
    | undefined
  const insightsPending = db.prepare('SELECT ai_pending FROM lead_insights WHERE business_id = ?').pluck().get(id) as number | undefined
  const insights = getInsights(id)
  const key = chainKey(b.name)
  const sameName = key ? (db.prepare('SELECT name FROM businesses WHERE lower(substr(name, 1, 3)) = lower(substr(?, 1, 3))').pluck().all(b.name) as string[]).filter((n) => chainKey(n) === key).length : 1
  const sizeRow = db.prepare('SELECT company_size, size_reasons_json FROM lead_insights WHERE business_id = ?').get(id) as
    | { company_size: CompanySize | null; size_reasons_json: string | null }
    | undefined
  let sizeReasons: string[] = []
  try {
    sizeReasons = sizeRow?.size_reasons_json ? JSON.parse(sizeRow.size_reasons_json) : []
  } catch {
    sizeReasons = []
  }
  const quality = leadQuality({
    score: insights?.score ?? null,
    callable: insights ? insights.callable : phones.some((p) => p.e164),
    phoneType: phones[0]?.type ?? null,
    rating: b.rating,
    reviewCount: b.review_count,
    businessStatus: b.business_status ?? null,
    excluded: !!b.excluded_reason,
    sameNameCount: sameName,
    size: sizeRow?.company_size ?? null
  })
  return {
    id: b.id,
    businessStatus: b.business_status ?? null,
    quality: quality.grade,
    qualityReasons: quality.reasons,
    size: sizeRow?.company_size ?? null,
    sizeReasons,
    excludedReason: b.excluded_reason ?? null,
    radarKind: b.radar_kind ?? null,
    name: b.name,
    category: b.category,
    address: b.address,
    area: b.area,
    city: b.city,
    lat: b.lat,
    lng: b.lng,
    mapsUrl: b.maps_url,
    rating: b.rating,
    reviewCount: b.review_count,
    hours: parse(b.hours_json, null),
    websiteUrl: b.website_url,
    phones,
    emails: db.prepare('SELECT email, source_url AS sourceUrl FROM emails WHERE business_id = ? ORDER BY id').all(id) as any,
    socials: db.prepare('SELECT platform, url, handle FROM socials WHERE business_id = ?').all(id) as SocialLink[],
    website: audit ? parse<WebsiteAudit | null>(audit.data_json, null) : null,
    websiteAi: audit?.ai_score != null ? { score: audit.ai_score, issues: parse<string[]>(audit.ai_issues_json, []), summary: audit.ai_summary ?? '' } : null,
    aiPending: !!audit?.ai_pending || !!insightsPending,
    instagram: getLeadInstagram(id),
    status: b.status ?? 'New',
    followUpDate: b.follow_up_date,
    followUpTime: b.follow_up_at ? String(b.follow_up_at).slice(11, 16) : null,
    notes: b.notes ?? '',
    lostReason: b.lost_reason ?? null,
    lostNote: b.lost_note ?? null,
    decisionMaker: b.decision_maker ?? null,
    budget: b.budget ?? null,
    suggestUnreachable: suggestUnreachable(id),
    tags: getCrm(id).tags,
    attempts: getCrm(id).attempts,
    insights,
    calls: listCallLogs(id),
    searches: (
      db
        .prepare(
          `SELECT s.id, s.niche, s.location_text AS locationText, sr.already_in_list AS alreadyInList
           FROM search_results sr JOIN searches s ON s.id = sr.search_id WHERE sr.business_id = ? ORDER BY s.id`
        )
        .all(id) as any[]
    ).map((s) => ({ ...s, alreadyInList: !!s.alreadyInList })),
    createdAt: b.created_at
  }
}
