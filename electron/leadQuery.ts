// One way to search your leads with plain filters, shared by "Ask NextLead" and the read-only
// access for AI apps (MCP). Read-only: nothing here changes data.

import { SIZE_LABEL } from '@shared/size'
import { getDb } from './db'
import { listLeads } from './db/leads'
import { todayLocal } from './db/crm'
import { CRM_STATUSES } from '@shared/leads'
import type { LeadRow } from '@shared/leads'
import type { Problem } from '@shared/insights'
import type { LeadBrief } from '@shared/ask'
export type { LeadBrief }

export interface LeadQuery {
  /** Words to find in the name, category, area, city, address or phone. */
  text?: string
  area?: string
  city?: string
  category?: string
  status?: string | string[]
  scoreMin?: number
  scoreMax?: number
  ratingMin?: number
  ratingMax?: number
  reviewsMax?: number
  noWebsite?: boolean
  websiteDown?: boolean
  notMobileFriendly?: boolean
  notRunningAds?: boolean
  noInstagram?: boolean
  instagramInactive?: boolean
  hasEmail?: boolean
  mobileOnly?: boolean
  callableOnly?: boolean
  /** Only High quality leads (open, callable, independent, established). */
  highQualityOnly?: boolean
  /** Only big and mid-size companies (bigger projects). */
  bigCompaniesOnly?: boolean
  /** Follow-up date is today or earlier. */
  followUpDue?: boolean
  sort?: 'score' | 'rating' | 'newest' | 'followup' | 'size'
  limit?: number
}


const lc = (s: unknown) => String(s ?? '').toLowerCase()
const has = (hay: unknown, needle: string) => lc(hay).includes(needle.toLowerCase().trim())

function matches(l: LeadRow, q: LeadQuery, today: string): boolean {
  if (q.text?.trim()) {
    const words = q.text.toLowerCase().split(/\s+/).filter(Boolean)
    const hay = lc([l.name, l.category, l.area, l.city, l.address, l.phoneDisplay, l.phoneE164, l.niches].join(' '))
    if (!words.every((w) => hay.includes(w))) return false
  }
  if (q.area?.trim() && !has(l.area, q.area) && !has(l.address, q.area)) return false
  if (q.city?.trim() && !has(l.city, q.city) && !has(l.address, q.city)) return false
  if (q.category?.trim() && !has(l.category, q.category) && !has(l.niches, q.category)) return false
  if (q.status) {
    const wanted = (Array.isArray(q.status) ? q.status : [q.status]).map((s) => s.toLowerCase())
    if (wanted.length && !wanted.includes(l.status.toLowerCase())) return false
  }
  if (q.scoreMin != null && (l.score ?? 0) < q.scoreMin) return false
  if (q.scoreMax != null && (l.score ?? 0) > q.scoreMax) return false
  if (q.ratingMin != null && (l.rating ?? 0) < q.ratingMin) return false
  if (q.ratingMax != null && (l.rating == null || l.rating > q.ratingMax)) return false
  if (q.reviewsMax != null && (l.reviewCount ?? 0) > q.reviewsMax) return false
  if (q.noWebsite && l.websiteStatus !== 'none') return false
  if (q.websiteDown && l.websiteStatus !== 'down') return false
  if (q.notMobileFriendly && l.mobileFriendly !== false) return false
  if (q.notRunningAds && l.adsState !== 'none_found') return false
  if (q.noInstagram && l.instagramStatus !== 'none') return false
  if (q.instagramInactive && l.instagramStatus !== 'inactive') return false
  if (q.hasEmail && !l.emailCount) return false
  if (q.mobileOnly && l.phoneType !== 'mobile') return false
  if (q.callableOnly && !l.callable) return false
  if (q.highQualityOnly && l.quality !== 'high') return false
  if (q.bigCompaniesOnly && l.size !== 'large' && l.size !== 'medium') return false
  if (q.followUpDue && !(l.followUpDate && l.followUpDate <= today)) return false
  return true
}

function problemsFor(ids: number[]): Map<number, string[]> {
  const out = new Map<number, string[]>()
  if (!ids.length) return out
  const rows = getDb()
    .prepare(`SELECT business_id, problems_json FROM lead_insights WHERE business_id IN (${ids.map(() => '?').join(',')})`)
    .all(...ids) as { business_id: number; problems_json: string }[]
  for (const r of rows) {
    try {
      out.set(r.business_id, (JSON.parse(r.problems_json) as Problem[]).slice(0, 4).map((p) => p.text))
    } catch {
      out.set(r.business_id, [])
    }
  }
  return out
}

