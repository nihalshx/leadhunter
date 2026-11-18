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
    onSettingsChanged()
    return result
  })
  handle('settings:resetScoring', () => resetScoring())

  handle('secrets:status', () => getSecretStatus())
  handle('secrets:set', async (key: SecretKey, value: string | null) => {
    if (!SECRET_KEYS.includes(key)) throw new Error(`Unknown secret: ${key}`)
    await setSecret(key, typeof value === 'string' ? value : null)
    return getSecretStatus()
  })

  handle('db:summary', () => getSummary())
}
