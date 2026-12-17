// Google Maps: search a niche around a location, scroll the results list, and read
// each place's details. Runs in the hidden `persist:maps` browser window.

import type { BrowserWindow, Debugger } from 'electron'
import type { BBox } from '@shared/jobs'
import { MAPS, MAPS_FIELDS, MAPS_URL, placeDomScript } from './selectors'
import { getWindow, sleep } from './browser'
import { withPartition } from '../tasks/lock'
import { closedFromEntity, type BusinessStatus } from '@shared/quality'
import { bumpUsage } from '../tasks/queue'

export interface MapsPlace {
  placeId: string | null
  dataId: string | null
  name: string
  category: string | null
  address: string | null
  area: string | null
  city: string | null
  lat: number | null
  lng: number | null
  mapsUrl: string
  rating: number | null
  reviewCount: number | null
  hours: Record<string, string[]> | null
  website: string | null
  phone: string | null
  /** true when all details came with the result batch (no need to open the place page). */
  complete: boolean
  /** Closed on Google Maps (null = open or not known). */
  closed?: Exclude<BusinessStatus, 'open'> | null
}

export interface Tile {
  lat: number
  lng: number
  zoom: number
}

/** Google is showing a CAPTCHA / "unusual traffic" page. */
export class BlockedError extends Error {
  constructor(message = 'Google is asking to confirm you are not a robot.') {
    super(message)
  }
}
/** The page didn't look like Google Maps should. */
export class LayoutError extends Error {}

// ---------------- Search area ----------------

function spanDegrees(bbox: BBox): number {
  const [s, n, w, e] = bbox
  const midLat = (s + n) / 2
  return Math.max(n - s, (e - w) * Math.cos((midLat * Math.PI) / 180))
}

function zoomFor(span: number): number {
  // A ~1280px wide window shows about 1200/2^zoom degrees. Keep between city (12) and street (16).
  return Math.min(16, Math.max(12, Math.round(Math.log2(1200 / Math.max(span, 0.02)))))
}

export function spanKm(bbox: BBox): number {
  return spanDegrees(bbox) * 111
}

/** One search around the centre ("Normal"), or an N×N grid over the box ("Wide"). */
export function planTiles(bbox: BBox, center: { lat: number; lng: number }, wide: boolean): Tile[] {
  if (!wide) return [{ lat: center.lat, lng: center.lng, zoom: zoomFor(spanDegrees(bbox)) }]
  const [s, n, w, e] = bbox
  const size = Math.min(6, Math.max(2, Math.ceil(spanKm(bbox) / 3)))
  const tiles: Tile[] = []
  const dLat = (n - s) / size
  const dLng = (e - w) / size
  const zoom = zoomFor(spanDegrees([s, s + dLat, w, w + dLng]))
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      tiles.push({ lat: +(s + dLat * (i + 0.5)).toFixed(6), lng: +(w + dLng * (j + 0.5)).toFixed(6), zoom })
    }
  }
  return tiles
}

export function searchUrl(niche: string, tile: Tile): string {
  return `https://www.google.com/maps/search/${encodeURIComponent(niche)}/@${tile.lat},${tile.lng},${tile.zoom}z?hl=en`
}

// ---------------- Parsing ----------------

function dig(node: unknown, path: readonly number[]): unknown {
  let cur = node
  for (const i of path) {
    if (!Array.isArray(cur) || i >= cur.length || cur[i] == null) return null
    cur = cur[i]
  }
  return cur
}
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function placeUrl(placeId: string | null, dataId: string | null, name: string): string {
  if (placeId) return `https://www.google.com/maps/place/?q=place_id:${placeId}`
  if (dataId) {
    const cid = BigInt(dataId.split(':')[1])
    return `https://maps.google.com/?cid=${cid.toString()}`
  }
  return `https://www.google.com/maps/search/${encodeURIComponent(name)}`
}

function parseHours(days: unknown): Record<string, string[]> | null {
  if (!Array.isArray(days)) return null
  const week: [number, string, string[]][] = []
  for (const d of days) {
    if (!Array.isArray(d) || typeof d[0] !== 'string' || typeof d[1] !== 'number') continue
    const spans = (Array.isArray(d[3]) ? d[3] : [])
      .map((x: unknown) => (Array.isArray(x) ? str(x[0]) : null))
      .filter((x: string | null): x is string => !!x)
      .map((x: string) => x.replace(/ /g, ' '))
    week.push([d[1], d[0], spans])
  }
  if (week.length < 7) return null
  week.sort((a, b) => a[0] - b[0])
  return Object.fromEntries(week.map(([, name, spans]) => [name, spans]))
}

