// Google Sheets sync. NextLead talks to a small Apps Script web app in the owner's own
// Sheet (see script.ts) — free, no Google Cloud project, no API key.
//
// One sync =
//  1. read the Sheet's Call List and bring back Status / Follow-up date / Notes that were
//     changed IN THE SHEET since NextLead last wrote them (so a team can work from the Sheet);
//  2. write all leads again (Call List + Full Details tabs).

import crypto from 'node:crypto'
import { BrowserWindow, net } from 'electron'
import { getDb } from '../db'
import { updateCrm } from '../db/crm'
import { callListValues, fullDetailColumns, loadLeads, typeLabel, type ExportLead } from '../export/excel'
import { whatsAppLink } from '../phone'
import { getSecret, getSettings, setSecret } from '../settings'
import { log } from '../logger'
import { buildAppsScript } from './script'
import { CRM_STATUSES } from '@shared/leads'
import type { SheetsStatus, SheetsSyncResult } from '@shared/sheets'

const STATE_KEY = 'sheets_state'
const AUTO_SYNC_MS = 30 * 60 * 1000

type Cell = string | number | boolean | null | { f: string }
interface Table {
  name: string
  headers: string[]
  rows: Cell[][]
  widths?: number[]
  frozenColumns?: number
  statusDropdown?: boolean
  colourRules?: boolean
  hideLastColumn?: boolean
}
interface SheetEdit {
  id: number
  status: string | null
  followUp: string | null
  notes: string | null
}
interface ScriptReply {
  ok: boolean
  error?: string
  name?: string
  url?: string
  edits?: SheetEdit[]
}

let syncing = false

// ---------- State ----------

type Saved = Omit<SheetsStatus, 'connected' | 'syncing'>
const EMPTY: Saved = { sheetName: null, sheetUrl: null, lastSyncAt: null, lastRows: 0, lastPulled: 0, lastError: null }

function readState(): Saved {
  const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(STATE_KEY) as { value: string } | undefined
  try {
    return { ...EMPTY, ...(row ? JSON.parse(row.value) : {}) }
  } catch {
    return { ...EMPTY }
  }
}

function writeState(patch: Partial<Saved>): void {
  const next = { ...readState(), ...patch }
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(STATE_KEY, JSON.stringify(next))
}

export async function getSheetsStatus(): Promise<SheetsStatus> {
  return { ...readState(), connected: !!(await getSecret('sheetsUrl')), syncing }
}

async function emit(): Promise<void> {
  const status = await getSheetsStatus()
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('sheets:changed', status)
  }
}

// ---------- Script + connection ----------

async function secretCode(): Promise<string> {
  let token = await getSecret('sheetsToken')
  if (!token) {
    token = crypto.randomBytes(18).toString('base64url')
    await setSecret('sheetsToken', token)
  }
  return token
}

/** The Apps Script to paste into the Sheet (contains this computer's secret code). */
export async function getAppsScript(): Promise<string> {
  return buildAppsScript(await secretCode())
}

