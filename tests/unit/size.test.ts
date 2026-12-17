import { describe, expect, it } from 'vitest'
import { BRANCHES_LINK, CAREERS_LINK, bigTicketType, companySize } from '../../shared/size'
import { leadQuality } from '../../shared/quality'

describe('company size', () => {
  it('a small shop with a few reviews is Small', () => {
    const r = companySize({ name: 'Pearl Bakery', category: 'Bakery', reviewCount: 42 })
    expect(r.size).toBe('small')
    expect(r.points).toBe(0)
  })

  it('a busy hospital chain with a careers page is a Big company', () => {
    const r = companySize({
      name: 'Lakeshore Hospitals Pvt Ltd',
      category: 'Hospital',
      reviewCount: 2400,
      sameNameCount: 3,
      careersPage: true,
      hasLinkedIn: true
    })
    expect(r.size).toBe('large')
    expect(r.reasons[0]).toMatch(/Very well known/)
    expect(r.reasons.join(' ')).toMatch(/Registered company/)
    expect(r.reasons.join(' ')).toMatch(/Hospital/)
  })

  it('a well-reviewed showroom that runs ads is Mid-size', () => {
    const r = companySize({ name: 'Kochi Motors', category: 'Car dealer', reviewCount: 320, runningAds: true })
    expect(r.points).toBe(4)
    expect(r.size).toBe('medium')
  })

  it('big-budget business types are read from category and name', () => {
    expect(bigTicketType('Green Valley International School', 'School')).toBe('College / big school')
    expect(bigTicketType('ABC Driving School', 'Driving school')).toBeNull()
    expect(bigTicketType('Skyline Builders', null)).toBe('Builder / developer')
    expect(bigTicketType('Pearl Bakery', 'Bakery')).toBeNull()
  })

  it('finds careers and branches links', () => {
    expect(CAREERS_LINK.test('careers')).toBe(true)
    expect(CAREERS_LINK.test('join our team')).toBe(true)
    expect(CAREERS_LINK.test('our services')).toBe(false)
    expect(BRANCHES_LINK.test('our branches')).toBe(true)
    expect(BRANCHES_LINK.test('store locator')).toBe(true)
    expect(BRANCHES_LINK.test('contact us')).toBe(false)
  })
})

describe('lead quality for big companies', () => {
  const base = { score: 45, callable: true, rating: 4.4, reviewCount: 900 }
  it('a chain is marked down when small, not when it is a big company', () => {
    const small = leadQuality({ ...base, phoneType: 'mobile', sameNameCount: 4, size: 'small' })
    const big = leadQuality({ ...base, phoneType: 'mobile', sameNameCount: 4, size: 'large' })
    expect(small.reasons.join(' ')).toMatch(/chain/)
    expect(big.reasons.join(' ')).not.toMatch(/chain/)
    expect(big.grade).toBe('high')
  })
  it('a landline is fine for a big company', () => {
    const big = leadQuality({ ...base, phoneType: 'landline', size: 'large' })
    expect(big.reasons.join(' ')).toMatch(/marketing head/)
    expect(big.grade).toBe('high')
  })
  it('a big company with only a few problems can still be High', () => {
    const facts = { score: 12, callable: true, rating: 4.3, reviewCount: 2400, phoneType: 'landline' as const }
    expect(leadQuality({ ...facts, size: 'small' }).grade).toBe('low')
    expect(leadQuality({ ...facts, size: 'large' }).grade).toBe('high')
    expect(leadQuality({ ...facts, size: 'large' }).reasons[0]).toMatch(/Big company/)
  })
})