/**
 * Area and city from an address like "12 MG Rd, Kakkanad, Kochi, Kerala 682030, India":
 * the city is the part just before "State PIN", the area the part before that.
 */
export function areaCityFromAddress(address: string | null): { area: string | null; city: string | null } {
  if (!address) return { area: null, city: null }
  const parts = address.split(',').map((p) => p.trim()).filter(Boolean)
  if (parts.length && /^(india|bharat)$/i.test(parts[parts.length - 1])) parts.pop()
  const stateIdx = parts.findLastIndex((p) => /\b\d{5,6}\b/.test(p))
  const end = stateIdx >= 0 ? stateIdx : parts.length
  const looksLikeStreet = (p: string) => /\d|road|rd\b|street|st\b|floor|building|lane|nagar\b/i.test(p) && p.length > 3
  const city = end >= 1 ? parts[end - 1] : null
  const area = end >= 2 && !looksLikeStreet(parts[end - 2]) ? parts[end - 2] : null
  return { area, city }
}

/** Remove Google's tracking parameters from website links. */
function cleanWebsite(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    for (const key of [...u.searchParams.keys()]) if (/^utm_/i.test(key)) u.searchParams.delete(key)
    return u.toString()
  } catch {
    return url
  }
}

export function parseEntity(entity: unknown): MapsPlace | null {
  const name = str(dig(entity, MAPS_FIELDS.title))
  if (!name) return null
  const placeId = str(dig(entity, MAPS_FIELDS.placeId))
  const dataId = str(dig(entity, MAPS_FIELDS.dataId))
  const p1 = dig(entity, MAPS_FIELDS.addressParts)
  const parts = Array.isArray(p1) && p1.some((x) => typeof x === 'string') ? p1 : dig(entity, MAPS_FIELDS.addressPartsAlt)
  const partAt = (i: number) => (Array.isArray(parts) ? str(parts[i]) : null)
  const hours = parseHours(dig(entity, MAPS_FIELDS.hours))
  const address = str(dig(entity, MAPS_FIELDS.address))
  const fromAddress = areaCityFromAddress(address)
  return {
    placeId,
    dataId,
    name,
    category: str(dig(entity, MAPS_FIELDS.category)),
    address: str(dig(entity, MAPS_FIELDS.address)),
    area: (partAt(0) ?? str(dig(entity, MAPS_FIELDS.areaText)))?.split(',')[0].trim() ?? fromAddress.area,
    city: partAt(3)?.split(',')[0].trim() ?? fromAddress.city,
    lat: num(dig(entity, MAPS_FIELDS.lat)),
    lng: num(dig(entity, MAPS_FIELDS.lng)),
    mapsUrl: placeUrl(placeId, dataId, name),
    rating: num(dig(entity, MAPS_FIELDS.rating)),
    reviewCount: num(dig(entity, MAPS_FIELDS.reviewCount)),
    hours,
    website: cleanWebsite(str(dig(entity, MAPS_FIELDS.website))),
    phone: str(dig(entity, MAPS_FIELDS.phone)),
    complete: true,
    closed: closedFromEntity(entity)
  }
}

export function parseBatch(body: string): MapsPlace[] {
  const text = body.startsWith(")]}'") ? body.slice(body.indexOf('\n') + 1) : body
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return []
  }
  const entries = dig(data, MAPS.batchEntries)
  if (!Array.isArray(entries)) return []
  const out: MapsPlace[] = []
  for (const entry of entries) {
    try {
      const place = parseEntity(dig(entry, MAPS.entryPlace))
      if (place) out.push(place)
    } catch {
      // One odd entry should not spoil the batch.
    }
  }
  return out
}

