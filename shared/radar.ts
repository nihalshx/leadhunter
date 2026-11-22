// New-business radar (Feature 7) — pure functions, tested with fixtures.

// ---------- 7a. Recently opened on Maps ----------

export interface OpenedFacts {
  /** Oldest review date we know of (YYYY-MM-DD), only trusted when all reviews were read. */
  oldestReviewAt: string | null
  reviewCount: number | null
  /** Found before in an earlier search of the same area. */
  seenBefore: boolean
  /** Maps shows "Opened recently" / "New" / "Opening soon". */
  mapsLabel: boolean
}

export const OPENED_DAYS = 180
export const FEW_REVIEWS = 10

export function recentlyOpened(f: OpenedFacts, now = Date.now()): { yes: boolean; why: string | null } {
  if (f.mapsLabel) return { yes: true, why: 'Google Maps marks it as new' }
  if (f.oldestReviewAt && now - new Date(f.oldestReviewAt).getTime() <= OPENED_DAYS * 86400_000) return { yes: true, why: 'Its first Google review is less than 6 months old' }
  if (f.reviewCount != null && f.reviewCount <= FEW_REVIEWS && !f.seenBefore) return { yes: true, why: `Only ${f.reviewCount} reviews and new in this area` }
  return { yes: false, why: null }
}

// ---------- 7b. New websites from certificate logs (crt.sh) ----------

export interface CrtRow {
  id: number
  name_value: string
  entry_timestamp?: string
}

/** Hosting / service subdomains that are never a local business's own site. */
export const HOSTING_SUFFIXES = [
  'blogspot.com', 'wordpress.com', 'wixsite.com', 'weebly.com', 'squarespace.com', 'godaddysites.com', 'myshopify.com', 'shopify.com',
  'vercel.app', 'netlify.app', 'herokuapp.com', 'github.io', 'gitlab.io', 'pages.dev', 'web.app', 'firebaseapp.com', 'azurewebsites.net',
  'cloudfront.net', 'amazonaws.com', 'onrender.com', 'repl.co', 'glitch.me', 'ngrok.io', 'ngrok-free.app', '000webhostapp.com', 'business.site', 'carrd.co', 'notion.site'
]
const SERVICE_PREFIXES = ['www', 'mail', 'webmail', 'cpanel', 'whm', 'autodiscover', 'autoconfig', 'cpcalendars', 'cpcontacts', 'webdisk', 'ftp', 'smtp', 'imap', 'pop', 'ns1', 'ns2', 'api', 'dev', 'staging', 'test', 'admin']

/** Mostly digits, or a long run without vowels (random / generated names). */
export function looksLikeId(label: string): boolean {
  const s = label.replace(/-/g, '')
  if (!s) return true
  const digits = (s.match(/\d/g) ?? []).length
  if (digits / s.length > 0.4) return true
  return /[bcdfghjklmnpqrstvwxz]{6,}/i.test(s)
}

/** Whole-token match: "kochi" matches "kochidental.in" (token start) and "dental-kochi.com", "dent" does not match "student.com". */
export function keywordInDomain(keyword: string, domain: string): boolean {
  const k = keyword.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!k) return false
  const name = domain.split('.')[0]
  const tokens = name.split('-')
  // Start of a word always counts; end of a word only for longer keywords ("…kakkanad", not "stu-dent").
  return tokens.some((t) => t === k || t.startsWith(k) || (k.length >= 5 && t.endsWith(k)))
}

/** Registrable domain (drop service prefixes like www., mail.). */
function baseDomain(host: string, endings: string[]): string | null {
  const ending = [...endings].sort((a, b) => b.length - a.length).find((e) => host.endsWith(e))
  if (!ending) return null
  const rest = host.slice(0, -ending.length)
  const labels = rest.split('.').filter(Boolean)
  if (!labels.length) return null
  const name = labels[labels.length - 1]
  if (labels.length > 1 && !SERVICE_PREFIXES.includes(labels[0])) return null // other subdomains: not a new business site
  return name + ending
}

