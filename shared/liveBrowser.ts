// Live browser panel: the app's hidden browsers shown inside NextLead.

export type LiveBrowserWhich = 'maps' | 'web' | 'instagram'

export const LIVE_BROWSER_LABELS: Record<LiveBrowserWhich, string> = {
  maps: 'Google Maps',
  web: 'Websites',
  instagram: 'Instagram'
}

export interface LiveBrowserFrame {
  which: LiveBrowserWhich
  /** JPEG, base64. */
  data: string
  /** Page size in CSS pixels (the picture is scaled to fit). */
  width: number
  height: number
  url: string
}

export type LiveBrowserInput =
  | { kind: 'mouse'; type: 'mousePressed' | 'mouseReleased' | 'mouseMoved'; x: number; y: number; buttons?: number; clickCount?: number }
  | { kind: 'wheel'; x: number; y: number; deltaX: number; deltaY: number }
  | { kind: 'text'; text: string }
  | { kind: 'key'; key: string; code: string; modifiers?: number }
  | { kind: 'nav'; action: 'back' | 'reload' }
