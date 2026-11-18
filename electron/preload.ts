// Runs before the UI loads. Exposes a small, typed, safe API as `window.api`.
// The UI never gets direct access to Node.js or the file system.

import { contextBridge, ipcRenderer } from 'electron'
import type { LeadHunterApi } from '@shared/api'

const invoke = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const api: LeadHunterApi = {
  app: {
    info: () => invoke('app:info'),
    openFolder: (kind) => invoke('app:openFolder', kind)
  },
  settings: {
    get: () => invoke('settings:get'),
    save: (patch) => invoke('settings:save', patch),
    resetScoring: () => invoke('settings:resetScoring')
  },
  secrets: {
    status: () => invoke('secrets:status'),
    set: (key, value) => invoke('secrets:set', key, value)
  },
  db: {
    summary: () => invoke('db:summary')
  }
}

contextBridge.exposeInMainWorld('api', api)
