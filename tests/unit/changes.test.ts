// "What changed since the last check" — every change kind, locked to today's behaviour.
import { describe, expect, it } from 'vitest'
import { adsChanges, instagramChanges, websiteChanges } from '../../electron/changes'
import { audit, noTracking } from '../helpers'

const kinds = (cs: { kind: string; good: boolean }[]) => cs.map((c) => `${c.kind}:${c.good ? 'reason-to-call' : 'they-fixed-it'}`)

describe('websiteChanges', () => {
  const none = audit({ hasWebsite: false, reachable: false, inputUrl: null, finalUrl: null })
  const up = audit()
  const down = audit({ reachable: false, statusCode: null, error: 'timeout' })
  const ads = audit({ runningAds: true, tracking: noTracking({ metaPixel: true }) })

  it('no earlier check → nothing', () => expect(websiteChanges(null, up)).toEqual([]))
  it('new_website', () => expect(kinds(websiteChanges(none, up))).toEqual(['new_website:they-fixed-it']))
  it('website_down', () => expect(kinds(websiteChanges(up, down))).toEqual(['website_down:reason-to-call']))
  it('website_up', () => expect(kinds(websiteChanges(down, up))).toEqual(['website_up:they-fixed-it']))
  it('started_ads', () => expect(kinds(websiteChanges(up, ads))).toEqual(['started_ads:reason-to-call']))
  it('a removed pixel alone is not "stopped ads" (R3)', () => expect(kinds(websiteChanges(ads, up))).toEqual([]))
  it('stopped_ads only after an ad check found none', () => {
    expect(kinds(adsChanges('running', 'none_found'))).toEqual(['stopped_ads:reason-to-call'])
    expect(kinds(adsChanges('running', 'unknown'))).toEqual([])
    expect(kinds(adsChanges('unknown', 'running'))).toEqual(['started_ads:reason-to-call'])
  })
  it('mobile_fixed', () => expect(kinds(websiteChanges(audit({ viewport: false }), up))).toEqual(['mobile_fixed:they-fixed-it']))
  it('redesign (both builders recognised)', () => {
    expect(kinds(websiteChanges(audit({ cms: 'Wix' }), audit({ cms: 'WordPress' })))).toEqual(['redesign:they-fixed-it'])
  })
  it('no redesign when one builder is unknown', () => {
    expect(websiteChanges(audit({ cms: 'Custom / unknown' }), audit({ cms: 'WordPress' }))).toEqual([])
  })
  it('a blocked check says nothing', () => {
    expect(websiteChanges(up, audit({ blocked: true, reachable: false }))).toEqual([])
    expect(websiteChanges(audit({ blocked: true }), down)).toEqual([])
  })
  it('the same audit twice → nothing', () => expect(websiteChanges(up, audit())).toEqual([]))
})

describe('instagramChanges', () => {
  const checked = (o: object = {}) => ({ status: 'checked', inactive: false, followers: 500, ...o })
  it('needs two real checks', () => {
    expect(instagramChanges(null, checked())).toEqual([])
    expect(instagramChanges({ status: 'no_login' }, checked({ inactive: true }))).toEqual([])
    expect(instagramChanges(checked(), { status: 'no_login' })).toEqual([])
  })
  it('instagram_quiet', () => expect(kinds(instagramChanges(checked(), checked({ inactive: true })))).toEqual(['instagram_quiet:reason-to-call']))
  it('instagram_active', () => expect(kinds(instagramChanges(checked({ inactive: true }), checked()))).toEqual(['instagram_active:they-fixed-it']))
  it('followers_up (≥ 200 and +30 %)', () => {
    expect(kinds(instagramChanges(checked({ followers: 200 }), checked({ followers: 260 })))).toEqual(['followers_up:they-fixed-it'])
    expect(instagramChanges(checked({ followers: 200 }), checked({ followers: 259 }))).toEqual([])
    expect(instagramChanges(checked({ followers: 100 }), checked({ followers: 900 }))).toEqual([])
  })
})
