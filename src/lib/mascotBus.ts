// Tiny event bus so any screen can make the mascot react (no data is stored here).
import type { AvatarState } from 'open-bot-avatar'

export type MascotEvent =
  | { type: 'agent'; state: AvatarState; waiting?: number }
  | { type: 'nod' }
  | { type: 'celebrate' }
  | { type: 'talk'; on: boolean }

const target = new EventTarget()

export function emitMascot(e: MascotEvent): void {
  target.dispatchEvent(new CustomEvent('m', { detail: e }))
}

export function onMascot(fn: (e: MascotEvent) => void): () => void {
  const h = (ev: Event) => fn((ev as CustomEvent<MascotEvent>).detail)
  target.addEventListener('m', h)
  return () => target.removeEventListener('m', h)
}
