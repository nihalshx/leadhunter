// Scores (lead_insights), CRM status / follow-ups / notes, call logs, call queue and dashboard.

import { QUALITY_RANK, chainKey, leadQuality } from '@shared/quality'
import { companySize, type CompanySize, type SizeResult } from '@shared/size'
import { imageFlags } from '../images'
import { updateRecentlyOpened } from '../radar'
import { freezeAtFirstCall } from '../review'
import { log } from '../logger'
import { computeEstimate, estimatePitchLine } from '../estimate'
import { NOT_EXCLUDED, recomputeExclusion } from '../exclusions'
import { FIXABLE_THEMES } from '@shared/reviews'
import { getDb } from './index'
import { emitEvent } from '../events'
import { todayPlan } from '../today'
import { followUpFromNote, type FollowUpOptions } from '@shared/followup'
import { normalisePhone } from '../phone'
import { computeInsights, type LeadFacts } from '../scoring'
import { getSettings } from '../settings'
import {
  CALL_OUTCOMES,
  CLOSED_STATUSES,
  type CallLog,
  type CallQueueRow,
  type CrmUpdate,
  type DashboardData,
  type LeadInsights,
  type LogCallInput,
  type Problem
} from '@shared/insights'
import { CRM_STATUSES } from '@shared/leads'
import type { WebsiteAudit } from '@shared/website'

function parse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

