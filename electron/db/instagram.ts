// Saving Instagram audits and reading them for a lead.

import { queueImageHash } from '../images'
import { getDb } from './index'
import { previousInstagram, recordInstagramChanges } from '../changes'
import type { InstagramProfile, InstagramStatus, LeadInstagram } from '@shared/instagram'

function parse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

export function instagramLinkFor(businessId: number): string | null {
  return (getDb().prepare("SELECT url FROM socials WHERE business_id = ? AND platform = 'instagram' LIMIT 1").pluck().get(businessId) as string | undefined) ?? null
}

export function saveInstagram(
  businessId: number,
  status: InstagramStatus,
  profile: InstagramProfile | null,
  message: string | null = null,
  opts: { keepAiReview?: boolean } = {}
): void {
  const db = getDb()
  const data = profile ? { ...profile, message } : { message }
  if (status === 'checked' && profile?.images?.length) setImmediate(() => queueImageHash(businessId, 'ig'))
  recordInstagramChanges(businessId, previousInstagram(businessId), { status, inactive: profile?.inactive ?? undefined, followers: profile?.followers })
  if (opts.keepAiReview && status === 'checked') {
    db.prepare(
      `INSERT INTO instagram_audits (business_id, status, data_json, post_images_json, audited_at) VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(business_id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json,
         post_images_json = excluded.post_images_json, audited_at = excluded.audited_at`
    ).run(businessId, status, JSON.stringify(data), JSON.stringify(profile?.images ?? []))
    return
  }
  db.prepare(
    `INSERT INTO instagram_audits (business_id, status, data_json, post_images_json, audited_at)
     VALUES (?, ?, ?, ?, datetime('now'))
     ON CONFLICT(business_id) DO UPDATE SET status = excluded.status, data_json = excluded.data_json,
       post_images_json = excluded.post_images_json, audited_at = excluded.audited_at,
       ai_score = CASE WHEN excluded.status = 'checked' THEN NULL ELSE ai_score END,
       ai_issues_json = CASE WHEN excluded.status = 'checked' THEN NULL ELSE ai_issues_json END,
       ai_summary = CASE WHEN excluded.status = 'checked' THEN NULL ELSE ai_summary END`
  ).run(businessId, status, JSON.stringify(data), JSON.stringify(profile?.images ?? []))
}

export function lastInstagramCheck(businessId: number): { status: InstagramStatus; auditedAt: string } | null {
  const r = getDb().prepare('SELECT status, audited_at FROM instagram_audits WHERE business_id = ?').get(businessId) as any
  return r ? { status: r.status, auditedAt: r.audited_at } : null
}

export function getLeadInstagram(businessId: number): LeadInstagram | null {
  const url = instagramLinkFor(businessId)
  const r = getDb().prepare('SELECT * FROM instagram_audits WHERE business_id = ?').get(businessId) as any
  if (!r && !url) return null
  const data = parse<any>(r?.data_json, {})
  return {
    status: r?.status ?? 'no_login',
    url,
    profile: r?.status === 'checked' || r?.status === 'private' ? (data as InstagramProfile) : null,
    ai: r?.ai_score != null ? { score: r.ai_score, issues: parse<string[]>(r.ai_issues_json, []), summary: r.ai_summary ?? '' } : null,
    message: data?.message ?? null
  }
}

export function markInstagramDone(searchId: number, businessId: number): void {
  getDb().prepare('UPDATE search_results SET instagram_done = 1 WHERE search_id = ? AND business_id = ?').run(searchId, businessId)
}
