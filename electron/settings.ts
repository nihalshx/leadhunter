// Settings storage. Normal settings are saved as JSON in the `settings` table.
// Secrets (API keys) are encrypted with Electron safeStorage, which uses the
// operating system's protected storage (Windows DPAPI, macOS Keychain).

import { safeStorage } from 'electron'
import { getDb } from './db'
import { log } from './logger'
import {
  DEFAULT_SCORING,
  DEFAULT_SETTINGS,
  SECRET_KEYS,
  mergeSettings,
  type AppSettings,
  type DeepPartial,
  type SecretKey,
  type SecretStatus
} from '@shared/settings'

const SETTINGS_KEY = 'app_settings'
const SECRET_PREFIX = 'secret:'

let cache: AppSettings | null = null

function readRow(key: string): string | undefined {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined
  return row?.value
}

function writeRow(key: string, value: string): void {
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value)
}

export function getSettings(): AppSettings {
  if (cache) return cache
  let saved: unknown = {}
  const raw = readRow(SETTINGS_KEY)
  if (raw) {
    try {
      saved = JSON.parse(raw)
    } catch (err) {
      log.error('Saved settings were unreadable; using defaults', err)
    }
  }
  cache = mergeSettings(structuredClone(DEFAULT_SETTINGS), saved)
  return cache
}

export function saveSettings(patch: DeepPartial<AppSettings>): AppSettings {
  const next = mergeSettings(getSettings(), patch)
  writeRow(SETTINGS_KEY, JSON.stringify(next))
  cache = next
  log.info('Settings saved')
  return next
}

export function resetScoring(): AppSettings {
  const next = { ...getSettings(), scoring: { ...DEFAULT_SCORING } }
  writeRow(SETTINGS_KEY, JSON.stringify(next))
  cache = next
  return next
}

// ---------- Secrets ----------

export async function encryptionAvailable(): Promise<boolean> {
  try {
    return await safeStorage.isAsyncEncryptionAvailable()
  } catch {
    return false
  }
}

export async function setSecret(key: SecretKey, value: string | null): Promise<void> {
  const rowKey = SECRET_PREFIX + key
  const trimmed = value?.trim() ?? ''
  if (!trimmed) {
    getDb().prepare('DELETE FROM settings WHERE key = ?').run(rowKey)
    log.info(`Secret removed: ${key}`)
    return
  }
  if (await encryptionAvailable()) {
    const encrypted = await safeStorage.encryptStringAsync(trimmed)
    writeRow(rowKey, 'enc:' + encrypted.toString('base64'))
  } else {
    // Only happens on unusual Linux setups without a keyring. Windows and macOS
    // always have encryption available.
    log.warn(`OS encryption unavailable; storing ${key} without encryption`)
    writeRow(rowKey, 'plain:' + Buffer.from(trimmed, 'utf8').toString('base64'))
  }
  log.info(`Secret saved: ${key}`)
}

export async function getSecret(key: SecretKey): Promise<string | null> {
  const raw = readRow(SECRET_PREFIX + key)
  if (!raw) return null
  try {
    if (raw.startsWith('enc:')) {
      const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(
        Buffer.from(raw.slice(4), 'base64')
      )
      if (shouldReEncrypt) await setSecret(key, result)
      return result
    }
    if (raw.startsWith('plain:')) return Buffer.from(raw.slice(6), 'base64').toString('utf8')
  } catch (err) {
    log.error(`Could not decrypt ${key}; please enter it again in Settings`, err)
  }
  return null
}

export async function getSecretStatus(): Promise<Record<SecretKey, SecretStatus>> {
  const out = {} as Record<SecretKey, SecretStatus>
  for (const key of SECRET_KEYS) {
    const value = await getSecret(key)
    out[key] = { set: !!value, hint: value ? value.slice(-4) : '' }
  }
  return out
}
