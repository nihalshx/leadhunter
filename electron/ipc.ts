// IPC handlers: the only way the UI can ask the main process to do things.
// Channel names match the shape of `LeadHunterApi` in shared/api.ts.

import { app, ipcMain, shell } from 'electron'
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
  handle('jobs:showBrowser', (visible: boolean) => showWindow('persist:maps', !!visible))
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
}
