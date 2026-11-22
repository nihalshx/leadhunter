// Confidence rules for problems (Feature 2) and three-state ads (R3). Pure functions only.

import type { AdsState, Confidence, Problem } from '@shared/insights'
import type { WebsiteAudit } from '@shared/website'

export interface AdCheck {
  status: 'ok' | 'partial' | 'error'
  activeAds: number | null
  url: string | null
  checkedAt: string
}

/** Facts the confidence rules look at (a subset of the scoring facts). */
export interface ConfidenceFacts {
  websiteUrl: string | null
  website: WebsiteAudit | null
  /** Times the website failed to open (ISO), from earlier checks + this one. */
  websiteFailTimes: string[]
  hasInstagram: boolean
  /** Instagram was read while logged in. */
  instagramChecked: boolean
  /** The Instagram profile's own link (a website, if it has one). */
  instagramExternalUrl: string | null
  instagramLastPost: string | null
  /** Post dates came from the page data (true) or were guessed from the grid (false). */
  instagramDatesClear: boolean
  adLibrary: AdCheck | null
  adsTransparency: AdCheck | null
}

const pixel = (w: WebsiteAudit | null) => !!w && w.hasWebsite && w.reachable && w.runningAds
const checkedNone = (c: AdCheck | null) => !!c && c.status === 'ok' && c.activeAds === 0
const checkedSome = (c: AdCheck | null) => !!c && c.status !== 'error' && (c.activeAds ?? 0) > 0

/**
 * Running = seen in the Ad Library or Ads Transparency, or a pixel/ads tag on the site.
 * No ads found = checked in the Ad Library or Ads Transparency, nothing active, and no ad tag.
 * Unknown = only the pixel was checked (or nothing at all).
 */
export function adsState(f: Pick<ConfidenceFacts, 'website' | 'adLibrary' | 'adsTransparency'>): AdsState {
  if (checkedSome(f.adLibrary) || checkedSome(f.adsTransparency)) return 'running'
  const metaNone = checkedNone(f.adLibrary)
  const googleNone = checkedNone(f.adsTransparency)
  const t = f.website?.tracking
  if (pixel(f.website) && t) {
    // An ad tag means they can run ads; only a real check can say "none right now".
    if (t.googleAds && !googleNone) return 'running'
    if (t.metaPixel && !metaNone) return 'running'
    return 'none_found'
  }
  if (metaNone || googleNone) return 'none_found'
  return 'unknown'
}

/** "Has the Meta Pixel installed but no active ads right now" (they probably ran ads before). */
export function pixelButNoAds(f: Pick<ConfidenceFacts, 'website' | 'adLibrary'>): boolean {
  return !!f.website?.tracking?.metaPixel && checkedNone(f.adLibrary)
}

const HOUR = 3600_000
/** Failed in two checks at least an hour apart. */
export function failedTwiceApart(times: string[]): boolean {
  const t = times.map((x) => new Date(x).getTime()).filter(Number.isFinite).sort((a, b) => a - b)
  return t.length >= 2 && t[t.length - 1] - t[0] >= HOUR
}

const realSite = (url: string | null) => !!url && !/linktr\.ee|linkin\.bio|beacons\.ai|wa\.me|whatsapp|instagram\.com|facebook\.com|bit\.ly/i.test(url)

/** The confidence table from the plan, one row per problem. null = no rule (treated as high). */
export function confidenceFor(key: string, f: ConfidenceFacts): Confidence | null {
  const w = f.website
  switch (key) {
    case 'noWebsite':
      // High: none on Maps and none found elsewhere (Instagram link checked, or no Instagram at all).
      if (realSite(f.instagramExternalUrl)) return 'low'
      return f.instagramChecked || !f.hasInstagram ? 'high' : 'medium'
    case 'websiteDown':
      if (w?.blocked) return 'low'
      return failedTwiceApart(f.websiteFailTimes) ? 'high' : 'medium'
    case 'notRunningAds': {
      const both = checkedNone(f.adLibrary) && checkedNone(f.adsTransparency)
      if (adsState(f) !== 'none_found') return 'low'
      return both ? 'high' : 'medium'
    }
    case 'pixelNoAds':
      return checkedNone(f.adLibrary) ? 'medium' : 'low'
    case 'notMobileFriendly': {
      if (!w || w.renderFailed) return w && !w.viewport ? 'medium' : 'low'
      const signals = [!w.viewport, w.mobileOverflow === true].filter(Boolean).length
      return signals >= 2 ? 'high' : signals === 1 ? 'medium' : 'low'
    }
    case 'instagramInactive':
      if (!f.instagramChecked) return 'low'
      return f.instagramLastPost && f.instagramDatesClear ? 'high' : 'medium'
    case 'lowReputation':
      return 'high'
    default:
      return null
  }
}

export function isStale(checkedAt: string | undefined, days: number, now = Date.now()): boolean {
  if (!checkedAt) return false
  const t = new Date(checkedAt).getTime()
  return Number.isFinite(t) && now - t > days * 86400_000
}

/** Problems a pitch may mention: high/medium confidence and not out of date. */
export function pitchable(p: Problem, staleDays: number, now = Date.now()): boolean {
  return p.confidence !== 'low' && !isStale(p.checkedAt, staleDays, now)
}
