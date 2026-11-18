// Small rotating file logger. Writes to <userData>/logs/lead-hunter.log and keeps
// a few older files, so the owner can send logs when something goes wrong.

import fs from 'node:fs'
import path from 'node:path'

const MAX_BYTES = 5 * 1024 * 1024
const KEEP_FILES = 3

let logDir = ''
let logFile = ''

export function initLogger(dir: string): void {
  logDir = dir
  fs.mkdirSync(logDir, { recursive: true })
  logFile = path.join(logDir, 'lead-hunter.log')
}

export function getLogDir(): string {
  return logDir
}

function rotateIfNeeded(): void {
  try {
    if (!fs.existsSync(logFile) || fs.statSync(logFile).size < MAX_BYTES) return
    for (let i = KEEP_FILES - 1; i >= 1; i--) {
      const from = `${logFile}.${i}`
      if (fs.existsSync(from)) fs.renameSync(from, `${logFile}.${i + 1}`)
    }
    fs.renameSync(logFile, `${logFile}.1`)
    const oldest = `${logFile}.${KEEP_FILES + 1}`
    if (fs.existsSync(oldest)) fs.rmSync(oldest)
  } catch {
    // Logging must never crash the app.
  }
}

function format(value: unknown): string {
  if (value instanceof Error) return value.stack ?? value.message
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function write(level: 'INFO' | 'WARN' | 'ERROR', parts: unknown[]): void {
  const line = `${new Date().toISOString()} [${level}] ${parts.map(format).join(' ')}`
  if (level === 'ERROR') console.error(line)
  else console.log(line)
  if (!logFile) return
  rotateIfNeeded()
  try {
    fs.appendFileSync(logFile, line + '\n')
  } catch {
    // ignore
  }
}

export const log = {
  info: (...parts: unknown[]) => write('INFO', parts),
  warn: (...parts: unknown[]) => write('WARN', parts),
  error: (...parts: unknown[]) => write('ERROR', parts)
}
