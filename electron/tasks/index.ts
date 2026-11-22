// Starts background work and answers the Background work panel.
import { getSettings, saveSettings } from '../settings'
import { isJobRunning } from '../jobs/runner'
import { jobAlert } from '../desktop'
import { log } from '../logger'
import { compactSnapshots } from '../snapshots'
import { startRefreshPlanner } from '../refresh'
import { startRadar } from '../radar'
import { registerImageTasks } from '../images'
import { makeScanReport } from '../reports/scanReport'
import { isExcluded } from '../exclusions'
import { SCAN_LANGS, type ScanLang } from '../reports/scanHtml'
import { lastSelfTest, planSelfTest, registerSelfTestTask, runSelfTest, setSelfTestAlert } from '../selftest'
import { selectorsVersion } from '../scrapers/selectors'
import { app, BrowserWindow, net } from 'electron'
import { listHealth, resetSource, setHealthAlert } from './health'
import { lockState } from './lock'
import { registerTask, capFor, nudgeTasks, retryFailed, startTaskQueue, taskSummary, usageToday } from './queue'
import { TASK_SOURCES, TASK_SOURCE_LABELS, type TaskSource } from '@shared/settings'
import { TASK_KIND_LABELS, type BackgroundState } from '@shared/tasks'

function broadcast(): void {
  const state = backgroundState()
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('tasks:state', state)
  }
}

export function backgroundState(): BackgroundState {
  const s = taskSummary()
  const health = new Map(listHealth().map((h) => [h.source, h]))
  const t = getSettings().tasks
  return {
    paused: t.paused,
    pauseDuringSearch: t.pauseDuringSearch,
    hotRefresh: t.hotRefresh,
    activeFrom: t.activeFrom,
    activeTo: t.activeTo,
    queued: s.queued,
    running: s.running,
    failed: s.failed,
    doneToday: s.doneToday,
    byKind: s.byKind.map((k) => ({ ...k, label: TASK_KIND_LABELS[k.kind] ?? k.kind })),
    lastError: s.lastError,
    sources: TASK_SOURCES.map((source: TaskSource) => {
      const h = health.get(source)
      const paused = h?.openUntil && new Date(h.openUntil) > new Date() ? h.openUntil : null
      return {
        source,
        label: TASK_SOURCE_LABELS[source],
        usedToday: usageToday(source),
        cap: capFor(source),
        pausedUntil: paused,
        reason: paused ? h?.reason ?? null : null,
        lastError: h?.lastError ?? null
      }
    }),
    browsers: lockState(),
    selectorsVersion,
    selfTest: lastSelfTest()
  }
}

export function initBackgroundWork(): void {
  setHealthAlert((title, body, source) => {
    jobAlert('attention', title, body)
    void sendHealthReport(source)
  })
  setSelfTestAlert((title, body) => jobAlert('attention', title, body))
  registerSelfTestTask()
  registerTask('scan_report', {
    source: null,
    run: async (t) => {
      if (t.businessId == null || isExcluded(t.businessId)) return
      const lang = typeof t.payload.lang === 'string' && t.payload.lang in SCAN_LANGS ? (t.payload.lang as ScanLang) : undefined
      await makeScanReport(t.businessId, lang)
    }
  })
  planSelfTest()
  setInterval(planSelfTest, 3 * 3600_000)
  startRefreshPlanner()
  startRadar()
  registerImageTasks()
  startTaskQueue({ isSearchRunning: isJobRunning, onChange: broadcast })
  try {
    const n = compactSnapshots()
    if (n) log.info(`Thinned ${n} old snapshots`)
  } catch (err) {
    log.warn('Snapshot compaction failed', err)
  }
}

export function setBackgroundPaused(paused: boolean): BackgroundState {
  saveSettings({ tasks: { paused } })
  if (!paused) nudgeTasks()
  return backgroundState()
}

export function retryFailedTasks(): BackgroundState {
  retryFailed()
  nudgeTasks()
  return backgroundState()
}

/** "Test now": clear a source's pause so it is tried on the next task. */
export function testSourceNow(source: string): BackgroundState {
  resetSource(source)
  nudgeTasks()
  return backgroundState()
}

/** Opt-in (Settings → Privacy): tell the NextLead team a source broke. Only source, versions and time. */
export async function sendHealthReport(source: string): Promise<void> {
  if (!getSettings().privacy.healthReports) return
  try {
    await net.fetch(process.env.NEXTLEAD_HEALTH_URL || 'https://nextlead-sand.vercel.app/api/health-report', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ source, selectorsVersion, appVersion: app.getVersion() })
    })
  } catch (err) {
    log.info(`Health report not sent: ${(err as Error).message}`)
  }
}

export async function runSelfTestNow(): Promise<BackgroundState> {
  await runSelfTest()
  return backgroundState()
}
