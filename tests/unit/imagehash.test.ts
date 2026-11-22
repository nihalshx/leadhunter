import { describe, expect, it } from 'vitest'
import { bands, hamming, hashImage, isMatch, jaroWinkler, related, repetitiveFeed, stockPhoto, type Rgba } from '../../shared/imagehash'

// Made-up "photos": smooth shapes with texture, generated as RGBA.
function photo(seed: number, w = 400, h = 300, opts: { noise?: number; bright?: number } = {}): Rgba {
  const data = new Uint8Array(w * h * 4)
  let x = seed * 9973
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648)
  const cx = rnd() * w, cy = rnd() * h, r = 40 + rnd() * 100, f = 0.01 + rnd() * 0.05, ph = rnd() * 6
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const d = Math.hypot(i - cx, j - cy)
      let v = 120 + 80 * Math.sin(i * f + ph) * Math.cos(j * f * 1.3) + (d < r ? 60 : -30)
      v = v * (opts.bright ?? 1) + (opts.noise ? (rnd() - 0.5) * opts.noise : 0)
      const p = (j * w + i) * 4
      data[p] = Math.max(0, Math.min(255, v + 20))
      data[p + 1] = Math.max(0, Math.min(255, v))
      data[p + 2] = Math.max(0, Math.min(255, v - 25 + (i % 7)))
      data[p + 3] = 255
    }
  return { width: w, height: h, data }
}
const hashOf = (img: Rgba) => {
  const r = hashImage(img)
  if ('skip' in r) throw new Error(r.skip)
  return r
}
function resize(img: Rgba, W: number, H: number): Rgba {
  const data = new Uint8Array(W * H * 4)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const sx = Math.floor((x * img.width) / W), sy = Math.floor((y * img.height) / H)
      for (let c = 0; c < 4; c++) data[(y * W + x) * 4 + c] = img.data[(sy * img.width + sx) * 4 + c]
    }
  return { width: W, height: H, data }
}

describe('dHash / pHash', () => {
  it('the same image re-saved (small noise) → distance ≤ 3', () => {
    expect(hamming(hashOf(photo(1)).dhash, hashOf(photo(1, 400, 300, { noise: 6 })).dhash)).toBeLessThanOrEqual(3)
  })
  it('resized or with a light filter → ≤ 8', () => {
    const a = hashOf(photo(2))
    expect(hamming(a.dhash, hashOf(resize(photo(2), 260, 195)).dhash)).toBeLessThanOrEqual(8)
    expect(hamming(a.dhash, hashOf(photo(2, 400, 300, { bright: 1.1 })).dhash)).toBeLessThanOrEqual(8)
  })
  it('different images → > 20', () => {
    const d = [3, 4, 5, 6].map((s) => hamming(hashOf(photo(1)).dhash, hashOf(photo(s)).dhash))
    expect(Math.min(...d)).toBeGreaterThan(20)
  })
  it('blank, tiny and two-colour images are skipped', () => {
    const blank: Rgba = { width: 300, height: 300, data: new Uint8Array(300 * 300 * 4).fill(200) }
    expect(hashImage(blank)).toEqual({ skip: 'almost blank' })
    expect(hashImage(photo(1, 120, 120))).toEqual({ skip: 'too small' })
    const logo = new Uint8Array(300 * 300 * 4)
    for (let i = 0; i < 300 * 300; i++) logo.set(i % 300 < 150 ? [255, 255, 255, 255] : [10, 40, 200, 255], i * 4)
    expect(hashImage({ width: 300, height: 300, data: logo })).toEqual({ skip: 'mostly one or two colours (logo or text)' })
  })
  it('the band index finds every match within 7 that a full comparison finds', () => {
    const hs = Array.from({ length: 60 }, (_, i) => hashOf(photo(i % 15, 300, 220, { noise: (i % 4) * 4 })).dhash)
    for (const a of hs) {
      const full = hs.filter((b) => hamming(a, b) <= 7)
      const byBand = hs.filter((b) => bands(a).some((v, k) => bands(b)[k] === v)).filter((b) => hamming(a, b) <= 7)
      expect(byBand).toEqual(full)
    }
  })
  it('borderline matches need pHash agreement', () => {
    const a = hashOf(photo(7))
    expect(isMatch(a, hashOf(photo(7, 400, 300, { noise: 6 }))).match).toBe(true)
    expect(isMatch(a, hashOf(photo(8))).match).toBe(false)
  })
})

describe('related businesses and the strict stock-photo rule (R9)', () => {
  const biz = (id: number, name: string, area: string, over: Partial<{ phones: string[]; domain: string; instagram: string }> = {}) => ({
    id, name, area, phones: over.phones ?? [], domain: over.domain ?? null, instagram: over.instagram ?? null
  })
  it('own branches and look-alike names are related', () => {
    expect(jaroWinkler('pearl dental care', 'pearl dental clinic')).toBeGreaterThan(0.85)
    expect(related(biz(1, 'Pearl Dental Care Kakkanad', 'Kakkanad'), biz(2, 'Pearl Dental Care Edappally', 'Edappally'))).toBe(true)
    expect(related(biz(1, 'A', 'x', { phones: ['+91984'] }), biz(2, 'B', 'y', { phones: ['+91984'] }))).toBe(true)
    expect(related(biz(1, 'Pearl Dental', 'Kakkanad'), biz(2, 'Metro Smile Studio', 'Kakkanad'))).toBe(false)
  })
  it('needs 3+ unrelated businesses in 2+ areas', () => {
    const me = biz(1, 'Pearl Dental', 'Kakkanad')
    expect(stockPhoto(me, [biz(2, 'Metro Smile Studio', 'Kakkanad'), biz(3, 'Lotus Implants', 'Kakkanad')]).flagged).toBe(false) // one area
    expect(stockPhoto(me, [biz(2, 'Metro Smile Studio', 'Edappally'), biz(3, 'Lotus Implants', 'Vyttila')]).flagged).toBe(true)
    expect(stockPhoto(me, [biz(2, 'Pearl Dental Care', 'Edappally'), biz(3, 'Pearl Dental Clinic', 'Vyttila')]).flagged).toBe(false) // branches
  })
  it('repetitive feed: 4+ of 9 near-identical', () => {
    const h = hashOf(photo(9)).dhash
    const others = [10, 11, 12, 13, 14].map((s) => hashOf(photo(s)).dhash)
    expect(repetitiveFeed([h, h, h, h, ...others])).toBe(true)
    expect(repetitiveFeed([h, h, h, ...others])).toBe(false)
  })
})
