// New-business radar (Feature 7): recently opened on Maps (7a), new websites from certificate
// logs (7b, off for India by default — R7), and ad checks in the Meta Ad Library / Google Ads
// Transparency for hot leads (7c, R3). All network work runs as background tasks with daily caps,
// the circuit breaker and retries, so a failing source never breaks the app.

import { net } from 'electron'
import * as cheerio from 'cheerio'
import { findPhoneNumbersInText, type CountryCode } from 'libphonenumber-js/max'
import { getDb } from './db'
import { addPhone } from './db/leads'
import { scoreBusiness } from './db/crm'
import { log } from './logger'
import { getSettings } from './settings'
import { approxDateFromAgo, latestSnapshot, takeSnapshot } from './snapshots'
import { recordAdsChange } from './changes'
import { adsState } from './evidence'
import { hotLeadIds, FRESH_DAYS } from './refresh'
import { AdsCheckPageError, readAdLibrary, readAdsTransparency } from './scrapers/ads'
import { enqueue, localDay, nudgeTasks, registerTask, SourceCheckError } from './tasks/queue'
import { registerSelfTestCheck } from './selftest'
import { countryFromDomain, DEFAULT_COUNTRY } from '@shared/money'
import { isParked, parseCrtsh, recentlyOpened, type CrtRow } from '@shared/radar'
import { hostOf } from '@shared/exclusions'
import { changeKey } from '@shared/rivals'
import type { WebsiteAudit } from '@shared/website'

// ---------- 7a. Recently opened ----------

/** Set / keep the "recently opened" flag; record a one-time alert. Called on every scoring. */
export function updateRecentlyOpened(businessId: number): boolean {
  if (!getSettings().radar?.recentlyOpened) return false
  const db = getDb()
  const b = db.prepare('SELECT id, name, review_count, radar_kind, excluded_reason FROM businesses WHERE id = ?').get(businessId) as
    | { id: number; name: string; review_count: number | null; radar_kind: string | null; excluded_reason: string | null }
    | undefined
  if (!b) return false
  if (b.radar_kind && b.radar_kind !== 'recently_opened') return false
  // Oldest review date: only trusted when every review was read.
  let oldest: string | null = null
  const rc = db.prepare("SELECT reviews_json, checked_at FROM review_checks WHERE business_id = ? AND status = 'ok'").get(businessId) as
    | { reviews_json: string; checked_at: string }
    | undefined
  if (rc) {
    try {
      const list = JSON.parse(rc.reviews_json) as { when?: string }[]
      if (b.review_count != null && list.length >= b.review_count) {
        oldest = list.map((r) => approxDateFromAgo(r.when ?? '', new Date(rc.checked_at))).filter((d): d is string => !!d).sort()[0] ?? null
      }
    } catch {
      oldest = null
    }
  }
  // New in the area: an earlier search of the same place and kind did not find it.
  const first = db
    .prepare('SELECT s.id, s.niche, s.location_text FROM search_results sr JOIN searches s ON s.id = sr.search_id WHERE sr.business_id = ? ORDER BY s.id LIMIT 1')
    .get(businessId) as { id: number; niche: string; location_text: string } | undefined
  const earlierArea = first
    ? !!db.prepare("SELECT 1 FROM searches WHERE id < ? AND LOWER(niche) = LOWER(?) AND LOWER(location_text) = LOWER(?) AND status = 'done'").get(first.id, first.niche, first.location_text)
    : false
  const r = recentlyOpened({ oldestReviewAt: oldest, reviewCount: b.review_count, seenBefore: !earlierArea, mapsLabel: b.radar_kind === 'recently_opened' })
  if (!r.yes) return false
  if (b.radar_kind !== 'recently_opened') db.prepare("UPDATE businesses SET radar_kind = 'recently_opened' WHERE id = ?").run(businessId)
  if (!b.excluded_reason) {
    db.prepare('INSERT OR IGNORE INTO lead_changes (business_id, kind, text, good_for_us, dedupe_key, opener) VALUES (?, ?, ?, 1, ?, ?)').run(
      businessId,
      'recently_opened',
      `Recently opened: ${r.why}`,
      changeKey('recently_opened', businessId, null, 'once'),
      `Congratulations on the new place! New businesses usually need a website, Google profile and social media all at once — happy to help you get started.`
    )
  }
  return true
}

// ---------- 7c. Ad checks (hot leads only) ----------

function businessCountry(id: number): string {
  return ((getDb().prepare('SELECT country FROM businesses WHERE id = ?').pluck().get(id) as string | null) || getSettings().scraping.defaultRegion || DEFAULT_COUNTRY).toUpperCase()
}

/** Running / no ads found / unknown for one business (used by reports). */
export function leadAdsState(id: number) {
  return currentAdsState(id)
}

