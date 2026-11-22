import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { rivalChanges, type SnapLite } from '../../shared/rivals'
import { checkRivalChanges } from '../../electron/rivals'

const s = (at: string, rating: number | null, reviewCount: number | null, over: Partial<SnapLite> = {}): SnapLite => ({
  at,
  rating,
  reviewCount,
  hasWebsite: true,
  runningAds: false,
  adlibActiveAds: null,
  igActive: false,
  ...over
})
const names = { lead: 'Pearl Dental Care', rival: 'Smile Dental' }
const A = '2026-10-22T10:00:00Z'
const B = '2026-11-21T10:00:00Z'

describe('rivalChanges thresholds', () => {
  it('review surge: ≥ 5 new and ≥ 2× the lead', () => {
    expect(rivalChanges(names, s(A, 4.1, 40), s(B, 4.1, 41), s(A, 4.6, 300), s(B, 4.6, 314)).map((c) => c.kind)).toEqual(['rival_review_surge'])
    expect(rivalChanges(names, s(A, 4.1, 40), s(B, 4.1, 41), s(A, 4.6, 300), s(B, 4.6, 304))).toEqual([]) // 4 is noise
    expect(rivalChanges(names, s(A, 4.1, 40), s(B, 4.1, 44), s(A, 4.6, 300), s(B, 4.6, 306))).toEqual([]) // not 2× the lead
  })
  it('overtook rating by 0.2', () => {
    expect(rivalChanges(names, s(A, 4.3, 40), s(B, 4.3, 40), s(A, 4.2, 300), s(B, 4.5, 300)).map((c) => c.kind)).toEqual(['rival_overtook_rating'])
    expect(rivalChanges(names, s(A, 4.3, 40), s(B, 4.3, 40), s(A, 4.2, 300), s(B, 4.4, 300))).toEqual([])
  })
  it('flips: website, ads, Instagram', () => {
    const k = rivalChanges(names, null, null, s(A, 4, 1, { hasWebsite: false, adlibActiveAds: 0 }), s(B, 4, 1, { hasWebsite: true, adlibActiveAds: 3, igActive: true }))
    expect(k.map((c) => c.kind)).toEqual(['rival_new_website', 'rival_started_ads', 'rival_ig_active'])
  })
  it("the lead's own rating drop", () => {
    expect(rivalChanges(names, s(A, 4.4, 40), s(B, 4.2, 41), null, null).map((c) => c.kind)).toEqual(['own_rating_drop'])
    expect(rivalChanges(names, s(A, 4.4, 40), s(B, 4.3, 41), null, null)).toEqual([])
  })
  it('openers never insult', () => {
    for (const c of rivalChanges(names, s(A, 4.4, 40), s(B, 4.2, 40), s(A, 4.3, 300), s(B, 4.6, 320))) expect(c.opener).not.toMatch(/losing|bad|terrible/i)
  })
})

describe('alerts are stored once', () => {
  let lead = 0
  let rival = 0
  beforeEach(() => {
    openDatabase(tempDir())
    seedV1(getDb())
    const db = getDb()
    lead = db.prepare("SELECT id FROM businesses WHERE name = 'Pearl Dental Care'").pluck().get() as number
    rival = db.prepare("SELECT id FROM businesses WHERE name = 'Bright Smile Dental Studio'").pluck().get() as number
    db.prepare('INSERT INTO lead_rivals (business_id, rival_id, rank) VALUES (?, ?, 1)').run(lead, rival)
    const snapAt = db.prepare("INSERT INTO business_snapshots (business_id, taken_at, source, rating, review_count) VALUES (?, datetime('now', ?), 'rival_refresh', ?, ?)")
    snapAt.run(lead, '-30 days', 3.9, 14)
    snapAt.run(lead, '-1 hours', 3.9, 14)
    snapAt.run(rival, '-30 days', 4.6, 212)
    snapAt.run(rival, '-1 hours', 4.6, 222) // faked +10 reviews
  })
  it('one alert, then nothing new on the next run', () => {
    expect(checkRivalChanges(lead)).toBe(1)
    expect(checkRivalChanges(lead)).toBe(0)
    const row = getDb().prepare('SELECT kind, rival_id, opener FROM lead_changes WHERE business_id = ?').get(lead) as { kind: string; rival_id: number; opener: string }
    expect(row).toMatchObject({ kind: 'rival_review_surge', rival_id: rival })
    expect(row.opener).toMatch(/10 new Google reviews/)
  })
  it('no alerts for excluded or Won leads', () => {
    getDb().prepare("UPDATE crm SET status = 'Won' WHERE business_id = ?").run(lead)
    expect(checkRivalChanges(lead)).toBe(0)
  })
})
