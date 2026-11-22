// Image matching for Feature 8 / R9. Pure: works on raw RGBA pixels, so it is tested without Electron.
// dHash (64-bit, 9×8) for matching, pHash (32×32 DCT) to double-check borderline matches.

export const MIN_SIDE = 150
export const SAME = 5
export const SIMILAR = 10

export interface Rgba {
  width: number
  height: number
  /** RGBA bytes (or BGRA: grayscale is computed the same way for both within a tiny error). */
  data: Uint8Array | Uint8ClampedArray | Buffer
  bgra?: boolean
}

/** Grayscale (0–255) at the original size. */
export function grayOf(img: Rgba): Float64Array {
  const out = new Float64Array(img.width * img.height)
  const [ri, bi] = img.bgra ? [2, 0] : [0, 2]
  for (let i = 0; i < out.length; i++) {
    const p = i * 4
    out[i] = 0.299 * img.data[p + ri] + 0.587 * img.data[p + 1] + 0.114 * img.data[p + bi]
  }
  return out
}

/** Box-filter resize of a grayscale image (area average, so it is stable). */
export function resizeGray(g: Float64Array, w: number, h: number, W: number, H: number): Float64Array {
  const out = new Float64Array(W * H)
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor((y * h) / H)
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H))
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * w) / W)
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / W))
      let s = 0
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) s += g[yy * w + xx]
      out[y * W + x] = s / ((y1 - y0) * (x1 - x0))
    }
  }
  return out
}

const toHex = (bits: number[]) => {
  let s = ''
  for (let i = 0; i < bits.length; i += 4) s += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16)
  return s
}

export function dhash(g: Float64Array, w: number, h: number): string {
  const s = resizeGray(g, w, h, 9, 8)
  const bits: number[] = []
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits.push(s[y * 9 + x] > s[y * 9 + x + 1] ? 1 : 0)
  return toHex(bits)
}

export function phash(g: Float64Array, w: number, h: number): string {
  const N = 32
  const s = resizeGray(g, w, h, N, N)
  const c = (k: number) => (k === 0 ? Math.SQRT1_2 : 1)
  const dct: number[] = []
  for (let u = 0; u < 8; u++)
    for (let v = 0; v < 8; v++) {
      let sum = 0
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) sum += s[y * N + x] * Math.cos(((2 * x + 1) * v * Math.PI) / (2 * N)) * Math.cos(((2 * y + 1) * u * Math.PI) / (2 * N))
      dct.push(0.25 * c(u) * c(v) * sum)
    }
  const rest = dct.slice(1)
  const med = [...rest].sort((a, b) => a - b)[Math.floor(rest.length / 2)]
  return toHex(dct.map((v) => (v > med ? 1 : 0)))
}

const POP = Array.from({ length: 16 }, (_, i) => ((i >> 3) & 1) + ((i >> 2) & 1) + ((i >> 1) & 1) + (i & 1))
export function hamming(a: string, b: string): number {
  let d = 0
  for (let i = 0; i < 16; i++) d += POP[parseInt(a[i], 16) ^ parseInt(b[i], 16)]
  return d
}
export const similarity = (a: string, b: string) => Math.round((1 - hamming(a, b) / 64) * 100)

/** Why an image must not be used for matching (R9.4), or null. */
export function skipReason(img: Rgba, g = grayOf(img)): string | null {
  if (img.width < MIN_SIDE || img.height < MIN_SIDE) return 'too small'
  let mean = 0
  for (const v of g) mean += v
  mean /= g.length
  let varSum = 0
  for (const v of g) varSum += (v - mean) ** 2
  if (varSum / g.length < 60) return 'almost blank'
  // Plain text graphic / logo: one or two colours cover almost everything.
  const counts = new Map<number, number>()
  const step = Math.max(1, Math.floor(g.length / 20000))
  let n = 0
  for (let i = 0; i < g.length; i += step) {
    const p = i * 4
    const key = ((img.data[p] >> 5) << 6) | ((img.data[p + 1] >> 5) << 3) | (img.data[p + 2] >> 5)
    counts.set(key, (counts.get(key) ?? 0) + 1)
    n++
  }
  const top2 = [...counts.values()].sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b, 0)
  if (top2 / n > 0.9) return 'mostly one or two colours (logo or text)'
  return null
}