function brief(l: LeadRow, problems: string[]): LeadBrief {
  return {
    id: l.id,
    name: l.name,
    category: l.category,
    area: l.area,
    city: l.city,
    phone: l.phoneDisplay,
    phoneType: l.phoneType,
    score: l.score,
    status: l.status,
    followUpDate: l.followUpDate,
    rating: l.rating,
    reviews: l.reviewCount,
    website: { none: 'no website', not_checked: 'not checked', down: 'not working', ok: 'working' }[l.websiteStatus],
    instagram: { none: 'no Instagram', link: 'not checked', active: 'active', inactive: 'inactive' }[l.instagramStatus],
    companySize: l.size ? SIZE_LABEL[l.size] : 'not known',
    problems
  }
}

export function findLeads(q: LeadQuery): { total: number; leads: LeadBrief[] } {
  const today = todayLocal()
  const all = listLeads().filter((l) => !l.excludedReason && matches(l, q, today))
  const sorters: Record<string, (a: LeadRow, b: LeadRow) => number> = {
    score: (a, b) => (b.score ?? 0) - (a.score ?? 0),
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    newest: (a, b) => b.id - a.id,
    followup: (a, b) => (a.followUpDate ?? '9999').localeCompare(b.followUpDate ?? '9999'),
    size: (a, b) => b.sizePoints - a.sizePoints || (b.score ?? 0) - (a.score ?? 0)
  }
  all.sort(sorters[q.sort ?? 'score'] ?? sorters.score)
  const limit = Math.min(200, Math.max(1, Math.round(q.limit ?? 20)))
  const top = all.slice(0, limit)
  const probs = problemsFor(top.map((l) => l.id))
  return { total: all.length, leads: top.map((l) => brief(l, probs.get(l.id) ?? [])) }
}

/** Leads per status, and the numbers that matter today. */
export function pipelineSummary(): { total: number; byStatus: Record<string, number>; followUpsDue: number; callable: number } {
  const all = listLeads().filter((l) => !l.excludedReason)
  const today = todayLocal()
  const byStatus: Record<string, number> = Object.fromEntries(CRM_STATUSES.map((s) => [s, 0]))
  for (const l of all) byStatus[l.status] = (byStatus[l.status] ?? 0) + 1
  return {
    total: all.length,
    byStatus,
    followUpsDue: all.filter((l) => l.followUpDate && l.followUpDate <= today && !['Won', 'Lost', 'Not interested'].includes(l.status)).length,
    callable: all.filter((l) => l.callable).length
  }
}

/** Full detail for one lead (for AI answers): contact, problems, pitch, notes, last calls. */
export function leadDetails(id: number): Record<string, unknown> | null {
  const db = getDb()
  const l = listLeads().find((x) => x.id === id)
  if (!l || l.excludedReason) return null
  const ins = db.prepare('SELECT services_json, pitch_call, pitch_whatsapp FROM lead_insights WHERE business_id = ?').get(id) as any
  const crm = db.prepare('SELECT notes, tags, attempts FROM crm WHERE business_id = ?').get(id) as any
  const calls = db.prepare('SELECT at, outcome, note FROM call_logs WHERE business_id = ? ORDER BY id DESC LIMIT 5').all(id)
  const emails = db.prepare('SELECT email FROM emails WHERE business_id = ?').pluck().all(id)
  const socials = db.prepare('SELECT platform, url FROM socials WHERE business_id = ?').all(id)
  const meetings = (db.prepare("SELECT started_at, title, summary_json FROM meetings WHERE business_id = ? AND summary_json IS NOT NULL ORDER BY started_at DESC LIMIT 3").all(id) as { started_at: string; title: string; summary_json: string }[]).map((m) => {
    try {
      const x = JSON.parse(m.summary_json)
      return { date: m.started_at.slice(0, 10), title: m.title, summary: x.summary, clientWants: x.clientWants, nextSteps: x.nextSteps }
    } catch {
      return { date: m.started_at.slice(0, 10), title: m.title }
    }
  })
  let services: string[] = []
  try {
    services = JSON.parse(ins?.services_json ?? '[]')
  } catch {
    services = []
  }
  return {
    ...brief(l, problemsFor([id]).get(id) ?? []),
    address: l.address,
    websiteUrl: l.websiteUrl,
    mapsUrl: l.mapsUrl,
    emails,
    socials,
    services,
    pitchCall: ins?.pitch_call ?? null,
    pitchWhatsapp: ins?.pitch_whatsapp ?? null,
    notes: crm?.notes ?? '',
    tags: crm?.tags ?? '',
    attempts: crm?.attempts ?? 0,
    recentCalls: calls,
    meetings
  }
}
