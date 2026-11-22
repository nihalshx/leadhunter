import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderScanHtml, scanLangFrom, SCAN_CSP, type ScanData } from '../../electron/reports/scanHtml'

const font = (f: string) => `data:font/woff2;base64,${fs.readFileSync(path.join(__dirname, '../../node_modules/@fontsource', f)).toString('base64')}`

const data = (over: Partial<ScanData> = {}): ScanData => ({
  lang: 'en',
  date: '2026-11-22T10:00:00Z',
  agency: { name: 'Codifykit', owner: 'Rahul', phone: '+91 98470 00000', email: 'hello@codifykit.example', website: 'codifykit.example', logo: null },
  business: { name: 'Pearl Dental Care', category: 'Dentist', area: 'Kakkanad' },
  score: 72,
  problems: [
    { text: 'Website is not mobile-friendly', confidence: 'high', image: 'data:image/jpeg;base64,AAAA', proof: 'No mobile viewport tag' },
    { text: 'No active ads found (Meta Ad Library / Google Ads Transparency)', confidence: 'medium', proof: 'Meta Ad Library: 0 active ads' }
  ],
  estimate: { comparison: 'Rivals nearby get about 3× more new reviews a month (14 vs 4)', atLeast: '₹40,000' },
  competitors: [
    { name: 'Pearl Dental Care', rating: 3.9, reviews: 42, website: true, ads: false, instagram: false, isLead: true },
    { name: 'Bright Smile Dental Studio', rating: 4.7, reviews: 310, website: true, ads: true, instagram: true }
  ],
  fixFirst: ['A fast, mobile-friendly website with a clear “Book / Call / WhatsApp” button'],
  qrSvg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
  qrLabel: 'Scan to WhatsApp us',
  fonts: [],
  ...over
})

describe('renderScanHtml', () => {
  it('matches the recorded page', () => {
    expect(renderScanHtml(data())).toMatchSnapshot()
  })
  it('escapes every scraped value and keeps a strict CSP', () => {
    const html = renderScanHtml(
      data({
        business: { name: '<script>alert(1)</script>', category: '"><img src=x onerror=alert(1)>', area: null },
        problems: [{ text: '<b>x</b>', confidence: 'high', image: 'https://evil.example/x.png', proof: '<i>y</i>' }],
        qrSvg: '<svg onload="alert(1)"></svg>'
      })
    )
    expect(html).not.toMatch(/<script>alert/)
    expect(html).not.toMatch(/<img src=x/)
    expect(html).not.toMatch(/evil\.example/)
    expect(html).not.toMatch(/onload=/)
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain(SCAN_CSP)
  })
  it('Arabic is right-to-left; languages from the pitch setting', () => {
    expect(renderScanHtml(data({ lang: 'ar' }))).toContain('dir="rtl"')
    expect(scanLangFrom('Malayalam')).toBe('ml')
    expect(scanLangFrom('Hindi')).toBe('hi')
    expect(scanLangFrom('English')).toBe('en')
  })
  it('shows only the low end of the estimate, and nothing when money is not allowed', () => {
    expect(renderScanHtml(data())).toContain('at least ₹40,000')
    const noMoney = renderScanHtml(data({ estimate: { comparison: 'Rivals nearby get more new reviews a month (3 vs 1)', atLeast: null } }))
    expect(noMoney).not.toMatch(/₹/)
    expect(noMoney).toContain('Rivals nearby get more')
  })
})

let chromium: { launch: () => Promise<any> } | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  chromium = require('playwright').chromium
} catch {
  chromium = null
}

describe.skipIf(!chromium)('scan report on a phone-width page', () => {
  it('Malayalam text uses the bundled font and nothing overflows the 540 px phone layout', async () => {
    const browser = await chromium!.launch()
    try {
      const page = await browser.newPage({ viewport: { width: 540, height: 1400 }, deviceScaleFactor: 2 })
      const html = renderScanHtml(
        data({
          lang: 'ml',
          business: { name: 'പേൾ ഡെന്റൽ കെയർ — a very long business name that keeps going and going to test wrapping', category: 'Dentist', area: 'Kakkanad' },
          fonts: [
            { family: 'Noto Sans Malayalam', weight: 400, url: font('noto-sans-malayalam/files/noto-sans-malayalam-malayalam-400-normal.woff2') },
            { family: 'Noto Sans Malayalam', weight: 700, url: font('noto-sans-malayalam/files/noto-sans-malayalam-malayalam-700-normal.woff2') }
          ]
        })
      )
      await page.setContent(html)
      await page.evaluate('document.fonts.ready')
      const r = await page.evaluate(`({ w: document.documentElement.scrollWidth, ml: document.fonts.check('16px "Noto Sans Malayalam"', 'മ') })`)
      expect(r.w).toBeLessThanOrEqual(540)
      expect(r.ml).toBe(true)
    } finally {
      await browser.close()
    }
  }, 30_000)
})
