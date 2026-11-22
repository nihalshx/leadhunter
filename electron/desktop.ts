// Desktop integration (ideas from Frigade's Yogurt): tray icon and menu, keep running in the
// tray when the window is closed, start at login, the morning "today" notification, and
// alerts when a search finishes or needs the owner.

import { weeklyReport } from './report'
import path from 'node:path'
import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from 'electron'
import { getDb } from './db'
import { todayLocal } from './db/crm'
import { getSettings } from './settings'
import { mascotTitle } from '@shared/mascot'
import { log } from './logger'
import { todayPlan, todaySentence } from './today'
import { telegramAlert } from './telegram'

let tray: Tray | null = null
let quitting = false
let toldAboutTray = false
let getWindow: () => BrowserWindow | null = () => null
let createWindow: () => void = () => {}

const DIGEST_KEY = 'digest_last_shown'

/** Started from "open at login": stay in the tray instead of showing the window. */
export function startedHidden(): boolean {
  if (process.argv.includes('--hidden')) return true
  return process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin === true
}

/** Before quitting to install an update: don't hide to the tray. */
export function markQuitting(): void {
  quitting = true
}

export function isQuitting(): boolean {
  return quitting
}

/** Show the main window (creating it if needed), optionally on a screen such as '/calls'. */
export function showWindow(route?: string): void {
  let win = getWindow()
  if (!win || win.isDestroyed()) {
    createWindow()
    win = getWindow()
  }
  if (!win) return
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
  if (route) {
    const send = () => win!.webContents.send('app:navigate', route)
    if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
    else send()
  }
}

function iconPath(): string {
  return path.join(app.getAppPath(), 'build', 'icon.png')
}

function notify(title: string, body: string, route?: string): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title: mascotTitle(getSettings().mascot, title), body, icon: process.platform === 'darwin' ? undefined : iconPath(), silent: false })
  n.on('click', () => showWindow(route))
  n.show()
}

// ---------- Tray ----------

function trayMenu(): Menu {
  let line = 'Nothing due today'
  try {
    line = todaySentence() ?? line
  } catch {
    /* database not ready yet */
  }
  return Menu.buildFromTemplate([
    { label: 'Open NextLead', click: () => showWindow() },
    { label: line, enabled: true, click: () => showWindow('/calls') },
    { type: 'separator' },
    { label: 'Start calling', click: () => showWindow('/calls') },
    { label: 'New search', click: () => showWindow('/search') },
    { type: 'separator' },
    {
      label: 'Quit NextLead',
      click: () => {
        quitting = true
        app.quit()
      }
    }
  ])
}

function refreshTray(): void {
  if (!tray || tray.isDestroyed()) return
  tray.setContextMenu(trayMenu())
  let tip = 'NextLead'
  try {
    const s = todaySentence()
    if (s) tip += `\n${s}`
  } catch {
    /* ignore */
  }
  tray.setToolTip(tip)
}

function createTray(): void {
  if (tray) return
  try {
    const size = process.platform === 'darwin' ? 18 : 16
    const image = nativeImage.createFromPath(iconPath()).resize({ width: size, height: size, quality: 'best' })
    tray = new Tray(image)
    tray.on('click', () => showWindow())
    refreshTray()
  } catch (err) {
    log.warn('Tray icon could not be created', err)
    tray = null
  }
}

// ---------- Settings ----------

/** Apply desktop settings (called at start and whenever settings are saved). */
export function applyDesktopSettings(): void {
  const s = getSettings().desktop
  if (process.platform === 'win32' || process.platform === 'darwin') {
    try {
      app.setLoginItemSettings({ openAtLogin: s.startAtLogin, args: ['--hidden'] })
    } catch (err) {
      log.warn('Could not change "start at login"', err)
    }
  }
  refreshTray()
}

// ---------- Morning digest ----------

function digestDue(now = new Date()): boolean {
  const s = getSettings().desktop
  if (!s.dailyDigest && !getSettings().telegram.digest) return false
  const [h, m] = (s.digestTime || '09:00').split(':').map(Number)
  const minutes = now.getHours() * 60 + now.getMinutes()
  if (minutes < (h || 0) * 60 + (m || 0)) return false
  const last = getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(DIGEST_KEY) as string | undefined
  return last !== todayLocal()
}