/** Minimal place from a /maps/place/ link (when batches can't be read). Needs the details stage. */
export function placeFromLink(href: string, label = ''): MapsPlace {
  let name = label
  try {
    const path = new URL(href).pathname
    if (!name && path.includes('/maps/place/')) {
      name = decodeURIComponent(path.split('/maps/place/')[1].split('/')[0].replace(/\+/g, ' '))
    }
  } catch {
    // ignore
  }
  const ll = href.match(MAPS_URL.latLng)
  return {
    placeId: href.match(MAPS_URL.placeId)?.[1] ?? null,
    dataId: href.match(MAPS_URL.dataId)?.[1] ?? null,
    name: name || 'Unknown place',
    category: null,
    address: null,
    area: null,
    city: null,
    lat: ll ? Number(ll[1]) : null,
    lng: ll ? Number(ll[2]) : null,
    mapsUrl: href,
    rating: null,
    reviewCount: null,
    hours: null,
    website: null,
    phone: null,
    complete: false
  }
}

// ---------------- Browser work ----------------

/** Test switch: ignore result batches, so the backup (page-reading) path runs. Never set in normal use. */
const FORCE_DOM_BACKUP = process.env.LH_TEST_FORCE_DOM === '1'

export function placeKey(p: Pick<MapsPlace, 'placeId' | 'dataId' | 'name'>): string {
  return p.dataId || p.placeId || p.name
}

/** Watches the network for result batches while a search page is open. */
class BatchWatcher {
  private tracked = new Set<string>()
  inflight = new Set<string>()
  asked = 0
  received = 0
  limited = 0
  binary = 0
  places: MapsPlace[] = []
  private handler = (_e: unknown, method: string, params: any) => void this.onMessage(method, params)

  constructor(private dbg: Debugger) {
    dbg.on('message', this.handler)
  }

  private async onMessage(method: string, p: any): Promise<void> {
    if (method === 'Network.requestWillBeSent' && MAPS.batchUrl.test(p.request?.url ?? '')) {
      this.asked++
      this.inflight.add(p.requestId)
    } else if (method === 'Network.responseReceived' && this.inflight.has(p.requestId)) {
      if (p.response.status === 429) this.limited++
      else this.tracked.add(p.requestId)
    } else if (method === 'Network.loadingFailed' && this.inflight.has(p.requestId)) {
      this.inflight.delete(p.requestId)
    } else if (method === 'Network.loadingFinished' && this.inflight.has(p.requestId)) {
      this.inflight.delete(p.requestId)
      if (!this.tracked.delete(p.requestId)) return
      try {
        const { body, base64Encoded } = await this.dbg.sendCommand('Network.getResponseBody', { requestId: p.requestId })
        this.received++
        // Google sometimes sends a newer binary format we can't read (see newGoogleSession).
        if (base64Encoded) {
          this.binary++
          return
        }
        if (!FORCE_DOM_BACKUP) this.places.push(...parseBatch(body))
      } catch {
        // Body no longer available; the DOM backup will catch these places.
      }
    }
  }

  take(): MapsPlace[] {
    return this.places.splice(0)
  }

  stop(): void {
    this.dbg.removeListener('message', this.handler)
  }
}

async function attachDebugger(win: BrowserWindow): Promise<Debugger> {
  const dbg = win.webContents.debugger
  if (!dbg.isAttached()) {
    dbg.attach('1.3')
    await dbg.sendCommand('Network.enable')
  }
  return dbg
}

async function js<T>(win: BrowserWindow, code: string): Promise<T | null> {
  try {
    return (await win.webContents.executeJavaScript(code, true)) as T
  } catch {
    return null
  }
}

async function load(win: BrowserWindow, url: string): Promise<void> {
  try {
    await win.loadURL(url)
  } catch (err: any) {
    // ERR_ABORTED happens when Maps rewrites its own URL during load; that's fine.
    if (!String(err?.message ?? err).includes('ERR_ABORTED')) throw err
  }
}

async function checkBlocked(win: BrowserWindow): Promise<void> {
  const url = win.webContents.getURL()
  if (url.includes(MAPS.blockedUrlPart)) throw new BlockedError()
  const body = (await js<string>(win, 'document.body ? document.body.innerText.slice(0, 3000) : ""')) ?? ''
  if (url.includes('/sorry') || (MAPS.blockedTexts.some((t) => body.includes(t)) && !(await js<boolean>(win, `!!document.querySelector('${MAPS.feed}')`)))) {
    throw new BlockedError()
  }
}

/** Skip Google's cookie-consent page (shown in some regions). These cookies just record a choice. */
async function setConsentCookies(win: BrowserWindow): Promise<void> {
  const cookies = win.webContents.session.cookies
  const base = { url: 'https://www.google.com', domain: '.google.com', path: '/', secure: true }
  await cookies.set({ ...base, name: 'SOCS', value: 'CAISHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiAo_CmBg' })
  await cookies.set({ ...base, name: 'CONSENT', value: 'YES+cb.20210720-07-p0.en+FX+410' })
}