/**
 * crt.sh rows → new candidate domains: newer than lastId, allowed endings, whole-token keyword, no hosting
 * or service subdomains, no ID-like names. At most `cap` rows are looked at.
 */
export function parseCrtsh(rows: CrtRow[], keywords: string[], endings: string[], lastId = 0, cap = 500): { domains: { domain: string; keyword: string; certId: number }[]; maxId: number } {
  const ends = endings.map((e) => (e.startsWith('.') ? e : `.${e}`).toLowerCase())
  const seen = new Map<string, { domain: string; keyword: string; certId: number }>()
  let maxId = lastId
  const fresh = rows.filter((r) => typeof r.id === 'number' && r.id > lastId).sort((a, b) => a.id - b.id).slice(0, cap)
  for (const r of fresh) {
    maxId = Math.max(maxId, r.id)
    for (const raw of String(r.name_value ?? '').split(/\n/)) {
      const host = raw.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '')
      if (!host || host.includes('@') || host.includes(' ')) continue
      if (HOSTING_SUFFIXES.some((h) => host === h || host.endsWith(`.${h}`))) continue
      const d = baseDomain(host, ends)
      if (!d || seen.has(d)) continue
      const name = d.split('.')[0]
      if (looksLikeId(name)) continue
      const kw = keywords.find((k) => keywordInDomain(k, d))
      if (kw) seen.set(d, { domain: d, keyword: kw, certId: r.id })
    }
  }
  return { domains: [...seen.values()], maxId }
}

/** A parked / for-sale / coming-soon page (check again in 14 days). */
export function isParked(html: string, text: string): boolean {
  const t = text.toLowerCase()
  if (/(domain|this website) (is )?(for sale|may be for sale)|buy this domain|parked (free|domain)|coming soon|under construction|website is under maintenance|launching soon/.test(t)) return true
  if (/sedoparking|parkingcrew|bodis\.com|dan\.com|afternic|hugedomains|godaddy\.com\/domainsearch|domainmarket|parklogic|above\.com/i.test(html)) return true
  return t.replace(/\s+/g, ' ').trim().length < 120
}

// ---------- 7c. Ad Library / Ads Transparency page text ----------

/** "~990 results" → 990; "No ads match" → 0; "~1.2K results" → 1200. null = could not tell. */
export function parseAdLibraryText(text: string): number | null {
  if (/no ads match your search/i.test(text)) return 0
  const m = text.match(/[~≈]?\s?([\d,.]+)\s?([KM])?\s+results?\b/i)
  if (!m) return null
  return kNum(m[1], m[2])
}

/** "~2K ads" → 2000; "0 ads" → 0. */
export function parseTransparencyText(text: string): number | null {
  const m = text.match(/(?:^|\s)[~≈]?\s?([\d,.]+)\s?([KM])?\+?\s+ads?\b/i)
  if (!m) return null
  return kNum(m[1], m[2])
}

function kNum(n: string, unit?: string): number {
  const v = parseFloat(n.replace(/,/g, ''))
  return Math.round(v * (unit?.toUpperCase() === 'K' ? 1000 : unit?.toUpperCase() === 'M' ? 1_000_000 : 1))
}

/** "Started running on Aug 10, 2026" → earliest date as YYYY-MM-DD. */
export function earliestAdStart(text: string): string | null {
  const dates = [...text.matchAll(/Started running on ([A-Z][a-z]{2} \d{1,2}, \d{4})/g)].map((m) => new Date(m[1] + ' UTC')).filter((d) => !Number.isNaN(d.getTime()))
  if (!dates.length) return null
  return new Date(Math.min(...dates.map((d) => d.getTime()))).toISOString().slice(0, 10)
}

/** Default allowed endings per market. */
export const MARKET_ENDINGS: Record<string, string[]> = {
  IN: ['.in', '.co.in', '.com'],
  AE: ['.ae', '.com'],
  GB: ['.co.uk', '.uk', '.com'],
  US: ['.com', '.us'],
  AU: ['.com.au', '.au'],
  DE: ['.de', '.com']
}

/** R7: markets where few small businesses buy a website, so domain watch starts off with a note. */
export const FEW_DOMAINS_MARKETS = ['IN']
