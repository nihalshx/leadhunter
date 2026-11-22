// Exclusion list ("never pitch"): current clients, chains, franchises and do-not-call numbers.
// Pure functions only, so they can be tested.

export const EXCLUSION_KINDS = ['business', 'place_id', 'phone', 'domain', 'keyword', 'client'] as const
export type ExclusionKind = (typeof EXCLUSION_KINDS)[number]

export const EXCLUSION_LABELS: Record<ExclusionKind, string> = {
  business: 'This lead',
  place_id: 'Google Maps place',
  phone: 'Phone number',
  domain: 'Website',
  keyword: 'Word in the name',
  client: 'Client'
}

export interface ExclusionRule {
  id: number
  kind: ExclusionKind
  value: string
  reason: string | null
  createdAt: string
}

export interface ExclusionTarget {
  id: number
  name: string
  placeId: string | null
  websiteUrl: string | null
  /** E.164 numbers. */
  phones: string[]
}

/** example.com from "https://www.Example.com/contact" (null when it isn't a web address). */
export function hostOf(urlOrHost: string | null | undefined): string | null {
  if (!urlOrHost) return null
  const raw = urlOrHost.trim().toLowerCase()
  if (!raw) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `http://${raw}`)
    const h = u.hostname.replace(/^www\./, '').replace(/\.$/, '')
    return h.includes('.') ? h : null
  } catch {
    return null
  }
}

/** Normalise a value as it will be stored. Phones must already be E.164 (the caller normalises). */
export function normaliseValue(kind: ExclusionKind, value: string): string | null {
  const v = value.trim()
  if (!v) return null
  if (kind === 'domain') return hostOf(v)
  if (kind === 'keyword') return v.toLowerCase().normalize('NFC').replace(/\s+/g, ' ')
  if (kind === 'phone') return /^\+\d{6,15}$/.test(v) ? v : null
  return v
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whole-word, case-insensitive, Unicode-aware: "Apollo" matches "Apollo Dental", not "Apollonia". */
export function keywordMatches(keyword: string, name: string): boolean {
  if (!keyword || !name) return false
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(keyword.normalize('NFC'))}(?![\\p{L}\\p{N}])`, 'iu')
  return re.test(name.normalize('NFC'))
}

/** Same site, or a subdomain of it. */
export function domainMatches(ruleHost: string, siteUrl: string | null): boolean {
  const h = hostOf(siteUrl)
  return !!h && (h === ruleHost || h.endsWith(`.${ruleHost}`))
}

/** Why this business must never be pitched, or null. */
export function matchExclusion(b: ExclusionTarget, rules: Pick<ExclusionRule, 'kind' | 'value' | 'reason'>[]): string | null {
  for (const r of rules) {
    const why = (fallback: string) => r.reason?.trim() || fallback
    switch (r.kind) {
      case 'business':
      case 'client':
        if (r.value === String(b.id)) return why(r.kind === 'client' ? 'Client' : 'Excluded')
        break
      case 'place_id':
        if (b.placeId && r.value === b.placeId) return why('Excluded place')
        break
      case 'phone':
        if (b.phones.includes(r.value)) return why(`Do-not-call number ${r.value}`)
        break
      case 'domain':
        if (domainMatches(r.value, b.websiteUrl)) return why(`Website ${r.value} excluded`)
        break
      case 'keyword':
        if (keywordMatches(r.value, b.name)) return why(`Name contains “${r.value}”`)
        break
    }
  }
  return null
}

/**
 * Read a do-not-call / domain list (CSV or one value per line). Each cell that looks like a phone
 * number or a web address becomes a rule; everything else is ignored.
 */
export function parseExclusionCsv(text: string): { phones: string[]; domains: string[] } {
  const phones = new Set<string>()
  const domains = new Set<string>()
  for (const line of text.split(/\r?\n/)) {
    for (const cellRaw of line.split(/[,;\t]/)) {
      const cell = cellRaw.trim().replace(/^"|"$/g, '').trim()
      if (!cell) continue
      const digits = cell.replace(/[\s().-]/g, '')
      if (/^\+?\d{7,15}$/.test(digits)) phones.add(digits)
      else if (/^(https?:\/\/)?(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(cell) && !cell.includes('@')) {
        const h = hostOf(cell)
        if (h) domains.add(h)
      }
    }
  }
  return { phones: [...phones], domains: [...domains] }
}