export function checkDigest(force = false): void {
  try {
    if (!force && !digestDue()) return
    getDb()
      .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
      .run(DIGEST_KEY, todayLocal())
    const plan = todayPlan()
    const sentence = todaySentence(plan)
    if (!sentence) return
    const top = plan.hotLeads[0]
    if (getSettings().desktop.dailyDigest) notify('Your NextLead day', sentence + (top ? `\nTop new lead: ${top.name} (${top.score})` : ''), '/calls')
    telegramAlert('digest', 'Your NextLead day', sentence)
    log.info(`Morning digest shown: ${sentence}`)
  } catch (err) {
    log.warn('Morning digest failed', err)
  }
}

// ---------- Weekly report (Monday morning) ----------

const WEEKLY_KEY = 'weekly_report_sent'

/** Once a week, after the reminder time on the first day NextLead runs that week: last week's report. */
export function checkWeekly(force = false): void {
  try {
    const s = getSettings()
    if (!force && !s.desktop.weeklyReport && !s.telegram.weekly) return
    const now = new Date()
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7))
    const key = `${monday.getFullYear()}-${monday.getMonth() + 1}-${monday.getDate()}`
    const [h, m] = (s.desktop.digestTime || '09:00').split(':').map(Number)
    if (!force && now.getHours() * 60 + now.getMinutes() < (h || 0) * 60 + (m || 0)) return
    const db = getDb()
    if (!force && db.prepare('SELECT value FROM settings WHERE key = ?').pluck().get(WEEKLY_KEY) === key) return
    db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(WEEKLY_KEY, key)
    const r = weeklyReport(1)
    // Nothing happened and nothing is planned: no need to bother anyone.
    if (!force && !r.now.calls && !r.now.meetings && !r.now.newLeads && !r.followUpsNextWeek) return
    if (s.desktop.weeklyReport) notify(`Your week in NextLead (${r.label})`, r.highlights.slice(0, 3).join(' '), '/')
    telegramAlert('weekly', `Your week (${r.label})`, r.highlights.map((x) => `• ${x}`).join('\n'))
    log.info(`Weekly report sent for ${r.label}`)
  } catch (err) {
    log.warn('Weekly report failed', err)
  }
}

// ---------- Job alerts ----------

/** A search finished or needs the owner. Shown only while the window isn't in front. */
export function jobAlert(kind: 'done' | 'attention', title: string, body: string): void {
  telegramAlert('search', title, body)
  try {
    if (!getSettings().desktop.jobAlerts) return
    const win = getWindow()
    if (win && !win.isDestroyed() && win.isVisible() && win.isFocused()) return
    notify(title, body, '/jobs')
    refreshTray()
  } catch (err) {
    log.warn('Job alert failed', err)
  }
}

/** Results of a schedule: shown even while the window is in front (they're the point). */
export function notifyAlways(title: string, body: string, route?: string): void {
  telegramAlert('schedule', title, body)
  try {
    if (!getSettings().desktop.jobAlerts) return
    notify(title, body, route)
    refreshTray()
  } catch (err) {
    log.warn('Notification failed', err)
  }
}

// ---------- Start ----------

export function initDesktop(opts: { getWindow: () => BrowserWindow | null; createWindow: () => void }): void {
  getWindow = opts.getWindow
  createWindow = opts.createWindow
  if (process.platform === 'win32') app.setAppUserModelId('com.codifykit.nextlead')
  createTray()
  applyDesktopSettings()
  app.on('before-quit', () => {
    quitting = true
  })
  // Check the morning digest shortly after start (the laptop was just opened) and every minute.
  setTimeout(() => checkDigest(), 20_000)
  setInterval(() => {
    checkDigest()
    checkWeekly()
    refreshTray()
  }, 60_000).unref?.()
}

/** Window close: hide to the tray instead of quitting (when the setting is on). */
export function handleWindowClose(win: BrowserWindow, event: Electron.Event): void {
  if (quitting || !tray || !getSettings().desktop.closeToTray) return
  event.preventDefault()
  win.hide()
  if (!toldAboutTray) {
    toldAboutTray = true
    notify('NextLead is still running', 'Searches and reminders keep going. Find NextLead in the tray; right-click it and choose Quit to close it completely.')
  }
}
