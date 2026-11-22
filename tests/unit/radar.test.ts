import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { earliestAdStart, isParked, keywordInDomain, looksLikeId, parseAdLibraryText, parseCrtsh, parseTransparencyText, recentlyOpened } from '../../shared/radar'

describe('recently opened (7a)', () => {
  const now = new Date('2026-11-22T00:00:00Z').getTime()
  it('flags a new label, a recent first review, or few reviews in a new area', () => {
    expect(recentlyOpened({ oldestReviewAt: null, reviewCount: 200, seenBefore: true, mapsLabel: true }, now).yes).toBe(true)
    expect(recentlyOpened({ oldestReviewAt: '2026-08-01', reviewCount: 30, seenBefore: true, mapsLabel: false }, now).yes).toBe(true)
    expect(recentlyOpened({ oldestReviewAt: null, reviewCount: 4, seenBefore: false, mapsLabel: false }, now).yes).toBe(true)
    expect(recentlyOpened({ oldestReviewAt: null, reviewCount: 4, seenBefore: true, mapsLabel: false }, now).yes).toBe(false)
    expect(recentlyOpened({ oldestReviewAt: '2024-01-01', reviewCount: 300, seenBefore: true, mapsLabel: false }, now).yes).toBe(false)
  })
})

describe('crt.sh parsing (7b, R7 noise filters)', () => {
  const rows = JSON.parse(fs.readFileSync(path.join(__dirname, '../fixtures/crtsh/kochi.json'), 'utf8'))
  it('keeps only new, allowed, whole-token, non-hosting, non-ID domains', () => {
    const r = parseCrtsh(rows, ['kochi', 'kakkanad', 'dent'], ['.in', '.co.in', '.com'], 15500000100)
    expect(r.domains.map((d) => d.domain).sort()).toEqual(['kochidental.in', 'smilekakkanad.com'])
    expect(r.maxId).toBe(15500000108)
  })
  it('whole tokens: "kochi" in kochidental.in, "dent" not in student.com', () => {
    expect(keywordInDomain('kochi', 'kochidental.in')).toBe(true)
    expect(keywordInDomain('dent', 'student.com')).toBe(false)
    expect(keywordInDomain('kochi', 'dental-kochi.com')).toBe(true)
  })
  it('ID-like names', () => {
    expect(looksLikeId('kochi8834729')).toBe(true)
    expect(looksLikeId('xkqzvbtr')).toBe(true)
    expect(looksLikeId('kochidental')).toBe(false)
  })
  it('caps the rows looked at', () => {
    expect(parseCrtsh(rows, ['kochi'], ['.in'], 0, 1).domains.length).toBeLessThanOrEqual(1)
  })
})

describe('parked pages', () => {
  it('detects parking, for-sale and coming-soon pages', () => {
    expect(isParked('<script src="https://sedoparking.com/x.js"></script>', 'Welcome to our new site, lots of text here about the clinic and services offered daily in Kochi and around Kerala for patients')).toBe(true)
    expect(isParked('', 'This domain is for sale! Contact us.')).toBe(true)
    expect(isParked('', 'Coming soon')).toBe(true)
    expect(isParked('', 'Pearl Dental Care — root canal, braces, implants and cleaning in Kakkanad, Kochi. Open Monday to Saturday 9 am to 8 pm. Call 0484 242 1210 to book.')).toBe(false)
  })
})

describe('ad pages (7c) — texts as seen live on 22 Nov 2026', () => {
  it('Meta Ad Library', () => {
    expect(parseAdLibraryText('Cookies | ~990 results | These results include ads')).toBe(990)
    expect(parseAdLibraryText('~1.2K results')).toBe(1200)
    expect(parseAdLibraryText('Active ads | No ads match your search criteria | Remove')).toBe(0)
    expect(parseAdLibraryText('Log in')).toBeNull()
    expect(earliestAdStart('Started running on Aug 10, 2026 | x | Started running on Jul 2, 2026')).toBe('2026-07-02')
  })
  it('Google Ads Transparency', () => {
    expect(parseTransparencyText('Ads In India | ~2K ads | filter')).toBe(2000)
    expect(parseTransparencyText('advertiser accounts\n0 ads')).toBe(0)
    expect(parseTransparencyText('Sign in')).toBeNull()
  })
})
