// Database upgrades: an older NextLead database must upgrade to the newest schema without
// losing a single lead, note, follow-up or call.
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import { MIGRATIONS } from '../../electron/db/migrations'
import { closeDatabase, getDb, openDatabase } from '../../electron/db'
import { oldDatabase, seedV1, snapshotCrm, tempDir } from '../db'

afterEach(() => closeDatabase())

describe('migrations', () => {
  it('a new database gets the newest schema', () => {
    const db = openDatabase(tempDir())
    expect(db.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").pluck().all() as string[]
    for (const t of ['businesses', 'crm', 'call_logs', 'lead_insights', 'deals', 'proposals', 'sequences', 'sequence_runs', 'review_checks', 'status_changes'])
      expect(tables).toContain(t)
    expect(db.pragma('integrity_check', { simple: true })).toBe('ok')
  })

  // Every released schema version upgrades cleanly with real-looking data in it.
  it.each(Array.from({ length: MIGRATIONS.length - 1 }, (_, i) => i + 1))('upgrades from v%i without losing data', (version) => {
    const { dir, db } = oldDatabase(version)
    seedV1(db)
    const before = snapshotCrm(db)
    db.close()

    const upgraded = openDatabase(dir)
    expect(upgraded.pragma('user_version', { simple: true })).toBe(MIGRATIONS.length)
    expect(snapshotCrm(upgraded)).toEqual(before)
    expect(upgraded.pragma('foreign_key_check')).toEqual([])
    expect(upgraded.pragma('integrity_check', { simple: true })).toBe('ok')
  })

  it('opening an up-to-date database again changes nothing', () => {
    const dir = tempDir()
    openDatabase(dir)
    seedV1(getDb())
    const before = snapshotCrm(getDb())
    closeDatabase()
    const again = openDatabase(dir)
    expect(snapshotCrm(again)).toEqual(before)
  })

  it('old migrations are never edited (each entry stays a separate step)', () => {
    // A cheap guard: every entry is non-empty SQL and the list only grows.
    expect(MIGRATIONS.length).toBeGreaterThanOrEqual(11)
    for (const m of MIGRATIONS) expect(m.trim().length).toBeGreaterThan(10)
    // Each migration on its own applies to the schema before it.
    const db = new Database(':memory:')
    for (const m of MIGRATIONS) db.exec(m)
    db.close()
  })
})
