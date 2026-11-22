// "Lost to a rival" change rules (Feature 5). Pure: compares two snapshots of the lead and two of
// a pinned rival. Thresholds keep small noise from ever sending an alert.

export interface SnapLite {
  at: string
  rating: number | null
  reviewCount: number | null
  hasWebsite: boolean | null
  runningAds: boolean | null
  adlibActiveAds: number | null
  igActive: boolean | null
}

export interface RivalChange {
  kind: 'rival_review_surge' | 'rival_overtook_rating' | 'rival_new_website' | 'rival_started_ads' | 'rival_ig_active' | 'own_rating_drop'
  text: string
  /** Suggested opener for the call (rules; never insulting). */
  opener: string
}

export const SURGE_MIN = 5
export const SURGE_TIMES = 2
export const RATING_STEP = 0.2

const ads = (s: SnapLite | null) => (s ? (s.adlibActiveAds != null ? s.adlibActiveAds > 0 : s.runningAds) : null)
const r1 = (n: number) => n.toFixed(1)

export function rivalChanges(
  names: { lead: string; rival: string },
  leadA: SnapLite | null,
  leadB: SnapLite | null,
  rivalA: SnapLite | null,
  rivalB: SnapLite | null
): RivalChange[] {
  const out: RivalChange[] = []
  const { lead, rival } = names
  if (rivalA && rivalB) {
    const days = (new Date(rivalB.at).getTime() - new Date(rivalA.at).getTime()) / 86400_000
    const rGain = rivalA.reviewCount != null && rivalB.reviewCount != null ? rivalB.reviewCount - rivalA.reviewCount : null
    const lGain = leadA?.reviewCount != null && leadB?.reviewCount != null ? leadB.reviewCount - leadA.reviewCount : null
    if (rGain != null && lGain != null && days <= 45 && rGain >= SURGE_MIN && rGain >= SURGE_TIMES * Math.max(lGain, 0) && rGain > lGain) {
      out.push({
        kind: 'rival_review_surge',
        text: `${rival} got ${rGain} new Google reviews recently; ${lead} got ${Math.max(0, lGain)}`,
        opener: `I noticed ${rival} nearby picked up ${rGain} new Google reviews in the last few weeks — we help businesses like yours get more happy customers to leave reviews too.`
      })
    }
    if (leadA?.rating != null && leadB?.rating != null && rivalA.rating != null && rivalB.rating != null && rivalA.rating <= leadA.rating && rivalB.rating >= leadB.rating + RATING_STEP) {
      out.push({
        kind: 'rival_overtook_rating',
        text: `${rival} is now rated ${r1(rivalB.rating)}, above ${lead}'s ${r1(leadB.rating)}`,
        opener: `${rival} nearby recently moved above you on Google rating (${r1(rivalB.rating)} vs ${r1(leadB.rating)}) — there are a few simple ways to win that back.`
      })
    }
    if (rivalA.hasWebsite === false && rivalB.hasWebsite === true)
      out.push({ kind: 'rival_new_website', text: `${rival} launched a website`, opener: `${rival} nearby just launched a new website — a good moment to make sure yours stands out.` })
    if (ads(rivalA) === false && ads(rivalB) === true)
      out.push({ kind: 'rival_started_ads', text: `${rival} started running ads`, opener: `${rival} nearby has started running online ads — happy to show you what that means for you.` })
    if (rivalA.igActive === false && rivalB.igActive === true)
      out.push({ kind: 'rival_ig_active', text: `${rival} started posting on Instagram again`, opener: `${rival} nearby is active on Instagram again — we can help you keep up without the effort.` })
  }
  if (leadA?.rating != null && leadB?.rating != null && leadA.rating - leadB.rating >= RATING_STEP - 1e-9) {
    out.push({
      kind: 'own_rating_drop',
      text: `${lead}'s Google rating dropped from ${r1(leadA.rating)} to ${r1(leadB.rating)}`,
      opener: `I noticed your Google rating moved from ${r1(leadA.rating)} to ${r1(leadB.rating)} recently — there are a few gentle ways to bring it back up.`
    })
  }
  return out
}

/** One alert per kind, lead, rival and month. */
export const changeKey = (kind: string, leadId: number, rivalId: number | null, month: string) => `${kind}:${leadId}:${rivalId ?? 0}:${month}`