function currentAdsState(id: number) {
  const db = getDb()
  const wa = db.prepare('SELECT data_json FROM website_audits WHERE business_id = ?').pluck().get(id) as string | undefined
  let website: WebsiteAudit | null = null
  try {
    website = wa ? (JSON.parse(wa) as WebsiteAudit) : null
  } catch {
    website = null
  }
  const ac = (s: string) => {
    const r = db.prepare('SELECT status, active_ads, url, checked_at FROM ad_checks WHERE business_id = ? AND source = ?').get(id, s) as any
    return r ? { status: r.status, activeAds: r.active_ads, url: r.url, checkedAt: r.checked_at } : null
  }
  return adsState({ website: website?.reachable ? website : null, adLibrary: ac('adlibrary'), adsTransparency: ac('adstransparency') })
}

function saveAdCheck(id: number, source: 'adlibrary' | 'adstransparency', r: { activeAds: number | null; url: string; status: string }, query: string): void {
  const before = currentAdsState(id)
  getDb()
    .prepare(
      `INSERT INTO ad_checks (business_id, source, status, active_ads, query, url, checked_at) VALUES (?, ?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
       ON CONFLICT(business_id, source) DO UPDATE SET status = excluded.status, active_ads = excluded.active_ads, query = excluded.query, url = excluded.url, checked_at = excluded.checked_at`
    )
    .run(id, source, r.status, r.activeAds, query, r.url)
  const after = currentAdsState(id)
  if (before !== after) recordAdsChange(id, before, after)
  if (source === 'adlibrary') takeSnapshot(id, 'ads', { adlibActiveAds: r.activeAds })
  scoreBusiness(id)
}

/** What to search the Ad Library for: the Facebook page handle (more reliable), else the name. */
function adLibraryQuery(id: number): string {
  const db = getDb()
  const fb = db.prepare("SELECT handle, url FROM socials WHERE business_id = ? AND platform = 'facebook' LIMIT 1").get(id) as { handle: string | null; url: string } | undefined
  const handle = fb?.handle || (fb?.url ? fb.url.replace(/\/+$/, '').split('/').pop() : null)
  if (handle && !/^(profile\.php|pages|people)$/i.test(handle)) return handle
  return db.prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(id) as string
}

export function registerAdTasks(): void {
  registerTask('ad_check', {
    source: 'adlibrary',
    run: async (t) => {
      if (t.businessId == null) return
      const q = adLibraryQuery(t.businessId)
      try {
        saveAdCheck(t.businessId, 'adlibrary', await readAdLibrary(q, businessCountry(t.businessId)), q)
      } catch (err) {
        if (err instanceof AdsCheckPageError) throw new SourceCheckError(err.message)
        throw err
      }
    }
  })
  registerTask('ads_transparency_check', {
    source: 'adstransparency',
    run: async (t) => {
      if (t.businessId == null) return
      const host = hostOf(getDb().prepare('SELECT website_url FROM businesses WHERE id = ?').pluck().get(t.businessId) as string | null)
      if (!host) return
      try {
        saveAdCheck(t.businessId, 'adstransparency', await readAdsTransparency(host, businessCountry(t.businessId)), host)
      } catch (err) {
        if (err instanceof AdsCheckPageError) throw new SourceCheckError(err.message)
        throw err
      }
    }
  })
  registerSelfTestCheck({
    name: 'Meta Ad Library page',
    run: async () => {
      if (!getSettings().radar?.adChecks) return null
      const r = await readAdLibrary('lenskart', DEFAULT_COUNTRY)
      return r.activeAds != null && r.activeAds > 0 ? { ok: true, detail: `${r.activeAds} active ads read` } : { ok: false, detail: 'Could not read the number of active ads.' }
    }
  })
}

/** Ad checks for hot leads whose last check is older than 14 days (R1 cache). */
export function planAdChecks(hot = hotLeadIds()): number {
  if (!getSettings().radar?.adChecks) return 0
  const db = getDb()
  const fresh = (id: number, source: string) => {
    const at = db.prepare('SELECT checked_at FROM ad_checks WHERE business_id = ? AND source = ?').pluck().get(id, source) as string | undefined
    return !!at && Date.now() - new Date(at).getTime() < FRESH_DAYS.adlibrary * 86400_000
  }
  let n = 0
  for (const id of hot) {
    if (!fresh(id, 'adlibrary') && enqueue('ad_check', { businessId: id, dedupeKey: `ad_check:${id}` }) != null) n++
    const site = db.prepare('SELECT website_url FROM businesses WHERE id = ?').pluck().get(id) as string | null
    if (site && !fresh(id, 'adstransparency') && enqueue('ads_transparency_check', { businessId: id, dedupeKey: `ads_transparency:${id}` }) != null) n++
  }
  if (n) nudgeTasks()
  return n
}