/** Local date as YYYY-MM-DD (the owner's own calendar day). */
export function todayLocal(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------------- Scoring ----------------

function gatherFacts(businessId: number): LeadFacts | null {
  const db = getDb()
  const b = db
    .prepare('SELECT name, category, area, city, rating, review_count, website_url, updated_at, radar_kind FROM businesses WHERE id = ?')
    .get(businessId) as any
  if (!b) return null
  const wa = db.prepare('SELECT data_json, ai_score FROM website_audits WHERE business_id = ?').get(businessId) as any
  const ig = db.prepare('SELECT status, data_json, ai_score, audited_at FROM instagram_audits WHERE business_id = ?').get(businessId) as any
  const igData = parse<{ lastPostAt?: string; inactive?: boolean; externalUrl?: string | null; checkedAt?: string }>(ig?.data_json, {})
  const rvRow = db.prepare("SELECT insights_json, checked_at FROM review_checks WHERE business_id = ? AND status = 'ok'").get(businessId) as
    | { insights_json: string; checked_at: string }
    | undefined
  const reviewThemes = parse<{ complaints?: { theme: string }[] }>(rvRow?.insights_json, {}).complaints ?? []
  const website = parse<WebsiteAudit | null>(wa?.data_json, null)
  const adCheck = (source: string) => {
    const r = db.prepare('SELECT status, active_ads, url, checked_at FROM ad_checks WHERE business_id = ? AND source = ?').get(businessId, source) as any
    return r ? { status: r.status, activeAds: r.active_ads, url: r.url, checkedAt: r.checked_at } : null
  }
  // Earlier times the website did not open (from snapshots), plus this check.
  const failTimes = (
    db
      .prepare("SELECT taken_at FROM business_snapshots WHERE business_id = ? AND website_reachable = 0 AND taken_at >= datetime('now', '-30 days') ORDER BY taken_at")
      .pluck()
      .all(businessId) as string[]
  ).map((t) => t.replace(' ', 'T') + 'Z')
  if (website && website.hasWebsite && !website.reachable) failTimes.push(website.auditedAt)
  return {
    name: b.name,
    category: b.category,
    area: b.area,
    city: b.city,
    rating: b.rating,
    reviewCount: b.review_count,
    websiteUrl: b.website_url,
    hasPhone: !!db.prepare('SELECT 1 FROM phones WHERE business_id = ? AND e164 IS NOT NULL').get(businessId),
    website,
    websiteAiScore: wa?.ai_score ?? null,
    hasInstagram: !!db.prepare("SELECT 1 FROM socials WHERE business_id = ? AND platform = 'instagram'").get(businessId),
    socialsChecked: !b.website_url || !!website,
    instagramLastPost: igData.lastPostAt ?? null,
    instagramInactive: ig && ig.status === 'checked' ? !!igData.inactive : null,
    posterAiScore: ig?.ai_score ?? null,
    reviewComplaints: reviewThemes.map((t) => t.theme).filter((t) => t in FIXABLE_THEMES),
    websiteFailTimes: failTimes,
    instagramChecked: !!ig && ig.status === 'checked',
    instagramExternalUrl: igData.externalUrl ?? null,
    instagramDatesClear: !!igData.lastPostAt,
    instagramCheckedAt: ig && ig.status === 'checked' ? igData.checkedAt ?? ig.audited_at : null,
    adLibrary: adCheck('adlibrary'),
    adsTransparency: adCheck('adstransparency'),
    mapsCheckedAt: b.updated_at ? String(b.updated_at).replace(' ', 'T') + (String(b.updated_at).endsWith('Z') ? '' : 'Z') : null,
    reviewsCheckedAt: rvRow?.checked_at ?? null,
    recentlyOpened: b.radar_kind === 'recently_opened',
    imageFlags: imageFlags(businessId)
  }
}

/** Recalculate one lead's score, problems, services and (rules) pitch. */
export function scoreBusiness(businessId: number): LeadInsights | null {
  recomputeExclusion(businessId)
  try {
    updateRecentlyOpened(businessId)
  } catch (err) {
    log.warn('Radar flag failed', err)
  }
  const facts = gatherFacts(businessId)
  if (!facts) return null
  try {
    computeEstimate(businessId)
    facts.estimateLine = estimatePitchLine(businessId)
  } catch (err) {
    log.warn('Estimate failed', err)
  }
  const insights = computeInsights(facts, getSettings())
  const db = getDb()
  const existing = db.prepare('SELECT generated_by FROM lead_insights WHERE business_id = ?').get(businessId) as { generated_by: string } | undefined
  if (existing?.generated_by === 'ai') {
    // Keep the AI-written pitch; only refresh the score and problems.
    db.prepare(
      `UPDATE lead_insights SET opportunity_score = ?, callable = ?, problems_json = ?, updated_at = datetime('now') WHERE business_id = ?`
    ).run(insights.score, insights.callable ? 1 : 0, JSON.stringify(insights.problems), businessId)
  } else {
    db.prepare(
      `INSERT INTO lead_insights (business_id, opportunity_score, callable, problems_json, services_json, pitch_call, pitch_whatsapp, generated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'rules', datetime('now'))
       ON CONFLICT(business_id) DO UPDATE SET opportunity_score = excluded.opportunity_score, callable = excluded.callable,
         problems_json = excluded.problems_json, services_json = excluded.services_json, pitch_call = excluded.pitch_call,
         pitch_whatsapp = excluded.pitch_whatsapp, generated_by = 'rules', updated_at = excluded.updated_at`
    ).run(
      businessId,
      insights.score,
      insights.callable ? 1 : 0,
      JSON.stringify(insights.problems),
      JSON.stringify(insights.services),
      insights.pitchCall,
      insights.pitchWhatsapp
    )
  }
  try {
    updateCompanySize(businessId, facts)
  } catch (err) {
    log.warn('Company size failed', err)
  }
  return getInsights(businessId)
}

/** Company size (Big / Mid-size / Small) from what is already saved: Maps, website, Instagram, ads. */
function updateCompanySize(businessId: number, facts: LeadFacts): SizeResult {
  const db = getDb()
  const ig = db.prepare("SELECT data_json FROM instagram_audits WHERE business_id = ? AND status = 'checked'").get(businessId) as { data_json: string } | undefined
  const adsFound = [facts.adLibrary, facts.adsTransparency].some((a) => !!a && a.status !== 'error' && (a.activeAds ?? 0) > 0)
  const result = companySize({
    name: facts.name,
    category: facts.category,
    reviewCount: facts.reviewCount,
    sameNameCount: chainCounts().get(chainKey(facts.name)) ?? 1,
    branchesPage: facts.website?.size?.branchesPage,
    careersPage: facts.website?.size?.careersPage,
    internalPages: facts.website?.size?.internalPages ?? null,
    hasLinkedIn: !!db.prepare("SELECT 1 FROM socials WHERE business_id = ? AND platform = 'linkedin'").get(businessId),
    runningAds: !!facts.website?.runningAds || adsFound,
    instagramFollowers: parse<{ followers?: number | null }>(ig?.data_json, {}).followers ?? null
  })
  db.prepare('UPDATE lead_insights SET company_size = ?, size_points = ?, size_reasons_json = ? WHERE business_id = ?').run(
    result.size,
    result.points,
    JSON.stringify(result.reasons),
    businessId
  )
  return result
}

export function getInsights(businessId: number): LeadInsights | null {
  const r = getDb().prepare('SELECT * FROM lead_insights WHERE business_id = ?').get(businessId) as any
  if (!r) return null
  return {
    score: r.opportunity_score,
    callable: !!r.callable,
    problems: parse<Problem[]>(r.problems_json, []),
    services: parse(r.services_json, []),
    pitchCall: r.pitch_call ?? '',
    pitchWhatsapp: r.pitch_whatsapp ?? '',
    generatedBy: r.generated_by
  }
}

/** Score every lead (after weights or agency profile change, or for old leads). Fast: no network. */
export function rescoreAll(onlyMissing = false): number {
  const ids = getDb()
    .prepare(
      onlyMissing
        ? 'SELECT id FROM businesses WHERE id NOT IN (SELECT business_id FROM lead_insights)'
        : 'SELECT id FROM businesses'
    )
    .pluck()
    .all() as number[]
  const run = getDb().transaction(() => {
    for (const id of ids) scoreBusiness(id)
  })
  run()
  return ids.length
}

export function pendingScoring(searchId: number): number[] {
  return getDb().prepare('SELECT business_id FROM search_results WHERE search_id = ? AND scoring_done = 0').pluck().all(searchId) as number[]
}

export function markScoringDone(searchId: number, businessId: number): void {
  getDb().prepare('UPDATE search_results SET scoring_done = 1 WHERE search_id = ? AND business_id = ?').run(searchId, businessId)
}

// ---------------- CRM ----------------

/** Keep a history of status changes (the weekly report counts them). */
export function recordStatusChange(businessId: number, from: string | null, to: string): void {
  getDb().prepare('INSERT INTO status_changes (business_id, from_status, to_status) VALUES (?, ?, ?)').run(businessId, from, to)
}

/** Day-part times and festival dates from Settings (D1). */
export function followUpOptions(): FollowUpOptions {
  const f = getSettings().followUp
  return { dayparts: { morning: f.morning, afternoon: f.afternoon, evening: f.evening, night: f.night }, festivals: f.festivals }
}

export function updateCrm(businessId: number, patch: CrmUpdate): void {
  const sets: string[] = []
  const values: unknown[] = []
  if (patch.status !== undefined) {
    if (!(CRM_STATUSES as readonly string[]).includes(patch.status)) throw new Error(`Unknown status: ${patch.status}`)
    sets.push('status = ?'), values.push(patch.status)
  }
  if (patch.followUpDate !== undefined) {
    if (patch.followUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(patch.followUpDate)) throw new Error('Follow-up date must be YYYY-MM-DD')
    if (patch.followUpTime && !/^\d{2}:\d{2}$/.test(patch.followUpTime)) throw new Error('Follow-up time must be HH:MM')
    sets.push('follow_up_date = ?'), values.push(patch.followUpDate || null)
    // D1: the time goes with the date; a new date without a time clears the old time.
    sets.push('follow_up_at = ?'), values.push(patch.followUpDate && patch.followUpTime ? `${patch.followUpDate}T${patch.followUpTime}` : null)
    sets.push('reminded_at = NULL')
  }
  if (patch.tags !== undefined) sets.push('tags = ?'), values.push(patch.tags.trim())
  if (patch.notes !== undefined) sets.push('notes = ?'), values.push(patch.notes)
  if (patch.lostReason !== undefined) sets.push('lost_reason = ?'), values.push(patch.lostReason ? String(patch.lostReason).slice(0, 60) : null)
  if (patch.lostNote !== undefined) sets.push('lost_note = ?'), values.push(patch.lostNote ? String(patch.lostNote).slice(0, 500) : null)
  if (patch.decisionMaker !== undefined) sets.push('decision_maker = ?'), values.push(patch.decisionMaker ? String(patch.decisionMaker).slice(0, 120) : null)
  if (patch.budget !== undefined) sets.push('budget = ?'), values.push(patch.budget ? String(patch.budget).slice(0, 60) : null)
  // Side paths come back on a date: Unreachable after N days (one more try), Not now on its date (default 30 days).
  if (patch.status === 'Unreachable' && patch.followUpDate === undefined) sets.push('follow_up_date = ?'), values.push(todayLocal(getSettings().crm.unreachableDays))
  if (patch.status === 'Not now' && patch.followUpDate === undefined) sets.push('follow_up_date = COALESCE(follow_up_date, ?)'), values.push(todayLocal(30))
  if (!sets.length) return
  sets.push("updated_at = datetime('now')")
  const db = getDb()
  db.prepare('INSERT OR IGNORE INTO crm (business_id) VALUES (?)').run(businessId)
  const before = patch.status !== undefined ? (db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(businessId) as string | null) : null
  db.prepare(`UPDATE crm SET ${sets.join(', ')} WHERE business_id = ?`).run(...values, businessId)
  if (patch.status !== undefined && before !== patch.status) {
    recordStatusChange(businessId, before, patch.status)
    emitEvent('lead.status_changed', { businessId, from: before, to: patch.status })
  }
}

/** Status a call outcome leads to. */
function statusFor(outcome: string): string {
  return outcome
}

/**
 * Wrong number: mark that number invalid and switch to the next one. Returns the status to use:
 * unchanged when another number exists, otherwise Unreachable.
 */
function wrongNumber(businessId: number, current: string | null): string {
  const db = getDb()
  const phones = db.prepare('SELECT id FROM phones WHERE business_id = ? AND e164 IS NOT NULL AND invalid = 0 ORDER BY is_primary DESC, id').pluck().all(businessId) as number[]
  if (phones[0]) db.prepare('UPDATE phones SET invalid = 1, is_primary = 0 WHERE id = ?').run(phones[0])
  const next = phones[1]
  if (next) {
    db.prepare('UPDATE phones SET is_primary = 1 WHERE id = ?').run(next)
    return current && current !== 'New' ? current : 'No answer'
  }
  return 'Unreachable'
}

/** Unanswered calls in the last N days (Part C attempt limit). */
export function recentNoAnswers(businessId: number): number {
  const c = getSettings().crm
  return getDb()
    .prepare("SELECT COUNT(*) FROM call_logs WHERE business_id = ? AND outcome = 'No answer' AND at >= strftime('%Y-%m-%dT%H:%M:%fZ','now', ?)")
    .pluck()
    .get(businessId, `-${c.attemptDays} days`) as number
}
export const suggestUnreachable = (businessId: number) => recentNoAnswers(businessId) >= getSettings().crm.attemptLimit

/**
 * Log a call: adds it to the timeline, adds 1 to attempts and sets the status.
 * Follow-up date: when not given, "No answer" → tomorrow, "Call back" → in 2 days,
 * closed outcomes (Won / Lost / Not interested) clear it, others keep it.
 */
export function logCall(businessId: number, input: LogCallInput): void {
  if (!(CALL_OUTCOMES as readonly string[]).includes(input.outcome)) throw new Error(`Unknown outcome: ${input.outcome}`)
  freezeAtFirstCall(businessId)
  const db = getDb()
  const before0 = (db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(businessId) as string | undefined) ?? null
  const status = input.outcome === 'Wrong number' ? wrongNumber(businessId, before0) : statusFor(input.outcome)
  let followUp: string | null | undefined = input.followUpDate
  // A date in the note ("call back next Thursday") wins over the automatic one.
  const fromNote = followUp === undefined && !CLOSED_STATUSES.includes(status) ? followUpFromNote(input.note, new Date(), followUpOptions()) : null
  let followUpTime: string | null | undefined = input.followUpTime
  if (fromNote) (followUp = fromNote.date), (followUpTime = fromNote.time ?? null)
  if (followUp === undefined) {
    if (input.outcome === 'No answer') followUp = todayLocal(1)
    else if (input.outcome === 'Call back') followUp = todayLocal(2)
    else if (status === 'Unreachable') followUp = todayLocal(getSettings().crm.unreachableDays)
    else if (status === 'Not now') followUp = todayLocal(30)
    else if (status === 'Proposal sent') followUp = todayLocal(getSettings().crm.proposalStaleDays)
    else if (CLOSED_STATUSES.includes(status)) followUp = null
    else {
      // The call that was due has now happened: clear a follow-up date that has passed.
      const current = (db.prepare('SELECT follow_up_date FROM crm WHERE business_id = ?').pluck().get(businessId) as string | null) ?? null
      if (current && current <= todayLocal()) followUp = null
    }
  }
  const statusBefore = (db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(businessId) as string | undefined) ?? null
  db.transaction(() => {
    db.prepare("INSERT INTO call_logs (business_id, at, outcome, note) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), ?, ?)").run(
      businessId,
      input.outcome,
      input.note.trim()
    )
    db.prepare('INSERT OR IGNORE INTO crm (business_id) VALUES (?)').run(businessId)
    db.prepare("UPDATE crm SET attempts = attempts + 1, status = ?, updated_at = datetime('now') WHERE business_id = ?").run(status, businessId)
    if (followUp !== undefined) updateCrm(businessId, { followUpDate: followUp, followUpTime: followUpTime ?? null })
  })()
  emitEvent('call.logged', {
    businessId,
    outcome: input.outcome,
    note: input.note.trim(),
    followUpDate: (db.prepare('SELECT follow_up_date FROM crm WHERE business_id = ?').pluck().get(businessId) as string | null) ?? null
  })
  if (statusBefore !== status) {
    recordStatusChange(businessId, statusBefore, status)
    emitEvent('lead.status_changed', { businessId, from: statusBefore, to: status })
  }
}

export function listCallLogs(businessId: number): CallLog[] {
  return getDb().prepare('SELECT id, at, outcome, note FROM call_logs WHERE business_id = ? ORDER BY id DESC').all(businessId) as CallLog[]
}

export function deleteCallLog(id: number): void {
  const db = getDb()
  const row = db.prepare('SELECT business_id FROM call_logs WHERE id = ?').get(id) as { business_id: number } | undefined
  if (!row) return
  db.transaction(() => {
    db.prepare('DELETE FROM call_logs WHERE id = ?').run(id)
    db.prepare('UPDATE crm SET attempts = MAX(0, attempts - 1) WHERE business_id = ?').run(row.business_id)
  })()
}

export function getCrm(businessId: number): { status: string; followUpDate: string | null; attempts: number; tags: string; notes: string } {
  const r = getDb().prepare('SELECT status, follow_up_date, attempts, tags, notes FROM crm WHERE business_id = ?').get(businessId) as any
  return {
    status: r?.status ?? 'New',
    followUpDate: r?.follow_up_date ?? null,
    attempts: r?.attempts ?? 0,
    tags: r?.tags ?? '',
    notes: r?.notes ?? ''
  }
}

// ---------------- Call tracker ----------------

const QUEUE_SELECT = `
  SELECT b.id, b.name, b.category, b.area, COALESCE(li.opportunity_score, 0) AS score,
    p.e164, p.raw, p.type, c.status, c.follow_up_date, c.follow_up_at, c.attempts, li.pitch_call, li.pitch_whatsapp, li.problems_json,
    b.rating, b.review_count, b.business_status, b.excluded_reason, li.company_size,
    (SELECT MAX(at) FROM call_logs WHERE business_id = b.id) AS last_call_at
  FROM businesses b
  JOIN crm c ON c.business_id = b.id
  LEFT JOIN lead_insights li ON li.business_id = b.id
  LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL ORDER BY is_primary DESC, id LIMIT 1)`

function toQueueRow(r: any): CallQueueRow {
  const n = r.e164 ? normalisePhone(r.e164) : null
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    area: r.area,
    score: r.score,
    phoneE164: r.e164,
    phoneDisplay: n?.display ?? r.raw,
    phoneType: r.type === 'unknown' && n ? n.type : r.type,
    status: r.status,
    followUpDate: r.follow_up_date,
    followUpTime: r.follow_up_at ? String(r.follow_up_at).slice(11, 16) : null,
    attempts: r.attempts,
    pitchCall: r.pitch_call,
    pitchWhatsapp: r.pitch_whatsapp,
    topProblems: parse<Problem[]>(r.problems_json, []).slice(0, 3).map((p) => p.text),
    lastCallAt: r.last_call_at,
    quality: leadQuality({
      score: r.score,
      callable: !!r.e164,
      phoneType: r.type === 'unknown' && n ? n.type : r.type,
      rating: r.rating,
      reviewCount: r.review_count,
      businessStatus: r.business_status,
      excluded: !!r.excluded_reason,
      sameNameCount: chainCounts().get(chainKey(r.name)) ?? 1,
      size: r.company_size
    }).grade,
    size: r.company_size ?? null
  }
}

