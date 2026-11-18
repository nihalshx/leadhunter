// IPC handlers: the only way the UI can ask the main process to do things.
// Channel names match the shape of `LeadHunterApi` in shared/api.ts.

import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { defaultFileName, loadLeads, writeExport } from './export/excel'
import type { ExportOptions } from '@shared/export'
import { hasKey, testKey } from './ai/gemini'
import { usageToday } from './ai/limiter'
import { aiRunState, startPendingRun, stopPendingRun } from './ai/pending'
import { aiReviewLead, pendingAiLeads } from './ai/review'
import {
  auditInstagramProfile,
  capReached,
  InstagramChallengeError,
  InstagramLoginNeededError,
  InstagramNotFoundError,
  instagramLoggedIn,
  loginStatus,
  logoutInstagram,
  openLoginWindow,
  usernameFromUrl
} from './scrapers/instagram'
import { instagramLinkFor, saveInstagram } from './db/instagram'
import { getDbPath, getSummary } from './db'
import { getLogDir, log } from './logger'
import {
  encryptionAvailable,
  getSecretStatus,
  getSettings,
  resetScoring,
  saveSettings,
  setSecret
} from './settings'
import { SECRET_KEYS, type SecretKey } from '@shared/settings'
import type { AppInfo, FolderKind } from '@shared/api'
import { geocode } from './scrapers/geocode'
import { isWindowVisible, refreshSessions, showWindow } from './scrapers/browser'
import { cancelJob, createJob, pauseJob, resumeJob } from './jobs/runner'
import { listJobLogs, listJobViews } from './db/searches'
import { listLeads } from './db/leads'
import { getLeadDetail, saveWebsiteAudit } from './db/audits'
import { auditWebsite, noWebsiteAudit } from './scrapers/website'
import { callQueue, dashboard, deleteCallLog, logCall, rescoreAll, scoreBusiness, updateCrm } from './db/crm'

function handle(channel: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return await fn(...args)
    } catch (err) {
      log.error(`IPC ${channel} failed`, err)
      throw err
    }
  })
}

