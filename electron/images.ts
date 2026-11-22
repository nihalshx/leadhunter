// Template / stock-photo detection (Feature 8, R9). Off by default. Images are hashed in the
// background (dHash + pHash); a match with 3+ unrelated businesses in 2+ areas becomes a
// "Possible template (please confirm)" — never pitched until the owner presses Confirm.

import fs from 'node:fs'
import path from 'node:path'
import { nativeImage, net } from 'electron'
import * as cheerio from 'cheerio'
import { getDb } from './db'
import { scoreBusiness } from './db/crm'
import { log } from './logger'
import { mediaPath } from './media'
import { getSettings } from './settings'
import { enqueue, registerTask } from './tasks/queue'
import { bands, hamming, hashImage, isMatch, repetitiveFeed, similarity, stockPhoto, SAME, type RelFacts } from '@shared/imagehash'
import { hostOf } from '@shared/exclusions'

const enabled = () => !!getSettings().radar?.imageMatch

export function hashFile(rel: string): { dhash: string; phash: string } | { skip: string } {
  const img = nativeImage.createFromPath(mediaPath(rel))
  if (img.isEmpty()) return { skip: 'unreadable' }
  const { width, height } = img.getSize()
  return hashImage({ width, height, data: img.toBitmap(), bgra: true })
}

function store(businessId: number, source: string, file: string): number | null {
  const db = getDb()
  if (db.prepare('SELECT 1 FROM image_hashes WHERE business_id = ? AND file = ?').get(businessId, file)) return null
  const h = hashFile(file)
  if ('skip' in h) return null
  const id = db.prepare('INSERT INTO image_hashes (business_id, source, file, dhash, phash) VALUES (?, ?, ?, ?, ?)').run(businessId, source, file, h.dhash, h.phash).lastInsertRowid as number
  const add = db.prepare('INSERT OR IGNORE INTO image_hash_bands (band_no, band_value, hash_id) VALUES (?, ?, ?)')
  bands(h.dhash).forEach((v, i) => add.run(i, v, id))
  return id
}

/** Hash after an Instagram or website audit (only when the feature is on). */
export function queueImageHash(businessId: number, kind: 'ig' | 'web'): void {
  if (!enabled()) return
  enqueue(kind === 'ig' ? 'image_hash' : 'image_hash_web', { businessId, payload: { kind }, dedupeKey: `image_hash:${kind}:${businessId}` })
}

async function downloadSiteImages(businessId: number): Promise<{ file: string; source: string }[]> {
  const url = getDb().prepare('SELECT website_url FROM businesses WHERE id = ?').pluck().get(businessId) as string | null
  if (!url) return []
  const res = await net.fetch(url)
  if (!res.ok) return []
  const $ = cheerio.load(await res.text())
  const abs = (u: string | undefined) => {
    try {
      return u ? new URL(u, url).toString() : null
    } catch {
      return null
    }
  }
  const og = abs($('meta[property="og:image"]').attr('content'))
  const imgs = $('img')
    .toArray()
    .map((el) => ({ src: abs($(el).attr('src') || $(el).attr('data-src')), w: Number($(el).attr('width') ?? 0) }))
    .filter((x) => x.src && !/logo|icon|sprite|favicon|avatar|\.svg(\?|$)|\.gif(\?|$)/i.test(x.src) && (x.w === 0 || x.w >= 150))
    .map((x) => x.src!)
  const list = [...new Set([og, ...imgs].filter((x): x is string => !!x))].slice(0, 6)
  const out: { file: string; source: string }[] = []
  for (const [i, src] of list.entries()) {
    try {
      const r = await net.fetch(src)
      const buf = Buffer.from(await r.arrayBuffer())
      if (!r.ok || buf.length > 3 * 1024 * 1024 || buf.length < 2000) continue
      const rel = `web-img/${businessId}/${i}${path.extname(new URL(src).pathname).slice(0, 5) || '.jpg'}`
      fs.writeFileSync(mediaPath(rel), buf)
      out.push({ file: rel, source: i === 0 && src === og ? 'web_hero' : 'web_img' })
    } catch {
      /* skip this image */
    }
  }
  return out
}

function relFacts(id: number): RelFacts {
  const db = getDb()
  const b = db.prepare('SELECT id, name, COALESCE(area, city) AS area, website_url FROM businesses WHERE id = ?').get(id) as {
    id: number
    name: string
    area: string | null
    website_url: string | null
  }
  return {
    id,
    name: b?.name ?? '',
    area: b?.area ?? null,
    phones: db.prepare('SELECT e164 FROM phones WHERE business_id = ? AND e164 IS NOT NULL').pluck().all(id) as string[],
    domain: hostOf(b?.website_url ?? null),
    instagram: (db.prepare("SELECT LOWER(handle) FROM socials WHERE business_id = ? AND platform = 'instagram' LIMIT 1").pluck().get(id) as string | undefined) ?? null
  }
}

function franchiseWords(): string[] {
  return getDb().prepare("SELECT value FROM exclusions WHERE kind = 'keyword'").pluck().all() as string[]
}

