// Money and countries. NextLead is sold worldwide; India (IN, INR) is the main market and the default.
// Every amount on screen goes through formatMoney with a currency code — never a hard-coded symbol.

export const DEFAULT_COUNTRY = 'IN'
export const DEFAULT_CURRENCY = 'INR'

/** ISO country → currency. Anything not listed falls back to INR. */
const CURRENCY: Record<string, string> = {
  IN: 'INR', AE: 'AED', SA: 'SAR', QA: 'QAR', OM: 'OMR', KW: 'KWD', BH: 'BHD', US: 'USD', GB: 'GBP', IE: 'EUR',
  DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR',
  CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', MY: 'MYR', LK: 'LKR', NP: 'NPR', BD: 'BDT', PK: 'PKR', ZA: 'ZAR',
  NG: 'NGN', KE: 'KES', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', JP: 'JPY', PH: 'PHP', ID: 'IDR', TH: 'THB'
}

/** A locale that writes a currency the way people there expect (₹1,00,000 in India). */
const LOCALE: Record<string, string> = {
  INR: 'en-IN', AED: 'en-AE', SAR: 'en-SA', USD: 'en-US', GBP: 'en-GB', EUR: 'en-IE', AUD: 'en-AU', CAD: 'en-CA',
  SGD: 'en-SG', NZD: 'en-NZ', LKR: 'en-LK', PKR: 'en-PK', BDT: 'en-BD', NPR: 'en-NP', ZAR: 'en-ZA'
}

export function currencyForCountry(country: string | null | undefined): string {
  return CURRENCY[(country ?? '').toUpperCase()] ?? DEFAULT_CURRENCY
}

/** "₹40,000", "AED 1,200", "$1,200", "£900" — whole units. */
export function formatMoney(amount: number, currency: string = DEFAULT_CURRENCY, locale?: string): string {
  const code = (currency || DEFAULT_CURRENCY).toUpperCase()
  const n = Math.round(Number(amount) || 0)
  try {
    return new Intl.NumberFormat(locale ?? LOCALE[code] ?? 'en', { style: 'currency', currency: code, maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(n)
  } catch {
    return `${code} ${n.toLocaleString('en')}`
  }
}

/** Small amounts with paise/cents, e.g. AI costs: "₹0.42". */
export function formatMoneyPrecise(amount: number, currency: string = DEFAULT_CURRENCY): string {
  const code = (currency || DEFAULT_CURRENCY).toUpperCase()
  const n = Number(amount) || 0
  const digits = Math.abs(n) < 10 ? 2 : 0
  try {
    return new Intl.NumberFormat(LOCALE[code] ?? 'en', { style: 'currency', currency: code, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n)
  } catch {
    return `${code} ${n.toFixed(digits)}`
  }
}

/** The symbol (or code) a currency is written with, e.g. ₹, AED, $. */
export function currencySymbol(currency: string = DEFAULT_CURRENCY): string {
  const parts = new Intl.NumberFormat(LOCALE[currency] ?? 'en', { style: 'currency', currency, maximumFractionDigits: 0 }).formatToParts(0)
  return parts.find((p) => p.type === 'currency')?.value ?? currency
}

/** Short form for charts and cards: ₹1.5L / ₹12k in India, $12k / $1.2M elsewhere. */
export function formatMoneyShort(amount: number, currency: string = DEFAULT_CURRENCY): string {
  const n = Math.round(Number(amount) || 0)
  const sym = currencySymbol(currency)
  const join = (v: string) => (/^[A-Z]{3}$/.test(sym) ? `${sym} ${v}` : `${sym}${v}`)
  const one = (x: number) => `${+x.toFixed(1)}`
  if (currency === 'INR') {
    if (n >= 10_000_000) return join(`${one(n / 10_000_000)}Cr`)
    if (n >= 100_000) return join(`${one(n / 100_000)}L`)
  } else if (n >= 1_000_000) return join(`${one(n / 1_000_000)}M`)
  if (n >= 1000) return join(`${one(n / 1000)}k`)
  return formatMoney(n, currency)
}

/** Old name, kept so earlier code reads the same: rupees. */
export const formatINR = (n: number) => formatMoney(n, 'INR')

/** "₹15,000", "15000/month", "AED 8,000 per month", "8k pm", "1.5 lakh" → { price, monthly }. */
export function parsePrice(text: string): { price: number; monthly: boolean } {
  const t = String(text ?? '').toLowerCase().replace(/,/g, '')
  const monthly = /(\/\s*m(onth|o)?\b|per\s*month|\bpm\b|monthly|a month|\/mth)/.test(t)
  const m = t.match(/(\d+(?:\.\d+)?)\s*(k|lakh|lac|l|cr|crore|m)?\b/)
  if (!m) return { price: 0, monthly }
  let n = parseFloat(m[1])
  if (m[2] === 'k') n *= 1000
  else if (m[2] === 'm') n *= 1_000_000
  else if (m[2] && /^cr/.test(m[2])) n *= 10_000_000
  else if (m[2] && /^l/.test(m[2])) n *= 100_000
  return { price: Math.round(n), monthly }
}

/** Country from a website ending: .in → IN, .co.uk → GB, .ae → AE (generic endings → null). */
export function countryFromDomain(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, '')
  const map: [RegExp, string][] = [
    [/\.(co\.in|in|org\.in|net\.in|firm\.in)$/, 'IN'], [/\.(co\.uk|uk|org\.uk)$/, 'GB'], [/\.ae$/, 'AE'], [/\.(com\.au|au)$/, 'AU'],
    [/\.(co\.nz|nz)$/, 'NZ'], [/\.ca$/, 'CA'], [/\.(sa|com\.sa)$/, 'SA'], [/\.qa$/, 'QA'], [/\.(sg|com\.sg)$/, 'SG'], [/\.lk$/, 'LK'],
    [/\.de$/, 'DE'], [/\.fr$/, 'FR'], [/\.es$/, 'ES'], [/\.it$/, 'IT'], [/\.nl$/, 'NL'], [/\.ie$/, 'IE'], [/\.us$/, 'US']
  ]
  for (const [re, c] of map) if (re.test(h)) return c
  return null
}
