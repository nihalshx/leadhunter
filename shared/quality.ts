// Lead quality (High / Good / Low): how worth calling a lead is, beside its opportunity score.
// The opportunity score says how much the business NEEDS the agency's services; quality says
// whether a call is likely to reach a real, open, decision-making business that can pay.
// Pure functions only, shared by the main process and the screens.

export type BusinessStatus = 'open' | 'temporarily_closed' | 'permanently_closed'

/** Text Google Maps shows on closed places (English UI: the app always asks for hl=en). */
export const CLOSED_TEXTS: Record<Exclude<BusinessStatus, 'open'>, string[]> = {
  permanently_closed: ['Permanently closed', 'Closed permanently'],
  temporarily_closed: ['Temporarily closed', 'Closed temporarily']
}

/** Closed state from a piece of page text, or null when it says nothing about being closed. */
export function closedFromText(text: string | null | undefined): Exclude<BusinessStatus, 'open'> | null {
  if (!text) return null
  const t = text.toLowerCase()
  for (const [state, words] of Object.entries(CLOSED_TEXTS) as [Exclude<BusinessStatus, 'open'>, string[]][]) {
    if (words.some((w) => t.includes(w.toLowerCase()))) return state
  }
  return null
}

/**
 * Closed state from a Google Maps result entry (nested arrays). Looks for a string that is
 * exactly "Permanently closed" / "Temporarily closed" (never inside longer text such as reviews).
 */
export function closedFromEntity(entity: unknown, maxDepth = 8): Exclude<BusinessStatus, 'open'> | null {
  let found: Exclude<BusinessStatus, 'open'> | null = null
  const exact = (s: string) => {
    const t = s.trim().toLowerCase()
    for (const [state, words] of Object.entries(CLOSED_TEXTS) as [Exclude<BusinessStatus, 'open'>, string[]][]) {
      if (words.some((w) => w.toLowerCase() === t)) return state
    }
    return null
  }
  const walk = (node: unknown, depth: number) => {
    if (found || depth > maxDepth) return
    if (typeof node === 'string') {
      if (node.length < 30) found = exact(node)
      return
    }
    if (Array.isArray(node)) for (const child of node) walk(child, depth + 1)
  }
  walk(entity, 0)
  return found
}

export type LeadQuality = 'high' | 'good' | 'low'

export const QUALITY_LABEL: Record<LeadQuality, string> = { high: 'High', good: 'Good', low: 'Low' }

export interface QualityFacts {
  /** Opportunity score 0–100 (null = not scored yet). */
  score: number | null
  callable: boolean
  phoneType: 'mobile' | 'landline' | 'unknown' | null
  rating: number | null
  reviewCount: number | null
  businessStatus?: BusinessStatus | null
  /** On the never-pitch list. */
  excluded?: boolean
  /** How many businesses in your list share this name (3+ = a chain or franchise). */
  sameNameCount?: number
  /** Company size: big companies are worth a call even with a landline or many branches. */
  size?: 'large' | 'medium' | 'small' | null
}

export interface QualityResult {
  grade: LeadQuality
  /** Plain-English reasons, good ones first. */
  reasons: string[]
}

/** Below this many branches with one name, a business is treated as independent. */
export const CHAIN_MIN = 3

export function leadQuality(f: QualityFacts): QualityResult {
  const good: string[] = []
  const bad: string[] = []
  // Hard stops: a call cannot or should not happen.
  if (f.businessStatus === 'permanently_closed') return { grade: 'low', reasons: ['Permanently closed on Google Maps'] }
  if (f.excluded) return { grade: 'low', reasons: ['On your never-pitch list'] }
  if (!f.callable) return { grade: 'low', reasons: ['No phone number to call'] }
  if (f.businessStatus === 'temporarily_closed') bad.push('Temporarily closed on Google Maps')

  let points = 0
  const score = f.score ?? 0
  if (score >= 60) {
    points += 2
    good.push(`Strong opportunity (score ${score})`)
  } else if (score >= 40) {
    points += 1
    good.push(`Fair opportunity (score ${score})`)
  } else if (f.score != null) {
    bad.push(`Few problems to fix (score ${score})`)
  }

  if (f.phoneType === 'mobile') {
    points += 1
    good.push('Mobile number: WhatsApp works, often the owner')
  } else if (f.phoneType === 'landline') {
    if (f.size === 'large' || f.size === 'medium') good.push('Landline: ask the front desk for the marketing head')
    else bad.push('Landline only: usually a receptionist')
  }

  // No count and no rating = Maps shows no reviews at all.
  const reviews = f.reviewCount ?? (f.rating == null ? 0 : -1)
  if (reviews >= 10) {
    points += 1
    good.push(`Established: ${reviews} Google reviews`)
  } else if (reviews === 0) {
    points -= 1
    bad.push('No Google reviews yet: may be inactive')
  }
  if (f.rating != null && reviews >= 5 && f.rating < 3) {
    points -= 1
    bad.push(`Very low rating (${f.rating})`)
  }

  const branches = f.sameNameCount ?? 1
  if (branches >= CHAIN_MIN && f.size !== 'large') {
    points -= 2
    bad.push(`Looks like a chain (${branches} branches): decisions are made at head office`)
  }
  if (f.businessStatus === 'temporarily_closed') points -= 2

  // Big companies have fewer obvious problems, but one deal is worth many small ones.
  if (f.size === 'large') {
    points += 2
    good.unshift('Big company: bigger budget, bigger project')
  } else if (f.size === 'medium') {
    points += 1
    good.unshift('Mid-size company: good budget')
  }
  const minScore = f.size === 'large' ? 10 : f.size === 'medium' ? 25 : 40
  const grade: LeadQuality = points >= 3 && score >= minScore ? 'high' : points >= 2 ? 'good' : 'low'
  return { grade, reasons: [...good, ...bad] }
}

/** Sort rank: high first. */
export const QUALITY_RANK: Record<LeadQuality, number> = { high: 0, good: 1, low: 2 }

/** Key used to spot chains: the name without case, punctuation or branch words. */
export function chainKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/\s*[-–|,(].*$/, '') // "Brand - Kakkanad", "Brand (Edappally)"
    .replace(/[^a-z0-9\u0080-\uffff]+/g, ' ')
    .trim()
}
