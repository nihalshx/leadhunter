// Extra mascot shapes (NextLead's own, 0 0 100 100 box), next to the 7 that come with open-bot-avatar.
import type { AvatarDefinition } from 'open-bot-avatar'

const shape = (id: string, name: string, path: string, x: number, y: number, spacing: number, scale = 1): AvatarDefinition => ({
  version: 1,
  id,
  name,
  body: { path },
  eyes: { x, y, spacing, scale }
})

export const EXTRA_SHAPES: AvatarDefinition[] = [
  shape('ghost', 'Ghost', 'M20 90 V45 C20 20 35 8 50 8 C65 8 80 20 80 45 V90 L71 82 L62 90 L53 82 L44 90 L35 82 L27 90 Z', 50, 40, 16),
  shape('tooth', 'Tooth', 'M30 12 C40 12 44 18 50 18 C56 18 60 12 70 12 C84 12 90 26 86 42 C83 54 79 60 77 74 C75 88 70 92 66 92 C60 92 58 80 55 70 C53 64 47 64 45 70 C42 80 40 92 34 92 C30 92 25 88 23 74 C21 60 17 54 14 42 C10 26 16 12 30 12 Z', 50, 38, 16),
  shape('heart', 'Heart', 'M50 88 C30 72 10 58 10 36 C10 22 21 12 33 12 C41 12 47 17 50 23 C53 17 59 12 67 12 C79 12 90 22 90 36 C90 58 70 72 50 88 Z', 50, 42, 16),
  shape('cat', 'Cat', 'M20 30 L22 8 L40 22 C46 20 54 20 60 22 L78 8 L80 30 C88 40 90 50 88 62 C85 80 70 90 50 90 C30 90 15 80 12 62 C10 50 12 40 20 30 Z', 50, 52, 20),
  shape('rocket', 'Rocket', 'M50 6 C64 18 70 36 68 58 L80 72 L80 88 L66 80 C62 86 56 90 50 90 C44 90 38 86 34 80 L20 88 L20 72 L32 58 C30 36 36 18 50 6 Z', 50, 42, 12, 0.8),
  shape('star', 'Star', 'M50 6 L62 36 L94 38 L69 58 L78 90 L50 72 L22 90 L31 58 L6 38 L38 36 Z', 50, 52, 12, 0.8),
  shape('cloud', 'Cloud', 'M26 74 C14 74 6 66 6 56 C6 46 14 39 24 39 C26 26 37 18 50 18 C63 18 72 26 75 37 C86 37 94 45 94 56 C94 66 86 74 76 74 Z', 50, 52, 18),
  shape('shop', 'Shop', 'M50 8 L92 44 L82 44 L82 90 L18 90 L18 44 L8 44 Z', 50, 62, 18),
  shape('phone', 'Phone', 'M30 6 H70 C76 6 80 10 80 16 V84 C80 90 76 94 70 94 H30 C24 94 20 90 20 84 V16 C20 10 24 6 30 6 Z', 50, 45, 16)
]
