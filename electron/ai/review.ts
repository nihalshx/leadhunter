// AI work for one lead: website design review (screenshots), then an AI-written pitch.
// Anything that fails keeps the rules-based score and template pitch, and is marked
// "AI pending" so it can be retried later ("Run pending AI reviews").

import { getDb } from '../db'
import { getInsights, scoreBusiness } from '../db/crm'
import { mediaPath } from '../media'
import { getSettings } from '../settings'
import { log } from '../logger'
import { SERVICES, type Service } from '@shared/insights'
import type { WebsiteAudit } from '@shared/website'
import { AiError, AiKeyError, callJson, DailyLimitError, imagePart, type Part } from './gemini'
import { DesignReview, designReviewJsonSchema, designReviewPrompt, Pitch, pitchJsonSchema, pitchPrompt } from './prompts'

export type AiOutcome = 'done' | 'partial' | 'pending' | 'quota' | 'badkey'

function parse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

function setDesignPending(businessId: number, pending: boolean): void {
  getDb().prepare('UPDATE website_audits SET ai_pending = ? WHERE business_id = ?').run(pending ? 1 : 0, businessId)
}

function setPitchPending(businessId: number, pending: boolean): void {
  getDb().prepare('UPDATE lead_insights SET ai_pending = ? WHERE business_id = ?').run(pending ? 1 : 0, businessId)
}

/** Does this lead have a website screenshot still waiting for an AI design review? */
function needsDesignReview(businessId: number): { audit: WebsiteAudit; name: string; category: string | null } | null {
  const r = getDb()
    .prepare(
      `SELECT b.name, b.category, wa.data_json, wa.ai_score FROM website_audits wa JOIN businesses b ON b.id = wa.business_id WHERE wa.business_id = ?`
    )
    .get(businessId) as any
  if (!r || r.ai_score != null) return null
  const audit = parse<WebsiteAudit | null>(r.data_json, null)
  if (!audit?.reachable || !audit.desktopShot) return null
  return { audit, name: r.name, category: r.category }
}

export interface ReviewOptions {
  /** Write a new AI pitch even if one exists. */
  forcePitch?: boolean
  shouldStop?: () => boolean
  log?: (message: string) => void
}

/**
 * Run the AI steps for one lead. Never throws for AI problems: returns what happened.
 * DailyLimitError / AiKeyError are reported as 'quota' / 'badkey' so callers can stop asking.
 */
export async function aiReviewLead(businessId: number, opts: ReviewOptions = {}): Promise<AiOutcome> {
  const say = opts.log ?? (() => {})
  const name = (getDb().prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(businessId) as string) ?? `#${businessId}`
  let failed = false

  const handle = (err: unknown, step: 'design' | 'pitch'): AiOutcome | null => {
    if (step === 'design') setDesignPending(businessId, true)
    setPitchPending(businessId, true)
    if (err instanceof DailyLimitError) return 'quota'
    if (err instanceof AiKeyError) return 'badkey'
    if (err instanceof Error && err.message === 'stopped') throw err
    failed = true
    say(`${name}: ${err instanceof AiError ? err.message : 'AI step failed'}`)
    if (!(err instanceof AiError)) log.error('AI review failed', err)
    return null
  }

  // 1. Website design review (desktop + mobile screenshots).
  const design = needsDesignReview(businessId)
  if (design) {
    const parts: Part[] = [{ text: designReviewPrompt(design.name, design.category, design.audit) }]
    for (const shot of [design.audit.desktopShot, design.audit.mobileShot]) {
      const p = shot ? imagePart(mediaPath(shot)) : null
      if (p) parts.push(p)
    }
    try {
      const review = await callJson({
        label: `design review of ${name}`,
        parts,
        schema: DesignReview,
        jsonSchema: designReviewJsonSchema,
        shouldStop: opts.shouldStop,
        onWait: say
      })
      getDb()
        .prepare('UPDATE website_audits SET ai_score = ?, ai_issues_json = ?, ai_summary = ?, ai_pending = 0 WHERE business_id = ?')
        .run(review.design_score, JSON.stringify(review.issues), review.summary, businessId)
      say(`${name}: website design ${review.design_score}/10 — ${review.summary}`)
    } catch (err) {
      const stop = handle(err, 'design')
      if (stop) return stop
    }
  }

  // 2. Score again (the design score can add points), then 3. the AI pitch.
  scoreBusiness(businessId)
  const insights = getInsights(businessId)
  if (!insights) return 'pending'
  if (insights.generatedBy === 'ai' && !opts.forcePitch && !failed) {
    setPitchPending(businessId, false)
    return 'done'
  }
  const b = getDb()
    .prepare(
      `SELECT b.name, b.category, b.area, b.city, b.rating, b.review_count, b.website_url, wa.ai_summary
       FROM businesses b LEFT JOIN website_audits wa ON wa.business_id = b.id WHERE b.id = ?`
    )
    .get(businessId) as any
  try {
    const pitch = await callJson({
      label: `pitch for ${name}`,
      parts: [
        {
          text: pitchPrompt(
            {
              name: b.name,
              category: b.category,
              area: b.area,
              city: b.city,
              rating: b.rating,
              reviewCount: b.review_count,
              websiteUrl: b.website_url,
              problems: insights.problems.map((p) => p.text),
              websiteSummary: b.ai_summary
            },
            getSettings()
          )
        }
      ],
      schema: Pitch,
      jsonSchema: pitchJsonSchema,
      shouldStop: opts.shouldStop,
      onWait: say
    })
    // Keep only known service names; fall back to the rules' choice if the AI gave none.
    const services = pitch.services.filter((s): s is Service => (SERVICES as readonly string[]).includes(s))
    getDb()
      .prepare(
        `UPDATE lead_insights SET pitch_call = ?, pitch_whatsapp = ?, services_json = ?, generated_by = 'ai', ai_pending = 0, updated_at = datetime('now') WHERE business_id = ?`
      )
      .run(pitch.pitch_call.trim(), pitch.pitch_whatsapp.trim(), JSON.stringify(services.length ? services : insights.services), businessId)
    say(`${name}: AI pitch written`)
  } catch (err) {
    const stop = handle(err, 'pitch')
    if (stop) return stop
  }
  return failed ? 'partial' : 'done'
}

/** Leads waiting for AI (quota ran out, no key at the time, or an error). */
export function pendingAiLeads(): number[] {
  return getDb()
    .prepare(
      `SELECT business_id FROM lead_insights WHERE ai_pending = 1
       UNION SELECT business_id FROM website_audits WHERE ai_pending = 1`
    )
    .pluck()
    .all() as number[]
}

export function markAiPending(businessId: number): void {
  setPitchPending(businessId, true)
  if (needsDesignReview(businessId)) setDesignPending(businessId, true)
}
