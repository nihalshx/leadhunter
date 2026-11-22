import { describe, expect, it } from 'vitest'
import { adsState, confidenceFor, failedTwiceApart, isStale, pitchable, type AdCheck, type ConfidenceFacts } from '../../electron/evidence'
import { computeInsights } from '../../electron/scoring'
import { DEFAULT_SETTINGS } from '../../shared/settings'
import { audit, facts, noTracking } from '../helpers'

const none: AdCheck = { status: 'ok', activeAds: 0, url: 'https://www.facebook.com/ads/library/?q=x', checkedAt: '2026-11-20T10:00:00Z' }
const some: AdCheck = { ...none, activeAds: 4 }
const partial: AdCheck = { ...none, status: 'partial', activeAds: null }
const cf = (over: Partial<ConfidenceFacts> = {}): ConfidenceFacts => ({
  websiteUrl: 'https://example-clinic.test',
  website: audit(),
  websiteFailTimes: [],
  hasInstagram: true,
  instagramChecked: true,
  instagramExternalUrl: null,
  instagramLastPost: '2026-03-01T00:00:00Z',
  instagramDatesClear: true,
  adLibrary: null,
  adsTransparency: null,
  ...over
})

describe('three-state ads (R3)', () => {
  it('pixel only → Unknown is never "no ads"', () => {
    expect(adsState(cf())).toBe('unknown')
    expect(adsState(cf({ adLibrary: partial }))).toBe('unknown')
  })
  it('seen in the Ad Library or a pixel → Running', () => {
    expect(adsState(cf({ adLibrary: some }))).toBe('running')
    expect(adsState(cf({ website: audit({ runningAds: true, tracking: noTracking({ metaPixel: true }) }) }))).toBe('running')
  })
  it('checked and nothing found → No ads found', () => {
    expect(adsState(cf({ adLibrary: none }))).toBe('none_found')
    expect(adsState(cf({ website: audit({ runningAds: true, tracking: noTracking({ metaPixel: true }) }), adLibrary: none }))).toBe('none_found')
  })
})

describe('confidence table (Feature 2)', () => {
  it('No website', () => {
    expect(confidenceFor('noWebsite', cf({ websiteUrl: null, website: null }))).toBe('high')
    expect(confidenceFor('noWebsite', cf({ websiteUrl: null, website: null, instagramChecked: false }))).toBe('medium')
    expect(confidenceFor('noWebsite', cf({ websiteUrl: null, website: null, instagramExternalUrl: 'https://pearl.example' }))).toBe('low')
    expect(confidenceFor('noWebsite', cf({ websiteUrl: null, website: null, instagramExternalUrl: 'https://linktr.ee/pearl' }))).toBe('high')
  })
  it('Website not working', () => {
    const down = audit({ reachable: false })
    expect(confidenceFor('websiteDown', cf({ website: down, websiteFailTimes: ['2026-11-20T10:00:00Z', '2026-11-20T11:30:00Z'] }))).toBe('high')
    expect(confidenceFor('websiteDown', cf({ website: down, websiteFailTimes: ['2026-11-20T10:00:00Z', '2026-11-20T10:20:00Z'] }))).toBe('medium')
    expect(confidenceFor('websiteDown', cf({ website: audit({ reachable: false, blocked: true }) }))).toBe('low')
    expect(failedTwiceApart(['2026-11-20T10:00:00Z'])).toBe(false)
  })
  it('No ads found', () => {
    expect(confidenceFor('notRunningAds', cf({ adLibrary: none, adsTransparency: none }))).toBe('high')
    expect(confidenceFor('notRunningAds', cf({ adLibrary: none }))).toBe('medium')
    expect(confidenceFor('notRunningAds', cf())).toBe('low')
  })
  it('Not mobile-friendly', () => {
    expect(confidenceFor('notMobileFriendly', cf({ website: audit({ viewport: false, mobileOverflow: true }) }))).toBe('high')
    expect(confidenceFor('notMobileFriendly', cf({ website: audit({ viewport: false, mobileOverflow: false }) }))).toBe('medium')
    expect(confidenceFor('notMobileFriendly', cf({ website: audit({ viewport: true, renderFailed: true }) }))).toBe('low')
  })
  it('Instagram inactive', () => {
    expect(confidenceFor('instagramInactive', cf())).toBe('high')
    expect(confidenceFor('instagramInactive', cf({ instagramDatesClear: false }))).toBe('medium')
    expect(confidenceFor('instagramInactive', cf({ instagramChecked: false }))).toBe('low')
  })
  it('Low rating / reviews', () => {
    expect(confidenceFor('lowReputation', cf())).toBe('high')
  })
})

describe('pitches use only sure, fresh problems', () => {
  it('stale evidence is left out of the pitch', () => {
    const now = new Date('2026-11-22T00:00:00Z').getTime()
    expect(isStale('2026-10-01T00:00:00Z', 30, now)).toBe(true)
    expect(pitchable({ key: 'x', text: 'x', points: 1, services: [], confidence: 'high', checkedAt: '2026-11-20T00:00:00Z' }, 30, now)).toBe(true)
    expect(pitchable({ key: 'x', text: 'x', points: 1, services: [], confidence: 'low' }, 30, now)).toBe(false)
  })
  it('an unsure problem is shown, adds 0 points and is never in the pitch', () => {
    const r = computeInsights(
      facts({ websiteUrl: null, website: null, hasInstagram: true, instagramChecked: true, instagramExternalUrl: 'https://pearl.example' }),
      DEFAULT_SETTINGS
    )
    const p = r.problems.find((x) => x.key === 'noWebsite')!
    expect(p).toMatchObject({ confidence: 'low', points: 0 })
    expect(r.pitchCall).not.toMatch(/website/i)
  })
  it('"No ads found" with proof links when the Ad Library found nothing', () => {
    const r = computeInsights(facts({ adLibrary: none }), DEFAULT_SETTINGS)
    const p = r.problems.find((x) => x.key === 'notRunningAds')!
    expect(p.text).toMatch(/No active ads found/)
    expect(p.evidence?.[0]).toMatchObject({ type: 'url', url: none.url })
    expect(p.points).toBe(DEFAULT_SETTINGS.scoring.notRunningAds)
  })
})
