// Website audit.
//  1. Fast pass: plain HTTP requests + cheerio (no browser) for the homepage and, when
//     no email is found, a few contact/about pages. Checks HTTPS, speed, SEO basics,
//     tracking/ads tags, CMS, contact options, emails, social links, broken links.
//  2. Render pass: loads the site in the hidden `persist:web` browser for desktop and
//     mobile screenshots, and re-reads the page after JavaScript has run (many sites only
//     add their pixels, links and text with JavaScript).

import fs from 'node:fs'
import path from 'node:path'
import { nativeImage, session, type BrowserWindow } from 'electron'
import * as cheerio from 'cheerio'
import type { BrokenLink, TrackingFlags, WebsiteAudit } from '@shared/website'
import { extractSocials } from './social'
import { BRANCHES_LINK, CAREERS_LINK } from '@shared/size'
import { defaultUserAgent, getWindow, sleep } from './browser'
import { withPartition } from '../tasks/lock'
import { bumpUsage } from '../tasks/queue'
import { mediaPath } from '../media'
import { getSettings, getSecret } from '../settings'
import { log } from '../logger'

const FETCH_TIMEOUT = 15_000
const PAGE_TIMEOUT = 30_000
const MAX_BROKEN_CHECKS = 20
const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'

// ---------------- Fetching ----------------

interface Fetched {
  ok: boolean
  status: number | null
  url: string
  redirected: boolean
  html: string
  ms: number
  error: string | null
  contentType: string
}

function webSession() {
  const ses = session.fromPartition('persist:web')
  ses.setUserAgent(getSettings().scraping.userAgent.trim() || defaultUserAgent(), 'en-US,en')
  return ses
}

async function fetchPage(url: string, method: 'GET' | 'HEAD' = 'GET'): Promise<Fetched> {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT)
  try {
    const res = await webSession().fetch(url, {
      method,
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' }
    })
    const contentType = res.headers.get('content-type') ?? ''
    let html = ''
    if (method === 'GET' && /html|xml|text\/plain/i.test(contentType || 'text/html')) {
      html = (await res.text()).slice(0, 3_000_000)
    }
    return { ok: res.ok, status: res.status, url: res.url || url, redirected: res.redirected, html, ms: Date.now() - started, error: null, contentType }
  } catch (err: any) {
    const message = controller.signal.aborted ? 'Timed out' : String(err?.message ?? err)
    return { ok: false, status: null, url, redirected: false, html: '', ms: Date.now() - started, error: message, contentType: '' }
  } finally {
    clearTimeout(timer)
  }
}

function normaliseInputUrl(raw: string): string {
  const trimmed = raw.trim()
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
}

/** Pages with a bot check (Cloudflare "Just a moment…", etc.). */
function looksBlocked(f: Fetched): boolean {
  return (
    (f.status === 403 || f.status === 429 || f.status === 503) &&
    /just a moment|cf-chl|checking your browser|attention required|captcha/i.test(f.html)
  )
}

// ---------------- Reading a page ----------------

const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi
const JUNK_EMAIL = [
  /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js)$/i,
  /@\dx\./i,
  /@(example|domain|email|yourdomain|yoursite|sentry|sentry-next|wixpress|sentry\.wixpress|godaddy|test)\./i,
  /@(\w+\.)?sentry\.io$/i,
  /^(your|name|email|user|username|info@example|john|jane)@/i,
  /\.(wix|wixsite)\.com$/i,
  /@(u|x)[0-9a-f]{20,}/i
]

function cleanEmail(e: string): string | null {
  const email = e.trim().replace(/^mailto:/i, '').split('?')[0].toLowerCase()
  if (!email.includes('@') || email.length > 80) return null
  if (JUNK_EMAIL.some((re) => re.test(email))) return null
  return email
}

/** Cloudflare hides emails as hex in data-cfemail; decode them. */
function decodeCfEmail(hex: string): string | null {
  try {
    const key = parseInt(hex.slice(0, 2), 16)
    let out = ''
    for (let i = 2; i < hex.length; i += 2) out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key)
    return out
  } catch {
    return null
  }
}

