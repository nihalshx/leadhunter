import { describe, expect, it } from 'vitest'
import { auc, hitRate, suggestWeights, toPoints, train, priorFromWeights, type Example } from '../../shared/learn'

// Synthetic data: leads with "noWebsite" mostly turn good; "slowSite" says nothing.
function makeData(n: number, seed = 7): Example[] {
  let x = seed
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648)
  const out: Example[] = []
  for (let i = 0; i < n; i++) {
    const noWebsite = rnd() < 0.5
    const slow = rnd() < 0.5
    const good = rnd() < (noWebsite ? 0.8 : 0.15)
    out.push({
      features: [noWebsite && 'noWebsite', slow && 'slowSite'].filter(Boolean) as string[],
      y: good ? 1 : 0,
      w: good ? (rnd() < 0.5 ? 1 : 0.7) : 1,
      t: new Date(Date.UTC(2026, 0, 1) + i * 86400_000).toISOString()
    })
  }
  return out
}

describe('learning', () => {
  it('AUC and hit rate', () => {
    expect(auc([3, 2, 1], [1, 1, 0])).toBe(1)
    expect(auc([1, 2, 3], [1, 1, 0])).toBe(0)
    expect(hitRate([5, 4, 3, 2], [1, 0, 1, 0], 2)).toEqual({ hits: 1, of: 2 })
  })
  it('finds the signal that matters and keeps the useless one small', () => {
    const keys = ['noWebsite', 'slowSite']
    const m = train(makeData(300), keys, priorFromWeights(keys, { noWebsite: 0, slowSite: 0 }), { lambda: 0.1 })
    expect(m.coef.noWebsite).toBeGreaterThan(1)
    expect(Math.abs(m.coef.slowSite)).toBeLessThan(0.5)
  })
  it('with little data stays close to the current weights', () => {
    const keys = ['noWebsite', 'slowSite']
    const m = train(makeData(6), keys, priorFromWeights(keys, { noWebsite: 10, slowSite: 30 }), { lambda: 50 })
    expect(toPoints(m, { noWebsite: 10, slowSite: 30 }).slowSite).toBeGreaterThan(15)
  })
  it('points stay 0–50 and never negative', () => {
    const p = toPoints({ keys: ['a', 'b'], coef: { a: 3, b: -2 }, intercept: 0 }, { a: 35, b: 10 })
    expect(p).toEqual({ a: 35, b: 0 })
  })
  it('asks for more data first', () => {
    const s = suggestWeights(makeData(40), { noWebsite: 10, slowSite: 30 })
    expect(s.ready).toBe(false)
    expect(s.message).toMatch(/Need 40 more results/)
  })
  it('suggests only when the new weights beat the current ones on the newest 20 %', () => {
    const bad = suggestWeights(makeData(200), { noWebsite: 5, slowSite: 40 })
    expect(bad.ready).toBe(true)
    expect(bad.suggested!.noWebsite).toBeGreaterThan(bad.suggested!.slowSite)
    expect(bad.metrics!.aucNew).toBeGreaterThan(bad.metrics!.aucNow)
    const good = suggestWeights(makeData(200), { noWebsite: 40, slowSite: 0 })
    expect(good.ready).toBe(false)
  })
})