export function registerIpc(onSettingsChanged: () => void): void {
  handle('app:info', async (): Promise<AppInfo> => ({
    version: app.getVersion(),
    platform: process.platform,
    userDataPath: app.getPath('userData'),
    dbPath: getDbPath(),
    logsPath: getLogDir(),
    encryptionAvailable: await encryptionAvailable()
  }))

  handle('app:openFolder', async (kind: FolderKind) => {
    const target = kind === 'logs' ? getLogDir() : app.getPath('userData')
    const error = await shell.openPath(target)
    if (error) throw new Error(error)
  })

  handle('settings:get', () => getSettings())
  handle('settings:save', (patch) => {
    const result = saveSettings(patch ?? {})
    if (patch && (patch.scoring || patch.agency)) rescoreAll()
    onSettingsChanged()
    void refreshSessions()
    return result
  })
  handle('settings:resetScoring', () => {
    const result = resetScoring()
    rescoreAll()
    return result
  })

  handle('secrets:status', () => getSecretStatus())
  handle('secrets:set', async (key: SecretKey, value: string | null) => {
    if (!SECRET_KEYS.includes(key)) throw new Error(`Unknown secret: ${key}`)
    await setSecret(key, typeof value === 'string' ? value : null)
    return getSecretStatus()
  })

  handle('db:summary', () => getSummary())

  handle('geocode:search', (query: string) => geocode(String(query ?? '')))

  handle('jobs:create', (input) => createJob(input))
  handle('jobs:list', () => listJobViews())
  handle('jobs:logs', (id: number) => listJobLogs(Number(id)))
  handle('jobs:pause', (id: number) => pauseJob(Number(id)))
  handle('jobs:resume', (id: number) => resumeJob(Number(id)))
  handle('jobs:cancel', (id: number) => cancelJob(Number(id)))
  handle('jobs:showBrowser', (visible: boolean, which?: string) => showWindow(which === 'instagram' ? 'persist:instagram' : 'persist:maps', !!visible))
  handle('jobs:browserVisible', () => isWindowVisible('persist:maps'))

  handle('leads:list', () => listLeads())
  handle('leads:get', (id: number) => getLeadDetail(Number(id)))
  handle('leads:auditWebsite', async (id: number) => {
    const lead = getLeadDetail(Number(id))
    if (!lead) return null
    const region = getSettings().scraping.defaultRegion || 'IN'
    const audit = lead.websiteUrl ? await auditWebsite(lead.websiteUrl, lead.id) : noWebsiteAudit()
    saveWebsiteAudit(lead.id, audit, region)
    scoreBusiness(lead.id)
    return getLeadDetail(lead.id)
  })

  handle('crm:update', (id: number, patch) => {
    updateCrm(Number(id), patch ?? {})
    return getLeadDetail(Number(id))
  })
  handle('crm:logCall', (id: number, input) => {
    logCall(Number(id), input)
    return getLeadDetail(Number(id))
  })
  handle('crm:deleteCall', (callId: number, leadId: number) => {
    deleteCallLog(Number(callId))
    return getLeadDetail(Number(leadId))
  })
  handle('crm:queue', () => callQueue())
  handle('dashboard:get', () => dashboard())

  handle('instagram:status', () => loginStatus())
  handle('instagram:login', async () => {
    await openLoginWindow()
    return loginStatus()
  })
  handle('instagram:logout', async () => {
    await logoutInstagram()
    return loginStatus()
  })
  handle('instagram:auditLead', async (id: number) => {
    const leadId = Number(id)
    const url = instagramLinkFor(leadId)
    const username = url ? usernameFromUrl(url) : null
    if (!username) return { lead: getLeadDetail(leadId), message: 'No Instagram link is known for this business.' }
    if (!(await instagramLoggedIn())) return { lead: getLeadDetail(leadId), message: 'Log in to Instagram first (Settings → Instagram).' }
    if (capReached()) return { lead: getLeadDetail(leadId), message: "Today's Instagram limit is reached. Try tomorrow, or raise the limit in Settings." }
    let message = 'Instagram checked'
    try {
      const profile = await auditInstagramProfile(username, leadId)
      saveInstagram(leadId, profile.isPrivate && !profile.images.length ? 'private' : 'checked', profile)
    } catch (err) {
      if (err instanceof InstagramChallengeError || err instanceof InstagramLoginNeededError) {
        showWindow('persist:instagram', true)
        message = `${err.message} The Instagram window is open — please deal with it there.`
      } else if (err instanceof InstagramNotFoundError) {
        saveInstagram(leadId, 'not_found', null, err.message)
        message = err.message
      } else {
        message = err instanceof Error ? err.message : String(err)
        saveInstagram(leadId, 'error', null, message)
      }
    }
    scoreBusiness(leadId)
    return { lead: getLeadDetail(leadId), message }
  })

  handle('ai:testKey', () => testKey())
  handle('ai:usage', async () => ({ ...usageToday(), hasKey: await hasKey(), pending: pendingAiLeads().length }))
  handle('ai:runPending', () => startPendingRun())
  handle('ai:stopPending', () => stopPendingRun())
  handle('ai:state', () => aiRunState())
  handle('ai:reviewLead', async (id: number) => {
    const outcome = await aiReviewLead(Number(id), { forcePitch: true })
    return { lead: getLeadDetail(Number(id)), outcome }
  })

  // Remember the last folder used for exports (Documents by default).
  let exportDir = app.getPath('documents')
  const exported = new Set<string>()
  handle('export:count', (opts: ExportOptions) => loadLeads(opts).length)
  handle('export:run', async (opts: ExportOptions) => {
    const { name, label } = defaultFileName(opts)
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const choice = await dialog.showSaveDialog(win, {
      title: 'Save leads',
      defaultPath: path.join(exportDir, name),
      filters: opts.format === 'csv' ? [{ name: 'CSV', extensions: ['csv'] }] : [{ name: 'Excel workbook', extensions: ['xlsx'] }]
    })
    if (choice.canceled || !choice.filePath) return { filePath: null, rows: 0 }
    exportDir = path.dirname(choice.filePath)
    try {
      const rows = await writeExport(choice.filePath, opts, label)
      exported.add(choice.filePath)
      log.info(`Exported ${rows} leads to ${choice.filePath}`)
      return { filePath: choice.filePath, rows }
    } catch (err: any) {
      if (err?.code === 'EBUSY' || err?.code === 'EPERM') {
        throw new Error('The file is open in another program (e.g. Excel). Close it and try again, or save with a new name.')
      }
      throw err
    }
  })
  // Only files this app just exported can be opened from here.
  handle('export:openFile', async (p: string) => {
    if (!exported.has(p)) throw new Error('Unknown file')
    const error = await shell.openPath(p)
    if (error) throw new Error(error)
  })
  handle('export:showInFolder', (p: string) => {
    if (!exported.has(p)) throw new Error('Unknown file')
    shell.showItemInFolder(p)
  })
}
