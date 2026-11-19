// Automatic daily backup: once a day NextLead copies its database to a folder (default
// Documents/NextLead backups) and keeps the newest few. Copies are made safely while the app
// runs (SQLite's own backup). Restore one from Settings → Data → Restore.

import fs from 'node:fs'
import path from 'node:path'
import { app, shell } from 'electron'
import { getDb } from './db'
import { getSettings } from './settings'
import { log } from './logger'
import type { AutoBackupStatus } from '@shared/backup'

const KEY = 'auto_backup'
const NAME = /^NextLead-auto-(\d{4}-\d{2}-\d{2})\.db$/

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function backupFolder(): string {
  const f = getSettings().backup.folder.trim()
  return f && path.isAbsolute(f) ? f : path.join(app.getPath('documents'), 'NextLead backups')
}

interface State {
  at: string
  file: string
  bytes: number
  day: string
  error: string | null
}
function readState(): State | null {
  const v = getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(KEY) as string | undefined
  try {
    return v ? (JSON.parse(v) as State) : null
  } catch {
    return null
  }
}
function writeState(s: State): void {
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(KEY, JSON.stringify(s))
}

function listBackups(dir: string): { name: string; bytes: number; date: string }[] {
  try {
    return fs
      .readdirSync(dir)
      .map((name) => ({ name, m: name.match(NAME) }))
      .filter((x) => x.m)
      .map((x) => ({ name: x.name, date: x.m![1], bytes: fs.statSync(path.join(dir, x.name)).size }))
      .sort((a, b) => b.date.localeCompare(a.date))
  } catch {
    return []
  }
}

/** Make today's backup now (replacing today's file) and remove the oldest beyond "keep". */
export async function runBackup(): Promise<AutoBackupStatus> {
  const dir = backupFolder()
  const day = today()
  const prev = readState()
  try {
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, `NextLead-auto-${day}.db`)
    const tmp = file + '.part'
    await getDb().backup(tmp)
    fs.renameSync(tmp, file)
    const keep = Math.max(1, Math.min(365, Math.round(getSettings().backup.keep) || 14))
    for (const old of listBackups(dir).slice(keep)) fs.rmSync(path.join(dir, old.name), { force: true })
    writeState({ at: new Date().toISOString(), file, bytes: fs.statSync(file).size, day, error: null })
    log.info(`Automatic backup saved: ${file}`)
  } catch (err) {
    log.warn('Automatic backup failed', err)
    writeState({ ...(prev ?? { at: '', file: '', bytes: 0 }), day: prev?.day ?? '', error: `${(err as Error).message}`.slice(0, 300) })
  }
  return backupStatus()
}

/** Called at start and every hour: back up once a day. */
export async function checkAutoBackup(): Promise<void> {
  if (!getSettings().backup.auto) return
  const s = readState()
  if (s?.day === today() && !s.error) return
  // After a failure, try again at most every hour (this runs hourly anyway).
  await runBackup()
}

export function backupStatus(): AutoBackupStatus {
  const s = readState()
  const { auto, keep } = getSettings().backup
  const dir = backupFolder()
  return {
    enabled: auto,
    folder: dir,
    keep,
    last: s && s.at ? { at: s.at, file: s.file, bytes: s.bytes } : null,
    error: s?.error ?? null,
    files: listBackups(dir)
  }
}

export async function openBackupFolder(): Promise<void> {
  const dir = backupFolder()
  fs.mkdirSync(dir, { recursive: true })
  await shell.openPath(dir)
}

export function initAutoBackup(): void {
  setTimeout(() => void checkAutoBackup(), 90_000).unref?.()
  setInterval(() => void checkAutoBackup(), 60 * 60_000).unref?.()
}