/** "Check ads now" on one lead (any lead, on demand). */
export function checkAdsNow(id: number): number {
  let n = 0
  if (enqueue('ad_check', { businessId: id, dedupeKey: `ad_check:${id}` }) != null) n++
  if (getDb().prepare('SELECT website_url FROM businesses WHERE id = ?').pluck().get(id) && enqueue('ads_transparency_check', { businessId: id, dedupeKey: `ads_transparency:${id}` }) != null) n++
  nudgeTasks()
  return n
}

// ---------- 7b. New websites from certificate logs ----------

const CRT_TIMEOUT = 30_000
const POLL_HOURS = 6

async function fetchText(url: string, timeout: number): Promise<{ status: number; text: string }> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), timeout)
  try {
    const res = await net.fetch(url, { signal: ctl.signal, headers: { 'user-agent': 'NextLead/1 (+local desktop app)' } })
    return { status: res.status, text: await res.text() }
  } finally {
    clearTimeout(t)
  }
}

export function registerDomainTasks(): void {
  registerTask('ct_poll', {
    source: 'crtsh',
    run: async (t) => {
      const market = String(t.payload.market ?? '')
      const keyword = String(t.payload.keyword ?? '')
      const list = getSettings().radar.domainWatch.find((l) => l.market === market && l.enabled)
      if (!list || !keyword) return
      const db = getDb()
      db.prepare('INSERT OR IGNORE INTO ct_keywords (market, keyword) VALUES (?, ?)').run(market, keyword)
      const lastId = db.prepare('SELECT last_cert_id FROM ct_keywords WHERE market = ? AND keyword = ?').pluck().get(market, keyword) as number
      const { status, text } = await fetchText(`https://crt.sh/?q=${encodeURIComponent(`%${keyword}%`)}&output=json&exclude=expired`, CRT_TIMEOUT)
      if (status !== 200) throw new Error(`crt.sh answered ${status}`)
      let rows: CrtRow[]
      try {
        rows = JSON.parse(text) as CrtRow[]
      } catch {
        throw new Error('crt.sh sent something that is not JSON')
      }
      const { domains, maxId } = parseCrtsh(rows, list.keywords, list.endings, lastId, 500)
      const add = db.prepare('INSERT OR IGNORE INTO watched_domains (domain, keyword, market, cert_id, cert_seen_at) VALUES (?, ?, ?, ?, ?)')
      let fresh = 0
      db.transaction(() => {
        for (const d of domains) if (add.run(d.domain, d.keyword, market, d.certId, new Date().toISOString()).changes) fresh++
        db.prepare("UPDATE ct_keywords SET last_cert_id = ?, last_polled_at = datetime('now') WHERE market = ? AND keyword = ?").run(maxId, market, keyword)
      })()
      for (const d of domains) enqueue('domain_audit', { payload: { domain: d.domain, market }, dedupeKey: `domain_audit:${d.domain}` })
      if (fresh) log.info(`Domain watch “${keyword}” (${market}): ${fresh} new domain(s)`)
    }
  })
  registerTask('domain_audit', {
    source: 'website',
    run: async (t) => {
      const domain = String(t.payload.domain ?? '')
      const market = String(t.payload.market ?? '')
      if (!domain) return
      await auditNewDomain(domain, market)
    }
  })
}