/** Look for templates / repetitive feeds for one business and update its flags. */
export function evaluateImageFlags(businessId: number): void {
  const db = getDb()
  if (!enabled()) return
  const mine = db.prepare('SELECT id, source, file, dhash, phash FROM image_hashes WHERE business_id = ?').all(businessId) as {
    id: number
    source: string
    file: string
    dhash: string
    phash: string | null
  }[]
  const ignored = new Set((db.prepare('SELECT a, b FROM image_pair_ignores').all() as { a: string; b: string }[]).map((r) => `${r.a}|${r.b}`))
  const me = relFacts(businessId)
  let best: { file: string; others: number; sim: number; otherFiles: string[]; distance: number } | null = null
  for (const h of mine) {
    const cands = db
      .prepare(
        `SELECT DISTINCT ih.id, ih.business_id, ih.file, ih.dhash, ih.phash FROM image_hash_bands bnd JOIN image_hashes ih ON ih.id = bnd.hash_id
         WHERE ih.business_id != ? AND (${bands(h.dhash).map((_, i) => `(bnd.band_no = ${i} AND bnd.band_value = ?)`).join(' OR ')})`
      )
      .all(businessId, ...bands(h.dhash)) as { id: number; business_id: number; file: string; dhash: string; phash: string | null }[]
    const matches = cands.filter((c) => !ignored.has(`${h.dhash}|${c.dhash}`) && !ignored.has(`${c.dhash}|${h.dhash}`) && isMatch(h, c).match)
    const byBiz = new Map<number, (typeof matches)[number]>()
    for (const m of matches) if (!byBiz.has(m.business_id)) byBiz.set(m.business_id, m)
    const r = stockPhoto(me, [...byBiz.keys()].map(relFacts), franchiseWords())
    if (r.flagged) {
      const files = r.unrelated.map((u) => byBiz.get(u.id)!.file)
      const dist = Math.max(...r.unrelated.map((u) => hamming(h.dhash, byBiz.get(u.id)!.dhash)))
      if (!best || r.unrelated.length > best.others) best = { file: h.file, others: r.unrelated.length, sim: similarity(h.dhash, byBiz.get(r.unrelated[0].id)!.dhash), otherFiles: files, distance: dist }
    }
  }
  const upsert = db.prepare(
    `INSERT INTO image_flags (business_id, kind, status, detail_json, updated_at) VALUES (?, ?, 'possible', ?, datetime('now'))
     ON CONFLICT(business_id, kind) DO UPDATE SET detail_json = excluded.detail_json, updated_at = excluded.updated_at`
  )
  if (best) upsert.run(businessId, 'templateImage', JSON.stringify(best))
  else db.prepare("DELETE FROM image_flags WHERE business_id = ? AND kind = 'templateImage' AND status = 'possible'").run(businessId)
  const ig = mine.filter((h) => h.source === 'ig').slice(0, 9)
  if (ig.length >= 4 && repetitiveFeed(ig.map((h) => h.dhash))) upsert.run(businessId, 'repetitiveFeed', JSON.stringify({ file: ig[0].file, count: ig.length }))
  else db.prepare("DELETE FROM image_flags WHERE business_id = ? AND kind = 'repetitiveFeed'").run(businessId)
}

export interface ImageFlag {
  kind: 'templateImage' | 'repetitiveFeed'
  status: 'possible' | 'confirmed'
  file: string | null
  others: number
  sim: number | null
  otherFiles: string[]
  distance: number | null
}

export function imageFlags(businessId: number): ImageFlag[] {
  if (!enabled()) return []
  return (getDb().prepare('SELECT kind, status, detail_json FROM image_flags WHERE business_id = ?').all(businessId) as { kind: ImageFlag['kind']; status: ImageFlag['status']; detail_json: string }[]).map((r) => {
    const d = JSON.parse(r.detail_json || '{}')
    return { kind: r.kind, status: r.status, file: d.file ?? null, others: d.others ?? 0, sim: d.sim ?? null, otherFiles: d.otherFiles ?? [], distance: d.distance ?? null }
  })
}

/** Confirm: now it can be pitched. Not a match: the image pairs are ignored from now on. */
export function setImageFlag(businessId: number, kind: string, verdict: 'confirm' | 'reject'): void {
  const db = getDb()
  if (verdict === 'confirm') db.prepare("UPDATE image_flags SET status = 'confirmed' WHERE business_id = ? AND kind = ?").run(businessId, kind)
  else {
    if (kind === 'templateImage') {
      const mine = db.prepare('SELECT dhash FROM image_hashes WHERE business_id = ?').pluck().all(businessId) as string[]
      const others = db.prepare('SELECT dhash FROM image_hashes WHERE business_id != ?').pluck().all(businessId) as string[]
      const ins = db.prepare('INSERT OR IGNORE INTO image_pair_ignores (a, b) VALUES (?, ?)')
      for (const a of mine) for (const b of others) if (hamming(a, b) <= 10) ins.run(a, b)
    }
    db.prepare('DELETE FROM image_flags WHERE business_id = ? AND kind = ?').run(businessId, kind)
  }
  scoreBusiness(businessId)
}

export function registerImageTasks(): void {
  const finish = (id: number) => {
    evaluateImageFlags(id)
    scoreBusiness(id)
  }
  registerTask('image_hash', {
    source: null,
    run: async (t) => {
      if (t.businessId == null || !enabled()) return
      const raw = getDb().prepare('SELECT post_images_json FROM instagram_audits WHERE business_id = ?').pluck().get(t.businessId) as string | undefined
      const files = (JSON.parse(raw ?? '[]') as string[]).slice(0, 9)
      for (const f of files) store(t.businessId, 'ig', f)
      finish(t.businessId)
    }
  })
  registerTask('image_hash_web', {
    source: 'website',
    run: async (t) => {
      if (t.businessId == null || !enabled()) return
      for (const f of await downloadSiteImages(t.businessId)) store(t.businessId, f.source, f.file)
      finish(t.businessId)
      log.info(`Images hashed for business ${t.businessId}`)
    }
  })
}

export const SAME_DISTANCE = SAME
