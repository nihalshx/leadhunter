// Review screen (Feature 6a) and the learning score (6b / R8).

import { getDb } from './db'
import { getSettings, saveSettings } from './settings'
import { rescoreAll } from './db/crm'
import { excludeLead, unexcludeLead } from './exclusions'
import { DEFAULT_SCORING, type ScoringWeights } from '@shared/settings'
import { LADDER, STARTER_WEIGHTS, suggestWeights, weightKeyFor, type Example, type Suggestion } from '@shared/learn'
import type { Problem } from '@shared/insights'

export type Decision = 'approve' | 'skip' | 'exclude'

/** The scoring signals a lead has right now (sure problems only). */
export function currentFeatures(businessId: number): { features: string[]; score: number | null } {
  const r = getDb().prepare('SELECT opportunity_score, problems_json FROM lead_insights WHERE business_id = ?').get(businessId) as
    | { opportunity_score: number; problems_json: string }
    | undefined
  let problems: Problem[] = []
  try {
    problems = r ? (JSON.parse(r.problems_json) as Problem[]) : []
  } catch {
    problems = []
  }
  const keys = new Set(problems.filter((p) => p.confidence !== 'low').map((p) => weightKeyFor(p.key)))
  return { features: [...keys].filter((k) => k in DEFAULT_SCORING), score: r?.opportunity_score ?? null }
}

export function decide(businessId: number, decision: Decision, source: 'owner' | 'auto' = 'owner'): void {
  const { features, score } = currentFeatures(businessId)
  getDb()
    .prepare(
      `INSERT INTO lead_decisions (business_id, decision, score_then, features_json, source) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(business_id) DO UPDATE SET decision = excluded.decision, decided_at = datetime('now'), score_then = excluded.score_then,
         features_json = excluded.features_json, source = excluded.source`
    )
    .run(businessId, decision, score, JSON.stringify(features), source)
  if (decision === 'exclude') excludeLead(businessId, 'business', 'Excluded in Review')
}

/** U = undo: forget the decision (and the exclusion it made). */
export function undoDecision(businessId: number): void {
  const d = getDb().prepare('SELECT decision FROM lead_decisions WHERE business_id = ?').pluck().get(businessId) as string | undefined
  getDb().prepare('DELETE FROM lead_decisions WHERE business_id = ?').run(businessId)
  if (d === 'exclude') unexcludeLead(businessId)
}

/** After a search scored a new lead: decide automatically when Settings say so. */
export function autoDecide(businessId: number): void {
  const db = getDb()
  if (db.prepare('SELECT 1 FROM lead_decisions WHERE business_id = ?').get(businessId)) return
  const r = getSettings().review
  if (!r.enabled) return decide(businessId, 'approve', 'auto')
  const hasPhone = !!db.prepare('SELECT 1 FROM phones WHERE business_id = ? AND e164 IS NOT NULL').get(businessId)
  if (r.autoSkipNoPhone && !hasPhone) return decide(businessId, 'skip', 'auto')
  const score = (db.prepare('SELECT opportunity_score FROM lead_insights WHERE business_id = ?').pluck().get(businessId) as number | undefined) ?? 0
  if (r.autoApproveMin > 0 && score >= r.autoApproveMin) decide(businessId, 'approve', 'auto')
}

/** Freeze the features at the first call when there is no decision (never use later features). */
export function freezeAtFirstCall(businessId: number): void {
  const db = getDb()
  const owned = db.prepare("SELECT 1 FROM lead_decisions WHERE business_id = ? AND source IN ('owner', 'auto')").get(businessId)
  if (owned) return
  db.prepare('INSERT OR IGNORE INTO lead_features (business_id, features_json) VALUES (?, ?)').run(businessId, JSON.stringify(currentFeatures(businessId).features))
}

export interface ReviewCard {
  id: number
  name: string
  category: string | null
  area: string | null
  score: number | null
  estimateLow: number | null
  estimateCurrency: string | null
  radar: string | null
}

/** Undecided leads: recently opened (radar) first, then score, then estimate. Excluded / closed left out. */
export function reviewQueue(limit = 50): { total: number; cards: ReviewCard[] } {
  const db = getDb()
  const where = `b.excluded_reason IS NULL AND COALESCE(c.status, 'New') = 'New' AND b.id NOT IN (SELECT business_id FROM lead_decisions)`
  const total = db.prepare(`SELECT COUNT(*) FROM businesses b LEFT JOIN crm c ON c.business_id = b.id WHERE ${where}`).pluck().get() as number
  const cards = db
    .prepare(
      `SELECT b.id, b.name, b.category, COALESCE(b.area, b.city) AS area, li.opportunity_score AS score,
         CASE WHEN le.confidence = 'high' THEN le.low END AS estimateLow, le.currency AS estimateCurrency, b.radar_kind AS radar
       FROM businesses b LEFT JOIN crm c ON c.business_id = b.id LEFT JOIN lead_insights li ON li.business_id = b.id
       LEFT JOIN lead_estimates le ON le.business_id = b.id
       WHERE ${where}
       ORDER BY (b.radar_kind = 'recently_opened') DESC, COALESCE(li.opportunity_score, 0) DESC, COALESCE(le.low, 0) DESC, b.id DESC LIMIT ?`
    )
    .all(limit) as ReviewCard[]
  return { total, cards }
}

