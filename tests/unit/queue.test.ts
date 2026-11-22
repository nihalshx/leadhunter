import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDatabase, getDb } from '../../electron/db'
import { tempDir } from '../db'
import { saveSettings } from '../../electron/settings'
import {
  _resetQueueForTests,
  BACKOFF_MIN,
  bumpUsage,
  claimNext,
  drain,
  enqueue,
  recoverTasks,
  registerTask,
  RetryLaterError,
  runTask,
  SourceCheckError,
  usageToday,
  spreadMinutes
} from '../../electron/tasks/queue'
import { FAILURES_TO_OPEN, isOpen, openUntil, recordFailure, recordSuccess, resetSource } from '../../electron/tasks/health'

const status = (id: number) => getDb().prepare('SELECT status, attempts, run_after FROM tasks WHERE id = ?').get(id) as { status: string; attempts: number; run_after: string }

beforeEach(() => {
  openDatabase(tempDir())
  _resetQueueForTests()
  saveSettings({ tasks: { paused: false, pauseDuringSearch: true, caps: { maps: 300, maps_reviews: 60, adlibrary: 2, adstransparency: 100, crtsh: 50, website: 500 }, activeFrom: 0, activeTo: 24 } })
})
afterEach(() => vi.useRealTimers())

describe('task queue', () => {
  it('adds a task once while it waits (dedupe), and again after it finished', async () => {
    registerTask('t', { source: null, run: async () => {} })
    const a = enqueue('t', { dedupeKey: 'k1' })
    expect(a).toBeTypeOf('number')
    expect(enqueue('t', { dedupeKey: 'k1' })).toBeNull()
    await drain()
    expect(status(a!).status).toBe('done')
    expect(enqueue('t', { dedupeKey: 'k1' })).toBe(a)
    expect(status(a!).status).toBe('queued')
  })

  it('retries after 1, 5 and 30 minutes, then marks the task failed', async () => {
    registerTask('flaky', { source: null, run: async () => Promise.reject(new Error('timeout')) })
    const id = enqueue('flaky', { maxAttempts: 4 })!
    const t0 = Date.now()
    for (let i = 0; i < 3; i++) {
      getDb().prepare("UPDATE tasks SET run_after = datetime('now', '-1 second') WHERE id = ?").run(id)
      const t = claimNext()!
      expect(await runTask(t)).toBe('retry')
      const waitMin = (new Date(status(id).run_after.replace(' ', 'T') + 'Z').getTime() - t0) / 60_000
      expect(waitMin).toBeGreaterThan(BACKOFF_MIN[i] * 0.75)
      expect(waitMin).toBeLessThan(BACKOFF_MIN[i] * 1.25 + 0.1)
    }
    getDb().prepare("UPDATE tasks SET run_after = datetime('now', '-1 second') WHERE id = ?").run(id)
    expect(await runTask(claimNext()!)).toBe('failed')
    expect(status(id)).toMatchObject({ status: 'failed', attempts: 4 })
  })

  it('puts interrupted tasks back in the queue after a crash', () => {
    registerTask('t', { source: null, run: async () => {} })
    const id = enqueue('t')!
    claimNext()
    expect(status(id).status).toBe('running')
    expect(recoverTasks()).toBe(1)
    expect(status(id).status).toBe('queued')
  })

  it('moves a task to tomorrow when its source reached the daily cap', () => {
    registerTask('ads', { source: 'adlibrary', run: async () => {} })
    bumpUsage('adlibrary', 2)
    const id = enqueue('ads')!
    expect(claimNext()).toBeNull()
    const next = new Date(status(id).run_after.replace(' ', 'T') + 'Z')
    expect(next.getTime()).toBeGreaterThan(Date.now() + 60_000)
    expect(usageToday('adlibrary')).toBe(2)
  })

  it('a "verify it\'s you" page pauses the source and the task waits for it', async () => {
    registerTask('ads', { source: 'adlibrary', run: async () => Promise.reject(new SourceCheckError('captcha')) })
    const id = enqueue('ads')!
    expect(await runTask(claimNext()!)).toBe('retry')
    expect(isOpen('adlibrary')).toBe(true)
    expect(status(id).attempts).toBe(0)
    expect(openUntil('adlibrary')!.getTime() - Date.now()).toBeGreaterThan(5.9 * 3600_000)
  })

  it('"retry later" does not count as a failure', async () => {
    registerTask('later', { source: null, run: async () => Promise.reject(new RetryLaterError('not signed in', 10)) })
    const id = enqueue('later')!
    expect(await runTask(claimNext()!)).toBe('retry')
    expect(status(id)).toMatchObject({ status: 'queued', attempts: 0 })
  })

  it('runs nothing while background work is paused', async () => {
    let ran = 0
    registerTask('t', { source: null, run: async () => void ran++ })
    enqueue('t')
    saveSettings({ tasks: { paused: true } })
    expect(await drain()).toBe(0)
    saveSettings({ tasks: { paused: false } })
    expect(await drain()).toBe(1)
    expect(ran).toBe(1)
  })
})

describe('source health (circuit breaker)', () => {
  it(`opens after ${FAILURES_TO_OPEN} failures in a row, and a success in between resets the count`, () => {
    for (let i = 0; i < FAILURES_TO_OPEN - 1; i++) recordFailure('crtsh', 'HTTP 502')
    recordSuccess('crtsh')
    for (let i = 0; i < FAILURES_TO_OPEN - 1; i++) recordFailure('crtsh', 'HTTP 502')
    expect(isOpen('crtsh')).toBe(false)
    recordFailure('crtsh', 'HTTP 502')
    expect(isOpen('crtsh')).toBe(true)
  })

  it('doubles the pause each time it opens again, up to 48 hours', () => {
    const hours: number[] = []
    for (let n = 0; n < 5; n++) {
      for (let i = 0; i < FAILURES_TO_OPEN; i++) recordFailure('maps', 'x')
      hours.push(Math.round((openUntil('maps')!.getTime() - Date.now()) / 3600_000))
      resetSource('maps')
    }
    expect(hours).toEqual([6, 12, 24, 48, 48])
  })
})

describe('daytime only, spread out (R1)', () => {
  it('waits until working hours for outside sources', () => {
    saveSettings({ tasks: { activeFrom: 9, activeTo: 20 } })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 10, 22, 23, 30))
    registerTask('ads', { source: 'adlibrary', run: async () => {} })
    const id = enqueue('ads')!
    expect(claimNext()).toBeNull()
    const next = new Date(status(id).run_after.replace(' ', 'T') + 'Z')
    expect(next.getHours()).toBe(9)
    expect(next.getDate()).toBe(23)
  })

  it('leaves a gap between checks of the same source', () => {
    registerTask('rev', { source: 'maps_reviews', run: async () => {} })
    enqueue('rev')
    enqueue('rev')
    expect(claimNext()).not.toBeNull()
    expect(claimNext()).toBeNull() // second one waits for the gap (24 h / 60 a day = 24 min)
    expect(spreadMinutes('maps_reviews')).toBe(24)
  })
})

describe('keep awake only while working (R6)', () => {
  it('holds while a task runs and releases when the queue is empty', async () => {
    const { isKeepingAwake } = await import('../../electron/tasks/awake')
    let during = false
    registerTask('t', { source: null, run: async () => void (during = isKeepingAwake()) })
    enqueue('t')
    await drain()
    expect(during).toBe(true)
    expect(isKeepingAwake()).toBe(false)
  })
})
