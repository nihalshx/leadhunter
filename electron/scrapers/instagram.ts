// Instagram audit using the owner's spare account, logged in once in the visible
// `persist:instagram` window (Settings → Log in to Instagram).
//
// Respectful by design: the app only opens profile pages like a person would, reads the
// data those pages load by themselves, waits 10–25 s between profiles, stops at a daily cap,
// and stops immediately (showing the window) on any login / "suspicious activity" screen.
// It never logs in, solves a check, or calls Instagram's data addresses on its own.

import fs from 'node:fs'
import type { BrowserWindow, Debugger } from 'electron'
import type { InstagramLoginStatus, InstagramProfile } from '@shared/instagram'
import { INSTAGRAM } from './selectors'
import { getWindow, showWindow, sleep } from './browser'
import { withPartition } from '../tasks/lock'
import { getDb } from '../db'
import { getSettings } from '../settings'
import { mediaPath } from '../media'
import { log } from '../logger'
import { composeGrid } from '../ai/grid'

export class InstagramChallengeError extends Error {}
export class InstagramLoginNeededError extends Error {}
export class InstagramNotFoundError extends Error {}

// ---------------- Login ----------------

async function igWin(): Promise<BrowserWindow> {
  return getWindow('persist:instagram')
}

export async function instagramLoggedIn(): Promise<boolean> {
  const win = await igWin()
  const cookies = await win.webContents.session.cookies.get({ url: INSTAGRAM.base, name: INSTAGRAM.sessionCookie })
  return cookies.some((c) => !!c.value)
}

let loginInProgress: Promise<boolean> | null = null

/** Show the Instagram window on the login page; resolves when logged in or the window is closed. */
export function openLoginWindow(): Promise<boolean> {
  if (loginInProgress) {
    showWindow('persist:instagram', true)
    return loginInProgress
  }
  loginInProgress = (async () => {
    const win = await igWin()
    if (!(await instagramLoggedIn())) await win.loadURL(`${INSTAGRAM.base}/accounts/login/`).catch(() => undefined)
    else await win.loadURL(`${INSTAGRAM.base}/`).catch(() => undefined)
    showWindow('persist:instagram', true)
    // Wait until logged in (then give the owner a moment to see it) or the window is closed.
    for (;;) {
      await sleep(1500)
      if (await instagramLoggedIn()) {
        await sleep(2500)
        break
      }
      if (!win.isVisible()) break
    }
    const ok = await instagramLoggedIn()
    showWindow('persist:instagram', false)
    await win.loadURL('about:blank').catch(() => undefined)
    log.info(`Instagram login window closed (logged in: ${ok})`)
    return ok
  })().finally(() => (loginInProgress = null))
  return loginInProgress
}

export async function logoutInstagram(): Promise<void> {
  const win = await igWin()
  await win.webContents.session.clearStorageData()
  await win.webContents.session.clearCache()
  log.info('Logged out of Instagram (cleared the Instagram browser data)')
}

// ---------------- Daily cap ----------------

const USAGE_KEY = 'ig_usage'

function localDay(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function checkedToday(): number {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(USAGE_KEY) as { value: string } | undefined
  try {
    const u = row ? JSON.parse(row.value) : null
    return u && u.day === localDay() ? u.count : 0
  } catch {
    return 0
  }
}

function countCheck(): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(USAGE_KEY, JSON.stringify({ day: localDay(), count: checkedToday() + 1 }))
}

export function capReached(): boolean {
  return checkedToday() >= Math.max(1, getSettings().instagram.dailyCap)
}

export async function loginStatus(): Promise<InstagramLoginStatus> {
  return { loggedIn: await instagramLoggedIn(), username: null, checkedToday: checkedToday(), dailyCap: getSettings().instagram.dailyCap }
}

// ---------------- Reading a profile ----------------

export function usernameFromUrl(url: string): string | null {
  try {
    const u = new URL(url)
    const first = u.pathname.split('/').filter(Boolean)[0]
    if (!first || /^(p|reel|reels|tv|explore|accounts|stories|direct)$/i.test(first)) return null
    return first.replace(/^@/, '').toLowerCase()
  } catch {
    return null
  }
}

/** "1,234" / "12.5K" / "1.2M" / "1 234" → number */
export function parseCount(text: string | null | undefined): number | null {
  if (!text) return null
  const m = String(text).replace(/\s/g, '').match(/^([\d.,]+)([KkMm]?)$/)
  if (!m) return null
  const mult = /k/i.test(m[2]) ? 1_000 : /m/i.test(m[2]) ? 1_000_000 : 1
  const num = mult === 1 ? Number(m[1].replace(/[.,]/g, '')) : Number(m[1].replace(/,/g, ''))
  return Number.isFinite(num) ? Math.round(num * mult) : null
}

interface RawUser {
  username: string
  fullName: string | null
  followers: number | null
  following: number | null
  posts: number | null
  bio: string | null
  externalUrl: string | null
  category: string | null
  isPrivate: boolean
  verified: boolean
}

