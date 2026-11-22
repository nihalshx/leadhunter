// A tiny in-app event bus: the database announces what happened (a call was logged, a status
// changed…) and the integrations (webhooks, Telegram) listen. Keeps the database code free of
// network code.

import { isExcluded } from './exclusions'
import { EventEmitter } from 'node:events'

export interface AppEvents {
  'lead.status_changed': { businessId: number; from: string | null; to: string }
  'call.logged': { businessId: number; outcome: string; note: string; followUpDate: string | null }
  'lead.changed': { businessId: number; kind: string; text: string; goodForUs: boolean }
  /** A search finished: the businesses it found for the first time. */
  'search.finished': { searchId: number; newIds: number[]; scheduled: boolean }
}

const bus = new EventEmitter()
bus.setMaxListeners(20)

export function emitEvent<K extends keyof AppEvents>(name: K, payload: AppEvents[K]): void {
  // Excluded leads ("never pitch") never reach Telegram, webhooks or other listeners.
  const bid = (payload as { businessId?: number }).businessId
  if (typeof bid === 'number' && isExcluded(bid)) return
  // Listeners must never break the database write that announced the event.
  setImmediate(() => {
    try {
      bus.emit(name, payload)
    } catch {
      /* ignored */
    }
  })
}

export function onEvent<K extends keyof AppEvents>(name: K, fn: (payload: AppEvents[K]) => void): void {
  bus.on(name, fn)
}
