// Updates (idea and pattern from Frigade's Yogurt). New versions come from the public
// nihalshx/nextlead-releases GitHub page.
//  - Windows: electron-updater downloads the new installer in the background; it installs
//    when you click "Restart to update" (or when you next quit). Never during a running search.
//  - macOS / Linux: Apple only lets signed apps replace themselves, so NextLead checks the
//    latest version and shows a "Download" banner that opens the website.

import { app, BrowserWindow, net } from 'electron'
import { getSettings } from './settings'
import { log } from './logger'
import { isJobRunning } from './jobs/runner'
import { markQuitting } from './desktop'
import type { UpdateStatus } from '@shared/updates'

const EVERY_MS = 4 * 60 * 60 * 1000
const FIRST_CHECK_MS = 60_000
const RELEASES_API = process.env.NEXTLEAD_UPDATE_API || 'https://api.github.com/repos/nihalshx/nextlead-releases/releases/latest'
export const DOWNLOAD_PAGE = 'https://nextlead-sand.vercel.app/#download'

let status: UpdateStatus = { state: 'idle', current: '', version: null, percent: null, error: null, manual: process.platform !== 'win32', checkedAt: null }
let updater: import('electron-updater').AppUpdater | null = null

function emit(patch: Partial<UpdateStatus>): void {
  status = { ...status, ...patch }
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('updates:status', status)
  }
}

export function updateStatus(): UpdateStatus {
  return { ...status, current: app.getVersion() }
}

/** Updates only make sense in an installed copy (not while developing or testing). */
function updatesPossible(): boolean {
  if (process.env.NEXTLEAD_UPDATE_API) return true // tests
  return app.isPackaged && !process.env.NEXTLEAD_NO_UPDATES
}

/** "1.2.10" > "1.2.9" */
export function newer(a: string, b: string): boolean {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => Number(x) || 0)
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => Number(x) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) > (pb[i] ?? 0)
  }
  return false
}

// ---------- macOS / Linux: check and tell ----------

async function checkManual(): Promise<UpdateStatus> {
  emit({ state: 'checking', error: null })
  try {
    const res = await net.fetch(RELEASES_API, { headers: { accept: 'application/vnd.github+json', 'user-agent': `NextLead/${app.getVersion()}` }, signal: AbortSignal.timeout(20_000) })
    if (res.status === 404) return (emit({ state: 'none', checkedAt: new Date().toISOString() }), status)
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
    const data = (await res.json()) as { tag_name?: string; draft?: boolean; prerelease?: boolean }
    const latest = (data.tag_name ?? '').replace(/^v/, '')
    if (latest && !data.draft && !data.prerelease && newer(latest, app.getVersion())) {
      log.info(`Update available: ${latest} (download from the website)`)
      emit({ state: 'available', version: latest, checkedAt: new Date().toISOString() })
    } else emit({ state: 'none', version: null, checkedAt: new Date().toISOString() })
  } catch (err) {
    emit({ state: 'error', error: 'Could not check for updates (no internet?).', checkedAt: new Date().toISOString() })
    log.warn('Update check failed', err)
  }
  return status
}

// ---------- Windows: download and install ----------

async function setupWindowsUpdater(): Promise<void> {
  const { autoUpdater } = await import('electron-updater')
  updater = autoUpdater
  autoUpdater.logger = { info: (m: unknown) => log.info(`[updater] ${m}`), warn: (m: unknown) => log.warn(`[updater] ${m}`), error: (m: unknown) => log.warn(`[updater] ${m}`), debug: () => {} } as any
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  autoUpdater.on('checking-for-update', () => emit({ state: 'checking', error: null }))
  autoUpdater.on('update-not-available', () => emit({ state: 'none', version: null, checkedAt: new Date().toISOString() }))
  autoUpdater.on('update-available', (info) => emit({ state: 'downloading', version: info.version, percent: 0, checkedAt: new Date().toISOString() }))
  autoUpdater.on('download-progress', (p) => emit({ state: 'downloading', percent: Math.round(p.percent) }))
  autoUpdater.on('update-downloaded', (info) => {
    log.info(`Update ${info.version} downloaded; installs on restart`)
    emit({ state: 'ready', version: info.version, percent: 100 })
  })
  autoUpdater.on('error', (err) => {
    log.warn('Update failed', err)
    emit({ state: 'error', error: 'The update could not be downloaded. NextLead will try again later.' })
  })
}

export async function checkForUpdates(): Promise<UpdateStatus> {
  if (!updatesPossible()) return (emit({ state: 'disabled' }), updateStatus())
  if (status.state === 'ready' || status.state === 'downloading') return updateStatus()
  if (process.platform === 'win32' && !process.env.NEXTLEAD_UPDATE_API) {
    try {
      if (!updater) await setupWindowsUpdater()
      await updater!.checkForUpdates()
    } catch (err) {
      log.warn('Update check failed', err)
      emit({ state: 'error', error: 'Could not check for updates (no internet?).', checkedAt: new Date().toISOString() })
    }
    return updateStatus()
  }
  return checkManual()
}

/** "Restart to update" (Windows). Refuses while a search is running. */
export function installUpdate(): { ok: boolean; message: string } {
  if (status.state !== 'ready' || !updater) return { ok: false, message: 'No downloaded update to install yet.' }
  if (isJobRunning()) return { ok: false, message: 'A search is running. Pause it (or let it finish), then restart to update.' }
  log.info(`Restarting to install ${status.version}`)
  markQuitting()
  setImmediate(() => updater!.quitAndInstall(true, true))
  return { ok: true, message: 'Restarting…' }
}

export function initUpdates(): void {
  emit({ current: app.getVersion() })
  if (!updatesPossible()) {
    emit({ state: 'disabled' })
    return
  }
  const run = () => {
    if (getSettings().updates.auto) void checkForUpdates()
  }
  setTimeout(run, process.env.NEXTLEAD_UPDATE_API ? 3_000 : FIRST_CHECK_MS)
  setInterval(run, EVERY_MS).unref?.()
}