/** Fast audit of a newly seen domain: parked → check again in 14 days; else match or create a lead. */
export async function auditNewDomain(domain: string, market: string): Promise<string> {
  const db = getDb()
  const mark = (status: string, businessId: number | null = null) =>
    db.prepare("UPDATE watched_domains SET status = ?, business_id = COALESCE(?, business_id), checked_at = datetime('now') WHERE domain = ?").run(status, businessId, domain)
  let page: { status: number; text: string }
  try {
    page = await fetchText(`https://${domain}/`, 20_000)
  } catch {
    try {
      page = await fetchText(`http://${domain}/`, 20_000)
    } catch (err) {
      mark('error')
      throw err
    }
  }
  const $ = cheerio.load(page.text)
  $('script, style, noscript').remove()
  const text = $('body').text().replace(/\s+/g, ' ').trim()
  if (page.status >= 400 || isParked(page.text, text)) {
    mark('parked')
    const again = new Date(Date.now() + 14 * 86400_000)
    enqueue('domain_audit', { payload: { domain, market }, dedupeKey: `domain_audit:${domain}`, runAfter: again })
    return 'parked'
  }
  const region = (countryFromDomain(`https://${domain}`) || market || getSettings().scraping.defaultRegion || DEFAULT_COUNTRY).toUpperCase()
  const phones = findPhoneNumbersInText(text, region as CountryCode)
    .map((p) => p.number.number)
    .slice(0, 3)
  const emails = [...new Set(text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [])].filter((e) => !/example\.|sentry|wixpress/i.test(e)).slice(0, 3)
  // Match an existing lead by website or phone.
  const byHost = (db.prepare('SELECT id, website_url FROM businesses WHERE website_url IS NOT NULL').all() as { id: number; website_url: string }[]).find((b) => hostOf(b.website_url) === domain)
  const byPhone = phones.length
    ? (db.prepare(`SELECT business_id FROM phones WHERE e164 IN (${phones.map(() => '?').join(',')}) LIMIT 1`).pluck().get(...phones) as number | undefined)
    : undefined
  const match = byHost?.id ?? byPhone
  if (match) {
    mark('matched', match)
    return 'matched'
  }
  const name = ($('meta[property="og:site_name"]').attr('content') || $('title').first().text() || domain).replace(/\s+/g, ' ').trim().slice(0, 120)
  const id = db
    .prepare(
      `INSERT INTO businesses (place_id, name, website_url, country, radar_kind, lead_source, first_seen_at) VALUES (?, ?, ?, ?, 'new_domain', 'new_domain', datetime('now'))`
    )
    .run(`domain:${domain}`, name, `https://${domain}/`, region).lastInsertRowid as number
  db.prepare('INSERT OR IGNORE INTO crm (business_id) VALUES (?)').run(id)
  for (const p of phones) addPhone(id, p, region, 'website')
  for (const e of emails) db.prepare('INSERT INTO emails (business_id, email, source_url) VALUES (?, ?, ?)').run(id, e.toLowerCase(), `https://${domain}/`)
  db.prepare('INSERT OR IGNORE INTO lead_changes (business_id, kind, text, good_for_us, dedupe_key, opener) VALUES (?, ?, ?, 1, ?, ?)').run(
    id,
    'new_domain',
    `New website found: ${domain}`,
    changeKey('new_domain', id, null, 'once'),
    `I saw you've just put up ${domain} — congratulations! Happy to help you get the most out of it with Google, social media and ads.`
  )
  scoreBusiness(id)
  mark('lead', id)
  return 'lead'
}

/** Poll each enabled market's keywords at most every 6 hours. */
export function planDomainWatch(): number {
  const slot = Math.floor(Date.now() / (POLL_HOURS * 3600_000))
  let n = 0
  for (const list of getSettings().radar.domainWatch) {
    if (!list.enabled) continue
    for (const kw of list.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)) {
      if (enqueue('ct_poll', { payload: { market: list.market, keyword: kw }, dedupeKey: `ct_poll:${list.market}:${kw}:${slot}`, maxAttempts: 3 }) != null) n++
    }
  }
  if (n) nudgeTasks()
  return n
}

export interface DomainWatchStats {
  found30: number
  leads30: number
  hitRate: number | null
  suggestOff: boolean
  recent: { domain: string; keyword: string | null; market: string | null; status: string; businessId: number | null; firstSeenAt: string }[]
}

/** R7.3: hit rate = leads created ÷ domains found (last 30 days). Under 2 % for 30 days → suggest turning it off. */
export function domainWatchStats(): DomainWatchStats {
  const db = getDb()
  const found30 = db.prepare("SELECT COUNT(*) FROM watched_domains WHERE first_seen_at >= datetime('now', '-30 days')").pluck().get() as number
  const leads30 = db.prepare("SELECT COUNT(*) FROM watched_domains WHERE status = 'lead' AND first_seen_at >= datetime('now', '-30 days')").pluck().get() as number
  const oldest = db.prepare('SELECT MIN(first_seen_at) FROM watched_domains').pluck().get() as string | null
  const running30 = !!oldest && Date.now() - new Date(oldest.replace(' ', 'T') + 'Z').getTime() >= 30 * 86400_000
  const hitRate = found30 ? leads30 / found30 : null
  return {
    found30,
    leads30,
    hitRate,
    suggestOff: running30 && hitRate != null && hitRate < 0.02,
    recent: (
      db
        .prepare('SELECT domain, keyword, market, status, business_id AS businessId, first_seen_at AS firstSeenAt FROM watched_domains ORDER BY first_seen_at DESC LIMIT 50')
        .all() as DomainWatchStats['recent']
    )
  }
}

export function startRadar(): void {
  registerAdTasks()
  registerDomainTasks()
  const run = () => {
    try {
      planAdChecks()
      planDomainWatch()
    } catch (err) {
      log.warn('Planning radar work failed', err)
    }
  }
  setTimeout(run, 90_000)
  setInterval(run, 3 * 3600_000)
}

/** Used by tests. */
export const _radarTesting = { localDay, latestSnapshot }
