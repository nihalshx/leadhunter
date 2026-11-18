// One-time move of data from the app's old name ("Lead Hunter") to "NextLead".
// Runs before anything else on start-up. The old folder is left untouched as a backup.

import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'

const OLD_FOLDER = 'Lead Hunter'
const OLD_DB = 'lead-hunter.db'
const NEW_DB = 'nextlead.db'
/** Chromium caches: re-created automatically, not worth copying. */
const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Crashpad', 'ShaderCache', 'GrShaderCache', 'blob_storage'])

/** Returns a sentence for the log when data was moved, otherwise null. */
export function migrateFromLeadHunter(): string | null {
  try {
    const newDir = app.getPath('userData')
    const oldDir = path.join(app.getPath('appData'), OLD_FOLDER)
    if (path.resolve(oldDir) === path.resolve(newDir)) return null
    if (fs.existsSync(path.join(newDir, NEW_DB))) return null // already moved, or a fresh NextLead install with data
    if (!fs.existsSync(path.join(oldDir, OLD_DB))) return null // nothing to move

    fs.mkdirSync(newDir, { recursive: true })
    fs.cpSync(oldDir, newDir, {
      recursive: true,
      force: false,
      errorOnExist: false,
      filter: (src) => !SKIP.has(path.basename(src)) && !src.endsWith('SingletonLock') && !src.endsWith('SingletonSocket') && !src.endsWith('SingletonCookie')
    })
    for (const suffix of ['', '-wal', '-shm']) {
      const from = path.join(newDir, OLD_DB + suffix)
      if (fs.existsSync(from)) fs.renameSync(from, path.join(newDir, NEW_DB + suffix))
    }
    fs.writeFileSync(
      path.join(newDir, 'moved-from-lead-hunter.txt'),
      `Data was copied from "${oldDir}" on ${new Date().toISOString()}.\nThe old folder was left as a backup; you can delete it once NextLead works.\n`
    )
    return `Moved data from the old "Lead Hunter" folder (${oldDir}). The old folder was kept as a backup.`
  } catch (err) {
    // Never block start-up; the app simply starts with fresh data.
    return `Could not move data from the old "Lead Hunter" folder: ${err instanceof Error ? err.message : String(err)}`
  }
}
