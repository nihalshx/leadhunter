// The typed bridge between the UI (renderer) and the main process.
// The preload script exposes an object of this shape as `window.api`.

import type { AppSettings, DeepPartial, SecretKey, SecretStatus } from './settings'

export interface AppInfo {
  version: string
  platform: NodeJS.Platform
  userDataPath: string
  dbPath: string
  logsPath: string
  encryptionAvailable: boolean
}

export interface DbSummary {
  businesses: number
  searches: number
  callable: number
  followUpsDueToday: number
  meetingsSet: number
  won: number
}

export type FolderKind = 'data' | 'logs'

export interface LeadHunterApi {
  app: {
    info(): Promise<AppInfo>
    openFolder(kind: FolderKind): Promise<void>
  }
  settings: {
    get(): Promise<AppSettings>
    save(patch: DeepPartial<AppSettings>): Promise<AppSettings>
    resetScoring(): Promise<AppSettings>
  }
  secrets: {
    status(): Promise<Record<SecretKey, SecretStatus>>
    set(key: SecretKey, value: string | null): Promise<Record<SecretKey, SecretStatus>>
  }
  db: {
    summary(): Promise<DbSummary>
  }
}
