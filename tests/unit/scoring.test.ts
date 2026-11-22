// Opportunity score, problems, services and the template pitch — locked to today's behaviour.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { computeInsights } from '../../electron/scoring'
import { DEFAULT_SETTINGS } from '@shared/settings'
import { audit, facts, noTracking } from '../helpers'

const settings = { ...structuredClone(DEFAULT_SETTINGS), agency: { ...DEFAULT_SETTINGS.agency, agencyName: 'Codifykit', ownerName: 'Rahul' } }

beforeAll(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-11-22T10:00:00+05:30'))
})
afterAll(() => vi.useRealTimers())

const LEADS = {
  noWebsite: facts({ name: 'Bright Smile Dental Studio', websiteUrl: null, website: null, hasInstagram: false, rating: 4.6, reviewCount: 212 }),
  outdated: facts({
    name: 'Pearl Dental Care',
    rating: 3.9,
    reviewCount: 14,
    website: audit({ https: false, viewport: false, responseMs: 4300, metaDescription: null, contactForm: false, whatsappButton: false, copyrightYear: 2016, cms: 'Custom / unknown', brokenLinks: [{ url: 'https://x.test/gallery', status: 404 }] }),
    websiteAiScore: 3,
    instagramInactive: true,
    instagramLastPost: '2026-03-02',
    posterAiScore: 3,
    reviewComplaints: ['Long waiting time', 'Hard to reach by phone']
  }),
  strong: facts({ name: 'Dr. Menon’s Dental Care', rating: 4.9, reviewCount: 302, website: audit({ tracking: noTracking({ metaPixel: true, googleTagManager: true }), runningAds: true }), websiteAiScore: 8, posterAiScore: 8 }),
  noPhone: facts({ name: 'No Phone Clinic', hasPhone: false })
}

describe('computeInsights', () => {
  it.each(Object.entries(LEADS))('%s matches the recorded result', (_name, f) => {
    const r = computeInsights(f, settings)
    expect({
      score: r.score,
      callable: r.callable,
      problems: r.problems.map((p) => `${p.key} +${p.points}: ${p.text} [${p.services.join(', ')}]`),
      services: r.services,
      pitchCall: r.pitchCall,
      pitchWhatsapp: r.pitchWhatsapp
    }).toMatchSnapshot()
  })

  it('a missing website is the biggest problem and scores 35 + no-Instagram 12', () => {
    const r = computeInsights(LEADS.noWebsite, settings)
    expect(r.problems[0].key).toBe('noWebsite')
    expect(r.score).toBeGreaterThanOrEqual(47)
  })

  it('caps the score at 100', () => {
    expect(computeInsights(LEADS.outdated, settings).score).toBeLessThanOrEqual(100)
  })

  it('a strong, active business scores low', () => {
    expect(computeInsights(LEADS.strong, settings).score).toBeLessThan(10)
  })

  it('no phone number → not callable', () => {
    expect(computeInsights(LEADS.noPhone, settings).callable).toBe(false)
  })

  it('an unknown review count is not treated as "few reviews"', () => {
    const r = computeInsights(facts({ rating: 4.6, reviewCount: null }), settings)
    expect(r.problems.some((p) => p.key === 'lowReputation')).toBe(false)
  })

  it('weights come from settings', () => {
    const s = structuredClone(settings)
    s.scoring.noWebsite = 50
    expect(computeInsights(LEADS.noWebsite, s).problems.find((p) => p.key === 'noWebsite')?.points).toBe(50)
  })
})
