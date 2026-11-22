// "My mascot": the user's own animated character for the Agent (open-bot-avatar, MIT).
// Each user picks a shape (16 ready-made, an uploaded SVG outline, or one drawn by AI), names it,
// and sets every detail. Several can be saved; one is active.
import { examples, validateAvatar, type AvatarDefinition, type AvatarMood } from 'open-bot-avatar'
import { EXTRA_SHAPES } from './mascotShapes'

export const MASCOT_SHAPES: AvatarDefinition[] = [...EXTRA_SHAPES.slice(0, 2), ...examples, ...EXTRA_SHAPES.slice(2)]

export interface MascotConfig {
  id: string
  /** The name the user gives it, e.g. "Kuttan". */
  name: string
  /** A ready-made shape id, or 'custom'. */
  shapeId: string
  /** Uploaded or AI-drawn shape (when shapeId is 'custom'). */
  custom: AvatarDefinition | null
  /** Body colour (#rrggbb), or 'theme' = black in light mode, white in dark mode (brand). */
  color: string
  /** Eye colour (#rrggbb), or 'auto' = dark eyes on light bodies, light eyes on dark bodies. */
  eyeColor: string
  /** 0 flat … 14 chunky (6 natural). */
  depth: number
  /** Resting mood. */
  mood: AvatarMood
  /** Resting turn (radians) left/right and tilt up/down. */
  yaw: number
  pitch: number
  /** Eyes (and body) follow the mouse. */
  followPointer: boolean
  /** No movement (also on when the computer asks for reduced motion). */
  calm: boolean
  /** Floating mascot size. */
  size: 'sm' | 'md' | 'lg'
  /** Where it shows. */
  show: { agent: boolean; jobs: boolean; greeting: boolean }
  /** Interactive behaviour. */
  play: {
    /** Click / poke: it bounces; three quick pokes make it spin. */
    poke: boolean
    /** Drag it to turn it around (in the Agent and the studio); drag the floating one to move it. */
    drag: boolean
    /** When you are away it looks around, then dozes off; it wakes up with a hop. */
    idleLife: boolean
    /** Reacts to what you do: nods when a call is logged, celebrates a Won lead. */
    reactions: boolean
  }
}

export interface MascotSettings {
  enabled: boolean
  activeId: string
  list: MascotConfig[]
}

export const DEFAULT_MASCOT: MascotConfig = {
  id: 'default',
  name: 'Nexi',
  shapeId: 'sprout',
  custom: null,
  color: 'theme',
  eyeColor: 'auto',
  depth: 6,
  mood: 'neutral',
  yaw: 0,
  pitch: 0,
  followPointer: true,
  calm: false,
  size: 'md',
  show: { agent: true, jobs: true, greeting: true },
  play: { poke: true, drag: true, idleLife: true, reactions: true }
}

export const DEFAULT_MASCOTS: MascotSettings = { enabled: true, activeId: 'default', list: [DEFAULT_MASCOT] }

export function shapeOf(m: MascotConfig): AvatarDefinition {
  if (m.shapeId === 'custom' && m.custom && validateAvatar(m.custom).ok) return m.custom
  return MASCOT_SHAPES.find((s) => s.id === m.shapeId) ?? MASCOT_SHAPES.find((s) => s.id === 'sprout')!
}

export function activeMascot(s: MascotSettings | undefined): MascotConfig | null {
  if (!s?.enabled || !s.list.length) return null
  return s.list.find((m) => m.id === s.activeId) ?? s.list[0]
}

const hex = (c: string) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c)

/** Relative brightness 0 (black) … 1 (white). */
export function brightness(c: string): number {
  let h = c.replace('#', '')
  if (h.length === 3) h = h.split('').map((x) => x + x).join('')
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Colours to draw with, for light or dark mode. */
export function mascotColors(m: MascotConfig, dark: boolean): { color: string; eyeColor: string } {
  const color = m.color === 'theme' || !hex(m.color) ? (dark ? '#f5f5f5' : '#111111') : m.color
  const eyeColor = m.eyeColor !== 'auto' && hex(m.eyeColor) ? m.eyeColor : brightness(color) < 0.45 ? '#f5f5f5' : '#151515'
  return { color, eyeColor }
}

/** Desktop notification title from the user's mascot ("Nexi: Callback: Ravi"), or the plain title. */
export function mascotTitle(s: MascotSettings | undefined, title: string): string {
  const m = activeMascot(s)
  const name = m?.name?.trim()
  return name ? `${name}: ${title}` : title
}

export const MASCOT_PX = { sm: 44, md: 56, lg: 76 } as const

/** Clean up a mascot from a file / the UI (anything missing gets the default). */
export function cleanMascot(raw: unknown): MascotConfig | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<MascotConfig>
  const custom = r.custom && validateAvatar(r.custom).ok ? (validateAvatar(r.custom) as { ok: true; value: AvatarDefinition }).value : null
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d)
  return {
    ...DEFAULT_MASCOT,
    id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : Math.random().toString(36).slice(2, 10),
    name: (typeof r.name === 'string' ? r.name.trim().slice(0, 24) : '') || DEFAULT_MASCOT.name,
    shapeId: r.shapeId === 'custom' && custom ? 'custom' : MASCOT_SHAPES.some((s) => s.id === r.shapeId) ? String(r.shapeId) : DEFAULT_MASCOT.shapeId,
    custom,
    color: typeof r.color === 'string' && (r.color === 'theme' || hex(r.color)) ? r.color : 'theme',
    eyeColor: typeof r.eyeColor === 'string' && (r.eyeColor === 'auto' || hex(r.eyeColor)) ? r.eyeColor : 'auto',
    depth: num(r.depth, 0, 14, 6),
    mood: r.mood === 'happy' ? 'happy' : 'neutral',
    yaw: num(r.yaw, -1.2, 1.2, 0),
    pitch: num(r.pitch, -0.6, 0.6, 0),
    followPointer: r.followPointer !== false,
    calm: !!r.calm,
    size: r.size === 'sm' || r.size === 'lg' ? r.size : 'md',
    show: { ...DEFAULT_MASCOT.show, ...(r.show ?? {}) },
    play: { ...DEFAULT_MASCOT.play, ...(r.play ?? {}) }
  }
}

/** Shape from points of an outline (any size): fitted into the 0..100 box. Eyes default to the upper middle. */
export function definitionFromPoints(name: string, rings: { x: number; y: number }[][]): AvatarDefinition | { error: string } {
  const pts = rings.flat()
  if (pts.length < 6) return { error: 'The outline is too small or empty.' }
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const span = Math.max(maxX - minX, maxY - minY) || 1
  const k = 84 / span
  const ox = 50 - ((minX + maxX) / 2 - minX) * k
  const oy = 50 - ((minY + maxY) / 2 - minY) * k
  const f = (n: number) => Math.round(n * 10) / 10
  const path = rings
    .filter((r) => r.length >= 3)
    .map((r) => `M${r.map((p) => `${f(ox + (p.x - minX) * k)} ${f(oy + (p.y - minY) * k)}`).join(' L')} Z`)
    .join(' ')
  const def: AvatarDefinition = { version: 1, id: 'custom', name: name || 'My shape', body: { path }, eyes: { x: 50, y: 42, spacing: 16, scale: 1 } }
  const v = validateAvatar(def)
  return v.ok ? v.value : { error: v.errors.join('; ') }
}
