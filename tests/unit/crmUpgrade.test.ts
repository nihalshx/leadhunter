import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { getCrm, logCall, recentNoAnswers, suggestUnreachable, todayLocal, updateCrm } from '../../electron/db/crm'
import { leadsWithoutNextStep, todayTasks } from '../../electron/today'
import { CRM_STATUSES } from '../../shared/leads'

const idOf = (name: string) => getDb().prepare('SELECT id FROM businesses WHERE name = ?').pluck().get(name) as number
let lotus = 0
beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
  lotus = idOf('Lotus Dental & Implant Centre')
})

describe('Part C: simple CRM upgrade', () => {
  it('statuses are only added, never renamed', () => {
    for (const s of ['New', 'No answer', 'Call back', 'Interested', 'Not interested', 'Meeting set', 'Won', 'Lost', 'Proposal sent', 'Not now', 'Unreachable'])
      expect(CRM_STATUSES).toContain(s)
  })
  it('New → No answer ×2 → Interested → Meeting set → Proposal sent → Won', () => {
    const id = idOf('Pearl Dental Care')
    for (const o of ['No answer', 'No answer', 'Interested', 'Meeting set', 'Proposal sent', 'Won'] as const) logCall(id, { outcome: o, note: '' })
    expect(getCrm(id).status).toBe('Won')
    expect(getDb().prepare('SELECT to_status FROM status_changes WHERE business_id = ? ORDER BY id').pluck().all(id)).toEqual(['No answer', 'Interested', 'Meeting set', 'Proposal sent', 'Won'])
  })
  it('Not now comes back on its date as Re-engage', () => {
    updateCrm(lotus, { status: 'Not now', followUpDate: todayLocal(10), lostReason: 'Bad timing' })
    expect(todayTasks().some((t) => t.businessId === lotus)).toBe(false)
    updateCrm(lotus, { followUpDate: todayLocal() })
    expect(todayTasks()).toContainEqual(expect.objectContaining({ kind: 'reengage', businessId: lotus }))
  })
  it('Not now without a date defaults to 30 days; Unreachable to 60', () => {
    updateCrm(lotus, { status: 'Not now' })
    expect(getCrm(lotus).followUpDate).toBe(todayLocal(30))
    updateCrm(lotus, { status: 'Unreachable', followUpDate: undefined })
    expect(getCrm(lotus).followUpDate).toBe(todayLocal(60))
  })
  it('wrong number switches to the next phone, or Unreachable when there is none', () => {
    const id = idOf('Pearl Dental Care')
    getDb().prepare("INSERT INTO phones (business_id, raw, e164, type) VALUES (?, '+919847099999', '+919847099999', 'mobile')").run(id)
    logCall(id, { outcome: 'Wrong number', note: '' })
    expect(getDb().prepare('SELECT e164 FROM phones WHERE business_id = ? AND is_primary = 1').pluck().get(id)).toBe('+919847099999')
    expect(getCrm(id).status).not.toBe('Unreachable')
    logCall(id, { outcome: 'Wrong number', note: '' })
    expect(getCrm(id).status).toBe('Unreachable')
  })
  it('6 unanswered calls in 14 days → offer Unreachable', () => {
    const id = idOf('Pearl Dental Care')
    for (let i = 0; i < 6; i++) logCall(id, { outcome: 'No answer', note: '' })
    expect(recentNoAnswers(id)).toBe(6)
    expect(suggestUnreachable(id)).toBe(true)
  })
  it('open leads without a next step are listed', () => {
    const id = idOf('Bright Smile Dental Studio') // Interested, no follow-up
    expect(leadsWithoutNextStep().map((l) => l.id)).toContain(id)
    updateCrm(id, { followUpDate: todayLocal(3) })
    expect(leadsWithoutNextStep().map((l) => l.id)).not.toContain(id)
  })
  it('stuck proposals and renewals become Today tasks', () => {
    const id = idOf('Bright Smile Dental Studio')
    getDb().prepare('DELETE FROM call_logs WHERE business_id = ?').run(id)
    updateCrm(id, { status: 'Proposal sent' })
    getDb().prepare("UPDATE status_changes SET at = strftime('%Y-%m-%dT%H:%M:%fZ','now','-6 days') WHERE business_id = ?").run(id)
    expect(todayTasks()).toContainEqual(expect.objectContaining({ kind: 'proposal', businessId: id }))
    getDb().prepare("INSERT INTO deals (business_id, services_json, monthly, months, start_date) VALUES (?, '[\"Website\"]', 10000, 3, date('now', '-80 days'))").run(lotus)
    expect(todayTasks()).toContainEqual(expect.objectContaining({ kind: 'renewal', businessId: lotus }))
  })
})

describe('D1: callback time and reminders', () => {
  it('a time is stored with the date; a new date without a time clears it', () => {
    updateCrm(lotus, { followUpDate: '2027-01-15', followUpTime: '16:00' })
    expect(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(lotus)).toBe('2027-01-15T16:00')
    updateCrm(lotus, { followUpDate: '2027-01-16' })
    expect(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(lotus)).toBeNull()
  })
  it('a note with a time sets the callback time', () => {
    logCall(lotus, { outcome: 'Call back', note: 'call me tomorrow at 4 pm' })
    expect(String(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(lotus))).toMatch(/T16:00$/)
  })
  it('reminders come 10 minutes before, once', async () => {
    const { dueReminders } = await import('../../electron/reminders')
    const soon = new Date(Date.now() + 5 * 60_000)
    const d = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`
    const t = `${String(soon.getHours()).padStart(2, '0')}:${String(soon.getMinutes()).padStart(2, '0')}`
    updateCrm(lotus, { followUpDate: d, followUpTime: t })
    expect(dueReminders().map((r) => r.id)).toContain(lotus)
    getDb().prepare('UPDATE crm SET reminded_at = follow_up_at WHERE business_id = ?').run(lotus)
    expect(dueReminders().map((r) => r.id)).not.toContain(lotus)
  })
})
