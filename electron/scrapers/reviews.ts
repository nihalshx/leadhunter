// Reads a place's latest Google reviews in NextLead's own `persist:reviews` window. Google shows
// reviews only when signed in, so the owner signs in once (Settings → Google reviews) with a spare
// Google account. NextLead never types passwords or solves checks: if Google asks for anything,
// the job stops and shows the window.

import type { BrowserWindow } from 'electron'
import { getWindow, showWindow, sleep } from './browser'
import { withPartition } from '../tasks/lock'
import { bumpUsage } from '../tasks/queue'
import { MAPS, REVIEWS, REVIEWS_DOM_SCRIPT } from './selectors'
import { getDb } from '../db'
import { getSettings } from '../settings'
import { log } from '../logger'
import type { ReviewItem, ReviewsLoginStatus } from '@shared/reviews'

export class NotSignedInError extends Error {
  constructor() {
    super('Google shows reviews only when signed in. Log in to Google in Settings → Google reviews.')
  }
}
export class GoogleCheckError extends Error {
  constructor() {
    super('Google wants a check (“verify it’s you” or “unusual traffic”). The window is open — finish it there, then try again.')
  }
}

const win = () => getWindow('persist:reviews')

export async function googleSignedIn(): Promise<boolean> {
  const w = await win()
  const cookies = await w.webContents.session.cookies.get({ url: 'https://www.google.com' })
  return cookies.some((c) => REVIEWS.sessionCookies.includes(c.name) && !!c.value)
}

let loginInProgress: Promise<boolean> | null = null
/** Show the Google sign-in page; resolves when signed in or the window is closed. */
export function openGoogleLogin(): Promise<boolean> {
  if (loginInProgress) {
    showWindow('persist:reviews', true)
    return loginInProgress
  }
  loginInProgress = (async () => {
    const w = await win()
    await w.loadURL((await googleSignedIn()) ? 'https://www.google.com/maps?hl=en' : REVIEWS.loginUrl).catch(() => undefined)
    showWindow('persist:reviews', true)
    for (;;) {
      await sleep(1500)
      if ((await googleSignedIn()) && !/accounts\.google\./.test(w.webContents.getURL())) {
        await sleep(2500)
        break
      }
      if (!w.isVisible()) break
    }
    const ok = await googleSignedIn()
    showWindow('persist:reviews', false)
    await w.loadURL('about:blank').catch(() => undefined)
    log.info(`Google login window closed (signed in: ${ok})`)
    return ok
  })().finally(() => (loginInProgress = null))
  return loginInProgress
}

export async function logoutGoogle(): Promise<void> {
  const w = await win()
  await w.webContents.session.clearStorageData()
  await w.webContents.session.clearCache()
  log.info('Signed out of Google (cleared the reviews browser data)')
}

// ---------- Daily cap ----------

const USAGE_KEY = 'reviews_usage'
const localDay = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function reviewsReadToday(): number {
  const v = getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(USAGE_KEY) as string | undefined
  try {
    const u = v ? JSON.parse(v) : null
    return u && u.day === localDay() ? u.count : 0
  } catch {
    return 0
  }
}
function countRead(): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(USAGE_KEY, JSON.stringify({ day: localDay(), count: reviewsReadToday() + 1 }))
}
export const reviewsCapReached = () => reviewsReadToday() >= Math.max(1, getSettings().reviews.dailyCap)

export async function reviewsLoginStatus(): Promise<ReviewsLoginStatus> {
  return { loggedIn: await googleSignedIn(), checkedToday: reviewsReadToday(), dailyCap: getSettings().reviews.dailyCap }
}

// ---------- Reading ----------

async function js<T>(w: BrowserWindow, code: string): Promise<T | null> {
  try {
    return (await w.webContents.executeJavaScript(code, true)) as T
  } catch {
    return null
  }
}

async function checkGoogle(w: BrowserWindow): Promise<void> {
  const url = w.webContents.getURL()
  const body = ((await js<string>(w, 'document.body ? document.body.innerText.slice(0, 3000) : ""')) ?? '').toLowerCase()
  if (url.includes(MAPS.blockedUrlPart) || /accounts\.google\.com\/.*(challenge|signin\/v2\/identifier|ServiceLogin)/.test(url) || MAPS.blockedTexts.some((t) => body.includes(t.toLowerCase()))) {
    showWindow('persist:reviews', true)
    throw new GoogleCheckError()
  }
}