export interface PageFacts {
  viewport: boolean
  title: string | null
  metaDescription: string | null
  h1: string | null
  tracking: TrackingFlags
  cms: string
  contactForm: boolean
  whatsappButton: boolean
  clickToCall: boolean
  copyrightYear: number | null
  copyrightText: string | null
  emails: string[]
  hrefs: string[]
  telNumbers: string[]
  internalLinks: string[]
  contactLinks: string[]
  /** Links to a careers / jobs page, and to a branches / locations page (company size). */
  careersLink: boolean
  branchesLink: boolean
  textLength: number
}

export function detectTracking(html: string): TrackingFlags {
  return {
    metaPixel: /fbq\(\s*['"]init|connect\.facebook\.net\/[^"']*\/fbevents\.js|facebook\.com\/tr\?id=/i.test(html),
    googleAds: /['"]AW-\d{6,}|googleadservices\.com|googleads\.g\.doubleclick\.net\/pagead\/(viewthroughconversion|conversion)/i.test(html),
    googleAnalytics: /gtag\(\s*['"]config['"]\s*,\s*['"](G|UA)-|google-analytics\.com\/(analytics|ga|gtag)|googletagmanager\.com\/gtag\/js\?id=(G|UA)-/i.test(html),
    googleTagManager: /googletagmanager\.com\/gtm\.js|['"]GTM-[A-Z0-9]{4,}/i.test(html),
    bingAds: /bat\.bing\.com\/bat\.js|uetq/i.test(html),
    linkedinInsight: /snap\.licdn\.com\/li\.lms-analytics|_linkedin_partner_id/i.test(html),
    tiktokPixel: /analytics\.tiktok\.com\/i18n\/pixel|ttq\.load\(/i.test(html)
  }
}

export function detectCms(html: string, $: cheerio.CheerioAPI): string {
  const generator = ($('meta[name="generator"]').attr('content') ?? '').toLowerCase()
  const checks: [string, RegExp][] = [
    ['WordPress', /wp-content\/|wp-includes\/|wordpress/i],
    ['Wix', /static\.wixstatic\.com|wix\.com website builder|_wixCssImports|wix-code/i],
    ['Shopify', /cdn\.shopify\.com|shopify\.theme|myshopify\.com/i],
    ['Squarespace', /static1\.squarespace\.com|squarespace/i],
    ['Webflow', /webflow\.(js|css|com)|data-wf-page/i],
    ['GoDaddy Website Builder', /img1\.wsimg\.com|godaddy website builder|websites\.godaddy/i],
    ['Hostinger / Zyro', /zyrosite\.com|hostinger|zyro\.com/i],
    ['Framer', /framerusercontent\.com|framer\.com\/m\//i],
    ['Joomla', /\/media\/jui\/|joomla/i],
    ['Drupal', /drupal\.js|\/sites\/default\/files|drupal/i],
    ['Blogger', /blogger\.com|blogspot\.com/i],
    ['Google Sites', /sites\.google\.com|gstatic\.com\/atari/i],
    ['Next.js', /\/_next\/static|__NEXT_DATA__/],
    ['React', /data-reactroot|react-dom/i]
  ]
  for (const [name, re] of checks) if (re.test(generator) || re.test(html)) return name
  return 'Custom / unknown'
}

export function readPage(html: string, pageUrl: string): PageFacts {
  const $ = cheerio.load(html)
  const base = new URL(pageUrl)
  const hrefs: string[] = []
  const internalLinks: string[] = []
  const contactLinks: string[] = []
  const telNumbers: string[] = []
  const emails = new Set<string>()
  let careersLink = false
  let branchesLink = false

  $('a[href]').each((_, el) => {
    const raw = ($(el).attr('href') ?? '').trim()
    if (!raw || raw.startsWith('#') || /^javascript:/i.test(raw)) return
    if (/^mailto:/i.test(raw)) {
      const e = cleanEmail(decodeURIComponent(raw))
      if (e) emails.add(e)
      return
    }
    if (/^tel:/i.test(raw)) {
      telNumbers.push(decodeURIComponent(raw.slice(4)).trim())
      return
    }
    let abs: URL
    try {
      abs = new URL(raw, base)
    } catch {
      return
    }
    if (!/^https?:$/.test(abs.protocol)) return
    hrefs.push(abs.toString())
    const sameSite = abs.hostname.replace(/^www\./, '') === base.hostname.replace(/^www\./, '')
    if (sameSite) {
      abs.hash = ''
      const link = abs.toString()
      if (!/\.(pdf|jpe?g|png|gif|webp|zip|docx?|xlsx?|mp4|mp3)$/i.test(abs.pathname) && !internalLinks.includes(link)) internalLinks.push(link)
      const text = `${$(el).text()} ${abs.pathname}`.toLowerCase()
      if (/contact|reach-us|get-in-touch|enquir|about/.test(text) && !contactLinks.includes(link)) contactLinks.push(link)
      const words = text.replace(/[/_]+/g, ' ')
      if (CAREERS_LINK.test(words)) careersLink = true
      if (BRANCHES_LINK.test(words)) branchesLink = true
    }
  })
  // Social / WhatsApp links are sometimes on buttons or iframes, not <a>.
  $('[data-href], iframe[src]').each((_, el) => {
    const v = $(el).attr('data-href') ?? $(el).attr('src')
    if (v && /^https?:/i.test(v)) hrefs.push(v)
  })
  $('[data-cfemail]').each((_, el) => {
    const e = cleanEmail(decodeCfEmail($(el).attr('data-cfemail') ?? '') ?? '')
    if (e) emails.add(e)
  })

  // Put a space after every element so text from neighbouring boxes doesn't run together
  // (otherwise "info@site.com" + "Kochi" becomes "info@site.comKochi").
  $('body *').after(' ')
  const bodyText = $('body').text().replace(/\s+/g, ' ')
  for (const m of bodyText.match(EMAIL_RE) ?? []) {
    const e = cleanEmail(m)
    if (e) emails.add(e)
  }

  for (const e of [...emails]) {
    if ([...emails].some((o) => o !== e && e.includes(o))) emails.delete(e)
  }

  // Copyright year (latest one mentioned, e.g. "© 2019–2023" → 2023).
  let copyrightYear: number | null = null
  const thisYear = new Date().getFullYear()
  const yearRe = /(?:©|&copy;|copyright)\s*(?:[a-z.,\s]{0,40}?)?((?:19|20)\d{2})(?:\s*[-–—]\s*((?:19|20)\d{2}))?/gi
  let copyrightText: string | null = null
  for (const m of bodyText.matchAll(yearRe)) {
    const y = Number(m[2] ?? m[1])
    if (y <= thisYear + 1 && (copyrightYear == null || y > copyrightYear)) {
      copyrightYear = y
      copyrightText = bodyText.slice(m.index ?? 0, (m.index ?? 0) + 120).replace(/\s+/g, ' ').trim().slice(0, 200)
    }
  }

  const contactForm = $('form')
    .toArray()
    .some((f) => {
      const form = $(f)
      if (form.attr('role') === 'search' || /search/i.test(form.attr('action') ?? '')) return false
      const fields = form.find('input:not([type=hidden]):not([type=submit]):not([type=button]), textarea')
      return (
        fields.length >= 2 &&
        (form.find('textarea, input[type=email], input[type=tel]').length > 0 || /contact|enquir|appoint|book/i.test(form.attr('action') ?? form.attr('id') ?? form.attr('class') ?? ''))
      )
    })

  const allHtml = html
  return {
    viewport: $('meta[name="viewport"]').length > 0,
    title: $('title').first().text().trim() || null,
    metaDescription: ($('meta[name="description"]').attr('content') ?? '').trim() || null,
    h1: $('h1').first().text().replace(/\s+/g, ' ').trim() || null,
    tracking: detectTracking(allHtml),
    cms: detectCms(allHtml, $),
    contactForm,
    whatsappButton: /wa\.me\/|api\.whatsapp\.com\/send|web\.whatsapp\.com\/send|whatsapp:\/\/send/i.test(allHtml),
    clickToCall: telNumbers.length > 0,
    copyrightYear,
    copyrightText,
    emails: [...emails],
    hrefs,
    telNumbers,
    internalLinks,
    contactLinks,
    careersLink,
    branchesLink,
    textLength: bodyText.length
  }
}

function mergeFacts(a: PageFacts, b: PageFacts): PageFacts {
  const or = (x: TrackingFlags, y: TrackingFlags) =>
    Object.fromEntries(Object.keys(x).map((k) => [k, x[k as keyof TrackingFlags] || y[k as keyof TrackingFlags]])) as unknown as TrackingFlags
  const uniq = <T>(arr: T[]) => [...new Set(arr)]
  return {
    viewport: a.viewport || b.viewport,
    title: a.title ?? b.title,
    metaDescription: a.metaDescription ?? b.metaDescription,
    h1: a.h1 ?? b.h1,
    tracking: or(a.tracking, b.tracking),
    cms: a.cms !== 'Custom / unknown' ? a.cms : b.cms,
    contactForm: a.contactForm || b.contactForm,
    whatsappButton: a.whatsappButton || b.whatsappButton,
    clickToCall: a.clickToCall || b.clickToCall,
    copyrightYear: Math.max(a.copyrightYear ?? 0, b.copyrightYear ?? 0) || null,
    copyrightText: (b.copyrightYear ?? 0) > (a.copyrightYear ?? 0) ? b.copyrightText : a.copyrightText,
    emails: uniq([...a.emails, ...b.emails]),
    hrefs: uniq([...a.hrefs, ...b.hrefs]),
    telNumbers: uniq([...a.telNumbers, ...b.telNumbers]),
    internalLinks: uniq([...a.internalLinks, ...b.internalLinks]),
    contactLinks: uniq([...a.contactLinks, ...b.contactLinks]),
    careersLink: a.careersLink || b.careersLink,
    branchesLink: a.branchesLink || b.branchesLink,
    textLength: Math.max(a.textLength, b.textLength)
  }
}

// ---------------- Broken links ----------------

async function checkLinks(links: string[]): Promise<{ checked: number; broken: BrokenLink[] }> {
  const list = links.slice(0, MAX_BROKEN_CHECKS)
  const broken: BrokenLink[] = []
  let i = 0
  const worker = async () => {
    while (i < list.length) {
      const url = list[i++]
      let r = await fetchPage(url, 'HEAD')
      // Some servers don't support HEAD; ask again with GET.
      if (r.status === 405 || r.status === 501 || r.status === 403 || r.status == null) r = await fetchPage(url, 'GET')
      if (r.status == null || r.status >= 400) {
        // 401/403 usually mean "members only", not broken.
        if (r.status !== 401 && r.status !== 403 && r.status !== 429) broken.push({ url, status: r.status, error: r.error ?? undefined })
      }
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()])
  return { checked: list.length, broken }
}

// ---------------- Render pass ----------------

/** Only one audit uses the website browser at a time (shared lock, searches go first). */
function withWebWindow<T>(fn: (win: BrowserWindow) => Promise<T>): Promise<T> {
  return withPartition('persist:web', async () => fn(await getWindow('persist:web')), 'Website')
}

/** Load a page; never throws. Returns false only if the browser ended on an error page. */
async function loadWithTimeout(win: BrowserWindow, url: string): Promise<boolean> {
  let loadError: string | null = null
  await Promise.race([
    win.loadURL(url).catch((err) => {
      // Redirects and scripts that change the address show up as "aborted" (-3); that's fine.
      const msg = String(err?.message ?? err)
      if (!/ERR_ABORTED|\(-3\)/.test(msg)) loadError = msg
    }),
    sleep(PAGE_TIMEOUT).then(() => win.webContents.stop())
  ])
  const current = win.webContents.getURL()
  if (loadError) log.info(`Page load reported "${loadError}" for ${url}; now at ${current}`)
  return !!current && !current.startsWith('chrome-error:') && current !== 'about:blank'
}

/** Give up on a step that takes too long instead of waiting forever. */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout
  return Promise.race([
    p.finally(() => clearTimeout(timer)),
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} took too long`)), ms)
    })
  ])
}

/** Hidden windows don't draw on their own; capturePage with stayHidden draws one frame for us. */
async function screenshot(win: BrowserWindow, file: string): Promise<boolean> {
  try {
    const img = await withTimeout(win.webContents.capturePage(undefined, { stayHidden: true }), 15_000, 'Screenshot')
    if (img.isEmpty()) return false
    fs.writeFileSync(file, img.toJPEG(70))
    return true
  } catch (err) {
    log.warn('Screenshot failed', err)
    return false
  }
}

interface RenderResult {
  html: string | null
  url: string | null
  desktopShot: string | null
  mobileShot: string | null
  mobileOverflow: boolean | null
  mobileTop: string | null
  error: string | null
}

/** Proof picture: the top of the phone screenshot (what a visitor sees first). */
function cropTop(from: string, to: string): string | null {
  try {
    const img = nativeImage.createFromPath(mediaPath(from))
    if (img.isEmpty()) return null
    const { width, height } = img.getSize()
    const crop = img.crop({ x: 0, y: 0, width, height: Math.min(height, Math.round(width * 1.3)) })
    fs.mkdirSync(path.dirname(mediaPath(to)), { recursive: true })
    fs.writeFileSync(mediaPath(to), crop.toJPEG(75))
    return to
  } catch (err) {
    log.warn('Could not crop the proof picture', err)
    return null
  }
}

async function renderPass(url: string, businessId: number): Promise<RenderResult> {
  return withWebWindow(async (win) => {
    const out: RenderResult = { html: null, url: null, desktopShot: null, mobileShot: null, mobileOverflow: null, mobileTop: null, error: null }
    const dbg = win.webContents.debugger
    if (!dbg.isAttached()) dbg.attach('1.3')
    const cdp = (method: string, params?: object) => withTimeout(dbg.sendCommand(method, params), 5000, method)
    const dir = `business/${businessId}`
    try {
      // Desktop (1366×768)
      win.setContentSize(1366, 768)
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false })
      await cdp('Emulation.setUserAgentOverride', { userAgent: getSettings().scraping.userAgent.trim() || defaultUserAgent() })
      if (!(await loadWithTimeout(win, url))) throw new Error('The page did not load in the browser')
      await sleep(2500) // let animations, fonts and lazy content settle
      out.url = win.webContents.getURL()
      out.html = await withTimeout(win.webContents.executeJavaScript('document.documentElement.outerHTML', true), 10_000, 'Reading page').catch(() => null)
      const desktop = `${dir}/desktop.jpg`
      if (await screenshot(win, mediaPath(desktop))) out.desktopShot = desktop

      // Mobile (390×844, phone user-agent)
      win.setContentSize(390, 844)
      await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
      await cdp('Emulation.setUserAgentOverride', { userAgent: MOBILE_UA })
      if (!(await loadWithTimeout(win, out.url && /^https?:/.test(out.url) ? out.url : url))) throw new Error('The mobile page did not load')
      await sleep(2500)
      out.mobileOverflow = await withTimeout(
        win.webContents.executeJavaScript('document.documentElement.scrollWidth > window.innerWidth + 8', true),
        5000,
        'Measuring width'
      ).catch(() => null)
      const mobile = `${dir}/mobile.jpg`
      if (await screenshot(win, mediaPath(mobile))) {
        out.mobileShot = mobile
        out.mobileTop = cropTop(mobile, `evidence/${businessId}/mobile-top.jpg`)
      }
    } catch (err: any) {
      out.error = String(err?.message ?? err)
      log.warn(`Render pass failed for ${url}: ${out.error}`)
    } finally {
      await cdp('Emulation.clearDeviceMetricsOverride').catch(() => undefined)
      await cdp('Emulation.setUserAgentOverride', { userAgent: getSettings().scraping.userAgent.trim() || defaultUserAgent() }).catch(() => undefined)
      await withTimeout(win.loadURL('about:blank'), 5000, 'Reset').catch(() => undefined)
      win.setContentSize(1280, 900)
    }
    return out
  })
}

// ---------------- PageSpeed (optional) ----------------

async function pageSpeed(url: string): Promise<number | null> {
  if (!getSettings().ai.usePageSpeed) return null
  const key = await getSecret('pageSpeedApiKey')
  const params = new URLSearchParams({ url, strategy: 'mobile', category: 'performance' })
  if (key) params.set('key', key)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 90_000)
  try {
    const res = await webSession().fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`, { signal: controller.signal })
    if (!res.ok) return null
    const data = (await res.json()) as any
    const score = data?.lighthouseResult?.categories?.performance?.score
    return typeof score === 'number' ? Math.round(score * 100) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ---------------- Main ----------------

export function noWebsiteAudit(): WebsiteAudit {
  return emptyAudit(null, false)
}

function emptyAudit(inputUrl: string | null, hasWebsite: boolean): WebsiteAudit {
  return {
    hasWebsite,
    inputUrl,
    finalUrl: null,
    reachable: false,
    statusCode: null,
    redirected: false,
    https: false,
    httpsValid: null,
    responseMs: null,
    error: null,
    blocked: false,
    viewport: false,
    title: null,
    metaDescription: null,
    h1: null,
    tracking: detectTracking(''),
    runningAds: false,
    cms: 'Custom / unknown',
    contactForm: false,
    whatsappButton: false,
    clickToCall: false,
    copyrightYear: null,
    emails: [],
    socials: [],
    phonesFound: [],
    linksChecked: 0,
    brokenLinks: [],
    pagesFetched: [],
    renderUsed: false,
    pageSpeedScore: null,
    desktopShot: null,
    mobileShot: null,
    auditedAt: new Date().toISOString()
  }
}

/** One website never takes more than ~3 minutes. */
export async function auditWebsite(rawUrl: string, businessId: number, logLine: (m: string) => void = () => {}): Promise<WebsiteAudit> {
  try {
    return await withTimeout(auditWebsiteInner(rawUrl, businessId, logLine), 180_000, 'Checking this website')
  } catch (err: any) {
    const audit = emptyAudit(normaliseInputUrl(rawUrl), true)
    audit.error = String(err?.message ?? err)
    logLine(`Website check stopped: ${audit.error}`)
    return audit
  }
}

async function auditWebsiteInner(rawUrl: string, businessId: number, logLine: (m: string) => void): Promise<WebsiteAudit> {
  bumpUsage('website')
  const inputUrl = normaliseInputUrl(rawUrl)
  const audit = emptyAudit(inputUrl, true)

  // Fast pass: homepage. Like modern browsers, try the secure https:// address first
  // (even when Maps lists http://), then fall back to plain http://.
  const httpsUrl = inputUrl.replace(/^http:/i, 'https:')
  const httpUrl = inputUrl.replace(/^https:/i, 'http:')
  let home = await fetchPage(httpsUrl)
  if (home.status == null || home.status >= 500) {
    const httpTry = await fetchPage(httpUrl)
    if (httpTry.status != null && (home.status == null || httpTry.status < 400)) {
      if (/CERT|SSL/i.test(home.error ?? '')) audit.httpsValid = false
      home = httpTry
    }
  }
  audit.statusCode = home.status
  audit.finalUrl = home.url
  audit.redirected = home.redirected || home.url.replace(/\/$/, '') !== inputUrl.replace(/\/$/, '')
  audit.responseMs = home.status != null ? home.ms : null
  audit.reachable = home.status != null && home.status < 400
  audit.error = home.error ?? (home.status != null && home.status >= 400 ? `The website answered with error ${home.status}` : null)
  audit.https = home.url.startsWith('https://')
  if (audit.https && home.status != null) audit.httpsValid = true
  audit.blocked = looksBlocked(home)
  if (home.status != null) audit.pagesFetched.push(home.url)

  let facts = home.html ? readPage(home.html, home.url) : null

  // Render pass: screenshots, and the page as it looks after JavaScript ran.
  // Skip the browser only when the address doesn't exist or nothing answers at all.
  const unreachable = home.status == null && /NAME_NOT_RESOLVED|ADDRESS_UNREACHABLE|CONNECTION_REFUSED/i.test(home.error ?? '')
  if (!unreachable) {
    const render = await renderPass(home.status != null ? home.url : inputUrl, businessId)
    audit.desktopShot = render.desktopShot
    audit.mobileShot = render.mobileShot
    audit.mobileOverflow = render.mobileOverflow
    audit.renderFailed = !!render.error && !render.mobileShot
    audit.evidence = { mobileTop: render.mobileTop }
    if (render.html && render.url && /^https?:/.test(render.url)) {
      const rendered = readPage(render.html, render.url)
      const littleContent = !facts || facts.textLength < 300 || audit.blocked || !audit.reachable
      if (littleContent || rendered.textLength > facts!.textLength * 1.2) audit.renderUsed = true
      facts = facts ? mergeFacts(facts, rendered) : rendered
      // Trust the browser over plain HTTP only when HTTP got no answer at all or hit a bot check —
      // never for real error pages (404, 500…), which also contain text.
      const httpGaveUp = home.status == null || audit.blocked || [403, 429, 503].includes(home.status)
      if (!audit.reachable && httpGaveUp && rendered.textLength > 200 && !render.url.startsWith('chrome-error:')) {
        // The browser got through where plain HTTP didn't (bot check, JS-only site…).
        audit.reachable = true
        audit.blocked = /just a moment|checking your browser|cf-chl/i.test(render.html) && rendered.textLength < 500
        audit.finalUrl = render.url
        audit.https = render.url.startsWith('https://')
        audit.error = null
      }
    }
  }

  if (facts) {
    // Extra pages for emails (and more social links) when the homepage had no email.
    if (!facts.emails.length && audit.reachable) {
      const origin = new URL(audit.finalUrl ?? inputUrl).origin
      const candidates = [...facts.contactLinks, `${origin}/contact`, `${origin}/contact-us`, `${origin}/about`]
      const tried = new Set<string>(audit.pagesFetched)
      for (const link of candidates) {
        if (tried.size >= 6 || facts.emails.length) break
        if (tried.has(link)) continue
        tried.add(link)
        const page = await fetchPage(link)
        if (page.ok && page.html) {
          audit.pagesFetched.push(page.url)
          facts = mergeFacts(facts, readPage(page.html, page.url))
        }
      }
    }

    audit.viewport = facts.viewport
    audit.title = facts.title
    audit.metaDescription = facts.metaDescription
    audit.h1 = facts.h1
    audit.tracking = facts.tracking
    audit.runningAds = facts.tracking.metaPixel || facts.tracking.googleAds
    audit.cms = facts.cms
    audit.contactForm = facts.contactForm
    audit.whatsappButton = facts.whatsappButton
    audit.clickToCall = facts.clickToCall
    audit.copyrightYear = facts.copyrightYear
    audit.copyrightText = facts.copyrightText
    audit.emails = facts.emails.slice(0, 10)
    audit.socials = extractSocials(facts.hrefs)
    audit.phonesFound = facts.telNumbers.slice(0, 5)
    audit.size = { internalPages: facts.internalLinks.length, careersPage: facts.careersLink, branchesPage: facts.branchesLink }

    if (audit.reachable) {
      const internal = facts.internalLinks.filter((l) => !audit.pagesFetched.includes(l))
      const res = await checkLinks(internal)
      audit.linksChecked = res.checked
      audit.brokenLinks = res.broken
    }
  }

  if (audit.reachable) audit.pageSpeedScore = await pageSpeed(audit.finalUrl ?? inputUrl)
  audit.auditedAt = new Date().toISOString()
  logLine(
    audit.reachable
      ? `Website checked: ${audit.finalUrl} (${audit.responseMs ?? '?'} ms${audit.emails.length ? `, ${audit.emails.length} email` : ''}${audit.socials.length ? `, ${audit.socials.length} social` : ''})`
      : `Website not reachable: ${inputUrl} — ${audit.error ?? 'no answer'}`
  )
  return audit
}
