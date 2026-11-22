import fs from 'node:fs'
// IPC handlers: the only way the UI can ask the main process to do things.
// Channel names match the shape of `NextLeadApi` in shared/api.ts.

import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { defaultFileName, loadLeads, writeExport } from './export/excel'
import type { ExportOptions } from '@shared/export'
import { deleteSchedule, listSchedules, runScheduleNow, saveSchedule, setScheduleEnabled } from './schedules'
import { listChanges, markChangesSeen } from './changes'
import type { ScheduleInput } from '@shared/schedules'
import { usageCsv, usageSummary } from './ai/usage'
import { askNextLead, cancelAskAction, confirmAskAction } from './ai/ask'
import type { AskTurn } from '@shared/ask'
import { calendarStatus, connectCalendar, disconnectCalendar, todaysMeetings } from './calendar'
import { applyMcpSettings, mcpStatus, newMcpToken } from './mcp'
import { availableBrowsers, liveBrowserInput, openLiveBrowserWindow, setLiveControl, startLiveBrowser, stopLiveBrowser } from './liveBrowser'
import type { LiveBrowserInput, LiveBrowserWhich } from '@shared/liveBrowser'
import {
  appendMeetingAudio,
  applyMeeting,
  deleteMeeting,
  deleteMeetingAudio,
  finishMeeting,
  getMeeting,
  linkMeeting,
  listMeetings,
  renameMeeting,
  saveTranscript,
  setMeetingStatus,
  startMeeting,
  summariseMeeting,
  transcribeWithGeminiNow
} from './meetings'
import type { StartMeetingInput } from '@shared/meetings'
import { getActivity } from './activity'
import { deleteDeal, getDeal, revenueSummary, saveDeal } from './deals'
import { pipeline } from './pipeline'
import { weeklyReport } from './report'
import { backupFolder, backupStatus, openBackupFolder, runBackup } from './autoBackup'
import { onboardingStatus } from './onboarding'
import { compareCompetitors } from './competitors'
import { imageFlags, setImageFlag } from './images'
import { agentReply, approvePlan, cancelPlan, chooseLead, listAgentActions, undoAgentAction } from './ai/agent'
import { elevenLabsSpeak } from './ai/speech'
import type { AgentContext, AgentTurn } from '@shared/agent'
import { addChatNote, applySuggestion, importWhatsApp, leadTimeline, searchChats } from './leadChat'
import type { Suggestion } from '@shared/leadChat'
import { addTodo, createNote, deleteNote, getNote, listNotes, listTemplates, moveNote, noteVersions, notesMentioning, pinNote, restoreVersion, saveNote, saveNoteImage, searchNotes } from './notes'
import type { NoteDoc } from '@shared/notes'
import { calendarItems, moveCalendarItem, setTodoDone } from './agenda'
import { checkAdsNow, domainWatchStats, planAdChecks, planDomainWatch } from './radar'
import { applyStarterWeights, applySuggested, decide, learningStatus, reviewQueue, rollbackWeights, undoDecision, weightHistory, type Decision } from './review'
import { latestScanReport, makeScanReport, openScanReport, sendScanReport } from './reports/scanReport'
import { SCAN_LANGS, type ScanLang } from './reports/scanHtml'
import { enqueue, nudgeTasks } from './tasks/queue'
import { calibrateFromClient, computeEstimate, estimateTestList, getEstimate, recomputeAllEstimates, recordEstimateVerdict } from './estimate'
import { addExclusion, excludeLead, exclusionCounts, importExclusions, listExclusions, removeExclusion, unexcludeLead } from './exclusions'
import { EXCLUSION_KINDS, type ExclusionKind } from '@shared/exclusions'
import { backgroundState, runSelfTestNow, retryFailedTasks, setBackgroundPaused, testSourceNow } from './tasks'
import { getLeadReviews, reviewRunState, startReviewRun, stopReviewRun } from './reviews'
import { logoutGoogle, openGoogleLogin, reviewsLoginStatus } from './scrapers/reviews'
import { afterCallLogged, completeStep, deleteSequence, getRun, listenForSequenceEvents, listSequences, saveSequence, startSequence, stopForStatus, stopSequence, tasksDue } from './sequences'
import { createProposal, deleteProposal, importLogo, listProposals, logoPreview, openProposal, proposalDraft, showProposal } from './proposal'
import { transcribeWithGemini } from './ai/client'
import { cancelDownload, deleteModel, downloadModel, localStatus } from './ai/local'
import { DOWNLOAD_PAGE, checkForUpdates, installUpdate, updateStatus } from './updates'
import { connectTelegram, disconnectTelegram, newPairingCode, telegramStatus, testTelegram } from './telegram'
import { listDeliveries, newWebhook, saveWebhooks, sendAllLeads, testWebhook } from './webhooks'
import type { WebhookConfig } from '@shared/integrations'
import { connectSheets, disconnectSheets, getAppsScript, getSheetsStatus, syncSheets } from './sheets'
import { aiEnabled, hasKey, testKey } from './ai/client'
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
import { getDb, getDbPath, getSummary } from './db'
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
import { cancelJob, createJob, isJobRunning, pauseJob, resumeJob } from './jobs/runner'
import { listJobLogs, listJobViews } from './db/searches'
import { deleteLeads, listLeads, setStatusForLeads } from './db/leads'
import { backupDatabase, clearMediaCache, dataSizes, restoreDatabase } from './data'
import { removeBusinessMedia } from './media'
import { CRM_STATUSES } from '@shared/leads'
import { getLeadDetail, saveWebsiteAudit } from './db/audits'
import { drawMascot } from './ai/mascotDraw'
import { auditWebsite, noWebsiteAudit } from './scrapers/website'
import { callQueue, dashboard, deleteCallLog, logCall, rescoreAll, scoreBusiness, updateCrm } from './db/crm'

