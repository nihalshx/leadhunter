import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { countryFromDomain, currencyForCountry, formatMoney, formatMoneyShort, parsePrice } from '../../shared/money'

describe('money', () => {
  it('formats each country the local way', () => {
    expect(formatMoney(150000, 'INR')).toBe('₹1,50,000')
    expect(formatMoney(150000, 'AED')).toMatch(/AED\s?150,000/)
    expect(formatMoney(150000, 'USD')).toBe('$150,000')
    expect(formatMoney(150000, 'GBP')).toBe('£150,000')
  })
  it('short amounts', () => {
    expect(formatMoneyShort(250000, 'INR')).toBe('₹2.5L')
    expect(formatMoneyShort(25000000, 'INR')).toBe('₹2.5Cr')
    expect(formatMoneyShort(2500, 'USD')).toBe('$2.5k')
  })
  it('currencies and domains', () => {
    expect(currencyForCountry('IN')).toBe('INR')
    expect(currencyForCountry('AE')).toBe('AED')
    expect(currencyForCountry('GB')).toBe('GBP')
    expect(currencyForCountry('US')).toBe('USD')
    expect(countryFromDomain('https://clinic.co.uk')).toBe('GB')
    expect(countryFromDomain('https://clinic.ae')).toBe('AE')
  })
  it('reads typed prices', () => {
    expect(parsePrice('₹40k').price).toBe(40000)
    expect(parsePrice('1.5 lakh').price).toBe(150000)
    expect(parsePrice('2 cr').price).toBe(20000000)
  })
})

// R5: no hard-coded rupees or India outside the money helpers and settings defaults.
function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? files(p) : /\.(ts|tsx)$/.test(e.name) ? [p] : []
  })
}
const root = path.resolve(__dirname, '../..')
const code = ['electron', 'src', 'shared'].flatMap((d) => files(path.join(root, d)))
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

describe('R5: no hard-coded country or currency', () => {
  it('no ₹ or formatINR outside shared/money.ts', () => {
    const bad = code.filter((f) => !f.endsWith(path.join('shared', 'money.ts')) && /₹|formatINR\(/.test(stripComments(fs.readFileSync(f, 'utf8'))))
    expect(bad.map((f) => path.relative(root, f))).toEqual([])
  })
  it("no 'IN' outside settings defaults, money and migrations", () => {
    const allowed = ['shared/settings.ts', 'shared/money.ts', 'shared/estimate.ts', 'shared/radar.ts', 'electron/db/migrations.ts'].map((p) => path.join(root, p))
    const bad = code.filter((f) => !allowed.includes(f) && /['"]IN['"]/.test(stripComments(fs.readFileSync(f, 'utf8'))))
    expect(bad.map((f) => path.relative(root, f))).toEqual([])
  })
})
