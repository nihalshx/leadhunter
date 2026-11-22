// Test databases: built in a temp folder with the app's own migrations.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS } from '../electron/db/migrations'

export const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'nextlead-db-'))

/** A database file at schema version `version` (as an older NextLead would have left it). */
export function oldDatabase(version: number): { dir: string; file: string; db: Database.Database } {
  const dir = tempDir()
  const file = path.join(dir, 'nextlead.db')
  const db = new Database(file)
  db.pragma('foreign_keys = ON')
  for (let v = 0; v < version; v++) db.exec(MIGRATIONS[v])
  db.pragma(`user_version = ${version}`)
  return { dir, file, db }
}

/** Sample leads using only v1 tables (so they fit every schema version). Made-up businesses. */
export function seedV1(db: Database.Database): void {
  const s = db.prepare("INSERT INTO searches (niche, location_text, status) VALUES ('Dental clinics', 'Kakkanad, Kochi', 'done')").run().lastInsertRowid
  const add = db.prepare('INSERT INTO businesses (place_id, name, category, area, city, rating, review_count, website_url, maps_url, first_search_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  const rows: [string, string, number, number | null, string | null, string, string, string | null][] = [
    ['p1', 'Pearl Dental Care', 3.9, 14, 'https://pearl.example', '+919847011202', 'Call back', 'Asked to call after 5 pm — owner is Dr. Asha'],
    ['p2', 'Bright Smile Dental Studio', 4.6, 212, null, '+919847011201', 'Interested', 'Wants online booking; budget ₹40k'],
    ['p3', 'Metro Dental Clinic', 4.0, 19, 'https://metro.example', '+914842421210', 'Not interested', ''],
    ['p4', 'Lotus Dental & Implant Centre', 4.3, 44, null, null as unknown as string, 'New', '']
  ]
  rows.forEach(([pid, name, rating, reviews, web, phone, status, notes], i) => {
    const id = add.run(pid, name, 'Dentist', 'Kakkanad', 'Kochi', rating, reviews, web, `https://maps.example/${pid}`, s).lastInsertRowid as number
    db.prepare('INSERT INTO search_results (search_id, business_id) VALUES (?, ?)').run(s, id)
    if (phone) db.prepare("INSERT INTO phones (business_id, raw, e164, type, is_primary) VALUES (?, ?, ?, ?, 1)").run(id, phone, phone, phone.startsWith('+91484') ? 'landline' : 'mobile')
    db.prepare('INSERT INTO crm (business_id, status, follow_up_date, attempts, tags, notes) VALUES (?, ?, ?, ?, ?, ?)').run(id, status, i === 0 ? '2026-11-25' : null, i, i === 1 ? 'hot' : '', notes)
    for (let k = 0; k < i; k++) db.prepare("INSERT INTO call_logs (business_id, at, outcome, note) VALUES (?, datetime('now', ?), 'No answer', ?)").run(id, `-${k + 1} days`, `try ${k + 1}`)
    db.prepare("INSERT INTO lead_insights (business_id, opportunity_score, callable, problems_json, services_json, pitch_call, pitch_whatsapp, generated_by) VALUES (?, ?, ?, ?, ?, ?, ?, 'rules')").run(
      id, 90 - i * 20, phone ? 1 : 0,
      JSON.stringify([{ key: 'noWebsite', text: web ? 'Slow website' : 'No website', points: 35, services: ['Website'] }]),
      JSON.stringify(['Website']), `Hi, am I speaking with ${name}?`, `Hi! This is Rahul about ${name}.`
    )
  })
}

/** What must survive an upgrade: leads, phones, CRM status/notes/follow-ups and call history. */
export function snapshotCrm(db: Database.Database) {
  return {
    businesses: db.prepare('SELECT id, place_id, name, rating, review_count, website_url FROM businesses ORDER BY id').all(),
    phones: db.prepare('SELECT business_id, e164, type FROM phones ORDER BY id').all(),
    crm: db.prepare('SELECT business_id, status, follow_up_date, attempts, tags, notes FROM crm ORDER BY business_id').all(),
    calls: db.prepare('SELECT business_id, outcome, note FROM call_logs ORDER BY id').all(),
    insights: db.prepare('SELECT business_id, opportunity_score, pitch_call FROM lead_insights ORDER BY business_id').all()
  }
}
