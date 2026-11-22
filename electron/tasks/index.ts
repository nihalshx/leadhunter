// Starts background work and answers the Background work panel.
import { BrowserWindow } from 'electron'
import { getSettings, saveSettings } from '../settings'
import { isJobRunning } from '../jobs/runner'
import { jobAlert } from '../desktop'
import { log } from '../logger'
import { compactSnapshots } from '../snapshots'
import { startRefreshPlanner } from '../refresh'
import { listHealth, resetSource, setHealthAlert } from './health'
import { lockState } from './lock'
import { capFor, nudgeTasks, retryFailed, startTaskQueue, taskSummary, usageToday } from './queue'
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
    browsers: lockState()
  }
}

export function initBackgroundWork(): void {
  setHealthAlert((title, body) => jobAlert('attention', title, body))
  startRefreshPlanner()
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