// ---------- Learning (R8 ladder) ----------

function parseList(s: string | null | undefined): string[] {
  try {
    const v = s ? JSON.parse(s) : []
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** One example per lead: the strongest outcome, with features frozen before it. */
export function learningExamples(): Example[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT b.id, c.status, c.updated_at,
         d.decision, d.decided_at, d.features_json AS d_features, d.source,
         f.features_json AS f_features,
         (SELECT COUNT(*) FROM call_logs WHERE business_id = b.id AND outcome NOT IN ('No answer', 'Wrong number', 'Scan report sent')) AS answered,
         (SELECT MAX(at) FROM call_logs WHERE business_id = b.id) AS last_call
       FROM businesses b LEFT JOIN crm c ON c.business_id = b.id
       LEFT JOIN lead_decisions d ON d.business_id = b.id LEFT JOIN lead_features f ON f.business_id = b.id`
    )
    .all() as {
    id: number
    status: string | null
    updated_at: string | null
    decision: string | null
    decided_at: string | null
    d_features: string | null
    source: string | null
    f_features: string | null
    answered: number
    last_call: string | null
  }[]
  const out: Example[] = []
  for (const r of rows) {
    const owned = r.source === 'owner' || r.source === 'auto'
    const features = owned ? parseList(r.d_features) : r.f_features ? parseList(r.f_features) : null
    if (!features) continue // no features from before the outcome → never guess
    const t = r.last_call ?? r.updated_at ?? r.decided_at ?? ''
    const st = r.status ?? 'New'
    if (st === 'Won') out.push({ features, y: 1, w: LADDER.final, t })
    else if (st === 'Lost' || st === 'Not interested') out.push({ features, y: 0, w: LADDER.final, t })
    else if (st === 'Proposal sent') out.push({ features, y: 1, w: LADDER.proposal, t })
    else if (st === 'Interested' || st === 'Meeting set') out.push({ features, y: 1, w: LADDER.interested, t })
    else if (r.answered > 0) out.push({ features, y: 1, w: LADDER.answered, t })
    else if (r.source === 'owner' && r.decision === 'approve') out.push({ features, y: 1, w: LADDER.review, t: r.decided_at ?? t })
    else if (r.source === 'owner' && (r.decision === 'skip' || r.decision === 'exclude')) out.push({ features, y: 0, w: LADDER.review, t: r.decided_at ?? t })
  }
  return out
}

export function learningStatus(): Suggestion & { current: ScoringWeights } {
  const current = getSettings().scoring
  return { ...suggestWeights(learningExamples(), current as unknown as Record<string, number>), current }
}

export interface WeightVersion {
  id: number
  weights: ScoringWeights
  source: string
  metrics: unknown
  appliedAt: string
}

export function weightHistory(): WeightVersion[] {
  return (getDb().prepare('SELECT * FROM weight_versions ORDER BY id DESC LIMIT 30').all() as any[]).map((r) => ({
    id: r.id,
    weights: JSON.parse(r.weights_json),
    source: r.source,
    metrics: r.metrics_json ? JSON.parse(r.metrics_json) : null,
    appliedAt: r.applied_at
  }))
}

/** The owner clicked Apply (or picked a starter set / rolled back). Weights never change silently. */
export function applyWeights(weights: Partial<ScoringWeights>, source: string, metrics: unknown = null): ScoringWeights {
  const db = getDb()
  const before = getSettings().scoring
  // Keep the version being replaced, so it can always be rolled back to.
  if (!db.prepare('SELECT 1 FROM weight_versions').get()) db.prepare("INSERT INTO weight_versions (weights_json, source) VALUES (?, 'before learning')").run(JSON.stringify(before))
  const next = { ...before } as ScoringWeights
  for (const k of Object.keys(DEFAULT_SCORING) as (keyof ScoringWeights)[]) {
    const v = weights[k]
    if (typeof v === 'number' && Number.isFinite(v)) next[k] = Math.max(0, Math.min(50, Math.round(v)))
  }
  saveSettings({ scoring: next })
  db.prepare('INSERT INTO weight_versions (weights_json, source, metrics_json) VALUES (?, ?, ?)').run(JSON.stringify(next), source, metrics ? JSON.stringify(metrics) : null)
  rescoreAll()
  return next
}

export function applySuggested(): ScoringWeights {
  const s = learningStatus()
  if (!s.ready || !s.suggested) throw new Error(s.message)
  return applyWeights(s.suggested as Partial<ScoringWeights>, 'learned', s.metrics)
}

export function rollbackWeights(versionId: number): ScoringWeights {
  const r = getDb().prepare('SELECT weights_json FROM weight_versions WHERE id = ?').pluck().get(versionId) as string | undefined
  if (!r) throw new Error('That version is gone.')
  return applyWeights(JSON.parse(r), `rollback to #${versionId}`)
}

export function applyStarterWeights(niche: string): ScoringWeights {
  const preset = STARTER_WEIGHTS[niche]
  if (!preset) throw new Error('Unknown kind of business')
  return applyWeights({ ...DEFAULT_SCORING, ...preset } as ScoringWeights, `starter:${niche}`)
}
