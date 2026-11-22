// One user of each hidden browser at a time. Searches and background tasks both go through
// `withPartition`; when several wait, higher priority goes first (searches outrank background
// work), then first come first served. Re-entrant: code already holding a partition can call
// other code that asks for it again without waiting on itself.

import { AsyncLocalStorage } from 'node:async_hooks'

export const PRIORITY = { background: 0, user: 5, search: 10 } as const

const priorityStore = new AsyncLocalStorage<number>()
const heldStore = new AsyncLocalStorage<Set<string>>()

/** Run `fn` (and everything it awaits) at this priority. */
export function runWithPriority<T>(priority: number, fn: () => Promise<T>): Promise<T> {
  return priorityStore.run(priority, fn)
}
export const currentPriority = () => priorityStore.getStore() ?? PRIORITY.user

interface Waiter {
  priority: number
  seq: number
  resolve: () => void
}

class Mutex {
  busy = false
  holder: string | null = null
  private waiters: Waiter[] = []
  private seq = 0
  acquire(priority: number): Promise<void> {
    if (!this.busy) {
      this.busy = true
      return Promise.resolve()
    }
    return new Promise((resolve) => this.waiters.push({ priority, seq: this.seq++, resolve }))
  }
  release(): void {
    if (!this.waiters.length) {
      this.busy = false
      return
    }
    this.waiters.sort((a, b) => b.priority - a.priority || a.seq - b.seq)
    this.waiters.shift()!.resolve()
  }
  get waiting(): number {
    return this.waiters.length
  }
}

const locks = new Map<string, Mutex>()
const mutex = (key: string) => {
  let m = locks.get(key)
  if (!m) locks.set(key, (m = new Mutex()))
  return m
}

/** Use the hidden browser `partition` exclusively while `fn` runs. */
export async function withPartition<T>(partition: string, fn: () => Promise<T>, label = ''): Promise<T> {
  const held = heldStore.getStore()
  if (held?.has(partition)) return fn()
  const m = mutex(partition)
  await m.acquire(currentPriority())
  m.holder = label || null
  try {
    return await heldStore.run(new Set([...(held ?? []), partition]), fn)
  } finally {
    m.holder = null
    m.release()
  }
}

/** For the Background work panel: who is using which browser, and how many are waiting. */
export function lockState(): { partition: string; busy: boolean; holder: string | null; waiting: number }[] {
  return [...locks.entries()].map(([partition, m]) => ({ partition, busy: m.busy, holder: m.holder, waiting: m.waiting }))
}
