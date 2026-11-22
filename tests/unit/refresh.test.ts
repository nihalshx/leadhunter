import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { applyListRefresh, hotLeadIds, refreshTargets, weekKey } from '../../electron/refresh'
import { listSnapshots } from '../../electron/snapshots'

const idOf = (name: string) => getDb().prepare('SELECT id FROM businesses WHERE name = ?').pluck().get(name) as number

beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
})

describe('hot leads (R1.2)', () => {
  it('includes Call back / Interested / follow-ups due, and the top leads by score; never closed ones', () => {
    const hot = hotLeadIds()
    expect(hot).toContain(idOf('Pearl Dental Care')) // Call back
    expect(hot).toContain(idOf('Bright Smile Dental Studio')) // Interested
    expect(hot).toContain(idOf('Lotus Dental & Implant Centre')) // New, in the top 30
    expect(hot).not.toContain(idOf('Metro Dental Clinic')) // Not interested
  })
  it('lists each business once', () => {
    const { all } = refreshTargets()
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('list-only refresh (R1.1)', () => {
  it('updates ratings of businesses we have, keeps review counts Google did not show, and saves a snapshot', () => {
    const id = idOf('Pearl Dental Care')
    const changed = applyListRefresh([
      { placeId: 'p1', rating: 4.2, reviewCount: null },
      { placeId: 'unknown-place', rating: 5, reviewCount: 3 }
    ])
    expect(changed).toBe(1)
    expect(getDb().prepare('SELECT rating, review_count FROM businesses WHERE id = ?').get(id)).toEqual({ rating: 4.2, review_count: 14 })
    expect(listSnapshots(id).at(-1)).toMatchObject({ rating: 4.2, reviewCount: 14, source: 'rival_refresh' })
  })
})

describe('weekKey', () => {
  it('gives ISO weeks', () => {
    expect(weekKey(new Date(2026, 10, 22))).toBe('2026-W47')
    expect(weekKey(new Date(2027, 0, 1))).toBe('2026-W53')
  })
})
