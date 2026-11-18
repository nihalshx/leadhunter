// Settings → Data: backup, restore, folder sizes, clearing saved screenshots/images.

import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { app, BrowserWindow, dialog } from 'electron'
import { closeDatabase, getDb, getDbPath } from './db'
import { MIGRATIONS } from './db/migrations'
import { mediaRoot } from './media'
import { log } from './logger'

function folderSize(dir: string): number {
  let total = 0
  if (!fs.existsSync(dir)) return 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    total += entry.isDirectory() ? folderSize(full) : fs.statSync(full).size
  }
  return total
}

export function dataSizes(): { databaseBytes: number; mediaBytes: number } {
  const db = getDbPath()
  const size = (f: string) => (fs.existsSync(f) ? fs.statSync(f).size : 0)
  return { databaseBytes: size(db) + size(`${db}-wal`), mediaBytes: folderSize(mediaRoot()) }
}

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Save a copy of the database (safe while the app is running). */
export async function backupDatabase(): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const choice = await dialog.showSaveDialog(win, {
    title: 'Back up Lead Hunter data',
    defaultPath: path.join(app.getPath('documents'), `LeadHunter-backup-${today()}.db`),
    filters: [{ name: 'Lead Hunter backup', extensions: ['db'] }]
  })
  if (choice.canceled || !choice.filePath) return null
  await getDb().backup(choice.filePath)
  log.info(`Database backed up to ${choice.filePath}`)
  return choice.filePath
}

/** Check that a file is a Lead Hunter database this version can open. */
function checkBackup(file: string): { ok: true; leads: number } | { ok: false; reason: string } {
  let db: Database.Database | null = null
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
    const version = db.pragma('user_version', { simple: true }) as number
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[]
    if (!['businesses', 'searches', 'crm', 'settings'].every((t) => tables.includes(t))) {
      return { ok: false, reason: "This file isn't a Lead Hunter backup." }
    }
    if (version > MIGRATIONS.length) {
      return { ok: false, reason: 'This backup was made by a newer version of Lead Hunter. Update the app first.' }
    }
    return { ok: true, leads: db.prepare('SELECT COUNT(*) FROM businesses').pluck().get() as number }
  } catch {
    return { ok: false, reason: "This file can't be opened as a Lead Hunter backup." }
  } finally {
    db?.close()
  }
}

/**
 * Replace the current data with a backup, then restart the app.
 * The current data is kept next to it as "lead-hunter.before-restore-<date>.db", just in case.
 */
export async function restoreDatabase(jobRunning: boolean): Promise<{ restored: boolean; message: string }> {
  if (jobRunning) return { restored: false, message: 'A search is running. Pause or cancel it first, then restore.' }
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const choice = await dialog.showOpenDialog(win, {
    title: 'Restore Lead Hunter data from a backup',
    defaultPath: app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'Lead Hunter backup', extensions: ['db'] }]
  })
  if (choice.canceled || !choice.filePaths[0]) return { restored: false, message: '' }
  const file = choice.filePaths[0]
  const check = checkBackup(file)
  if (!check.ok) return { restored: false, message: check.reason }
  const confirm = await dialog.showMessageBox(win, {
    type: 'warning',
    buttons: ['Restore and restart', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    title: 'Restore backup?',
    message: `Replace your current data with this backup (${check.leads} leads)?`,
    detail: 'Your current data is kept as a safety copy in the data folder. The app will restart. If the backup came from another computer, enter your API keys again in Settings.'
  })
  if (confirm.response !== 0) return { restored: false, message: '' }

  const dbFile = getDbPath()
  const safety = dbFile.replace(/\.db$/, `.before-restore-${today()}-${Date.now()}.db`)
  await getDb().backup(safety)
  closeDatabase()
  for (const extra of ['-wal', '-shm']) fs.rmSync(`${dbFile}${extra}`, { force: true })
  fs.copyFileSync(file, dbFile)
  log.info(`Restored database from ${file} (safety copy: ${safety})`)
  app.relaunch()
  app.exit(0)
  return { restored: true, message: 'Restored — restarting…' }
}

/** Delete saved screenshots and Instagram images (they come back when leads are checked again). */
export function clearMediaCache(): number {
  const freed = folderSize(mediaRoot())
  fs.rmSync(mediaRoot(), { recursive: true, force: true })
  const db = getDb()
  db.transaction(() => {
    db.prepare(
      `UPDATE website_audits SET desktop_shot = NULL, mobile_shot = NULL,
         data_json = json_set(data_json, '$.desktopShot', json('null'), '$.mobileShot', json('null'))`
    ).run()
    db.prepare(
      `UPDATE instagram_audits SET post_images_json = '[]',
         data_json = json_set(data_json, '$.images', json('[]'), '$.gridImage', json('null'))`
    ).run()
  })()
  log.info(`Media cache cleared (${freed} bytes)`)
  return freed
}