interface RawPost {
  key: string
  takenAt: number | null
  imageUrl: string
  owner: string | null
}

function* walk(node: unknown, depth = 0): Generator<Record<string, any>> {
  if (depth > 40 || node == null || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const x of node) yield* walk(x, depth + 1)
    return
  }
  yield node as Record<string, any>
  for (const v of Object.values(node)) yield* walk(v, depth + 1)
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Pull profile and post data out of any of the JSON responses the profile page loaded. */
export function extractFromJson(datas: unknown[], username: string): { user: RawUser | null; posts: RawPost[] } {
  let user: RawUser | null = null
  const posts = new Map<string, RawPost>()
  for (const data of datas) {
    for (const o of walk(data)) {
      // Profile: older layout (edge_followed_by) and newer layout (follower_count).
      if (typeof o.username === 'string' && o.username.toLowerCase() === username) {
        const followers = num(o.edge_followed_by?.count) ?? num(o.follower_count)
        if (followers != null || num(o.media_count) != null || num(o.edge_owner_to_timeline_media?.count) != null) {
          const candidate: RawUser = {
            username: o.username,
            fullName: str(o.full_name),
            followers,
            following: num(o.edge_follow?.count) ?? num(o.following_count),
            posts: num(o.edge_owner_to_timeline_media?.count) ?? num(o.media_count),
            bio: str(o.biography),
            externalUrl: str(o.external_url) ?? str(o.bio_links?.[0]?.url),
            category: str(o.category_name) ?? str(o.category) ?? str(o.business_category_name),
            isPrivate: !!o.is_private,
            verified: !!o.is_verified
          }
          // Keep the most complete version seen.
          const filled = (u: RawUser | null) => (u ? Object.values(u).filter((v) => v != null && v !== false).length : -1)
          if (filled(candidate) > filled(user)) user = candidate
        }
      }
      // Posts: older (taken_at_timestamp + display_url) and newer (taken_at + image_versions2) layouts.
      const takenAt = num(o.taken_at_timestamp) ?? num(o.taken_at)
      const image =
        str(o.thumbnail_src) ??
        str(o.display_url) ??
        str(o.image_versions2?.candidates?.[o.image_versions2.candidates.length > 2 ? o.image_versions2.candidates.length - 2 : 0]?.url) ??
        str(o.carousel_media?.[0]?.image_versions2?.candidates?.[0]?.url)
      if (takenAt != null && image) {
        const key = String(o.shortcode ?? o.code ?? o.id ?? image)
        const owner = str(o.owner?.username) ?? str(o.user?.username)
        if (!owner || owner.toLowerCase() === username) posts.set(key, { key, takenAt, imageUrl: image, owner })
      }
    }
  }
  return { user, posts: [...posts.values()] }
}

/** Backup: counts from the page's description ("1,234 Followers, 56 Following, 78 Posts - …"). */
export function extractFromMeta(description: string | null): Partial<RawUser> {
  if (!description) return {}
  const grab = (label: string) => parseCount(description.match(new RegExp(`([\\d.,]+\\s?[KkMm]?)\\s+${label}`, 'i'))?.[1])
  return { followers: grab('Followers'), following: grab('Following'), posts: grab('Posts') }
}

class DataWatcher {
  bodies: unknown[] = []
  private ids = new Set<string>()
  private handler = (_e: unknown, method: string, p: any) => void this.on(method, p)
  constructor(private dbg: Debugger) {
    dbg.on('message', this.handler)
  }
  private async on(method: string, p: any) {
    if (method === 'Network.responseReceived' && INSTAGRAM.dataResponse.test(p.response?.url ?? '')) this.ids.add(p.requestId)
    if (method === 'Network.loadingFinished' && this.ids.delete(p.requestId)) {
      try {
        const { body, base64Encoded } = await this.dbg.sendCommand('Network.getResponseBody', { requestId: p.requestId })
        const text = base64Encoded ? Buffer.from(body, 'base64').toString('utf8') : body
        this.bodies.push(JSON.parse(text.replace(/^for \(;;\);/, '')))
      } catch {
        // not JSON / gone
      }
    }
  }
  stop() {
    this.dbg.removeListener('message', this.handler)
  }
}

