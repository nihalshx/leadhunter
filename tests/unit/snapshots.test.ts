import { beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, getDb } from '../../electron/db'
import { tempDir } from '../db'
import { approxDateFromAgo, compactSnapshots, listSnapshots, takeSnapshot } from '../../electron/snapshots'

let id = 0
beforeEach(() => {
  openDatabase(tempDir())
  id = getDb()
    .prepare("INSERT INTO businesses (place_id, name, rating, review_count, website_url) VALUES ('p1', 'Pearl Dental Care', 4.1, 20, NULL)")
    .run().lastInsertRowid as number
})

describe('snapshots', () => {
  it('saves a snapshot only when something changed', () => {
    expect(takeSnapshot(id, 'search')).toBeTypeOf('number')
    expect(takeSnapshot(id, 'recheck')).toBeNull()
    getDb().prepare('UPDATE businesses SET review_count = 35 WHERE id = ?').run(id)
    expect(takeSnapshot(id, 'recheck')).toBeTypeOf('number')
    expect(listSnapshots(id).map((s) => s.reviewCount)).toEqual([20, 35])
  })

  it('keeps earlier values that this check could not see', () => {
    takeSnapshot(id, 'ads', { adlibActiveAds: 3 })
    getDb().prepare('UPDATE businesses SET rating = 4.3 WHERE id = ?').run(id)
    takeSnapshot(id, 'recheck')
    expect(listSnapshots(id).at(-1)).toMatchObject({ rating: 4.3, adlibActiveAds: 3 })
  })

  it('after a year, keeps one snapshot per month', () => {
    const add = getDb().prepare("INSERT INTO business_snapshots (business_id, taken_at, source, review_count) VALUES (?, ?, 'recheck', ?)")
    add.run(id, '2024-01-03 10:00:00', 10)
    add.run(id, '2024-01-20 10:00:00', 11)
    add.run(id, '2024-02-05 10:00:00', 12)
    add.run(id, new Date().toISOString().slice(0, 19).replace('T', ' '), 13)
    expect(compactSnapshots()).toBe(1)
    expect(listSnapshots(id).map((s) => s.reviewCount)).toEqual([11, 12, 13])
  })

  it('turns "2 weeks ago" into a date', () => {
    const base = new Date('2026-11-22T10:00:00Z')
    expect(approxDateFromAgo('2 weeks ago', base)).toBe('2026-11-08')
    expect(approxDateFromAgo('a month ago', base)).toBe('2026-10-23')
    expect(approxDateFromAgo('Edited 3 days ago', base)).toBe('2026-11-19')
    expect(approxDateFromAgo('recently', base)).toBeNull()
  })
})