export function hashImage(img: Rgba): { dhash: string; phash: string } | { skip: string } {
  const g = grayOf(img)
  const why = skipReason(img, g)
  if (why) return { skip: why }
  return { dhash: dhash(g, img.width, img.height), phash: phash(g, img.width, img.height) }
}

/** Same or very similar (6–10 needs pHash to agree). */
export function isMatch(a: { dhash: string; phash: string | null }, b: { dhash: string; phash: string | null }): { match: boolean; distance: number } {
  const d = hamming(a.dhash, b.dhash)
  if (d <= SAME) return { match: true, distance: d }
  if (d <= SIMILAR && a.phash && b.phash && hamming(a.phash, b.phash) <= 12) return { match: true, distance: d }
  return { match: false, distance: d }
}

/** 8 bands of 8 bits: any two hashes within distance 7 share at least one band. */
export const bands = (h: string): number[] => Array.from({ length: 8 }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16))

// ---------- Related businesses (R9.1) ----------

export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1
  if (!a || !b) return 0
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1)
  const am = new Array(a.length).fill(false)
  const bm = new Array(b.length).fill(false)
  let m = 0
  for (let i = 0; i < a.length; i++)
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++)
      if (!bm[j] && a[i] === b[j]) {
        am[i] = bm[j] = true
        m++
        break
      }
  if (!m) return 0
  let t = 0
  let k = 0
  for (let i = 0; i < a.length; i++)
    if (am[i]) {
      while (!bm[k]) k++
      if (a[i] !== b[k]) t++
      k++
    }
  const jaro = (m / a.length + m / b.length + (m - t / 2) / m) / 3
  let p = 0
  while (p < 4 && a[p] === b[p]) p++
  return jaro + p * 0.1 * (1 - jaro)
}

/** "Pearl Dental Care Kakkanad" → "pearl dental care" (area words removed). */
export function brandOf(name: string, areaWords: string[] = []): string {
  const drop = new Set(areaWords.map((w) => w.toLowerCase()))
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !drop.has(w))
    .join(' ')
}

export interface RelFacts {
  id: number
  name: string
  area: string | null
  phones: string[]
  domain: string | null
  instagram: string | null
}
/** Same phone, domain or Instagram, or a brand name that is nearly the same (Jaro-Winkler ≥ 0.85). */
export function related(a: RelFacts, b: RelFacts, franchiseWords: string[] = []): boolean {
  if (a.phones.some((p) => b.phones.includes(p))) return true
  if (a.domain && a.domain === b.domain) return true
  if (a.instagram && a.instagram === b.instagram) return true
  const areas = [a.area, b.area].filter(Boolean).flatMap((x) => String(x).split(/[\s,]+/))
  const ba = brandOf(a.name, areas)
  const bb = brandOf(b.name, areas)
  if (ba && bb && jaroWinkler(ba, bb) >= 0.85) return true
  return franchiseWords.some((w) => w && new RegExp(`\\b${w}\\b`, 'i').test(a.name) && new RegExp(`\\b${w}\\b`, 'i').test(b.name))
}

/** R9.2: a stock photo needs 3+ unrelated businesses in 2+ areas (this business included). */
export function stockPhoto(me: RelFacts, others: RelFacts[], franchiseWords: string[] = []): { flagged: boolean; unrelated: RelFacts[] } {
  const unrelated: RelFacts[] = []
  for (const o of others) {
    if (o.id === me.id || related(me, o, franchiseWords)) continue
    if (unrelated.some((u) => related(u, o, franchiseWords))) continue // count a chain once
    unrelated.push(o)
  }
  const areas = new Set([me, ...unrelated].map((x) => (x.area ?? '').toLowerCase()).filter(Boolean))
  return { flagged: unrelated.length + 1 >= 3 && areas.size >= 2, unrelated }
}

/** 4+ of the last 9 posts near-identical to each other. */
export function repetitiveFeed(hashes: string[]): boolean {
  for (let i = 0; i < hashes.length; i++) {
    const near = hashes.filter((h) => hamming(h, hashes[i]) <= SIMILAR).length
    if (near >= 4) return true
  }
  return false
}