let chainCache: { at: number; map: Map<string, number> } | null = null
/** How many businesses share each (cleaned) name; cached for a few seconds. */
function chainCounts(): Map<string, number> {
  if (chainCache && Date.now() - chainCache.at < 5000) return chainCache.map
  const map = new Map<string, number>()
  for (const name of getDb().prepare('SELECT name FROM businesses').pluck().all() as string[]) {
    const k = chainKey(name)
    if (k) map.set(k, (map.get(k) ?? 0) + 1)
  }
  chainCache = { at: Date.now(), map }
  return map
}

/** Review screen gate (Feature 6): approved leads only; with Review off, everything except skipped. */
function reviewGate(): string {
  return getSettings().review?.enabled
    ? "b.id IN (SELECT business_id FROM lead_decisions WHERE decision = 'approve')"
    : "b.id NOT IN (SELECT business_id FROM lead_decisions WHERE decision IN ('skip', 'exclude'))"
}

export function callQueue(): { due: CallQueueRow[]; fresh: CallQueueRow[]; today: string } {
  const db = getDb()
  const today = todayLocal()
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  const due = db
    .prepare(`${QUEUE_SELECT} WHERE c.follow_up_date IS NOT NULL AND c.follow_up_date <= ? AND c.status NOT IN (${closed}) AND ${NOT_EXCLUDED} ORDER BY c.follow_up_date, COALESCE(c.follow_up_at, c.follow_up_date || 'T99'), score DESC`)
    .all(today, ...CLOSED_STATUSES)
    .map(toQueueRow)
  const fresh = db
    .prepare(`${QUEUE_SELECT} WHERE c.status = 'New' AND p.e164 IS NOT NULL AND ${NOT_EXCLUDED} AND (c.follow_up_date IS NULL OR c.follow_up_date > ?)
        AND COALESCE(b.business_status, 'open') <> 'permanently_closed'
        AND b.id NOT IN (SELECT business_id FROM sequence_runs WHERE status = 'active') AND ${reviewGate()} ORDER BY score DESC, b.id LIMIT 300`)
    .all(today)
    .map(toQueueRow)
    // Best leads first: quality, then opportunity score.
    .sort((a, b) => QUALITY_RANK[a.quality ?? 'good'] - QUALITY_RANK[b.quality ?? 'good'] || b.score - a.score)
    .slice(0, 100)
  return { due, fresh, today }
}