export interface SearchCallbacks {
  /** Receive new places; return how many results the search now holds in total. */
  onPlaces: (places: MapsPlace[]) => number
  /** Throws to stop (pause/cancel). */
  checkpoint: () => void
  log: (msg: string) => void
  want: number
}

export type SearchEnd = 'enough' | 'end-of-list' | 'no-growth' | 'timeout' | 'single-place'

/** Search one tile, scrolling until `want` results, the end of the list, or no more growth. */
/**
 * Google randomly puts some browsers (by their `NID` cookie) into a test group that gets a newer
 * binary result format we can't read. When that happens we drop just that cookie — like opening a
 * private window — so Google hands out a new one. Never touches CAPTCHA or login cookies.
 */
let freshSessions = 0
const MAX_FRESH_SESSIONS = 3

async function newGoogleSession(win: BrowserWindow): Promise<void> {
  const cookies = win.webContents.session.cookies
  for (const c of await cookies.get({ name: 'NID' })) {
    await cookies.remove(`https://www.google.com${c.path ?? '/'}`, 'NID')
  }
  await win.webContents.session.cookies.flushStore()
}

export function searchTile(niche: string, tile: Tile, cb: SearchCallbacks, allowFresh = true): Promise<{ end: SearchEnd; seen: number }> {
  bumpUsage('maps')
  return withPartition('persist:maps', () => searchTileInner(niche, tile, cb, allowFresh), 'Maps search')
}

