// The app's own hidden browser windows. Each kind of scraping has its own
// persistent session (cookies, logins), separate from the owner's Chrome.

import { app, BrowserWindow, session, type Session } from 'electron'
import { getSettings } from '../settings'
import { log } from '../logger'

export type Partition = 'persist:maps' | 'persist:web' | 'persist:instagram' | 'persist:reviews'

const TITLES: Record<Partition, string> = {
  'persist:maps': 'NextLead – Google Maps browser',
  'persist:web': 'NextLead – Website browser',
  'persist:instagram': 'NextLead – Instagram browser',
  'persist:reviews': 'NextLead – Google reviews browser'
}

const windows = new Map<Partition, BrowserWindow>()
let quitting = false
app.on('before-quit', () => (quitting = true))

/** A normal desktop Chrome user-agent (without "Electron"), so sites show their normal pages. */
export function defaultUserAgent(): string {
  const platform =
    process.platform === 'win32'
      ? 'Windows NT 10.0; Win64; x64'
      : process.platform === 'darwin'
        ? 'Macintosh; Intel Mac OS X 10_15_7'
        : 'X11; Linux x86_64'
  const major = process.versions.chrome.split('.')[0]
  return `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`
}

const customProxy = new WeakSet<Session>()

async function configureSession(ses: Session): Promise<void> {
  const { userAgent, proxy } = getSettings().scraping
  ses.setUserAgent(userAgent.trim() || defaultUserAgent(), 'en-US,en')
  if (proxy.trim()) {
    await ses.setProxy({ proxyRules: proxy.trim() })
    customProxy.add(ses)
  } else if (customProxy.has(ses)) {
    // Back to the computer's normal network settings.
    await ses.setProxy({ mode: 'system' })
    customProxy.delete(ses)
  }
}

export async function getWindow(partition: Partition): Promise<BrowserWindow> {
  const existing = windows.get(partition)
  if (existing && !existing.isDestroyed()) return existing

  const ses = session.fromPartition(partition)
  await configureSession(ses)
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 900,
    title: TITLES[partition],
    autoHideMenuBar: true,
    webPreferences: {
      partition,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep working at full speed while hidden.
      backgroundThrottling: false
    }
  })
  win.webContents.setAudioMuted(true)
  // Pop-ups from scraped pages are never opened.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  // Closing the window only hides it, so a running job keeps its browser.
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('page-title-updated', (e) => e.preventDefault())
  // The debugger can only attach once a page is loaded.
  await win.loadURL('about:blank')
  windows.set(partition, win)
  log.info(`Browser window ready: ${partition}`)
  return win
}

/** The window if it has been opened in this session (never creates one). */
export function existingWindow(partition: Partition): BrowserWindow | null {
  const win = windows.get(partition)
  return win && !win.isDestroyed() ? win : null
}

export function showWindow(partition: Partition, visible: boolean): void {
  const win = windows.get(partition)
  if (!win || win.isDestroyed()) return
  if (visible) {
    win.show()
    win.focus()
  } else {
    win.hide()
  }
}

export function isWindowVisible(partition: Partition): boolean {
  const win = windows.get(partition)
  return !!win && !win.isDestroyed() && win.isVisible()
}

/** Re-apply user-agent / proxy after settings change. */
export async function refreshSessions(): Promise<void> {
  for (const partition of windows.keys()) await configureSession(session.fromPartition(partition))
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function randomBetween(minSec: number, maxSec: number): number {
  const lo = Math.max(0, Math.min(minSec, maxSec))
  const hi = Math.max(lo, maxSec)
  return Math.round((lo + Math.random() * (hi - lo)) * 1000)
}
