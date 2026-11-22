import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { addChatNote, applySuggestion, importWhatsApp, leadTimeline, searchChats } from '../../electron/leadChat'
import { getCrm } from '../../electron/db/crm'
import { saveSettings } from '../../electron/settings'

let pearl = 0
beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
  saveSettings({ ai: { enabled: false }, agency: { ownerName: 'Rahul' } })
  pearl = getDb().prepare("SELECT id FROM businesses WHERE name = 'Pearl Dental Care'").pluck().get() as number
})

describe('lead chat (D4)', () => {
  it('a note gives suggestions; nothing changes until Apply', async () => {
    const before = getCrm(pearl)
    const r = await addChatNote(pearl, 'Spoke to Dr Ravi, wants website, budget around 40k, call next Monday 11am')
    expect(getCrm(pearl)).toEqual(before)
    expect(r.suggestions.map((s) => s.kind).sort()).toEqual(['budget', 'decisionMaker', 'followUp', 'status'])
    for (const s of r.suggestions) applySuggestion(pearl, s)
    expect(getCrm(pearl).status).toBe('Interested')
    expect(getDb().prepare('SELECT budget, decision_maker, follow_up_at FROM crm WHERE business_id = ?').get(pearl)).toMatchObject({ budget: '40000', decision_maker: 'Dr Ravi' })
  })
  it('the timeline has notes, calls and WhatsApp in time order; import twice adds once', () => {
    const txt = fs.readFileSync(path.join(__dirname, '../fixtures/whatsapp/android.txt'), 'utf8')
    expect(importWhatsApp(pearl, txt, 'WhatsApp Chat with +91 98470 11202.txt')).toMatchObject({ added: 3, warning: null })
    expect(importWhatsApp(pearl, txt).added).toBe(0)
    const t = leadTimeline(pearl)
    expect(t.filter((i) => i.kind === 'whatsapp').map((i) => i.incoming)).toEqual([false, true, false])
    expect(t.map((i) => i.at)).toEqual([...t.map((i) => i.at)].sort())
    expect(importWhatsApp(pearl, txt, 'WhatsApp Chat with +91 90000 00000.txt').warning).toMatch(/not this lead/)
  })
  it('search across leads', () => {
    importWhatsApp(pearl, fs.readFileSync(path.join(__dirname, '../fixtures/whatsapp/android.txt'), 'utf8'))
    expect(searchChats('price list')[0]).toMatchObject({ businessId: pearl, name: 'Pearl Dental Care' })
  })
})