async function searchTileInner(niche: string, tile: Tile, cb: SearchCallbacks, allowFresh: boolean): Promise<{ end: SearchEnd; seen: number }> {
  const win = await getWindow('persist:maps')
  await setConsentCookies(win)
  const dbg = await attachDebugger(win)
  const watcher = new BatchWatcher(dbg)
  const seen = new Set<string>()
  const started = Date.now()
  let retrying = false

  const flush = (places: MapsPlace[]): boolean => {
    const fresh = places.filter((p) => {
      const key = placeKey(p)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (!fresh.length) return false
    return cb.onPlaces(fresh) >= cb.want
  }

  // Backup: read place links from the page when the batches give us nothing.
  const domPlaces = async (): Promise<MapsPlace[]> => {
    const links =
      (await js<{ href: string; label: string }[]>(
        win,
        `[...document.querySelectorAll('${MAPS.feedPlaceLinks}')].map(a => ({ href: a.href, label: a.getAttribute('aria-label') || '' }))`
      )) ?? []
    return links.map((l) => placeFromLink(l.href, l.label)).filter((p) => !seen.has(placeKey(p)))
  }
  let fromBatches = 0
  const takeBatches = (): MapsPlace[] => {
    const list = watcher.take()
    fromBatches += list.length
    return list
  }
  /** New places from batches, or from the page if batches aren't working. */
  const collect = async (): Promise<boolean> => {
    if (flush(takeBatches())) return true
    if (fromBatches === 0) {
      const missing = await domPlaces()
      if (missing.length) {
        if (seen.size === 0) cb.log('Reading places from the page itself; their details will be opened one by one')
        return flush(missing)
      }
    }
    return false
  }

  try {
    await load(win, searchUrl(niche, tile))
    await checkBlocked(win)

    // Wait for the results list (or a single place page when there is only one match).
    let feed = false
    for (let i = 0; i < 30 && !feed; i++) {
      cb.checkpoint()
      feed = !!(await js<boolean>(win, `!!document.querySelector('${MAPS.feed}')`))
      if (!feed && win.webContents.getURL().includes('/maps/place/')) {
        await sleep(2000)
        flush(takeBatches())
        if (!seen.size) flush([placeFromLink(win.webContents.getURL())])
        return { end: 'single-place', seen: seen.size }
      }
      if (!feed) await sleep(500)
    }
    if (!feed) {
      await checkBlocked(win)
      throw new LayoutError('The Google Maps results list did not appear. Google Maps layout may have changed — selectors need updating.')
    }

    // The first batch arrives with the page.
    for (let i = 0; i < 20 && watcher.received === 0; i++) await sleep(500)
    if (watcher.binary > 0 && fromBatches === 0 && watcher.places.length === 0 && allowFresh && freshSessions < MAX_FRESH_SESSIONS) {
      freshSessions++
      retrying = true
      cb.log('Google sent its newer data format; starting a fresh Google Maps session and trying again…')
      await newGoogleSession(win)
      return { end: 'no-growth', seen: 0 } // replaced by the retry below
    }
    if (watcher.binary > 0 && fromBatches === 0) cb.log('Google is using its newer data format; reading each place from the page instead (slower)')
    if (await collect()) return { end: 'enough', seen: seen.size }

    let stale = 0
    while (Date.now() - started < 180_000) {
      cb.checkpoint()
      if (watcher.limited) throw new BlockedError('Google is limiting requests (too many requests).')
      const endInfo = await js<{ cls: boolean; text: string }>(
        win,
        `(() => { const f = document.querySelector('${MAPS.feed}'); return f ? { cls: !!f.querySelector('.${MAPS.feedEndClass}'), text: f.innerText.slice(-400) } : null })()`
      )
      if (endInfo && (endInfo.cls || MAPS.feedEndTexts.some((t) => endInfo.text.includes(t)))) {
        await sleep(800)
        await collect()
        return { end: 'end-of-list', seen: seen.size }
      }
      const before = watcher.received
      const askedBefore = watcher.asked
      await js(win, `(() => { const f = document.querySelector('${MAPS.feed}'); if (f) f.scrollTo(0, f.scrollHeight) })()`)
      // Give the page time to ask for and receive the next batch (human-like pause too).
      const deadline = Date.now() + 6000
      while (Date.now() < deadline && watcher.received === before) {
        await sleep(400)
        if (watcher.inflight.size) continue
        if (watcher.asked > askedBefore && !watcher.inflight.size) break
      }
      while (watcher.inflight.size && Date.now() < deadline + 30_000) await sleep(400)
      const sizeBefore = seen.size
      if (await collect()) return { end: 'enough', seen: seen.size }
      if (watcher.received === before && seen.size === sizeBefore) {
        if (++stale >= 3) break
      } else {
        stale = 0
        cb.log(`Scrolled the results list: ${seen.size} places so far`)
        await sleep(800 + Math.random() * 1500)
      }
    }
    return { end: Date.now() - started >= 180_000 ? 'timeout' : 'no-growth', seen: seen.size }
  } finally {
    // Last backup: places on the page that never came through a batch.
    try {
      if (retrying) throw new Error('retrying')
      flush(takeBatches())
      const missing = await domPlaces()
      if (missing.length && seen.size < cb.want) {
        cb.log(`${missing.length} more places came from the page itself; their details will be opened one by one`)
        flush(missing)
      }
    } catch {
      // ignore
    }
    watcher.stop()
  }
}

/** searchTile, retried once in a fresh Google session when the newer format shows up. */
export async function searchArea(niche: string, tile: Tile, cb: SearchCallbacks): Promise<{ end: SearchEnd; seen: number }> {
  const before = freshSessions
  const first = await searchTile(niche, tile, cb, true)
  if (freshSessions > before && first.seen === 0) return searchTile(niche, tile, cb, false)
  return first
}

export interface PlaceDetails {
  name: string
  category: string
  address: string
  phone: string
  website: string
  rating: number | null
  reviewCount: number | null
  hours: Record<string, string[]> | null
  url: string
  /** Maps marks the place as new ("Opened recently"). */
  newLabel?: boolean
  /** Maps shows "Permanently closed" / "Temporarily closed". */
  closed?: Exclude<BusinessStatus, 'open'> | null
}

/** Open one place page and read its details from the page (backup path). */
export function readPlacePage(url: string): Promise<PlaceDetails | null> {
  bumpUsage('maps')
  return withPartition('persist:maps', () => readPlacePageInner(url), 'Maps place')
}

async function readPlacePageInner(url: string): Promise<PlaceDetails | null> {
  const win = await getWindow('persist:maps')
  await setConsentCookies(win)
  await load(win, url.includes('hl=') ? url : url + (url.includes('?') ? '&' : '?') + 'hl=en')
  await checkBlocked(win)
  for (let i = 0; i < 20; i++) {
    const d = await js<PlaceDetails>(win, placeDomScript())
    if (d && d.name) {
      await sleep(1200) // let phone/website rows finish rendering
      return (await js<PlaceDetails>(win, placeDomScript())) ?? d
    }
    await sleep(500)
  }
  await checkBlocked(win)
  return null
}