// ---------------- Dashboard ----------------

export function dashboard(): DashboardData {
  const db = getDb()
  const count = (sql: string, ...args: unknown[]) => (db.prepare(sql).pluck().get(...args) as number) ?? 0
  const today = todayLocal()
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  const statusCounts = new Map(
    (db.prepare('SELECT status, COUNT(*) AS n FROM crm GROUP BY status').all() as { status: string; n: number }[]).map((r) => [r.status, r.n])
  )
  return {
    totals: {
      leads: count('SELECT COUNT(*) FROM businesses'),
      callable: count('SELECT COUNT(*) FROM lead_insights WHERE callable = 1'),
      followUpsDue: count(`SELECT COUNT(*) FROM crm WHERE follow_up_date IS NOT NULL AND follow_up_date <= ? AND status NOT IN (${closed})`, today, ...CLOSED_STATUSES),
      meetingsSet: statusCounts.get('Meeting set') ?? 0,
      won: statusCounts.get('Won') ?? 0
    },
    byStatus: CRM_STATUSES.map((status) => ({ status, count: statusCounts.get(status) ?? 0 })),
    topOpportunities: (
      db
        .prepare(
          `SELECT b.id, b.name, b.category, b.area, li.opportunity_score AS score, c.status, li.problems_json,
             b.rating, b.review_count, b.business_status, p.type AS phone_type, p.e164, li.company_size
           FROM lead_insights li JOIN businesses b ON b.id = li.business_id JOIN crm c ON c.business_id = b.id
           LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL ORDER BY is_primary DESC, id LIMIT 1)
           WHERE li.callable = 1 AND c.status NOT IN (${closed}) AND ${NOT_EXCLUDED}
             AND COALESCE(b.business_status, 'open') = 'open' ORDER BY li.opportunity_score DESC, b.id LIMIT 60`
        )
        .all(...CLOSED_STATUSES) as any[]
    ).map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      area: r.area,
      score: r.score,
      status: r.status,
      problems: parse<Problem[]>(r.problems_json, []).slice(0, 2).map((p) => p.text),
      ...(() => {
        const q = leadQuality({
          score: r.score,
          callable: true,
          phoneType: r.phone_type === 'unknown' && r.e164 ? (normalisePhone(r.e164)?.type ?? 'unknown') : r.phone_type,
          rating: r.rating,
          reviewCount: r.review_count,
          businessStatus: r.business_status,
          sameNameCount: chainCounts().get(chainKey(r.name)) ?? 1,
          size: r.company_size
        })
        return { quality: q.grade, qualityReasons: q.reasons, size: (r.company_size ?? null) as CompanySize | null }
      })()
    }))
      .sort((a, b) => QUALITY_RANK[a.quality] - QUALITY_RANK[b.quality] || b.score - a.score)
      .slice(0, 10),
    today: todayPlan(),
    recentSearches: (
      db.prepare('SELECT id, niche, location_text, status, counts_json, created_at FROM searches ORDER BY id DESC LIMIT 5').all() as any[]
    ).map((r) => ({
      id: r.id,
      niche: r.niche,
      locationText: r.location_text,
      status: r.status,
      kept: parse<{ kept?: number }>(r.counts_json, {}).kept ?? 0,
      createdAt: r.created_at
    })),
    // Calls logged today (local day; stored in UTC).
    callsToday: (db.prepare('SELECT at FROM call_logs WHERE at >= ?').all(new Date(Date.now() - 36 * 3600_000).toISOString()) as { at: string }[]).filter(
      (r) => todayLocalOf(r.at) === today
    ).length
  }
}

function todayLocalOf(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
