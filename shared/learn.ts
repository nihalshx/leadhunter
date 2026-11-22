// Self-learning score (Feature 6b, R8). Plain logistic regression with L2 pulled towards the
// current weights (not zero), class weighting, standardised binary features, batch gradient
// descent. Pure functions only. Weights never change silently: this only suggests.

export interface Example {
  /** Signal keys present (problem keys at decision / first-call time). */
  features: string[]
  /** 1 = good lead, 0 = not. */
  y: 0 | 1
  /** Label weight from the outcome ladder (0.2 … 1). */
  w: number
  /** When the outcome happened (ISO), for the time split. */
  t: string
}

/** R8 outcome ladder. */
export const LADDER = { review: 0.2, answered: 0.4, interested: 0.7, proposal: 0.8, final: 1 } as const

export const NEED_USEFUL = 80
export const NEED_POS = 10
export const NEED_NEG = 10

export interface Model {
  keys: string[]
  /** Coefficients on raw 0/1 features (log-odds per signal). */
  coef: Record<string, number>
  intercept: number
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))

/** Turn point weights into a starting model: ~20 points ≈ 1 unit of log-odds. */
export const POINTS_PER_UNIT = 20
export function priorFromWeights(keys: string[], weights: Record<string, number>): Model {
  return { keys, coef: Object.fromEntries(keys.map((k) => [k, (weights[k] ?? 0) / POINTS_PER_UNIT])), intercept: 0 }
}

export function train(examples: Example[], keys: string[], prior: Model, opts: { lambda?: number; iters?: number; lr?: number } = {}): Model {
  const lambda = opts.lambda ?? 1
  const iters = opts.iters ?? 600
  const lr = opts.lr ?? 0.3
  const n = examples.length
  if (!n) return prior
  const X = examples.map((e) => keys.map((k) => (e.features.includes(k) ? 1 : 0)))
  const mean = keys.map((_, j) => X.reduce((s, r) => s + r[j], 0) / n)
  const sd = keys.map((_, j) => Math.sqrt(X.reduce((s, r) => s + (r[j] - mean[j]) ** 2, 0) / n) || 1)
  const Z = X.map((r) => r.map((v, j) => (v - mean[j]) / sd[j]))
  // Class weighting: both classes count equally in total.
  const wPos = examples.filter((e) => e.y === 1).reduce((s, e) => s + e.w, 0) || 1
  const wNeg = examples.filter((e) => e.y === 0).reduce((s, e) => s + e.w, 0) || 1
  const sw = examples.map((e) => e.w * (e.y === 1 ? (wPos + wNeg) / (2 * wPos) : (wPos + wNeg) / (2 * wNeg)))
  const total = sw.reduce((a, b) => a + b, 0)
  // Prior in standardised space.
  const p0 = keys.map((k, j) => (prior.coef[k] ?? 0) * sd[j])
  const b = [...p0]
  let b0 = prior.intercept + keys.reduce((s, k, j) => s + (prior.coef[k] ?? 0) * mean[j], 0)
  for (let it = 0; it < iters; it++) {
    const g = new Array(keys.length).fill(0)
    let g0 = 0
    for (let i = 0; i < n; i++) {
      const p = sigmoid(b0 + Z[i].reduce((s, v, j) => s + v * b[j], 0))
      const d = (p - examples[i].y) * sw[i]
      g0 += d
      for (let j = 0; j < keys.length; j++) g[j] += d * Z[i][j]
    }
    b0 -= (lr * g0) / total
    for (let j = 0; j < keys.length; j++) b[j] -= lr * (g[j] / total + (lambda / total) * (b[j] - p0[j]))
  }
  const coef = Object.fromEntries(keys.map((k, j) => [k, b[j] / sd[j]]))
  const intercept = b0 - keys.reduce((s, k, j) => s + (b[j] / sd[j]) * mean[j], 0)
  return { keys, coef, intercept }
}

/** Area under the ROC curve (ties count half). */
export function auc(scores: number[], ys: (0 | 1)[]): number {
  const pos = scores.filter((_, i) => ys[i] === 1)
  const neg = scores.filter((_, i) => ys[i] === 0)
  if (!pos.length || !neg.length) return 0.5
  let s = 0
  for (const p of pos) for (const q of neg) s += p > q ? 1 : p === q ? 0.5 : 0
  return s / (pos.length * neg.length)
}

/** How many of the top-N scored examples turned out good. */
export function hitRate(scores: number[], ys: (0 | 1)[], top = 20): { hits: number; of: number } {
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0]).slice(0, top)
  return { hits: order.filter(([, i]) => ys[i] === 1).length, of: order.length }
}

