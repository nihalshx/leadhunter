// App entry point: starts logging and the database, then opens the main window.

import { initAutoBackup } from './autoBackup'
import path from 'node:path'
import { app, BrowserWindow, desktopCapturer, Menu, nativeTheme, session, shell, systemPreferences } from 'electron'
import { initLogger, log } from './logger'
import { closeDatabase, openDatabase } from './db'
import { getSettings } from './settings'
import { registerIpc } from './ipc'
import { initJobs } from './jobs/runner'
import { initBackgroundWork } from './tasks'
import { startReminders } from './reminders'
import { initRemoteSelectors } from './scrapers/remoteSelectors'
import { startSheetsTimer } from './sheets'
import { initSchedules } from './schedules'
import { initWebhooks } from './webhooks'
import { initTelegram } from './telegram'
import { initMcp, stopMcp } from './mcp'
import { recoverMeetings } from './meetings'
import { initUpdates } from './updates'
import { stopLocalAi } from './ai/local'
import { rescoreAll } from './db/crm'
import { nominatimUserAgent } from './scrapers/geocode'
import { handleMediaProtocol, registerMediaScheme } from './media'
import { migrateFromLeadHunter } from './migrateData'
import { applyDesktopSettings, handleWindowClose, initDesktop, showWindow, startedHidden } from './desktop'

registerMediaScheme()

let mainWindow: BrowserWindow | null = null

// The app used to be called "Lead Hunter": bring its data over once (before anything opens it).
const migrationNote = migrateFromLeadHunter()

// Only one copy of the app at a time (two copies writing the same database is risky).
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => showWindow())
  app.whenReady().then(start).catch((err) => {
    log.error('Startup failed', err)
    app.quit()
  })
}

process.on('uncaughtException', (err) => log.error('Uncaught exception', err))
process.on('unhandledRejection', (err) => log.error('Unhandled promise rejection', err))

function applyTheme(): void {
  nativeTheme.themeSource = getSettings().theme
}

async function start(): Promise<void> {
  const userData = app.getPath('userData')
  initLogger(path.join(userData, 'logs'))
  if (migrationNote) log.info(migrationNote)
  log.info(`NextLead ${app.getVersion()} starting on ${process.platform} (Electron ${process.versions.electron})`)

  openDatabase(userData)
  handleMediaProtocol()
  recoverMeetings()
  applyTheme()
  initRemoteSelectors()
  initJobs()
  initBackgroundWork()
  startReminders()
  startSheetsTimer()
  initSchedules()
  initWebhooks()
  initTelegram()
  initAutoBackup()
  initMcp()
  initUpdates()
  // `npm run eval`: score the agent against tests/agent-evals.json with the chosen model, then quit.
  if (process.argv.includes('--run-evals')) {
    void import('./ai/evals').then(({ runAgentEvals }) =>
      runAgentEvals()
        .then((r) => console.log(r))
        .catch((e) => console.error(e))
        .finally(() => app.quit())
    )
  }
  // Support/diagnostics: NEXTLEAD_SELFTEST=localai checks the offline AI in the installed app and logs the result.
  if (process.env.NEXTLEAD_SELFTEST === 'localai') {
    void import('./ai/client').then(({ testKey }) => testKey().then((r) => log.info(`Self-test offline AI: ${r.ok ? 'OK' : 'FAILED'} — ${r.message}`)))
  }
  // Refresh every lead's score and template pitch (picks up rule improvements; local and fast).
  setTimeout(() => {
    try {
      const started = Date.now()
      const n = rescoreAll()
      if (n) log.info(`Re-scored ${n} leads in ${Date.now() - started} ms`)
    } catch (err) {
      log.error('Re-scoring failed', err)
    }
  }, 1500)
  registerIpc(() => {
    applyTheme()
    applyDesktopSettings()
  })
  identifyMapTileRequests()
  allowMicrophoneForVoiceNotes()
  buildMenu()
  const hidden = startedHidden()
  createMainWindow(!hidden)
  initDesktop({ getWindow: () => mainWindow, createWindow: () => createMainWindow(true) })
  if (hidden) log.info('Started at login: running in the tray')

  app.on('activate', () => showWindow())
}

function createMainWindow(visible = true): void {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'NextLead',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0f17' : '#f7f8fa',
    autoHideMenuBar: true,
    // Windows/Linux window + taskbar icon (macOS uses the app bundle's icon).
    icon: process.platform === 'darwin' ? undefined : path.join(app.getAppPath(), 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => {
    if (visible) mainWindow?.show()
  })
  mainWindow.on('close', (e) => mainWindow && handleWindowClose(mainWindow, e))
  mainWindow.on('closed', () => (mainWindow = null))

  // Links to websites open in the owner's normal browser, never inside the app.
  // tel: and WhatsApp links go to the system (phone app / WhatsApp).
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|tel:|mailto:)/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault()
      if (/^(https?:|tel:|mailto:)/i.test(url)) void shell.openExternal(url)
    }
  })
  mainWindow.webContents.on('render-process-gone', (_e, details) =>
    log.error('Window crashed', details)
  )

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

// Voice notes: our own screens may use the microphone (audio only); nothing else may.
function allowMicrophoneForVoiceNotes(): void {
  const ours = (url: string) => url.startsWith('file://') || (!!process.env.ELECTRON_RENDERER_URL && url.startsWith(process.env.ELECTRON_RENDERER_URL))
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const audioOnly = permission === 'media' && (details as { mediaTypes?: string[] }).mediaTypes?.every((t) => t === 'audio')
    if (audioOnly && ours(wc.getURL())) {
      if (process.platform === 'darwin') void systemPreferences.askForMediaAccess('microphone').then(callback)
      else callback(true)
      return
    }
    // Meeting recordings: the computer's sound (the other people on a Zoom/Meet call).
    if (permission === 'display-capture' && ours(wc.getURL())) return callback(true)
    callback(false)
  })
  // Meeting recordings ask for "screen + system sound"; only the sound is kept (the picture is
  // stopped at once). Windows and macOS 14.2+ give the call's sound; elsewhere NextLead uses the
  // microphone only.
  session.defaultSession.setDisplayMediaRequestHandler(
    (request, callback) => {
      if (!ours(request.frame?.url ?? '')) return callback({})
      void desktopCapturer
        .getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
        .then((sources) => (sources[0] ? callback({ video: sources[0], audio: 'loopback' }) : callback({})))
        .catch(() => callback({}))
    },
    { useSystemPicker: false }
  )
}

// OpenStreetMap's tile servers ask apps to identify themselves with a User-Agent.
function identifyMapTileRequests(): void {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://tile.openstreetmap.org/*', 'https://*.tile.openstreetmap.org/*'] },
    (details, callback) => {
      details.requestHeaders['User-Agent'] = nominatimUserAgent()
      callback({ requestHeaders: details.requestHeaders })
    }
  )
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        { label: 'Open logs folder', click: () => void shell.openPath(path.join(app.getPath('userData'), 'logs')) },
        { label: 'Open data folder', click: () => void shell.openPath(app.getPath('userData')) }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('will-quit', () => {
  log.info('NextLead closing')
  stopLocalAi()
  void stopMcp()
  closeDatabase()
})