function checkUrl(raw: string): string {
  const url = raw.trim()
  if (process.env.NEXTLEAD_TEST_SHEETS && /^http:\/\/127\.0\.0\.1:\d+\//.test(url)) return url
  if (!/^https:\/\/script\.google\.com\/(a\/[^/]+\/)?macros\/s\/[\w-]+\/exec$/.test(url)) {
    throw new Error(
      'That doesn\'t look like a Web app link. It should start with https://script.google.com/macros/s/ and end with /exec. ' +
        'In Apps Script, click Deploy → Manage deployments and copy the "Web app" URL.'
    )
  }
  return url
}

async function callScript(url: string, body: Record<string, unknown>, timeoutMs = 120_000): Promise<ScriptReply> {
  let res: Response
  try {
    res = await net.fetch(url, {
      method: 'POST',
      // text/plain keeps Google from asking for a pre-flight check; the script parses the JSON itself.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, secret: await secretCode() }),
      redirect: 'follow',
      signal: AbortSignal.timeout(timeoutMs)
    })
  } catch (err) {
    const msg = String((err as Error)?.message ?? err)
    if (/timeout|aborted/i.test(msg)) throw new Error('Google Sheets took too long to answer. Try again in a minute.')
    throw new Error('Could not reach Google Sheets. Check your internet connection.')
  }
  const text = await res.text()
  let reply: ScriptReply | null = null
  try {
    reply = JSON.parse(text)
  } catch {
    /* handled below */
  }
  if (!reply || typeof reply !== 'object') {
    if (res.status === 404) throw new Error('This Web app link was not found. In Apps Script use Deploy → Manage deployments and copy the Web app URL again.')
    if (/accounts\.google\.com|ServiceLogin|sign in/i.test(text) || res.status === 401 || res.status === 403) {
      throw new Error('Google asked for a sign-in. In Apps Script: Deploy → Manage deployments → Edit → set "Who has access" to "Anyone", then Deploy.')
    }
    throw new Error(`Google Sheets sent an unexpected answer (HTTP ${res.status}). Check the script was pasted completely and deployed as a Web app.`)
  }
  if (!reply.ok) {
    if (reply.error === 'wrong-secret') {
      throw new Error('The script in this Sheet has a different secret code. Copy the script from NextLead again, paste it over the old one, then Deploy → Manage deployments → Edit → Version: New version → Deploy.')
    }
    throw new Error(`Google Sheets: ${reply.error || 'unknown error'}`)
  }
  return reply
}

/** Check the link works, then save it. */
export async function connectSheets(rawUrl: string): Promise<SheetsStatus> {
  const url = checkUrl(rawUrl)
  const reply = await callScript(url, { action: 'ping' }, 60_000)
  await setSecret('sheetsUrl', url)
  // A different Sheet starts fresh: nothing there was written by NextLead yet.
  const prev = readState()
  if (prev.sheetUrl && reply.url && prev.sheetUrl !== reply.url) getDb().prepare('DELETE FROM sheet_sync').run()
  writeState({ sheetName: reply.name ?? null, sheetUrl: reply.url ?? null, lastError: null })
  log.info(`Google Sheets connected: ${reply.name}`)
  await emit()
  return getSheetsStatus()
}

export async function disconnectSheets(): Promise<SheetsStatus> {
  await setSecret('sheetsUrl', null)
  getDb().prepare('DELETE FROM sheet_sync').run()
  writeState({ ...EMPTY })
  log.info('Google Sheets disconnected')
  await emit()
  return getSheetsStatus()
}

// ---------- Sync ----------

/** Text that starts like a formula (= + - @) is kept as plain text in the Sheet. */
function text(v: unknown): Cell {
  if (v == null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? v : ''
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return ''
    const p = (n: number) => String(n).padStart(2, '0')
    return `${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())}`
  }
  const s = String(v)
  return /^[=+\-@]/.test(s) ? `'${s}` : s
}

function link(url: string | null | undefined, label: string): Cell {
  if (!url || !/^https?:\/\//.test(url)) return ''
  const q = (s: string) => s.replace(/"/g, '""')
  return { f: `=HYPERLINK("${q(url)}","${q(label)}")` }
}

const CALL_HEADERS: [string, number][] = [
  ['Score', 60], ['Business', 230], ['Category', 140], ['Area', 130], ['Phone', 140], ['Phone type', 85],
  ['WhatsApp', 90], ['Google Maps', 95], ['Problems', 300], ['Services to pitch', 220], ['Opening line', 380],
  ['Status', 120], ['Follow-up date', 110], ['Attempts', 75], ['Notes', 260], ['NextLead ID', 80]
]

function callListRow(l: ExportLead): Cell[] {
  const v = callListValues(l)
  const p = l.phones[0]
  const wa = p && p.type === 'mobile' ? whatsAppLink(p.e164, l.pitchWhatsapp) : null
  return [
    v.score,
    text(v.name),
    text(v.category),
    text(v.area),
    text(p ? p.display : 'No phone'),
    p ? typeLabel(p.type) : '',
    link(wa, 'WhatsApp'),
    link(l.mapsUrl, 'Open map'),
    text(v.problems),
    text(v.services),
    text(v.opening),
    l.status,
    l.followUpDate ?? '',
    l.attempts,
    text(l.notes),
    l.id
  ]
}

function buildTables(leads: ExportLead[]): Table[] {
  const details = fullDetailColumns()
  return [
    {
      name: 'Call List',
      headers: CALL_HEADERS.map(([h]) => h),
      widths: CALL_HEADERS.map(([, w]) => w),
      rows: leads.map(callListRow),
      frozenColumns: 2,
      statusDropdown: true,
      colourRules: true,
      hideLastColumn: true
    },
    {
      name: 'Full Details',
      headers: details.map((c) => c.header),
      widths: details.map((c) => Math.max(70, Math.min(320, c.width * 7))),
      rows: leads.map((l) =>
        details.map((c) => {
          const value = c.get(l)
          if (c.header === 'Follow-up date') return l.followUpDate ?? ''
          if (c.link && typeof value === 'string' && /^https?:/.test(value)) return c.header === 'Google Maps link' ? link(value, 'Open map') : text(value)
          return text(value)
        })
      ),
      frozenColumns: 2
    }
  ]
}

function normaliseDate(v: string | null): string | null {
  if (v == null) return null
  const s = v.trim()
  if (!s) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/) // 25/12/2026 (Indian day-first)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return null // not a date we understand: ignore
}

/** Apply edits made in the Sheet since NextLead last wrote it. Returns how many leads changed. */
function applySheetEdits(edits: SheetEdit[]): number {
  const db = getDb()
  const last = db.prepare('SELECT status, follow_up_date, notes FROM sheet_sync WHERE business_id = ?')
  const exists = db.prepare('SELECT 1 FROM businesses WHERE id = ?').pluck()
  let changed = 0
  for (const e of edits) {
    const prev = last.get(e.id) as { status: string; follow_up_date: string; notes: string } | undefined
    if (!prev || !exists.get(e.id)) continue
    const patch: { status?: string; followUpDate?: string | null; notes?: string } = {}
    const status = e.status?.trim()
    if (status && status !== prev.status && (CRM_STATUSES as readonly string[]).includes(status)) patch.status = status
    const follow = normaliseDate(e.followUp)
    if (follow != null && follow !== prev.follow_up_date) patch.followUpDate = follow || null
    if (e.notes != null && e.notes !== prev.notes) patch.notes = e.notes
    if (Object.keys(patch).length) {
      updateCrm(e.id, patch)
      changed++
    }
  }
  return changed
}

function rememberWritten(leads: ExportLead[]): void {
  const db = getDb()
  const up = db.prepare(
    `INSERT INTO sheet_sync (business_id, status, follow_up_date, notes) VALUES (?, ?, ?, ?)
     ON CONFLICT(business_id) DO UPDATE SET status = excluded.status, follow_up_date = excluded.follow_up_date, notes = excluded.notes`
  )
  db.transaction(() => {
    db.prepare('DELETE FROM sheet_sync').run()
    for (const l of leads) up.run(l.id, l.status, l.followUpDate ?? '', l.notes ?? '')
  })()
}

export async function syncSheets(reason = 'manual'): Promise<SheetsSyncResult> {
  const url = await getSecret('sheetsUrl')
  if (!url) throw new Error('Google Sheets is not connected yet. Set it up in Settings → Google Sheets.')
  if (syncing) throw new Error('A Google Sheets sync is already running.')
  syncing = true
  await emit()
  try {
    const read = await callScript(url, { action: 'read' })
    const pulled = applySheetEdits(read.edits ?? [])
    const leads = loadLeads({ scope: { kind: 'all' }, format: 'xlsx', onlyCallable: false, skipClosed: getSettings().sheets.skipClosed, minScore: 0 })
    const reply = await callScript(url, { action: 'write', tables: buildTables(leads) }, 300_000)
    rememberWritten(leads)
    writeState({
      sheetName: reply.name ?? null,
      sheetUrl: reply.url ?? null,
      lastSyncAt: new Date().toISOString(),
      lastRows: leads.length,
      lastPulled: pulled,
      lastError: null
    })
    log.info(`Google Sheets sync (${reason}): ${leads.length} leads written, ${pulled} changes brought back`)
    return { rows: leads.length, pulled, sheetUrl: reply.url ?? null }
  } catch (err) {
    const msg = (err as Error).message
    writeState({ lastError: msg })
    log.warn(`Google Sheets sync (${reason}) failed: ${msg}`)
    throw err
  } finally {
    syncing = false
    await emit()
  }
}

/** Background sync (after a search, every 30 minutes). Never throws. */
export async function autoSyncSheets(reason: string): Promise<void> {
  if (!getSettings().sheets.autoSync || syncing || !(await getSecret('sheetsUrl'))) return
  await syncSheets(reason).catch(() => undefined)
}

export function startSheetsTimer(): void {
  setInterval(() => void autoSyncSheets('every 30 minutes'), AUTO_SYNC_MS).unref?.()
}
