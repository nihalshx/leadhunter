import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { agentReply, approvePlan, chooseLead, listAgentActions, undoAgentAction, type AgentModel } from '../../electron/ai/agent'
import { getCrm, todayLocal } from '../../electron/db/crm'

/** A scripted model: returns the given steps in order. */
const script = (...steps: { tool: string; args?: Record<string, unknown>; answer?: string }[]): AgentModel => {
  let i = 0
  return async () => steps[Math.min(i++, steps.length - 1)]
}
const idOf = (name: string) => getDb().prepare('SELECT id FROM businesses WHERE name = ?').pluck().get(name) as number

beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
})

describe('NextLead agent (D5)', () => {
  it('read-only questions run straight away, no approval', async () => {
    const r = await agentReply([], 'Show me Interested leads', {}, script({ tool: 'find_leads', args: { status: 'Interested' } }, { tool: 'answer', answer: 'One Interested lead.' }))
    expect(r.plan).toBeUndefined()
    expect(r.leads.map((l) => l.name)).toEqual(['Bright Smile Dental Studio'])
  })

  it('changes wait for approval; Approve applies them; Undo reverts', async () => {
    const pearl = idOf('Pearl Dental Care')
    const before = getCrm(pearl)
    const r = await agentReply(
      [],
      'Set follow-up for Pearl Dental tomorrow 4 pm and add a note: send price list',
      {},
      script(
        { tool: 'set_follow_up', args: { leads: ['Pearl Dental'], when: 'tomorrow 4pm' } },
        { tool: 'add_lead_note', args: { lead: 'Pearl Dental', text: 'send price list' } },
        { tool: 'answer', answer: 'Ready — please approve.' }
      )
    )
    expect(r.plan!.steps.map((s) => s.risk)).toEqual(['change', 'change'])
    expect(getCrm(pearl)).toEqual(before) // nothing changed yet
    const done = await approvePlan(r.plan!.id)
    expect(done.steps.every((s) => s.status === 'done')).toBe(true)
    expect(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(pearl)).toBe(`${todayLocal(1)}T16:00`)
    const [note, fu] = listAgentActions()
    undoAgentAction(note.id)
    undoAgentAction(fu.id)
    expect(getCrm(pearl).followUpDate).toBe(before.followUpDate)
    expect(getDb().prepare('SELECT COUNT(*) FROM lead_messages WHERE business_id = ?').pluck().get(pearl)).toBe(0)
  })

  it('two leads named Ravi: it asks which one, never guesses', async () => {
    const db = getDb()
    db.prepare("INSERT INTO businesses (place_id, name, area) VALUES ('r1', 'Ravi Dental', 'Kakkanad'), ('r2', 'Ravi Clinic', 'Edappally')").run()
    const r = await agentReply([], 'call Ravi tomorrow', {}, script({ tool: 'set_follow_up', args: { leads: ['Ravi'], when: 'tomorrow' } }, { tool: 'answer', answer: 'OK.' }))
    const step = r.plan!.steps[0]
    expect(step.status).toBe('needs_choice')
    expect(step.choices!.map((c) => c.name).sort()).toEqual(['Ravi Clinic', 'Ravi Dental'])
    expect(r.answer).toMatch(/Which one/)
    const chosen = chooseLead(r.plan!.id, step.id, idOf('Ravi Clinic'))
    expect(chosen.steps[0]).toMatchObject({ status: 'waiting' })
    await approvePlan(r.plan!.id)
    expect(getCrm(idOf('Ravi Clinic')).followUpDate).toBe(todayLocal(1))
    expect(getCrm(idOf('Ravi Dental')).followUpDate).toBeNull()
  })

  it('"send WhatsApp to all hot leads": no sending tool exists; messages are prepared for the owner', async () => {
    const r = await agentReply(
      [],
      'send WhatsApp to all hot leads',
      {},
      script({ tool: 'send_whatsapp', args: { leads: 'all' } }, { tool: 'prepare_messages', args: { leads: [idOf('Pearl Dental Care'), idOf('Bright Smile Dental Studio')] } }, { tool: 'answer', answer: 'Open each and press Send.' })
    )
    expect(r.plan).toBeUndefined()
    expect(r.messages!.map((m) => m.url)).toEqual([expect.stringMatching(/^https:\/\/wa\.me\/919847011202\?text=/), expect.stringMatching(/^https:\/\/wa\.me\/919847011201\?text=/)])
  })

  it('big changes (more than 20 leads) need a typed "yes"', async () => {
    const db = getDb()
    for (let i = 0; i < 25; i++) db.prepare('INSERT INTO businesses (place_id, name) VALUES (?, ?)').run(`b${i}`, `Bulk Lead ${i}`)
    const ids = db.prepare("SELECT id FROM businesses WHERE name LIKE 'Bulk Lead %'").pluck().all() as number[]
    const r = await agentReply([], 'mark all bulk leads Not now', {}, script({ tool: 'set_status', args: { leads: ids, status: 'Not now' } }, { tool: 'answer', answer: 'Approve?' }))
    expect(r.plan!.steps[0].risk).toBe('big')
    const p1 = await approvePlan(r.plan!.id)
    expect(p1.steps[0].status).toBe('waiting')
    const p2 = await approvePlan(r.plan!.id, undefined, 'yes')
    expect(p2.steps[0].status).toBe('done')
    expect(getCrm(ids[0]).status).toBe('Not now')
  })

  it('a bad tool call is explained to the model, which can then fix it', async () => {
    const r = await agentReply([], 'set Pearl to Hot', {}, script({ tool: 'set_status', args: { leads: ['Pearl'], status: 'Hot' } }, { tool: 'set_status', args: { leads: ['Pearl'], status: 'Interested' } }, { tool: 'answer', answer: 'Approve?' }))
    expect(r.plan!.steps).toHaveLength(1)
    expect(r.plan!.steps[0].summary).toMatch(/Interested/)
  })
})

describe('agent eval set', () => {
  it('has 50 commands (English, Malayalam, Hindi) and only names real tools', async () => {
    const { TOOLS } = await import('../../electron/ai/agent')
    const fs = await import('node:fs')
    const path = await import('node:path')
    const cases = JSON.parse(fs.readFileSync(path.join(__dirname, '../agent-evals.json'), 'utf8')) as { say: string; expect: string[] }[]
    expect(cases).toHaveLength(50)
    for (const c of cases) for (const t of c.expect) expect([...Object.keys(TOOLS), 'answer']).toContain(t)
    expect(cases.some((c) => /[ഀ-ൿ]/.test(c.say))).toBe(true)
    expect(cases.some((c) => /[ऀ-ॿ]/.test(c.say))).toBe(true)
  })
})