export const pointsScore = (features: string[], weights: Record<string, number>) => features.reduce((s, k) => s + Math.max(0, weights[k] ?? 0), 0)

/** Coefficients → point weights on the same scale (max = current max), each 0–50, never negative. */
export function toPoints(m: Model, current: Record<string, number>): Record<string, number> {
  const maxNow = Math.max(1, ...Object.values(current))
  const maxCoef = Math.max(1e-9, ...m.keys.map((k) => m.coef[k]))
  return Object.fromEntries(m.keys.map((k) => [k, Math.max(0, Math.min(50, Math.round((Math.max(0, m.coef[k]) / maxCoef) * maxNow)))]))
}

export interface Suggestion {
  ready: boolean
  /** "Learning: 46 of 80 useful results" */
  useful: number
  need: number
  pos: number
  neg: number
  message: string
  suggested?: Record<string, number>
  metrics?: { aucNow: number; aucNew: number; hitsNow: number; hitsNew: number; testSize: number; topN: number; winsInTest: number }
}

/** Train on the older 80 %, test on the newest 20 %; suggest only if the new weights do better. */
export function suggestWeights(examples: Example[], current: Record<string, number>): Suggestion {
  const keys = Object.keys(current)
  const pos = examples.filter((e) => e.y === 1 && e.w >= LADDER.interested).length
  const neg = examples.filter((e) => e.y === 0).length
  const base = { useful: examples.length, need: NEED_USEFUL, pos, neg }
  if (examples.length < NEED_USEFUL || pos < NEED_POS || neg < NEED_NEG) {
    const parts = [
      examples.length < NEED_USEFUL && `${NEED_USEFUL - examples.length} more results`,
      pos < NEED_POS && `${NEED_POS - pos} more Interested / Meeting set / Won`,
      neg < NEED_NEG && `${NEED_NEG - neg} more Lost / Not interested / skipped`
    ].filter(Boolean)
    return { ready: false, ...base, message: `Need ${parts.join(', ')} to learn.` }
  }
  const sorted = [...examples].sort((a, b) => a.t.localeCompare(b.t))
  const cut = Math.floor(sorted.length * 0.8)
  const trainSet = sorted.slice(0, cut)
  const test = sorted.slice(cut)
  const model = train(trainSet, keys, priorFromWeights(keys, current))
  const suggested = toPoints(model, current)
  const ys = test.map((e) => e.y)
  const now = test.map((e) => pointsScore(e.features, current))
  const nw = test.map((e) => pointsScore(e.features, suggested))
  const topN = Math.min(20, test.length)
  const metrics = {
    aucNow: auc(now, ys),
    aucNew: auc(nw, ys),
    hitsNow: hitRate(now, ys, topN).hits,
    hitsNew: hitRate(nw, ys, topN).hits,
    testSize: test.length,
    topN,
    winsInTest: ys.filter((y) => y === 1).length
  }
  const better = metrics.aucNew > metrics.aucNow + 0.01 && metrics.hitsNew >= metrics.hitsNow
  return better
    ? { ready: true, ...base, message: `New weights would have found ${metrics.hitsNew} of your recent good leads in the top ${topN} (now: ${metrics.hitsNow}).`, suggested, metrics }
    : { ready: false, ...base, message: 'Your current weights already do as well on recent results. Nothing to change.', metrics }
}

/** R8.4 starter weights per niche: changes from the general defaults, as a sensible first guess. */
export const STARTER_WEIGHTS: Record<string, Record<string, number>> = {
  dental: { noWebsite: 35, notMobileFriendly: 12, lowReputation: 10, reviewComplaints: 10, noContactOrWhatsApp: 8, noInstagram: 8, poorPosters: 8 },
  salon: { noWebsite: 20, noInstagram: 20, instagramInactive: 15, poorPosters: 15, weakPosters: 8, lowReputation: 8, notRunningAds: 12 },
  gym: { noWebsite: 25, noInstagram: 18, instagramInactive: 14, poorPosters: 12, notRunningAds: 14, lowReputation: 6 },
  restaurant: { noWebsite: 20, noInstagram: 18, instagramInactive: 14, poorPosters: 14, lowReputation: 10, reviewComplaints: 10, notRunningAds: 8 },
  'real estate': { noWebsite: 35, notMobileFriendly: 12, notRunningAds: 18, noContactOrWhatsApp: 10, poorWebsiteDesign: 14, noInstagram: 8 }
}

/** Problem key → the weight it uses (some problems share a weight). */
export function weightKeyFor(problemKey: string): string {
  return problemKey === 'websiteDown' ? 'noWebsite' : problemKey === 'pixelNoAds' ? 'notRunningAds' : problemKey
}
