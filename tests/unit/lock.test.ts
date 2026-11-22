import { describe, expect, it } from 'vitest'
import { PRIORITY, runWithPriority, withPartition } from '../../electron/tasks/lock'

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms))

describe('withPartition', () => {
  it('never lets two users drive the same browser at once', async () => {
    let inside = 0
    let max = 0
    const use = () =>
      withPartition('persist:maps', async () => {
        inside++
        max = Math.max(max, inside)
        await tick()
        inside--
      })
    await Promise.all([use(), use(), use(), use()])
    expect(max).toBe(1)
  })

  it('different browsers run side by side', async () => {
    let inside = 0
    let max = 0
    const use = (p: string) =>
      withPartition(p, async () => {
        inside++
        max = Math.max(max, inside)
        await tick(10)
        inside--
      })
    await Promise.all([use('persist:maps'), use('persist:web')])
    expect(max).toBe(2)
  })

  it('a waiting search goes before waiting background work', async () => {
    const order: string[] = []
    const first = withPartition('p1', () => tick(20).then(() => void order.push('first')))
    await tick(1)
    const bg = runWithPriority(PRIORITY.background, () => withPartition('p1', async () => void order.push('background')))
    await tick(1)
    const search = runWithPriority(PRIORITY.search, () => withPartition('p1', async () => void order.push('search')))
    await Promise.all([first, bg, search])
    expect(order).toEqual(['first', 'search', 'background'])
  })

  it('is re-entrant (code holding the browser can call code that asks for it)', async () => {
    const out = await withPartition('p2', () => withPartition('p2', async () => 'ok'))
    expect(out).toBe('ok')
  })

  it('releases the browser when the work fails', async () => {
    await expect(withPartition('p3', async () => Promise.reject(new Error('boom')))).rejects.toThrow('boom')
    await expect(withPartition('p3', async () => 'free again')).resolves.toBe('free again')
  })
})
