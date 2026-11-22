// "Draw my mascot with AI": a short description → one silhouette path + eye placement,
// checked by open-bot-avatar's validator. No AI key → a plain message (pick a shape or upload an SVG).
import { z } from 'zod'
import { validateAvatar, type AvatarDefinition } from 'open-bot-avatar'
import { aiActive, callJson } from './client'

const Shape = z.object({
  name: z.string(),
  path: z.string(),
  eyes: z.object({ x: z.number(), y: z.number(), spacing: z.number(), scale: z.number() })
})
const shapeSchema = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    path: { type: 'string' },
    eyes: {
      type: 'object',
      properties: { x: { type: 'number' }, y: { type: 'number' }, spacing: { type: 'number' }, scale: { type: 'number' } },
      required: ['x', 'y', 'spacing', 'scale']
    }
  },
  required: ['name', 'path', 'eyes']
}

export function drawPrompt(description: string, problem?: string): string {
  return [
    'Design a cute, simple mascot silhouette for a desktop app.',
    `It should look like: ${description}`,
    'Rules:',
    '- ONE SVG path "d" string in a 0 0 100 100 viewBox, using only M, L, C, Q, A, Z commands with absolute coordinates.',
    '- The shape is a single filled silhouette (nonzero fill). Keep it chunky and recognisable at 40 pixels; fill about 70-85% of the box, centred.',
    '- No text, no gradients, no strokes, no separate parts floating apart.',
    '- Place a pair of eyes on the "face" area: eyes.x / eyes.y = centre of the pair, spacing 12-22, scale 0.8-1.3. Eyes must sit inside the silhouette.',
    '- name: a short name for the shape (2-3 words).',
    problem ? `Your last try was rejected: ${problem}. Fix it.` : ''
  ].join('\n')
}

export async function drawMascot(description: string): Promise<{ ok: true; definition: AvatarDefinition } | { ok: false; error: string }> {
  const d = description.trim().slice(0, 200)
  if (!d) return { ok: false, error: 'Describe your mascot first (for example “a smiling tooth with a crown”).' }
  if (!(await aiActive()))
    return { ok: false, error: 'Drawing with AI needs an AI model (Settings → AI models). Without one, pick a ready-made shape or upload an SVG outline.' }
  let problem: string | undefined
  for (let i = 0; i < 2; i++) {
    try {
      const r = await callJson({ label: 'Mascot drawing', parts: [{ text: drawPrompt(d, problem) }], schema: Shape, jsonSchema: shapeSchema })
      const v = validateAvatar({ version: 1, id: 'custom', name: r.name.slice(0, 40) || 'My shape', body: { path: r.path }, eyes: r.eyes })
      if (v.ok) return { ok: true, definition: v.value }
      problem = v.errors.join('; ')
    } catch (err) {
      return { ok: false, error: `The AI could not draw it: ${(err as Error).message}` }
    }
  }
  return { ok: false, error: `The AI's drawing did not work (${problem}). Try a simpler description, or upload an SVG.` }
}
