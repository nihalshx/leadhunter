import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseWhatsAppExport, phoneFromExportName, suggestFromNote } from '../../shared/leadChat'

const fx = (f: string) => fs.readFileSync(path.join(__dirname, '../fixtures/whatsapp', f), 'utf8')

describe('WhatsApp export import (D4)', () => {
  it('Android format: dates, names, multi-line messages, system lines skipped', () => {
    const m = parseWhatsAppExport(fx('android.txt'))
    expect(m.map((x) => x.author)).toEqual(['Rahul', 'Dr Ravi', 'Rahul'])
    expect(m[1].text).toBe('Hello. Send me the price list\nand some examples please')
    expect(new Date(m[1].at).getHours()).toBe(16)
    expect(new Date(m[1].at).getDate()).toBe(12)
    expect(new Date(m[1].at).getMonth()).toBe(0)
  })
  it('iPhone format', () => {
    const m = parseWhatsAppExport(fx('iphone.txt'))
    expect(m).toHaveLength(3)
    expect(m[2]).toMatchObject({ author: 'Rahul', text: 'Done' })
    expect(new Date(m[2].at).getHours()).toBe(9)
  })
  it('phone from the file name', () => {
    expect(phoneFromExportName('WhatsApp Chat with +91 98470 11202.txt')).toBe('+919847011202')
    expect(phoneFromExportName('WhatsApp Chat with Dr Ravi.txt')).toBeNull()
  })
})

describe('suggestions after a note (rules)', () => {
  it('"Spoke to Dr Ravi, wants website, budget around 40k, call next Monday 11am"', () => {
    const s = suggestFromNote('Spoke to Dr Ravi, wants website, budget around 40k, call next Monday 11am', 'INR', {}, new Date(2026, 10, 25, 10))
    expect(s).toContainEqual(expect.objectContaining({ kind: 'followUp', date: '2026-11-30', time: '11:00' }))
    expect(s).toContainEqual(expect.objectContaining({ kind: 'status', status: 'Interested' }))
    expect(s).toContainEqual(expect.objectContaining({ kind: 'budget', budget: '40000', label: 'Budget ₹40,000' }))
    expect(s).toContainEqual(expect.objectContaining({ kind: 'decisionMaker', name: 'Dr Ravi' }))
  })
  it('to-dos and not interested', () => {
    expect(suggestFromNote('need to send the price list', 'INR')).toContainEqual(expect.objectContaining({ kind: 'todo' }))
    expect(suggestFromNote('he said not interested', 'INR')).toContainEqual(expect.objectContaining({ kind: 'status', status: 'Not interested' }))
  })
})
