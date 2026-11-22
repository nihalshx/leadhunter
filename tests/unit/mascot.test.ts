import { describe, expect, it } from 'vitest'
import { validateAvatar } from 'open-bot-avatar'
import { DEFAULT_MASCOTS, MASCOT_SHAPES, activeMascot, cleanMascot, definitionFromPoints, mascotColors, mascotTitle, shapeOf } from '../../shared/mascot'
import { drawPrompt } from '../../electron/ai/mascotDraw'

describe('mascot', () => {
  it('has 16 valid shapes with unique ids', () => {
    expect(MASCOT_SHAPES.length).toBe(16)
    expect(new Set(MASCOT_SHAPES.map((s) => s.id)).size).toBe(16)
    for (const s of MASCOT_SHAPES) expect(validateAvatar(s).ok, s.id).toBe(true)
  })
  it('cleans bad input to safe values', () => {
    const m = cleanMascot({ name: '  Kuttan the very long name here ', shapeId: 'nope', color: 'red', depth: 99, yaw: -9, size: 'xl', play: { poke: false } })!
    expect(m.name).toBe('Kuttan the very long nam')
    expect(m.shapeId).toBe('sprout')
    expect(m.color).toBe('theme')
    expect(m.depth).toBe(14)
    expect(m.yaw).toBe(-1.2)
    expect(m.size).toBe('md')
    expect(m.play.poke).toBe(false)
    expect(m.play.drag).toBe(true)
    expect(cleanMascot('x')).toBeNull()
    expect(cleanMascot({ shapeId: 'custom', custom: { bad: 1 } })!.shapeId).toBe('sprout')
  })
  it('picks brand colours and readable eyes', () => {
    const m = cleanMascot({})!
    expect(mascotColors(m, false)).toEqual({ color: '#111111', eyeColor: '#f5f5f5' })
    expect(mascotColors(m, true)).toEqual({ color: '#f5f5f5', eyeColor: '#151515' })
    expect(mascotColors({ ...m, color: '#ffeb3b' }, false).eyeColor).toBe('#151515')
    expect(mascotColors({ ...m, color: '#1e3a8a', eyeColor: '#ff0000' }, false).eyeColor).toBe('#ff0000')
  })
  it('turns an outline into a valid shape', () => {
    const square = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ({ x: [0, 50, 100, 100, 100, 50, 0, 0][i] + 300, y: [0, 0, 0, 50, 100, 100, 100, 50][i] + 20 }))
    const d = definitionFromPoints('Box', [square])
    expect('error' in d).toBe(false)
    if (!('error' in d)) {
      expect(validateAvatar(d).ok).toBe(true)
      expect(shapeOf({ ...cleanMascot({})!, shapeId: 'custom', custom: d }).name).toBe('Box')
    }
    expect('error' in definitionFromPoints('x', [[{ x: 1, y: 1 }]])).toBe(true)
  })
  it('names notifications and respects off', () => {
    expect(mascotTitle(DEFAULT_MASCOTS, 'Callback: Ravi')).toBe('Nexi: Callback: Ravi')
    expect(mascotTitle({ ...DEFAULT_MASCOTS, enabled: false }, 'Hi')).toBe('Hi')
    expect(activeMascot({ ...DEFAULT_MASCOTS, activeId: 'gone' })?.id).toBe('default')
  })
  it('asks the AI for one path in the 100 box', () => {
    expect(drawPrompt('a tooth')).toMatch(/0 0 100 100/)
    expect(drawPrompt('a tooth', 'path out of bounds')).toMatch(/rejected: path out of bounds/)
  })
})
