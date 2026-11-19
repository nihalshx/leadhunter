// Live browser panel (idea from n8n's Nod): shows NextLead's hidden browser inside the app as a
// live picture, and lets the owner take over (click, type, scroll) when Google or Instagram asks
// for a check. NextLead never solves checks itself: the owner does, then clicks "I'm done — continue".
// Uses the browser's own screencast (Chrome DevTools protocol), so nothing extra is installed.

import { BrowserWindow, type WebContents } from 'electron'
import { existingWindow, showWindow, type Partition } from './scrapers/browser'
import { log } from './logger'
import type { LiveBrowserInput, LiveBrowserWhich } from '@shared/liveBrowser'

const PARTITIONS: Record<LiveBrowserWhich, Partition> = {
  maps: 'persist:maps',
  web: 'persist:web',
  instagram: 'persist:instagram'
}

interface Stream {
  which: LiveBrowserWhich
  win: BrowserWindow
  viewer: WebContents
  onMessage: (e: unknown, method: string, params: any) => void
  control: boolean
}

let stream: Stream | null = null

async function attach(win: BrowserWindow) {
  const dbg = win.webContents.debugger
  if (!dbg.isAttached()) {
    dbg.attach('1.3')
    // The scrapers expect network events once the debugger is attached.
    await dbg.sendCommand('Network.enable')
  }
  return dbg
}

export function availableBrowsers(): LiveBrowserWhich[] {
  return (Object.keys(PARTITIONS) as LiveBrowserWhich[]).filter((w) => !!existingWindow(PARTITIONS[w]))
}

export async function stopLiveBrowser(): Promise<void> {
  const s = stream
  stream = null
  if (!s || s.win.isDestroyed()) return
  const dbg = s.win.webContents.debugger
  dbg.removeListener('message', s.onMessage)
  // Leave the debugger attached: the scrapers use it too.
  await dbg.sendCommand('Page.stopScreencast').catch(() => undefined)
}

export async function startLiveBrowser(which: LiveBrowserWhich, viewer: WebContents): Promise<{ ok: boolean; url: string | null }> {
  await stopLiveBrowser()
  const win = existingWindow(PARTITIONS[which])
  if (!win) return { ok: false, url: null }
  const dbg = await attach(win)
  const onMessage = (_e: unknown, method: string, params: any) => {
    if (method !== 'Page.screencastFrame' || stream?.win !== win) return
    void dbg.sendCommand('Page.screencastFrameAck', { sessionId: params.sessionId }).catch(() => undefined)
    if (viewer.isDestroyed()) return void stopLiveBrowser()
    viewer.send('livebrowser:frame', {
      which,
      data: params.data as string,
      width: params.metadata?.deviceWidth ?? 0,
      height: params.metadata?.deviceHeight ?? 0,
      url: win.webContents.getURL()
    })
  }
  dbg.on('message', onMessage)
  stream = { which, win, viewer, onMessage, control: false }
  await dbg.sendCommand('Page.enable').catch(() => undefined)
  await dbg.sendCommand('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 1400, maxHeight: 1000, everyNthFrame: 1 })
  log.info(`Live browser panel showing ${which}`)
  return { ok: true, url: win.webContents.getURL() }
}

/** Mouse and keyboard only reach the page while the owner has taken control. */
export function setLiveControl(on: boolean): void {
  if (stream) stream.control = on
}

const KEYCODES: Record<string, number> = {
  Backspace: 8, Tab: 9, Enter: 13, Escape: 27, ' ': 32, PageUp: 33, PageDown: 34, End: 35, Home: 36,
  ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46
}

export async function liveBrowserInput(ev: LiveBrowserInput): Promise<void> {
  const s = stream
  if (!s || !s.control || s.win.isDestroyed()) return
  const dbg = s.win.webContents.debugger
  const send = (method: string, params: object) => dbg.sendCommand(method, params).catch(() => undefined)
  switch (ev.kind) {
    case 'mouse':
      await send('Input.dispatchMouseEvent', {
        type: ev.type,
        x: ev.x,
        y: ev.y,
        button: ev.type === 'mouseMoved' ? (ev.buttons ? 'left' : 'none') : 'left',
        buttons: ev.buttons ?? 0,
        clickCount: ev.type === 'mouseMoved' ? 0 : (ev.clickCount ?? 1)
      })
      break
    case 'wheel':
      await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: ev.x, y: ev.y, deltaX: ev.deltaX, deltaY: ev.deltaY })
      break
    case 'text':
      await send('Input.insertText', { text: ev.text.slice(0, 2000) })
      break
    case 'key': {
      const code = KEYCODES[ev.key] ?? (ev.key.length === 1 ? ev.key.toUpperCase().charCodeAt(0) : 0)
      const base = { key: ev.key, code: ev.code, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code, modifiers: ev.modifiers ?? 0 }
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base })
      if (ev.key === 'Enter') await send('Input.dispatchKeyEvent', { type: 'char', ...base, text: '\r' })
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base })
      break
    }
    case 'nav':
      if (ev.action === 'back' && s.win.webContents.navigationHistory.canGoBack()) s.win.webContents.navigationHistory.goBack()
      if (ev.action === 'reload') s.win.webContents.reload()
      break
  }
}

/** Open the same browser as a separate window (the old way), e.g. for drag-and-drop puzzles. */
export function openLiveBrowserWindow(which: LiveBrowserWhich): void {
  showWindow(PARTITIONS[which], true)
}

/**
 * A job needs the owner (check screen, login, layout change). When NextLead's main window is on
 * screen, the Jobs screen shows the live panel, so the separate window isn't popped up; when the
 * app is in the tray or minimised, show the separate window as before.
 */
export function revealForAttention(partition: Partition): void {
  const main = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL()))
  if (main && main.isVisible() && !main.isMinimized()) return
  showWindow(partition, true)
}