async function pageText(win: BrowserWindow): Promise<string> {
  return ((await win.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 4000) : ""', true).catch(() => '')) as string).toLowerCase()
}

async function checkForStops(win: BrowserWindow): Promise<void> {
  const url = win.webContents.getURL()
  if (INSTAGRAM.challengeUrl.test(url)) throw new InstagramChallengeError('Instagram is asking to confirm the account.')
  if (INSTAGRAM.loginUrl.test(url)) throw new InstagramLoginNeededError('Instagram logged the spare account out.')
  const text = await pageText(win)
  const hit = INSTAGRAM.challengeTexts.find((t) => text.includes(t))
  if (hit) throw new InstagramChallengeError(`Instagram says “${hit}”.`)
}

async function downloadImage(win: BrowserWindow, url: string, file: string): Promise<boolean> {
  try {
    const res = await win.webContents.session.fetch(new URL(url, INSTAGRAM.base).toString())
    if (!res.ok) return false
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
    return true
  } catch {
    return false
  }
}

/** Open one profile and read it. Throws the Instagram*Error classes above to stop the job. */
export function auditInstagramProfile(username: string, businessId: number): Promise<InstagramProfile> {
  return withPartition('persist:instagram', () => auditInstagramProfileInner(username, businessId), 'Instagram')
}

async function auditInstagramProfileInner(username: string, businessId: number): Promise<InstagramProfile> {
  const win = await igWin()
  const dbg = win.webContents.debugger
  if (!dbg.isAttached()) {
    dbg.attach('1.3')
    await dbg.sendCommand('Network.enable')
  }
  const watcher = new DataWatcher(dbg)
  countCheck()
  try {
    await win.loadURL(`${INSTAGRAM.base}/${encodeURIComponent(username)}/`).catch((err) => {
      if (!/ERR_ABORTED|\(-3\)/.test(String(err?.message ?? err))) throw err
    })
    await sleep(1500)
    await checkForStops(win)
    // Give the page time to load its data, scrolling a little like a person would.
    let found = extractFromJson(watcher.bodies, username)
    for (let i = 0; i < 16 && !(found.user && found.posts.length >= 9); i++) {
      await sleep(800 + Math.random() * 700)
      if (i === 4 || i === 9) await win.webContents.executeJavaScript('window.scrollBy(0, 700)', true).catch(() => undefined)
      found = extractFromJson(watcher.bodies, username)
    }
    await checkForStops(win)
    const text = await pageText(win)
    if (!found.user && INSTAGRAM.notFoundTexts.some((t) => text.includes(t))) throw new InstagramNotFoundError(`@${username} doesn't exist on Instagram.`)

    // Backup readers from the page itself.
    const meta = (await win.webContents
      .executeJavaScript(`(document.querySelector('${INSTAGRAM.metaDescription}') || {}).content || ''`, true)
      .catch(() => '')) as string
    const domImages = ((await win.webContents
      .executeJavaScript(`[...document.querySelectorAll('${INSTAGRAM.postImages}')].map(i => i.currentSrc || i.src).filter(Boolean).slice(0, 12)`, true)
      .catch(() => [])) ?? []) as string[]
    const fromMeta = extractFromMeta(meta)
    const u = found.user
    if (!u && fromMeta.followers == null) {
      throw new Error('Could not read this profile. Instagram may have changed its page — selectors need updating.')
    }

    // Newest first (pinned posts can be old, so sort by date).
    const posts = found.posts.sort((a, b) => (b.takenAt ?? 0) - (a.takenAt ?? 0))
    const now = Date.now() / 1000
    const haveDates = posts.length > 0
    const last = haveDates ? posts[0].takenAt : null
    const inDays = (d: number) => posts.filter((p) => p.takenAt != null && now - p.takenAt <= d * 86400).length
    const postsLast30 = haveDates ? inDays(30) : null
    const postsLast90 = haveDates ? inDays(90) : null
    const totalPosts = u?.posts ?? fromMeta.posts ?? null
    const followers = u?.followers ?? fromMeta.followers ?? null
    const threshold = getSettings().instagram.lowFollowerThreshold

    // Save the latest 9 thumbnails.
    const urls = (posts.length ? posts.map((p) => p.imageUrl) : domImages).slice(0, 9)
    const images: string[] = []
    for (let i = 0; i < urls.length; i++) {
      const rel = `business/${businessId}/ig_${i + 1}.jpg`
      if (await downloadImage(win, urls[i], mediaPath(rel))) images.push(rel)
    }
    let gridImage: string | null = null
    if (images.length >= 3) {
      const rel = `business/${businessId}/ig_grid.jpg`
      if (await composeGrid(images.map((i) => mediaPath(i)), mediaPath(rel))) gridImage = rel
    }

    return {
      username: u?.username ?? username,
      fullName: u?.fullName ?? null,
      followers,
      following: u?.following ?? fromMeta.following ?? null,
      posts: totalPosts,
      bio: u?.bio ?? null,
      externalUrl: u?.externalUrl ?? null,
      category: u?.category ?? null,
      isPrivate: u?.isPrivate ?? false,
      verified: u?.verified ?? false,
      lastPostAt: last != null ? new Date(last * 1000).toISOString() : null,
      postsLast30,
      postsLast90,
      inactive: totalPosts === 0 ? true : last != null ? now - last > 90 * 86400 : null,
      lowActivity: postsLast30 != null ? postsLast30 < 4 : null,
      lowFollowers: followers != null ? followers < threshold : null,
      images,
      gridImage,
      checkedAt: new Date().toISOString()
    }
  } finally {
    watcher.stop()
    await win.loadURL('about:blank').catch(() => undefined)
  }
}
