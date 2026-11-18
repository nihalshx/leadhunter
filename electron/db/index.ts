// Opens the local SQLite database and keeps its schema up to date.

import path from 'node:path'
import fs from 'node:fs'
import Database from 'better-sqlite3'
import { MIGRATIONS } from './migrations'
import { log } from '../logger'
import type { DbSummary } from '@shared/api'

let db: Database.Database | null = null
let dbFile = ''

export function openDatabase(dataDir: string): Database.Database {
  fs.mkdirSync(dataDir, { recursive: true })
  dbFile = path.join(dataDir, 'lead-hunter.db')
  db = new Database(dbFile)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  migrate(db)
  log.info(`Database ready at ${dbFile} (schema v${db.pragma('user_version', { simple: true })})`)
  return db
}

function migrate(conn: Database.Database): void {
  const current = conn.pragma('user_version', { simple: true }) as number
  for (let version = current; version < MIGRATIONS.length; version++) {
    const upgrade = conn.transaction(() => {
      conn.exec(MIGRATIONS[version])
      conn.pragma(`user_version = ${version + 1}`)
    })
    upgrade()
    log.info(`Database upgraded to schema v${version + 1}`)
  }
}

export function getDb(): Database.Database {
  if (!db) throw new Error('Database is not open yet')
  return db
}

export function getDbPath(): string {
  return dbFile
}

export function closeDatabase(): void {
  db?.close()
  db = null
}

export function getSummary(): DbSummary {
  const conn = getDb()
  const count = (sql: string): number => (conn.prepare(sql).pluck().get() as number) ?? 0
  return {
    businesses: count('SELECT COUNT(*) FROM businesses'),
    searches: count('SELECT COUNT(*) FROM searches'),
    callable: count('SELECT COUNT(*) FROM lead_insights WHERE callable = 1'),
    followUpsDueToday: count(
      "SELECT COUNT(*) FROM crm WHERE follow_up_date IS NOT NULL AND follow_up_date <= date('now','localtime')"
    ),
    meetingsSet: count("SELECT COUNT(*) FROM crm WHERE status = 'Meeting set'"),
    won: count("SELECT COUNT(*) FROM crm WHERE status = 'Won'")
  }
}