function handle(channel: string, fn: (...args: any[]) => unknown): void {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return await fn(...args)
    } catch (err) {
      log.error(`IPC ${channel} failed`, err)
      // Database / file-system errors are technical; show a plain sentence instead.
      const code = (err as { code?: unknown })?.code
      if ((err as Error)?.name === 'SqliteError' || (typeof code === 'string' && /^(SQLITE_|E[A-Z]+$)/.test(code) && code !== 'EBUSY' && code !== 'EPERM')) {
        throw new Error('Something went wrong. Details are in the log file (Settings → Data → Open logs folder).')
      }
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
    // Let every screen know (e.g. the AI mode switch in the sidebar).
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('settings:changed', result)
    }
    if (patch && (patch.scoring || patch.agency)) rescoreAll()
    if (patch?.mcp) void applyMcpSettings()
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
  handle('leads:remove', (ids: number[]) => {
    const list = (Array.isArray(ids) ? ids : []).map(Number).filter(Number.isFinite)
    const n = deleteLeads(list)
    for (const id of list) removeBusinessMedia(id)
    log.info(`Deleted ${n} leads`)
    return n
  })
  handle('leads:setStatus', (ids: number[], status: string) => {
    if (!(CRM_STATUSES as readonly string[]).includes(status)) throw new Error(`Unknown status: ${status}`)
    const list = (Array.isArray(ids) ? ids : []).map(Number)
    setStatusForLeads(list, status)
    stopForStatus(list, status)
  })

  handle('data:sizes', () => dataSizes())
  handle('data:backup', () => backupDatabase())
  handle('data:restore', () => restoreDatabase(isJobRunning()))
  handle('data:clearMedia', () => clearMediaCache())
  handle('leads:auditWebsite', async (id: number) => {
    const lead = getLeadDetail(Number(id))
    if (!lead) return null
    const region = (getDb().prepare('SELECT country FROM businesses WHERE id = ?').pluck().get(lead.id) as string | null) || getSettings().scraping.defaultRegion
    const audit = lead.websiteUrl ? await auditWebsite(lead.websiteUrl, lead.id) : noWebsiteAudit()
    saveWebsiteAudit(lead.id, audit, region)
    scoreBusiness(lead.id)
    return getLeadDetail(lead.id)
  })

  handle('crm:update', (id: number, patch) => {
    updateCrm(Number(id), patch ?? {})
    if (patch?.status) stopForStatus([Number(id)], patch.status)
    return getLeadDetail(Number(id))
  })
  handle('crm:logCall', (id: number, input) => {
    logCall(Number(id), input)
    afterCallLogged(Number(id))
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

  handle('ai:testKey', (purpose?: 'text' | 'vision') => testKey(purpose === 'vision' ? 'vision' : 'text'))
  handle('ai:usageSummary', () => usageSummary())
  handle('ai:transcribe', (base64: string, mimeType: string) => {
    if (typeof base64 !== 'string' || base64.length > 40_000_000) throw new Error('The recording is too long (keep voice notes under about 5 minutes).')
    return transcribeWithGemini(base64, String(mimeType || 'audio/webm'), getSettings().voice.language)
  })
  handle('ai:exportUsage', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const opts = { defaultPath: path.join(app.getPath('documents'), `NextLead_AI-usage_${new Date().toISOString().slice(0, 10)}.csv`), filters: [{ name: 'CSV', extensions: ['csv'] }] }
    const choice = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (choice.canceled || !choice.filePath) return null
    fs.writeFileSync(choice.filePath, '\ufeff' + usageCsv(), 'utf8')
    return choice.filePath
  })
  handle('ai:usage', async () => ({ ...usageToday(), hasKey: await hasKey(), enabled: aiEnabled(), pending: pendingAiLeads().length }))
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
  handle('schedules:list', () => listSchedules())
  handle('schedules:save', (id: number | null, input: ScheduleInput) => saveSchedule(id ?? null, input))
  handle('schedules:setEnabled', (id: number, enabled: boolean) => setScheduleEnabled(Number(id), !!enabled))
  handle('schedules:remove', (id: number) => deleteSchedule(Number(id)))
  handle('schedules:runNow', (id: number) => runScheduleNow(Number(id)))
  handle('changes:list', (opts?: { businessId?: number; days?: number; limit?: number }) => listChanges(opts ?? {}))
  handle('changes:markSeen', (ids?: number[]) => markChangesSeen(Array.isArray(ids) ? ids.map(Number) : undefined))

  handle('telegram:status', () => telegramStatus())
  handle('telegram:connect', (token: string) => connectTelegram(String(token ?? '')))
  handle('telegram:newCode', () => newPairingCode())
  handle('telegram:test', () => testTelegram())
  handle('telegram:disconnect', () => disconnectTelegram())
  handle('webhooks:create', () => newWebhook())
  handle('webhooks:save', (hooks: WebhookConfig[]) => saveWebhooks(Array.isArray(hooks) ? hooks : []))
  handle('webhooks:test', (hook: WebhookConfig) => testWebhook(hook))
  handle('webhooks:sendAll', (id: string) => sendAllLeads(String(id)))
  handle('webhooks:deliveries', () => listDeliveries())

  handle('agent:send', (history: AgentTurn[], message: string, ctx?: AgentContext) =>
    agentReply(Array.isArray(history) ? history.slice(-12) : [], String(message ?? '').slice(0, 2000), { route: typeof ctx?.route === 'string' ? ctx.route.slice(0, 80) : undefined })
  )
  handle('agent:approve', (planId: string, stepIds?: string[], confirmText?: string) => approvePlan(String(planId), Array.isArray(stepIds) ? stepIds.map(String) : undefined, confirmText ? String(confirmText) : undefined))
  handle('agent:cancel', (planId: string, stepIds?: string[]) => cancelPlan(String(planId), Array.isArray(stepIds) ? stepIds.map(String) : undefined))
  handle('agent:choose', (planId: string, stepId: string, leadId: number) => chooseLead(String(planId), String(stepId), Number(leadId)))
  handle('agent:actions', () => listAgentActions())
  handle('agent:undo', (id: number) => undoAgentAction(Number(id)))
  handle('mascot:draw', (description: string) => drawMascot(String(description ?? '')))
  handle('agent:speak', (text: string) => elevenLabsSpeak(String(text ?? '').slice(0, 1500)))
  handle('ask:send', (history: AskTurn[], message: string) => askNextLead(Array.isArray(history) ? history.slice(-12) : [], String(message ?? '').slice(0, 2000)))
  handle('ask:confirm', (id: string) => confirmAskAction(String(id)))
  handle('ask:cancel', (id: string) => cancelAskAction(String(id)))

  handle('calendar:status', () => calendarStatus())
  handle('calendar:connect', (url: string) => connectCalendar(String(url ?? '')))
  handle('calendar:disconnect', () => disconnectCalendar())
  handle('calendar:meetings', (days?: number) => todaysMeetings(Math.min(14, Math.max(1, Number(days) || 1))))

  handle('mcp:status', () => mcpStatus())

  listenForSequenceEvents()
  handle('report:weekly', (offset?: number) => weeklyReport(Number(offset) || 0))
  handle('backup:status', () => backupStatus())
  handle('backup:now', () => runBackup())
  handle('backup:open', () => openBackupFolder())
  handle('backup:pickFolder', async () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const choice = await dialog.showOpenDialog(win, { title: 'Folder for automatic backups', defaultPath: backupFolder(), properties: ['openDirectory', 'createDirectory'] })
    if (!choice.canceled && choice.filePaths[0]) saveSettings({ backup: { folder: choice.filePaths[0] } })
    return backupStatus()
  })
  handle('onboarding:status', () => onboardingStatus())
  handle('competitors:get', (id: number) => compareCompetitors(Number(id)))
  handle('chat:timeline', (id: number) => leadTimeline(Number(id)))
  handle('chat:add', (id: number, text: string, audio?: string | null) => addChatNote(Number(id), String(text ?? ''), audio ?? null))
  handle('chat:apply', (id: number, s: Suggestion) => (applySuggestion(Number(id), s), getLeadDetail(Number(id))))
  handle('chat:importWhatsApp', (id: number, text: string, fileName?: string) => importWhatsApp(Number(id), String(text ?? ''), String(fileName ?? '')))
  handle('chat:search', (q: string, id?: number | null) => searchChats(String(q ?? ''), id ? Number(id) : null))
  handle('notes:list', () => listNotes())
  handle('notes:get', (id: number) => getNote(Number(id)))
  handle('notes:create', (input?: { parentId?: number | null; title?: string; templateId?: number | null }) => createNote(input ?? {}))
  handle('notes:save', (id: number, title: string, doc: NoteDoc) => saveNote(Number(id), String(title ?? ''), doc))
  handle('notes:remove', (id: number) => deleteNote(Number(id)))
  handle('notes:pin', (id: number, pinned: boolean) => pinNote(Number(id), !!pinned))
  handle('notes:move', (id: number, parentId: number | null) => moveNote(Number(id), parentId == null ? null : Number(parentId)))
  handle('notes:search', (q: string) => searchNotes(String(q ?? '')))
  handle('notes:versions', (id: number) => noteVersions(Number(id)))
  handle('notes:restore', (versionId: number) => restoreVersion(Number(versionId)))
  handle('notes:templates', () => listTemplates())
  handle('notes:addTodo', (text: string, due: string | null, businessId?: number | null) => addTodo(String(text), due ? String(due) : null, businessId ?? null))
  handle('notes:mentioning', (businessId: number) => notesMentioning(Number(businessId)))
  handle('notes:saveImage', (dataUrl: string) => saveNoteImage(String(dataUrl)))
  handle('agenda:items', (from: string, to: string) => calendarItems(String(from), String(to)))
  handle('agenda:move', (id: string, date: string, time: string | null) => moveCalendarItem(String(id), String(date), time ? String(time) : null))
  handle('agenda:todoDone', (todoId: number, done: boolean) => setTodoDone(Number(todoId), !!done))
  handle('images:flags', (id: number) => imageFlags(Number(id)))
  handle('images:verdict', (id: number, kind: string, v: 'confirm' | 'reject') => (setImageFlag(Number(id), String(kind), v === 'confirm' ? 'confirm' : 'reject'), imageFlags(Number(id))))
  handle('radar:stats', () => domainWatchStats())
  handle('radar:pollNow', () => planDomainWatch() + planAdChecks())
  handle('radar:checkAds', (id: number) => checkAdsNow(Number(id)))
  handle('review:queue', () => reviewQueue())
  handle('review:decide', (id: number, d: Decision) => {
    if (!['approve', 'skip', 'exclude'].includes(d)) throw new Error('Unknown decision')
    decide(Number(id), d)
    return reviewQueue()
  })
  handle('review:undo', (id: number) => (undoDecision(Number(id)), reviewQueue()))
  handle('learning:status', () => learningStatus())
  handle('learning:apply', () => applySuggested())
  handle('learning:starter', (niche: string) => applyStarterWeights(String(niche)))
  handle('learning:rollback', (id: number) => rollbackWeights(Number(id)))
  handle('learning:history', () => weightHistory())
  handle('scan:latest', (id: number) => latestScanReport(Number(id)))
  handle('scan:make', (id: number, lang?: ScanLang) => makeScanReport(Number(id), lang && lang in SCAN_LANGS ? lang : undefined))
  handle('scan:send', (id: number, channel: 'whatsapp' | 'sms' | 'email') => {
    if (!['whatsapp', 'sms', 'email'].includes(channel)) throw new Error('Unknown channel')
    return sendScanReport(Number(id), channel)
  })
  handle('scan:open', async (id: number, which: 'pdf' | 'png') => {
    const err = await openScanReport(Number(id), which === 'png' ? 'png' : 'pdf')
    if (err) throw new Error(err)
  })
  handle('scan:bulk', (ids: number[], lang?: ScanLang) => {
    let n = 0
    for (const id of (Array.isArray(ids) ? ids : []).map(Number)) {
      if (enqueue('scan_report', { businessId: id, payload: { lang: lang ?? null }, dedupeKey: `scan_report:${id}` }) != null) n++
    }
    nudgeTasks()
    return n
  })
  handle('estimate:get', (id: number) => getEstimate(Number(id)))
  handle('estimate:recompute', (id: number) => (computeEstimate(Number(id)), getEstimate(Number(id))))
  handle('estimate:recomputeAll', () => recomputeAllEstimates())
  handle('estimate:testList', () => estimateTestList())
  handle('estimate:verdict', (id: number, v: 'too_high' | 'ok' | 'too_low') => {
    if (!['too_high', 'ok', 'too_low'].includes(v)) throw new Error('Unknown answer')
    recordEstimateVerdict(Number(id), v)
    return estimateTestList()
  })
  handle('estimate:calibrate', (id: number, customers: number) => calibrateFromClient(Number(id), Number(customers)))
  handle('exclusions:list', (search?: string) => listExclusions(String(search ?? '')))
  handle('exclusions:add', (kind: ExclusionKind, value: string, reason?: string | null) => {
    if (!(EXCLUSION_KINDS as readonly string[]).includes(kind)) throw new Error('Unknown kind of rule')
    return addExclusion(kind, String(value), reason ?? null)
  })
  handle('exclusions:remove', (id: number) => removeExclusion(Number(id)))
  handle('exclusions:import', (text: string, reason?: string) => importExclusions(String(text ?? ''), reason || undefined))
  handle('exclusions:excludeLead', (id: number, by?: 'business' | 'client' | 'phone' | 'domain', reason?: string | null) =>
    excludeLead(Number(id), by ?? 'business', reason ?? null)
  )
  handle('exclusions:unexcludeLead', (id: number) => unexcludeLead(Number(id)))
  handle('exclusions:counts', () => exclusionCounts())
  handle('tasks:state', () => backgroundState())
  handle('tasks:setPaused', (paused: boolean) => setBackgroundPaused(!!paused))
  handle('tasks:retryFailed', () => retryFailedTasks())
  handle('tasks:runSelfTest', () => runSelfTestNow())
  handle('tasks:testSource', (source: string) => testSourceNow(String(source)))
  handle('reviews:get', (id: number) => getLeadReviews(Number(id)))
  handle('reviews:start', (ids: number[]) => startReviewRun((Array.isArray(ids) ? ids : []).map(Number)))
  handle('reviews:stop', () => stopReviewRun())
  handle('reviews:state', () => reviewRunState())
  handle('reviews:status', () => reviewsLoginStatus())
  handle('reviews:login', async () => {
    await openGoogleLogin()
    return reviewsLoginStatus()
  })
  handle('reviews:logout', async () => {
    await logoutGoogle()
    return reviewsLoginStatus()
  })
  handle('pipeline:get', (q) => pipeline(q ?? {}))
  handle('sequences:list', () => listSequences())
  handle('sequences:save', (input) => saveSequence(input))
  handle('sequences:delete', (id: number) => deleteSequence(Number(id)))
  handle('sequences:start', (ids: number[], sequenceId: number) => startSequence((Array.isArray(ids) ? ids : []).map(Number), Number(sequenceId)))
  handle('sequences:stop', (businessId: number) => stopSequence(Number(businessId)))
  handle('sequences:run', (businessId: number) => getRun(Number(businessId)))
  handle('sequences:tasks', () => tasksDue())
  handle('sequences:complete', (runId: number, result?: 'done' | 'skipped') => completeStep(Number(runId), result === 'skipped' ? 'skipped' : 'done'))
  handle('deals:get', (id: number) => getDeal(Number(id)))
  handle('deals:save', (d) => saveDeal(d))
  handle('deals:delete', (id: number) => deleteDeal(Number(id)))
  handle('revenue:summary', () => revenueSummary())
  handle('proposals:draft', (id: number) => proposalDraft(Number(id)))
  handle('proposals:create', (input) => createProposal(input))
  handle('proposals:list', (id: number) => listProposals(Number(id)))
  handle('proposals:open', (id: number) => openProposal(Number(id)))
  handle('proposals:show', (id: number) => showProposal(Number(id)))
  handle('proposals:delete', (id: number) => deleteProposal(Number(id)))
  handle('agency:logo', () => logoPreview())
  handle('agency:pickLogo', async () => {
    const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
    const choice = await dialog.showOpenDialog(win, { title: 'Pick your logo', properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'svg', 'webp'] }] })
    if (choice.canceled || !choice.filePaths[0]) return logoPreview()
    saveSettings({ agency: { logoFile: importLogo(choice.filePaths[0]) } })
    return logoPreview()
  })
  handle('agency:clearLogo', () => {
    saveSettings({ agency: { logoFile: '' } })
    return null
  })
  handle('activity:get', (weeks?: number) => getActivity(Math.min(60, Math.max(4, Number(weeks) || 53))))

  handle('meetings:list', (businessId?: number | null) => listMeetings(businessId == null ? null : Number(businessId)))
  handle('meetings:get', (id: number) => getMeeting(Number(id)))
  handle('meetings:start', (input: StartMeetingInput) => startMeeting(input ?? { businessId: null, title: 'Meeting', sources: 'mic' }))
  handle('meetings:append', (id: number, data: Uint8Array) => {
    if (!(data instanceof Uint8Array)) throw new Error('Bad audio data')
    appendMeetingAudio(Number(id), data)
  })
  handle('meetings:finish', (id: number, durationS: number) => finishMeeting(Number(id), Number(durationS) || 0))
  handle('meetings:status', (id: number, status: string, error?: string | null) =>
    setMeetingStatus(Number(id), status === 'transcribing' || status === 'failed' ? status : 'recorded', error ? String(error).slice(0, 300) : null)
  )
  handle('meetings:saveTranscript', (id: number, text: string) => saveTranscript(Number(id), String(text ?? ''), 'offline'))
  handle('meetings:transcribeGemini', (id: number) => transcribeWithGeminiNow(Number(id)))
  handle('meetings:summarise', (id: number) => summariseMeeting(Number(id)))
  handle('meetings:apply', (id: number) => applyMeeting(Number(id)))
  handle('meetings:link', (id: number, businessId: number | null) => linkMeeting(Number(id), businessId == null ? null : Number(businessId)))
  handle('meetings:rename', (id: number, title: string) => renameMeeting(Number(id), String(title ?? '')))
  handle('meetings:deleteAudio', (id: number) => deleteMeetingAudio(Number(id)))
  handle('meetings:delete', (id: number) => deleteMeeting(Number(id)))
  const which = (w: unknown): LiveBrowserWhich => (w === 'web' || w === 'instagram' ? w : 'maps')
  // Needs the asking screen, to send it the live pictures.
  ipcMain.handle('livebrowser:start', async (event, w: string) => {
    try {
      return await startLiveBrowser(which(w), event.sender)
    } catch (err) {
      log.error('Live browser panel failed', err)
      return { ok: false, url: null }
    }
  })
  handle('livebrowser:stop', () => stopLiveBrowser())
  handle('livebrowser:available', () => availableBrowsers())
  handle('livebrowser:control', (on: boolean) => setLiveControl(!!on))
  handle('livebrowser:input', (ev: LiveBrowserInput) => (ev && typeof ev === 'object' ? liveBrowserInput(ev) : undefined))
  handle('livebrowser:openWindow', (w: string) => openLiveBrowserWindow(which(w)))
  handle('mcp:newToken', () => newMcpToken())

  handle('localai:status', () => localStatus())
  handle('localai:download', (id: string) => {
    void downloadModel(String(id))
  })
  handle('localai:cancel', (id: string) => cancelDownload(String(id)))
  handle('localai:remove', (id: string) => deleteModel(String(id)))

  handle('updates:status', () => updateStatus())
  handle('updates:check', () => checkForUpdates())
  handle('updates:install', () => installUpdate())
  handle('updates:openDownload', () => shell.openExternal(DOWNLOAD_PAGE))

  handle('sheets:status', () => getSheetsStatus())
  handle('sheets:script', () => getAppsScript())
  handle('sheets:connect', (url: string) => connectSheets(String(url ?? '')))
  handle('sheets:disconnect', () => disconnectSheets())
  handle('sheets:sync', () => syncSheets('manual'))
  handle('sheets:open', async () => {
    const { sheetUrl } = await getSheetsStatus()
    if (sheetUrl && /^https:\/\/docs\.google\.com\//.test(sheetUrl)) await shell.openExternal(sheetUrl)
  })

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
