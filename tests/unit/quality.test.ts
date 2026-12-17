import { describe, expect, it } from 'vitest'
import { chainKey, closedFromEntity, closedFromText, leadQuality } from '@shared/quality'

const base = { score: 70, callable: true, phoneType: 'mobile' as const, rating: 4.4, reviewCount: 40 }

describe('lead quality', () => {
  it('rates a callable, established, high-need lead as high', () => {
    const q = leadQuality(base)
    expect(q.grade).toBe('high')
    expect(q.reasons[0]).toMatch(/Strong opportunity/)
  })

  it('is low when there is nothing to call', () => {
    expect(leadQuality({ ...base, callable: false }).grade).toBe('low')
  })

  it('is low for closed businesses and never-pitch leads', () => {
    expect(leadQuality({ ...base, businessStatus: 'permanently_closed' })).toEqual({ grade: 'low', reasons: ['Permanently closed on Google Maps'] })
    expect(leadQuality({ ...base, excluded: true }).grade).toBe('low')
    expect(leadQuality({ ...base, businessStatus: 'temporarily_closed' }).grade).not.toBe('high')
  })

  it('marks chains down', () => {
    const q = leadQuality({ ...base, sameNameCount: 4 })
    expect(q.grade).not.toBe('high')
    expect(q.reasons.join(' ')).toMatch(/chain \(4 branches\)/)
  })

  it('needs some opportunity to be high', () => {
    expect(leadQuality({ ...base, score: 30 }).grade).toBe('good')
    expect(leadQuality({ ...base, score: 30, phoneType: 'landline' }).grade).toBe('low')
  })

  it('treats ghost listings (no reviews) as lower quality', () => {
    expect(leadQuality({ ...base, score: 45, reviewCount: 0 }).grade).toBe('low')
  })
})

describe('closed detection', () => {
  it('reads page text', () => {
    expect(closedFromText('Dentist · Permanently closed')).toBe('permanently_closed')
    expect(closedFromText('Temporarily closed')).toBe('temporarily_closed')
    expect(closedFromText('Open ⋅ Closes 8 pm')).toBeNull()
  })

  it('finds an exact status string inside a Maps entry, not inside longer text', () => {
    expect(closedFromEntity([null, ['x', [1, 2, ['Permanently closed']]]])).toBe('permanently_closed')
    expect(closedFromEntity([['Great clinic, sad it is permanently closed now']])).toBeNull()
    expect(closedFromEntity([['Open 24 hours']])).toBeNull()
  })
})

describe('chain key', () => {
  it('drops branch names and punctuation', () => {
    expect(chainKey('Aster Smile Clinic - Kakkanad')).toBe('aster smile clinic')
    expect(chainKey('ASTER SMILE CLINIC (Edappally)')).toBe('aster smile clinic')
    expect(chainKey('Dr. Menon’s Dental Care')).toBe('dr menons dental care')
  })
})

describe('search filters skip closed places', () => {
  it('drops permanently and temporarily closed businesses', async () => {
    const { passesFilters } = await import('../../electron/jobs/runner')
    const { DEFAULT_FILTERS } = await import('@shared/jobs')
    const p = { name: 'Old Clinic', category: 'Dentist', website: null, rating: 4, reviewCount: 20, hasPhone: true }
    expect(passesFilters(p, DEFAULT_FILTERS, true).ok).toBe(true)
    expect(passesFilters({ ...p, closed: 'permanently_closed' }, DEFAULT_FILTERS, true)).toEqual({ ok: false, reason: 'permanently closed' })
    expect(passesFilters({ ...p, closed: 'temporarily_closed' }, DEFAULT_FILTERS, false).ok).toBe(false)
  })

  it('"Best leads only" skips ghost listings and places without a phone', async () => {
    const { passesFilters } = await import('../../electron/jobs/runner')
    const { DEFAULT_FILTERS, BEST_LEADS_FILTERS } = await import('@shared/jobs')
    const f = { ...DEFAULT_FILTERS, ...BEST_LEADS_FILTERS }
    const p = { name: 'New Clinic', category: 'Dentist', website: null, rating: null, reviewCount: null, hasPhone: true }
    expect(passesFilters(p, f, true)).toEqual({ ok: false, reason: 'only 0 reviews' })
    expect(passesFilters({ ...p, reviewCount: 12 }, f, true).ok).toBe(true)
    expect(passesFilters({ ...p, reviewCount: 12, hasPhone: false }, f, true).ok).toBe(false)
    // Old saved searches have no minReviews: any count passes.
    const { minReviews: _drop, ...old } = DEFAULT_FILTERS
    expect(passesFilters(p, old, true).ok).toBe(true)
  })
})
