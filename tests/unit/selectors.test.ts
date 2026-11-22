import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import builtin from '../../electron/scrapers/selectors.json'
import { applySelectorPack, MAPS, MAPS_URL, placeDomScript, REVIEWS, selectorsVersion } from '../../electron/scrapers/selectors'
import { checkPack, SELECTORS_PUBLIC_KEY, verifySignature, versionAtLeast } from '../../electron/scrapers/remoteSelectors'

const keys = crypto.generateKeyPairSync('ed25519')
const pub = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString()
const sign = (text: string) => crypto.sign(null, Buffer.from(text), keys.privateKey).toString('base64')

describe('built-in selectors (selectors.json)', () => {
  it('turns regexes back into RegExp objects', () => {
    expect(MAPS.batchUrl).toBeInstanceOf(RegExp)
    expect(MAPS.batchUrl.test('https://www.google.co.in/search?tb=1&tbm=map&q=x')).toBe(true)
    expect(MAPS_URL.placeId.exec('!19sChIJabc-123?')?.[1]).toBe('ChIJabc-123')
    expect(REVIEWS.tabText.flags).toBe('i')
  })
  it('the public key in the app is a valid Ed25519 key', () => {
    expect(crypto.createPublicKey(SELECTORS_PUBLIC_KEY).asymmetricKeyType).toBe('ed25519')
  })
})

describe('signed remote selector files (R10.1)', () => {
  const newer = JSON.stringify({ ...builtin, version: builtin.version + 1 })
  it('accepts a newer file signed with the right key', () => {
    const r = checkPack(newer, sign(newer), '1.3.0', builtin.version, pub)
    expect(r.ok).toBe(true)
  })
  it('refuses a changed file, a wrong key, an older version or a too-old app', () => {
    const tampered = newer.replace('div[role=\\"feed\\"]', 'div.evil')
    expect(checkPack(tampered, sign(newer), '1.3.0', builtin.version, pub)).toMatchObject({ ok: false, reason: 'signature does not match' })
    expect(checkPack(newer, sign(newer), '1.3.0', builtin.version)).toMatchObject({ ok: false }) // app's real key
    const same = JSON.stringify(builtin)
    expect(checkPack(same, sign(same), '1.3.0', builtin.version, pub)).toMatchObject({ ok: false })
    const future = JSON.stringify({ ...builtin, version: 9, minAppVersion: '9.0.0' })
    expect(checkPack(future, sign(future), '1.3.0', builtin.version, pub)).toMatchObject({ ok: false, reason: 'needs NextLead 9.0.0' })
    expect(verifySignature(newer, 'not-base64!', pub)).toBe(false)
  })
  it('applies a file in place (code that imported the objects sees the change)', () => {
    const before = MAPS.feed
    applySelectorPack({ ...builtin, version: 99, maps: { ...builtin.maps, feed: 'div.new-feed' } })
    expect(MAPS.feed).toBe('div.new-feed')
    expect(selectorsVersion).toBe(99)
    applySelectorPack({ ...builtin, maps: { ...builtin.maps, feed: before } })
    expect(MAPS.feed).toBe(before)
  })
  it('compares versions', () => {
    expect(versionAtLeast('1.10.0', '1.9.3')).toBe(true)
    expect(versionAtLeast('1.2.0', '1.2.0')).toBe(true)
    expect(versionAtLeast('1.2.0', '1.3.0')).toBe(false)
  })
})

// Layered reading needs a real browser; runs where Playwright's Chromium is installed.
let chromium: { launch: () => Promise<any> } | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  chromium = require('playwright').chromium
} catch {
  chromium = null
}

describe.skipIf(!chromium)('layered place reading (R10.2)', () => {
  it('falls back to meta tags and accessibility labels when CSS classes changed', async () => {
    const browser = await chromium!.launch()
    try {
      const page = await browser.newPage()
      await page.setContent(fs.readFileSync(path.join(__dirname, '../fixtures/maps/place-layers.html'), 'utf8'))
      const d = await page.evaluate(placeDomScript())
      expect(d).toMatchObject({
        name: 'Pearl Dental Care',
        rating: 4.6,
        reviewCount: 212,
        address: '12 Seaport Rd, Kakkanad, Kochi',
        phone: '04842421210',
        website: 'https://pearl.example/',
        foundBy: { name: 'data', rating: 'aria', reviewCount: 'aria', address: 'aria' }
      })
    } finally {
      await browser.close()
    }
  }, 30_000)
})