const SEL = JSON.stringify({
  card: REVIEWS.card,
  stars: REVIEWS.stars,
  text: REVIEWS.text,
  date: REVIEWS.date,
  ownerReply: REVIEWS.ownerReply,
  ownerReplyText: REVIEWS.ownerReplyText.source,
  headerCount: REVIEWS.headerCount
})

/** Click the first element matching `selector` whose text/label matches `re`. */
const clickMatching = (selector: string, re: RegExp) => `(() => {
  const re = new RegExp(${JSON.stringify(re.source)}, 'i');
  const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => re.test((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')));
  if (!el) return false; el.click(); return true;
})()`

export interface ReadReviewsResult {
  reviews: ReviewItem[]
  /** Total reviews and average stars from the page header (only shown when signed in). */
  total: number | null
  avg: number | null
}

/** Open a place and read its newest reviews (up to `max`). */
export function readGoogleReviews(mapsUrl: string, max = 20): Promise<ReadReviewsResult> {
  return withPartition('persist:reviews', () => readGoogleReviewsInner(mapsUrl, max), 'Google reviews')
}

async function readGoogleReviewsInner(mapsUrl: string, max: number): Promise<ReadReviewsResult> {
  if (!(await googleSignedIn())) throw new NotSignedInError()
  const w = await win()
  const url = mapsUrl.includes('hl=') ? mapsUrl : mapsUrl + (mapsUrl.includes('?') ? '&' : '?') + 'hl=en'
  try {
    await w.loadURL(url)
  } catch (err) {
    if (!String((err as Error)?.message ?? err).includes('ERR_ABORTED')) throw err
  }
  await checkGoogle(w)
  // Wait for the place to show.
  for (let i = 0; i < 30 && !(await js<boolean>(w, `!!document.querySelector('h1')`)); i++) await sleep(500)
  await sleep(1500)
  countRead()
  bumpUsage('maps_reviews')
  let opened = false
  for (let i = 0; i < 10 && !opened; i++) {
    opened = !!(await js<boolean>(w, clickMatching(REVIEWS.tab, REVIEWS.tabText)))
    if (!opened) await sleep(600)
  }
  if (!opened) {
    await checkGoogle(w)
    // Signed in but no Reviews tab: the place has no reviews yet (or Google is in limited view).
    if (!(await googleSignedIn())) throw new NotSignedInError()
    return { reviews: [], total: 0, avg: null }
  }
  for (let i = 0; i < 20 && !(await js<boolean>(w, `!!document.querySelector(${JSON.stringify(REVIEWS.card)})`)); i++) await sleep(500)
  // Newest first (best effort: the reviews are still useful if sorting fails).
  if (await js<boolean>(w, clickMatching(REVIEWS.sortButton, /sort/))) {
    await sleep(900)
    if (await js<boolean>(w, clickMatching(REVIEWS.sortMenuItem, REVIEWS.newestText))) await sleep(2200)
    else await js(w, `document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`)
  }
  await js(w, `window.__nlReviewSel = ${SEL}`)
  // Scroll the review list to load more.
  for (let i = 0; i < 8; i++) {
    const n = (await js<number>(w, `document.querySelectorAll(${JSON.stringify(REVIEWS.card)} + '[aria-label]').length`)) ?? 0
    if (n >= max) break
    await js(
      w,
      `(() => { const c = document.querySelector(${JSON.stringify(REVIEWS.card)}); let p = c && c.parentElement;
        while (p && p.scrollHeight <= p.clientHeight + 5) p = p.parentElement; if (p) p.scrollTop = p.scrollHeight; })()`
    )
    await sleep(1200 + Math.random() * 800)
  }
  // Expand "More" so long reviews are read in full.
  await js(w, `document.querySelectorAll(${JSON.stringify(REVIEWS.more)}).forEach((b) => b.click())`)
  await sleep(600)
  await checkGoogle(w)
  const r = await js<{ reviews: (ReviewItem & { id: string })[]; total: number | null; avg: number | null }>(w, REVIEWS_DOM_SCRIPT)
  await w.loadURL('about:blank').catch(() => undefined)
  if (!r) throw new Error('Could not read the reviews (Google’s page may have changed — selectors need updating).')
  return {
    reviews: r.reviews.slice(0, max).map(({ rating, text, when, ownerReplied }) => ({ rating, text: text.slice(0, 1500), when, ownerReplied })),
    total: r.total,
    avg: r.avg
  }
}
