// Website reading (no browser): SEO basics, tracking / ads tags, website builder, contact
// options, emails, links, social profiles — locked to today's behaviour.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { detectTracking, readPage } from '../../electron/scrapers/website'
import { extractSocials } from '../../electron/scrapers/social'

const page = (f: string) => fs.readFileSync(path.join(__dirname, '../fixtures/website', f), 'utf8')

describe('readPage — WordPress site with Meta Pixel and Google tags', () => {
  const p = readPage(page('wordpress-pixel.html'), 'https://www.smileline.example/')
  it('reads SEO basics', () => {
    expect(p.viewport).toBe(true)
    expect(p.title).toBe('Smile Line Orthodontics | Braces in Kakkanad')
    expect(p.metaDescription).toBe('Braces and aligners in Kakkanad, Kochi.')
    expect(p.h1).toBe('Straight teeth, happy smiles')
  })
  it('finds the tracking and ads tags', () => {
    expect(p.tracking).toMatchObject({ metaPixel: true, googleAds: true, googleAnalytics: true, googleTagManager: false, tiktokPixel: false })
  })
  it('recognises WordPress', () => expect(p.cms).toBe('WordPress'))
  it('finds the contact options', () => {
    expect(p.contactForm).toBe(true)
    expect(p.whatsappButton).toBe(true)
    expect(p.clickToCall).toBe(true)
    expect(p.telNumbers).toEqual(['+919847011205'])
  })
  it('reads the latest copyright year', () => expect(p.copyrightYear).toBe(2025))
  it('collects emails and skips image file names', () => {
    expect([...p.emails].sort()).toEqual(['hello@smileline.example', 'info@smileline.example'])
  })
  it('collects internal pages and contact links (not files or anchors)', () => {
    expect(p.internalLinks).toEqual(['https://www.smileline.example/', 'https://www.smileline.example/about-us/', 'https://www.smileline.example/contact/'])
    expect(p.contactLinks).toEqual(['https://www.smileline.example/about-us/', 'https://www.smileline.example/contact/'])
  })
  it('finds social profiles in the links', () => {
    const s = extractSocials(p.hrefs, 'https://www.smileline.example/')
    expect(s.map((x) => `${x.platform}:${x.handle}`).sort()).toMatchSnapshot()
  })
})

describe('readPage — Wix site without tags', () => {
  const p = readPage(page('wix-no-pixel.html'), 'https://pearl.example/')
  it('has no viewport, description, H1 or tags', () => {
    expect(p.viewport).toBe(false)
    expect(p.metaDescription).toBeNull()
    expect(p.h1).toBeNull()
    expect(Object.values(p.tracking).some(Boolean)).toBe(false)
  })
  it('recognises Wix', () => expect(p.cms).toBe('Wix'))
  it('has no contact form, WhatsApp or click-to-call', () => {
    expect(p.contactForm).toBe(false)
    expect(p.whatsappButton).toBe(false)
    expect(p.clickToCall).toBe(false)
  })
  it('keeps emails apart from neighbouring text', () => expect(p.emails).toEqual(['pearl.dental@gmail.com']))
  it('reads "Copyright 2016"', () => expect(p.copyrightYear).toBe(2016))
})

describe('detectTracking', () => {
  it.each([
    ['<script>ttq.load("C123")</script>', 'tiktokPixel'],
    ['<script src="https://bat.bing.com/bat.js"></script>', 'bingAds'],
    ['<script>_linkedin_partner_id = "1";</script>', 'linkedinInsight'],
    ["<script>(function(w,d,s,l,i){})(window,document,'script','dataLayer','GTM-ABCD12');</script>", 'googleTagManager'],
    ['<img src="https://www.facebook.com/tr?id=1234&ev=PageView">', 'metaPixel']
  ])('%s → %s', (html, key) => {
    expect(detectTracking(html)[key as keyof ReturnType<typeof detectTracking>]).toBe(true)
  })
  it('plain page → nothing', () => expect(Object.values(detectTracking('<p>Hello</p>')).some(Boolean)).toBe(false))
})
