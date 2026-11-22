// Phone numbers: E.164, display format, mobile vs landline, links — today's behaviour.
import { describe, expect, it } from 'vitest'
import { normalisePhone, telLink, whatsAppLink } from '../../electron/phone'

describe('normalisePhone', () => {
  it.each([
    // [raw, region, e164, type]
    ['098470 11202', 'IN', '+919847011202', 'mobile'],
    ['+91 98470 11202', 'IN', '+919847011202', 'mobile'],
    ['9847011202', 'IN', '+919847011202', 'mobile'],
    ['0484 242 1210', 'IN', '+914842421210', 'landline'],
    ['+971 50 123 4567', 'IN', '+971501234567', 'mobile'],
    ['050 123 4567', 'AE', '+971501234567', 'mobile'],
    ['04 330 0000', 'AE', '+97143300000', 'landline'],
    ['07911 123456', 'GB', '+447911123456', 'mobile'],
    ['020 7946 0018', 'GB', '+442079460018', 'landline'],
    // US numbers can't be told apart: mobile and landline share the same ranges.
    ['(212) 555-0123', 'US', '+12125550123', 'unknown']
  ])('%s (%s) → %s %s', (raw, region, e164, type) => {
    const n = normalisePhone(raw, region)
    expect(n?.e164).toBe(e164)
    expect(n?.type).toBe(type)
  })

  it('formats for display with the country code', () => {
    expect(normalisePhone('9847011202', 'IN')?.display).toBe('+91 98470 11202')
  })

  it('defaults to India when no region is given', () => {
    expect(normalisePhone('9847011202')?.e164).toBe('+919847011202')
  })

  it('returns null for empty or impossible numbers', () => {
    expect(normalisePhone('')).toBeNull()
    expect(normalisePhone('   ')).toBeNull()
    expect(normalisePhone(null)).toBeNull()
    expect(normalisePhone('12')).toBeNull()
  })
})

describe('links', () => {
  it('builds tel: and wa.me links', () => {
    expect(telLink('+919847011202')).toBe('tel:+919847011202')
    expect(whatsAppLink('+919847011202')).toBe('https://wa.me/919847011202')
    expect(whatsAppLink('+919847011202', 'Hi there & welcome')).toBe('https://wa.me/919847011202?text=Hi%20there%20%26%20welcome')
  })
})
