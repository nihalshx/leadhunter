import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { domainMatches, hostOf, keywordMatches, matchExclusion, parseExclusionCsv } from '../../shared/exclusions'
import { addExclusion, excludeLead, importExclusions, isExcluded, unexcludeLead } from '../../electron/exclusions'
import { callQueue } from '../../electron/db/crm'
import { saveSequence, startSequence, tasksDue } from '../../electron/sequences'
import { emitEvent, onEvent } from '../../electron/events'
import { loadLeads } from '../../electron/export/excel'
import { findLeads, leadDetails, pipelineSummary } from '../../electron/leadQuery'
import { todayPlan } from '../../electron/today'
import { hotLeadIds } from '../../electron/refresh'
import { weeklyReport } from '../../electron/report'

describe('matching (pure)', () => {
  it('keywords match whole words only, any case, any script', () => {
    expect(keywordMatches('apollo', 'Apollo Dental')).toBe(true)
    expect(keywordMatches('apollo', 'Apollonia Clinic')).toBe(false)
    expect(keywordMatches('café', 'Le CAFÉ Bleu')).toBe(true)
    expect(keywordMatches('അമൃത', 'അമൃത ഡെന്റൽ')).toBe(true)
    expect(keywordMatches('a.b', 'axb clinic')).toBe(false)
  })
  it('domains match the site and its subdomains, without www', () => {
    expect(hostOf('https://WWW.Apollo.com/contact')).toBe('apollo.com')
    expect(domainMatches('apollo.com', 'https://kochi.apollo.com')).toBe(true)
    expect(domainMatches('apollo.com', 'https://notapollo.com')).toBe(false)
  })
  it('phones must match exactly', () => {
    const b = { id: 1, name: 'X', placeId: null, websiteUrl: null, phones: ['+919847011202'] }
    expect(matchExclusion(b, [{ kind: 'phone', value: '+919847011202', reason: null }])).toMatch(/Do-not-call/)
    expect(matchExclusion(b, [{ kind: 'phone', value: '+919847011203', reason: null }])).toBeNull()
  })
  it('reads do-not-call CSVs', () => {
    const r = parseExclusionCsv('name,phone,site\n"Pearl",98470 11202,www.pearl.example\nfoo@bar.com,+91 484 242 1210,\n')
    expect(r.phones).toEqual(['9847011202', '+914842421210'])
    expect(r.domains).toEqual(['pearl.example'])
  })
})

const idOf = (name: string) => getDb().prepare('SELECT id FROM businesses WHERE name = ?').pluck().get(name) as number
let pearl = 0 // Call back, follow-up due 2026-11-25, notes
let bright = 0 // Interested

beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
  pearl = idOf('Pearl Dental Care')
  bright = idOf('Bright Smile Dental Studio')
  getDb().prepare("UPDATE crm SET follow_up_date = '2020-01-01' WHERE business_id = ?").run(pearl) // overdue → in the call list
})

describe('every exit point skips excluded leads', () => {
  it('by phone and by keyword; Undo brings them back with notes intact', () => {
    addExclusion('phone', '+91 98470 11202') // Pearl's number
    addExclusion('keyword', 'Bright')
    expect(isExcluded(pearl)).toBe(true)
    expect(isExcluded(bright)).toBe(true)

    expect(callQueue().due.map((r) => r.id)).not.toContain(pearl)
    expect(loadLeads({ scope: { kind: 'all' }, format: 'xlsx', onlyCallable: false, skipClosed: false, minScore: 0 }).map((l) => l.id)).not.toContain(pearl)
    expect(loadLeads({ scope: { kind: 'ids', ids: [pearl, bright], label: 'x' }, format: 'csv', onlyCallable: false, skipClosed: false, minScore: 0 })).toEqual([])
    expect(findLeads({}).leads.map((l) => l.id)).not.toContain(pearl)
    expect(leadDetails(pearl)).toBeNull()
    expect(pipelineSummary().total).toBe(2)
    expect(todayPlan().overdue).toBe(0)
    expect(hotLeadIds()).not.toContain(pearl)
    expect(hotLeadIds()).not.toContain(bright)

    expect(unexcludeLead(pearl)).toBe(1)
    expect(unexcludeLead(bright)).toBe(1)
    expect(isExcluded(pearl)).toBe(false)
    expect(callQueue().due.map((r) => r.id)).toContain(pearl)
    expect(getDb().prepare('SELECT notes FROM crm WHERE business_id = ?').pluck().get(pearl)).toMatch(/Dr\. Asha/)
  })

  it('due sequence steps', () => {
    const seq = saveSequence({ name: 'Test', steps: [{ day: 1, kind: 'call', text: 'Call {name}' }] })[0]
    startSequence([idOf('Lotus Dental & Implant Centre')], seq.id)
    expect(tasksDue().length).toBe(1)
    excludeLead(idOf('Lotus Dental & Implant Centre'))
    expect(tasksDue().length).toBe(0)
  })

  it('Telegram / webhook events', async () => {
    const seen: number[] = []
    onEvent('call.logged', (p) => seen.push(p.businessId))
    excludeLead(pearl, 'client')
    emitEvent('call.logged', { businessId: pearl, outcome: 'No answer', note: '', followUpDate: null })
    emitEvent('call.logged', { businessId: bright, outcome: 'No answer', note: '', followUpDate: null })
    await new Promise((r) => setImmediate(r))
    expect(seen).toEqual([bright])
  })

  it('weekly report counts', () => {
    const before = weeklyReport().now.newLeads
    excludeLead(pearl)
    expect(weeklyReport().now.newLeads).toBe(before - 1)
  })

  it('imports a do-not-call list once (duplicates skipped)', () => {
    expect(importExclusions('98470 11202\n98470 11202\npearl.example')).toMatchObject({ phones: 1, domains: 1 })
    expect(importExclusions('98470 11202')).toMatchObject({ phones: 0, skipped: 1 })
    expect(isExcluded(pearl)).toBe(true)
  })
})
