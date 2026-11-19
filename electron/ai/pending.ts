// "Run pending AI reviews": retries AI for leads that missed it (quota ran out, errors).
// Runs in the background with progress events; one run at a time.

import { BrowserWindow } from 'electron'
import { aiReviewLead, pendingAiLeads } from './review'
import { aiEnabled } from './client'
import { log } from '../logger'

export interface AiRunState {
  running: boolean
  done: number
  total: number
  message: string
}

let state: AiRunState = { running: false, done: 0, total: 0, message: '' }
let stopRequested = false

function emit(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('ai:progress', state)
  }
}

export function aiRunState(): AiRunState {
  return state
}

export function stopPendingRun(): void {
  stopRequested = true
}

export function startPendingRun(): AiRunState {
  if (state.running) return state
  if (!aiEnabled()) {
    state = { running: false, done: 0, total: 0, message: 'AI mode is off. Turn it on to run pending AI reviews.' }
    emit()
    return state
  }
  const ids = pendingAiLeads()
  stopRequested = false
  state = { running: true, done: 0, total: ids.length, message: ids.length ? 'Starting…' : 'Nothing is waiting for AI.' }
  emit()
  void (async () => {
    let reviewed = 0
    for (const id of ids) {
      if (stopRequested) {
        state.message = 'Stopped.'
        break
      }
      let outcome
      try {
        outcome = await aiReviewLead(id, { shouldStop: () => stopRequested, log: (m) => ((state.message = m), emit()) })
      } catch (err) {
        if (!stopRequested) log.error('Pending AI review failed', err)
        break
      }
      if (outcome === 'quota') {
        state.message = "Today's free AI limit is reached again. Try the rest tomorrow."
        break
      }
      if (outcome === 'off') {
        state.message = 'AI mode was switched off — stopped.'
        break
      }
      if (outcome === 'badkey') {
        state.message = 'The AI service rejected the API key. Check it in Settings → AI models.'
        break
      }
      if (outcome === 'done') reviewed++
      state.done++
      emit()
    }
    const left = pendingAiLeads().length
    state = {
      running: false,
      done: state.done,
      total: state.total,
      message: state.message.startsWith('Today') || state.message.startsWith('The AI service') || state.message === 'Stopped.' ? state.message : `Done: ${reviewed} leads reviewed by AI${left ? `, ${left} still waiting` : ''}.`
    }
    emit()
  })()
  return state
}
