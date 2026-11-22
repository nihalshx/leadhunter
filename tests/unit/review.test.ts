import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { autoDecide, decide, learningExamples, reviewQueue, undoDecision, applyWeights, rollbackWeights, weightHistory } from '../../electron/review'
import { callQueue, logCall } from '../../electron/db/crm'
import { isExcluded } from '../../electron/exclusions'
import { getSettings, saveSettings } from '../../electron/settings'

const idOf = (name: string) => getDb().prepare('SELECT id FROM businesses WHERE name = ?').pluck().get(name) as number
let lotus = 0

beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
  lotus = idOf('Lotus Dental & Implant Centre') // New, no phone
  saveSettings({ review: { enabled: true, autoApproveMin: 70, autoSkipNoPhone: true } })
})

describe('Review screen', () => {
  it('queues undecided New leads; decisions take them out; undo puts them back', () => {
    const before = reviewQueue().cards.map((c) => c.id)
    expect(before).toContain(lotus)
    decide(lotus, 'skip')
    expect(reviewQueue().cards.map((c) => c.id)).not.toContain(lotus)
    undoDecision(lotus)
    expect(reviewQueue().cards.map((c) => c.id)).toContain(lotus)
  })
  it('X excludes, and undo brings it back', () => {
    decide(lotus, 'exclude')
    expect(isExcluded(lotus)).toBe(true)
    undoDecision(lotus)
    expect(isExcluded(lotus)).toBe(false)
  })
  it('only approved leads reach "New leads to call" while Review is on', () => {
    const bright = idOf('Bright Smile Dental Studio')
    getDb().prepare("UPDATE crm SET status = 'New' WHERE business_id = ?").run(bright)
    expect(callQueue().fresh.map((r) => r.id)).not.toContain(bright)
    decide(bright, 'approve')
    expect(callQueue().fresh.map((r) => r.id)).toContain(bright)
    saveSettings({ review: { enabled: false } })
    decide(bright, 'skip')
    expect(callQueue().fresh.map((r) => r.id)).not.toContain(bright)
  })
  it('auto: no phone → skipped', () => {
    autoDecide(lotus)
    expect(getDb().prepare('SELECT decision, source FROM lead_decisions WHERE business_id = ?').get(lotus)).toEqual({ decision: 'skip', source: 'auto' })
  })
})

describe('learning examples (R8 ladder, no leaks)', () => {
  it('uses features frozen before the outcome, never later ones', () => {
    const pearl = idOf('Pearl Dental Care')
    logCall(pearl, { outcome: 'Interested', note: '' })
    getDb().prepare("UPDATE lead_insights SET problems_json = '[{\"key\":\"slowSite\",\"text\":\"x\",\"points\":6,\"services\":[]}]' WHERE business_id = ?").run(pearl)
    const ex = learningExamples()
    expect(ex).toHaveLength(1)
    expect(ex[0]).toMatchObject({ y: 1, w: 0.7, features: ['noWebsite'] })
  })
  it('owner review decisions are weak labels; leads without frozen features are left out', () => {
    decide(lotus, 'skip')
    expect(learningExamples()).toEqual([expect.objectContaining({ y: 0, w: 0.2 })])
  })
})

describe('weight versions', () => {
  it('apply and roll back', () => {
    const before = getSettings().scoring.noWebsite
    applyWeights({ noWebsite: 20 }, 'manual')
    expect(getSettings().scoring.noWebsite).toBe(20)
    const first = weightHistory().at(-1)!
    rollbackWeights(first.id)
    expect(getSettings().scoring.noWebsite).toBe(before)
  })
})
