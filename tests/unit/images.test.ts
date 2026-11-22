import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { tempDir } from '../db'
import { saveSettings } from '../../electron/settings'
import { evaluateImageFlags, imageFlags, setImageFlag } from '../../electron/images'
import { bands } from '../../shared/imagehash'

const H = 'f0e1d2c3b4a59687'
function biz(name: string, area: string, phone?: string): number {
  const db = getDb()
  const id = db.prepare('INSERT INTO businesses (place_id, name, area) VALUES (?, ?, ?)').run(`p-${name}`, name, area).lastInsertRowid as number
  if (phone) db.prepare("INSERT INTO phones (business_id, raw, e164, type) VALUES (?, ?, ?, 'mobile')").run(id, phone, phone)
  const h = db.prepare("INSERT INTO image_hashes (business_id, source, file, dhash, phash) VALUES (?, 'ig', ?, ?, NULL)").run(id, `ig/${id}.jpg`, H).lastInsertRowid as number
  bands(H).forEach((v, i) => db.prepare('INSERT INTO image_hash_bands (band_no, band_value, hash_id) VALUES (?, ?, ?)').run(i, v, h))
  return id
}

beforeEach(() => {
  openDatabase(tempDir())
  saveSettings({ radar: { imageMatch: true } })
})

describe('template detection (R9)', () => {
  it('3 unrelated businesses in 2 areas → possible template; confirm; Not a match is remembered', () => {
    const a = biz('Pearl Dental', 'Kakkanad')
    biz('Metro Smile Studio', 'Edappally')
    biz('Lotus Implants', 'Vyttila')
    evaluateImageFlags(a)
    expect(imageFlags(a)).toEqual([expect.objectContaining({ kind: 'templateImage', status: 'possible', others: 2 })])
    setImageFlag(a, 'templateImage', 'confirm')
    expect(imageFlags(a)[0].status).toBe('confirmed')
    setImageFlag(a, 'templateImage', 'reject')
    evaluateImageFlags(a)
    expect(imageFlags(a)).toEqual([])
  })
  it("a business's own branches are never flagged", () => {
    const a = biz('Pearl Dental Care', 'Kakkanad')
    biz('Pearl Dental Care Edappally', 'Edappally')
    biz('Pearl Dental Clinic', 'Vyttila')
    evaluateImageFlags(a)
    expect(imageFlags(a)).toEqual([])
  })
  it('off by default: nothing is flagged', () => {
    saveSettings({ radar: { imageMatch: false } })
    const a = biz('Pearl Dental', 'Kakkanad')
    biz('Metro Smile Studio', 'Edappally')
    biz('Lotus Implants', 'Vyttila')
    evaluateImageFlags(a)
    expect(imageFlags(a)).toEqual([])
  })
})
