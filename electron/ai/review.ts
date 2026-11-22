// AI work for one lead: website design review (screenshots), then an AI-written pitch.
// Anything that fails keeps the rules-based score and template pitch, and is marked
// "AI pending" so it can be retried later ("Run pending AI reviews").

import { pitchable } from '../evidence'
import { getDb } from '../db'
import { getInsights, scoreBusiness } from '../db/crm'
import { mediaPath } from '../media'
import { getSettings } from '../settings'
import { log } from '../logger'
import { SERVICES, type Service } from '@shared/insights'
import type { WebsiteAudit } from '@shared/website'
import { aiEnabled, AiError, AiKeyError, AiOffError, callJson, DailyLimitError, imagePart, visionReady, type Part } from './client'
import { DesignReview, designReviewJsonSchema, designReviewPrompt, Pitch, pitchJsonSchema, pitchPrompt, PosterReview, posterReviewJsonSchema, posterReviewPrompt } from './prompts'
import type { InstagramProfile } from '@shared/instagram'

export type AiOutcome = 'done' | 'partial' | 'pending' | 'quota' | 'badkey' | 'off'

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

function setPosterPending(businessId: number, pending: boolean): void {
  getDb().prepare('UPDATE instagram_audits SET ai_pending = ? WHERE business_id = ?').run(pending ? 1 : 0, businessId)
}

/** Instagram grid still waiting for an AI poster review? */
function needsPosterReview(businessId: number): { profile: InstagramProfile; name: string; category: string | null } | null {
  const r = getDb()
    .prepare(
      `SELECT b.name, b.category, ia.data_json, ia.ai_score, ia.status FROM instagram_audits ia JOIN businesses b ON b.id = ia.business_id WHERE ia.business_id = ?`
    )
    .get(businessId) as any
  if (!r || r.status !== 'checked' || r.ai_score != null) return null
  const profile = parse<InstagramProfile | null>(r.data_json, null)
  if (!profile?.gridImage) return null
  return { profile, name: r.name, category: r.category }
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
  // AI mode switched off: keep the rules-based score and template pitch, ask nothing.
  if (!aiEnabled()) {
    scoreBusiness(businessId)
    return 'off'
  }
  const name = (getDb().prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(businessId) as string) ?? `#${businessId}`
  let failed = false

  const handle = (err: unknown, step: 'design' | 'poster' | 'pitch'): AiOutcome | null => {
    if (step === 'design') setDesignPending(businessId, true)
    if (step === 'poster') setPosterPending(businessId, true)
    setPitchPending(businessId, true)
    if (err instanceof DailyLimitError) return 'quota'
    if (err instanceof AiKeyError) return 'badkey'
    if (err instanceof AiOffError) return 'off'
    if (err instanceof Error && err.message === 'stopped') throw err
    failed = true
    say(`${name}: ${err instanceof AiError ? err.message : 'AI step failed'}`)
    if (!(err instanceof AiError)) log.error('AI review failed', err)
    return null
  }

  // 1. Website design review (desktop + mobile screenshots).
  // (Models that can't read images skip the two picture reviews; the pitch still uses AI.)
  const canSee = await visionReady()
  const design = canSee ? needsDesignReview(businessId) : null
  if (design) {
    const parts: Part[] = [{ text: designReviewPrompt(design.name, design.category, design.audit) }]
    for (const shot of [design.audit.desktopShot, design.audit.mobileShot]) {
      const p = shot ? imagePart(mediaPath(shot)) : null
      if (p) parts.push(p)
    }
    try {
      const review = await callJson({
        label: `design review of ${name}`,
        purpose: 'vision',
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

  // 2. Instagram poster review (one 3×3 grid image).
  const poster = canSee ? needsPosterReview(businessId) : null
  if (poster) {
    const grid = imagePart(mediaPath(poster.profile.gridImage!))
    if (grid) {
      try {
        const review = await callJson({
          label: `Instagram review of ${name}`,
          purpose: 'vision',
          parts: [{ text: posterReviewPrompt(poster.name, poster.category, poster.profile) }, grid],
          schema: PosterReview,
          jsonSchema: posterReviewJsonSchema,
          shouldStop: opts.shouldStop,
          onWait: say
        })
        getDb()
          .prepare('UPDATE instagram_audits SET ai_score = ?, ai_issues_json = ?, ai_summary = ?, ai_pending = 0 WHERE business_id = ?')
          .run(review.poster_score, JSON.stringify(review.issues), review.summary, businessId)
        say(`${name}: Instagram posters ${review.poster_score}/10 — ${review.summary}`)
      } catch (err) {
        const stop = handle(err, 'poster')
        if (stop) return stop
      }
    }
  }

  // 3. Score again (design / poster scores can add points), then 4. the AI pitch.
  scoreBusiness(businessId)
  const insights = getInsights(businessId)
  if (!insights) return 'pending'
  if (insights.generatedBy === 'ai' && !opts.forcePitch && !failed) {
    setPitchPending(businessId, false)
    return 'done'
  }
  const b = getDb()
    .prepare(
      `SELECT b.name, b.category, b.area, b.city, b.rating, b.review_count, b.website_url, wa.ai_summary, ia.ai_summary AS ig_summary
       FROM businesses b LEFT JOIN website_audits wa ON wa.business_id = b.id
       LEFT JOIN instagram_audits ia ON ia.business_id = b.id WHERE b.id = ?`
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
              // Same filter as the rules pitch: only sure, up-to-date problems.
              problems: insights.problems.filter((p) => pitchable(p, getSettings().evidence?.staleDays ?? 30)).map((p) => p.text),
              websiteSummary: b.ai_summary,
              instagramSummary: b.ig_summary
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
       UNION SELECT business_id FROM website_audits WHERE ai_pending = 1
       UNION SELECT business_id FROM instagram_audits WHERE ai_pending = 1`
    )
    .pluck()
    .all() as number[]
}

export function markAiPending(businessId: number): void {
  setPitchPending(businessId, true)
  if (needsDesignReview(businessId)) setDesignPending(businessId, true)
  if (needsPosterReview(businessId)) setPosterPending(businessId, true)
}
