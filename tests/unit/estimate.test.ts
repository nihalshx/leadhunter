import { describe, expect, it } from 'vitest'
import { estimateGap, findInput, INDIA_STARTER_INPUTS, median, ratioFor, reviewSpeed, round2, type Estimate, type RivalFacts } from '../../shared/estimate'
import { formatMoney } from '../../shared/money'

const sp = (perMonth: number, method: 'dates' | 'snapshots' | 'lifetime' = 'dates') => ({ perMonth, method })
const rival = (id: number, rpm: number | null, method: 'dates' | 'lifetime' = 'dates'): RivalFacts => ({
  id,
  name: `Rival ${id}`,
  rating: 4.7,
  reviewCount: 310,
  speed: rpm == null ? null : sp(rpm, method),
  hasWebsite: true
})
const lead = { name: 'Pearl Dental Care', rating: 3.9, reviewCount: 42, speed: sp(2), hasWebsite: false }
const input = { avgValue: 2500 }
const calibrated = { low: 3, high: 3, calibratedFrom: 4 }
const guess = { low: 2, high: 5, calibratedFrom: 0 }

describe('estimateGap', () => {
  it('known inputs give a known range', () => {
    const r = estimateGap({ lead, rivals: [rival(1, 8), rival(2, 6), rival(3, 4)], input, ratio: guess, currency: 'INR' }) as Estimate
    // benchmark = median(8, 6, 4) = 6 reviews/month. Low end at 5/100: (120 − 40) × 2500 = 200,000; high at 2/100: (300 − 100) × 2500 = 500,000
    expect(r.low).toBe(200000)
    expect(r.high).toBe(500000)
    expect(r.comparison).toMatchObject({ leadPerMonth: 2, benchmarkPerMonth: 6, ratio: 3, rivals: 3 })
    expect(r.confidence).toBe('medium')
    expect(r.showMoney).toBe(false) // default ratio → no money (R2)
    expect(r.reasons[0]).toMatch(/4\.7★ \/ 310 reviews vs Pearl Dental Care's 3\.9★ \/ 42/)
    expect(r.reasons[1]).toBe('3 of 3 nearby competitors have a website')
  })
  it('money only at high confidence: calibrated + dates for the lead and 3 rivals', () => {
    const r = estimateGap({ lead, rivals: [rival(1, 8), rival(2, 6), rival(3, 4)], input, ratio: calibrated, currency: 'INR' }) as Estimate
    expect(r).toMatchObject({ confidence: 'high', showMoney: true })
  })
  it('lifetime counts only → low confidence, comparison but never money', () => {
    const r = estimateGap({ lead: { ...lead, speed: sp(2, 'lifetime') }, rivals: [rival(1, 8), rival(2, 6), rival(3, 4)], input, ratio: calibrated, currency: 'INR' }) as Estimate
    expect(r).toMatchObject({ confidence: 'low', showMoney: false })
  })
  it('the median ignores one huge chain', () => {
    const r = estimateGap({ lead, rivals: [rival(1, 500), rival(2, 6), rival(3, 4)], input, ratio: guess, currency: 'INR' }) as Estimate
    expect(r.comparison.benchmarkPerMonth).toBe(6)
    expect(median([1, 2, 1000])).toBe(2)
  })
  it('clips at 3× the lead\'s own volume', () => {
    const r = estimateGap({ lead: { ...lead, speed: sp(1) }, rivals: [rival(1, 40), rival(2, 30), rival(3, 30)], input, ratio: guess, currency: 'INR' }) as Estimate
    // lead at 5/100: 20 customers × 2500 = 50,000 → cap 150,000
    expect(r.low).toBe(150000)
  })
  it('each skip rule', () => {
    const rivals = [rival(1, 8), rival(2, 6)]
    expect(estimateGap({ lead, rivals, input: null, ratio: guess, currency: 'INR' })).toHaveProperty('skipped')
    expect(estimateGap({ lead, rivals: [rival(1, 8), rival(2, null)], input, ratio: guess, currency: 'INR' })).toMatchObject({ skipped: expect.stringMatching(/Fewer than 2/) })
    expect(estimateGap({ lead: { ...lead, speed: sp(10) }, rivals, input, ratio: guess, currency: 'INR' })).toMatchObject({ skipped: expect.stringMatching(/not getting more/) })
    expect(estimateGap({ lead: { ...lead, speed: null }, rivals, input, ratio: guess, currency: 'INR' })).toMatchObject({ skipped: expect.stringMatching(/Not enough/) })
    expect(estimateGap({ lead: { ...lead, reviewCount: 3, speed: sp(1, 'lifetime') }, rivals, input, ratio: guess, currency: 'INR' })).toMatchObject({
      skipped: expect.stringMatching(/Not enough/)
    })
  })
  it('rounds to 2 significant figures', () => {
    expect(round2(43712)).toBe(44000)
    expect(round2(987)).toBe(990)
  })
})

describe('review speed', () => {
  const at = '2026-11-22T10:00:00Z'
  it('from review dates: last 90 days ÷ 3', () => {
    expect(reviewSpeed({ reviewDates: ['2026-11-20', '2026-10-01', '2026-09-10', '2026-05-01'], readAt: at, readLimit: 20 })).toEqual({ perMonth: 1, method: 'dates' })
  })
  it('when every review read is recent, the count over the months covered', () => {
    const dates = Array.from({ length: 20 }, (_, i) => `2026-11-${String(20 - i).padStart(2, '0')}`)
    expect(reviewSpeed({ reviewDates: dates, readAt: at, readLimit: 20 })!.perMonth).toBeGreaterThan(20)
  })
  it('from two snapshots 30+ days apart', () => {
    expect(
      reviewSpeed({ snapshots: [{ at: '2026-09-01T00:00:00Z', reviewCount: 100 }, { at: '2026-10-31T00:00:00Z', reviewCount: 120 }] })
    ).toMatchObject({ method: 'snapshots', perMonth: 10 })
  })
})

describe('calibration and inputs', () => {
  it('uses the median of 3+ client answers', () => {
    expect(ratioFor(INDIA_STARTER_INPUTS[0], [2, 4, 100])).toMatchObject({ low: 3, high: 5, calibratedFrom: 3 })
    expect(ratioFor(INDIA_STARTER_INPUTS[0], [2, 4])).toMatchObject({ low: 2, high: 5, calibratedFrom: 0 })
  })
  it('owner "too high" answers raise the ratio (lower money)', () => {
    expect(ratioFor(INDIA_STARTER_INPUTS[0], [], { tooHigh: 2, tooLow: 0 }).high).toBeGreaterThan(5)
  })
  it('finds the inputs row by niche word and country', () => {
    expect(findInput(INDIA_STARTER_INPUTS, 'IN', 'Dental clinic')?.niche).toBe('dental')
    expect(findInput(INDIA_STARTER_INPUTS, 'IN', 'Beauty Salon')?.niche).toBe('salon')
    expect(findInput(INDIA_STARTER_INPUTS, 'AE', 'Dental clinic')).toBeNull()
  })
})

describe('currency (IN, AE, US, GB)', () => {
  it('formats the estimate in the lead\'s currency', () => {
    expect(formatMoney(44000, 'INR')).toBe('₹44,000')
    expect(formatMoney(44000, 'AED')).toMatch(/AED\s?44,000/)
    expect(formatMoney(44000, 'USD')).toBe('$44,000')
    expect(formatMoney(44000, 'GBP')).toBe('£44,000')
  })
})
