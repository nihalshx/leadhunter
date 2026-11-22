// Telegram alerts (idea from n8n's Nod): your own free bot, made with @BotFather, paired with
// your Telegram account by a one-time code. Uses Telegram's official Bot API with long polling,
// so no public server is needed. Only the paired account can talk to the bot.

import crypto from 'node:crypto'
import { net } from 'electron'
import { getDb } from './db'
import { callQueue } from './db/crm'
import { getSecret, getSettings, setSecret } from './settings'
import { log } from './logger'
import { todayPlan, todaySentence } from './today'
import { whatsAppLink, normalisePhone } from './phone'
import type { TelegramStatus } from '@shared/integrations'

const API = (process.env.NEXTLEAD_TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, '')
const STATE_KEY = 'telegram_state'
const PAIR_MINUTES = 15

interface State {
  botUsername: string | null
  chatId: number | null
  chatName: string | null
  offset: number
  pairing: { code: string; expiresAt: string } | null
  lastError: string | null
}
const EMPTY: State = { botUsername: null, chatId: null, chatName: null, offset: 0, pairing: null, lastError: null }

function readState(): State {
  const r = getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(STATE_KEY) as string | undefined
  try {
    return { ...EMPTY, ...(r ? JSON.parse(r) : {}) }
  } catch {
    return { ...EMPTY }
  }
}

function writeState(patch: Partial<State>): State {
  const next = { ...readState(), ...patch }
  getDb()
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(STATE_KEY, JSON.stringify(next))
  return next
}

class TelegramError extends Error {
  constructor(
    message: string,
    public code: number | null
  ) {
    super(message)
  }
}

async function call<T = any>(method: string, params: Record<string, unknown>, opts: { token?: string; timeoutMs?: number } = {}): Promise<T> {
  const token = opts.token ?? (await getSecret('telegramToken'))
  if (!token) throw new TelegramError('No bot key saved', null)
  let res: Response
  try {
    res = await net.fetch(`${API}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000)
    })
  } catch (err) {
    throw new TelegramError(`Could not reach Telegram (${(err as Error).message})`, null)
  }
  const data = (await res.json().catch(() => null)) as { ok: boolean; result?: T; description?: string; error_code?: number } | null
  if (!data?.ok) throw new TelegramError(data?.description ?? `HTTP ${res.status}`, data?.error_code ?? res.status)
  return data.result as T
}

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function sendTo(chatId: number, html: string): Promise<void> {
  // Telegram's limit is 4096 characters per message.
  await call('sendMessage', { chat_id: chatId, text: html.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true })
}

// ---------- Messages ----------

/** Rival alerts not yet sent, grouped per lead (one block per lead), newest first. */
function rivalDigest(markSent: boolean): string[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT lc.id, lc.business_id, b.name, lc.text, lc.opener FROM lead_changes lc JOIN businesses b ON b.id = lc.business_id
       LEFT JOIN crm c ON c.business_id = b.id LEFT JOIN lead_insights li ON li.business_id = b.id
       WHERE lc.dedupe_key IS NOT NULL AND lc.digested_at IS NULL AND b.excluded_reason IS NULL AND COALESCE(c.status, 'New') NOT IN ('Won', 'Lost')
       ORDER BY COALESCE(li.opportunity_score, 0) DESC, lc.id`
    )
    .all() as { id: number; business_id: number; name: string; text: string; opener: string | null }[]
  if (!rows.length) return []
  const byLead = new Map<number, typeof rows>()
  for (const r of rows) byLead.set(r.business_id, [...(byLead.get(r.business_id) ?? []), r])
  const lines = ['', '<b>Fresh reasons to call</b>']
  for (const list of [...byLead.values()].slice(0, 10)) {
    lines.push(`• <b>${esc(list[0].name)}</b>: ${list.map((r) => esc(r.text)).join('; ')}`)
    if (list[0].opener) lines.push(`  <i>${esc(list[0].opener)}</i>`)
  }
  if (markSent) {
    const mark = db.prepare("UPDATE lead_changes SET digested_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?")
    db.transaction(() => rows.forEach((r) => mark.run(r.id)))()
  }
  return lines
}

function todayText(markSent = false): string {
  const plan = todayPlan()
  const lines = [`<b>Your NextLead day</b>`, esc(todaySentence(plan) ?? 'Nothing due today — a good day for a new search.')]
  if (plan.hotLeads.length) {
    lines.push('', '<b>Hot new leads</b>')
    for (const l of plan.hotLeads) lines.push(`• ${esc(l.name)}${l.area ? ` (${esc(l.area)})` : ''} — score ${l.score}`)
  }
  const rival = rivalDigest(markSent)
  if (rival.length) lines.push(...rival)
  else if (plan.recentChanges.length) {
    lines.push('', '<b>Changed since last check</b>')
    for (const c of plan.recentChanges) lines.push(`• ${esc(c.name)}: ${esc(c.text)}`)
  }
  lines.push('', 'Send /calls for today’s call list with numbers.')
  return lines.join('\n')
}

function callsText(): string {
  const q = callQueue()
  const row = (r: (typeof q.due)[number], tag: string) => {
    const phone = r.phoneE164 ? normalisePhone(r.phoneE164) : null
    const wa = r.phoneE164 && r.phoneType === 'mobile' ? ` · <a href="${esc(whatsAppLink(r.phoneE164, r.pitchWhatsapp ?? undefined))}">WhatsApp</a>` : ''
    return `• <b>${esc(r.name)}</b> — ${r.score}${tag ? ` · ${esc(tag)}` : ''}\n  ${phone ? esc(phone.display) : 'no phone'}${wa}`
  }
  const lines: string[] = []
  if (q.due.length) {
    lines.push(`<b>Follow-ups due (${q.due.length})</b>`)
    for (const r of q.due.slice(0, 12)) lines.push(row(r, r.followUpDate && r.followUpDate < q.today ? `${r.status}, overdue` : r.status))
  }
  if (q.fresh.length) {
    if (lines.length) lines.push('')
    lines.push('<b>Best new leads to call</b>')
    for (const r of q.fresh.slice(0, 8)) lines.push(row(r, ''))
  }
  if (!lines.length) lines.push('Nothing to call right now. Run a new search in NextLead.')
  lines.push('', 'Log what happened in NextLead’s Call Tracker.')
  return lines.join('\n')
}

const HELP = [
  '<b>NextLead bot</b>',
  '/today — today’s plan: follow-ups, hot new leads, changes',
  '/calls — today’s call list with numbers and WhatsApp links',
  '/help — this list',
  '',
  'You’ll also get the morning plan, schedule results and alerts when a search needs you (change these in NextLead → Settings).'
].join('\n')

// ---------- Polling ----------

let polling = false
let stopRequested = false

async function handle(msg: any): Promise<void> {
  const chat = msg?.chat
  const text = String(msg?.text ?? '').trim()
  if (!chat || chat.type !== 'private' || !text) return
  const st = readState()
  if (!st.chatId) {
    const m = text.match(/^\/start\s+(\d{6})$/) || text.match(/^(\d{6})$/)
    if (m && st.pairing && m[1] === st.pairing.code && new Date(st.pairing.expiresAt) > new Date()) {
      const name = [msg.from?.first_name, msg.from?.username ? `@${msg.from.username}` : ''].filter(Boolean).join(' ')
      writeState({ chatId: chat.id, chatName: name || 'your account', pairing: null, lastError: null })
      log.info(`Telegram paired with ${name}`)
      await sendTo(chat.id, `✅ <b>Connected to NextLead.</b>\nOnly this Telegram account can use this bot.\n\n${HELP}`)
    } else {
      await sendTo(chat.id, 'This is a private NextLead bot. To connect, open NextLead → Settings → Telegram & webhooks and use the button or code shown there.')
    }
    return
  }
  if (chat.id !== st.chatId) {
    await sendTo(chat.id, 'This NextLead bot belongs to someone else.')
    return
  }
  const cmd = text.split(/\s+/)[0].toLowerCase().replace(/@.*$/, '')
  if (cmd === '/today') await sendTo(chat.id, todayText())
  else if (cmd === '/calls') await sendTo(chat.id, callsText())
  else await sendTo(chat.id, HELP)
}

async function pollLoop(): Promise<void> {
  if (polling) return
  polling = true
  stopRequested = false
  let wait = 0
  while (!stopRequested && (await getSecret('telegramToken'))) {
    if (wait) await new Promise((r) => setTimeout(r, wait))
    try {
      const st = readState()
      const updates = await call<any[]>('getUpdates', { offset: st.offset, timeout: 25, allowed_updates: ['message'] }, { timeoutMs: 35_000 })
      wait = 0
      for (const u of updates) {
        writeState({ offset: u.update_id + 1 })
        await handle(u.message).catch((err) => log.warn('Telegram message failed', err))
      }
      if (readState().lastError) writeState({ lastError: null })
    } catch (err) {
      const e = err as TelegramError
      if (e.code === 401 || e.code === 404) {
        writeState({ lastError: 'Telegram says the bot key is no longer valid. Connect again with a new key from @BotFather.' })
        break
      }
      if (e.code === 409) {
        writeState({ lastError: 'Another program is using this bot (or it has a webhook). Use this bot only with NextLead.' })
        wait = 60_000
      } else {
        wait = Math.min(120_000, (wait || 5_000) * 2)
      }
    }
  }
  polling = false
}

// ---------- Public ----------

export function getTelegramStatus(hasToken: boolean): TelegramStatus {
  const st = readState()
  const pairing = st.pairing && new Date(st.pairing.expiresAt) > new Date() ? st.pairing : null
  return {
    hasToken,
    botUsername: st.botUsername,
    paired: !!st.chatId,
    chatName: st.chatName,
    pairing: pairing && st.botUsername ? { code: pairing.code, link: `https://t.me/${st.botUsername}?start=${pairing.code}`, expiresAt: pairing.expiresAt } : null,
    lastError: st.lastError
  }
}

export async function telegramStatus(): Promise<TelegramStatus> {
  return getTelegramStatus(!!(await getSecret('telegramToken')))
}

function newPairing(): State['pairing'] {
  return { code: String(crypto.randomInt(100000, 1000000)), expiresAt: new Date(Date.now() + PAIR_MINUTES * 60_000).toISOString() }
}

export async function connectTelegram(rawToken: string): Promise<TelegramStatus> {
  const token = rawToken.trim()
  if (!/^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(token)) {
    throw new Error('That doesn’t look like a bot key. In Telegram, @BotFather sends it as a line like 123456789:AAH…')
  }
  let me: { username: string }
  try {
    me = await call('getMe', {}, { token })
  } catch (err) {
    const e = err as TelegramError
    throw new Error(e.code === 401 || e.code === 404 ? 'Telegram says this bot key is not valid. Copy it again from @BotFather.' : e.message)
  }
  await setSecret('telegramToken', token)
  writeState({ ...EMPTY, botUsername: me.username, pairing: newPairing() })
  log.info(`Telegram bot connected: @${me.username}`)
  void pollLoop()
  return telegramStatus()
}

export async function newPairingCode(): Promise<TelegramStatus> {
  writeState({ pairing: newPairing() })
  void pollLoop()
  return telegramStatus()
}

export async function disconnectTelegram(): Promise<TelegramStatus> {
  stopRequested = true
  await setSecret('telegramToken', null)
  writeState({ ...EMPTY })
  log.info('Telegram disconnected')
  return telegramStatus()
}

export async function testTelegram(): Promise<{ ok: boolean; message: string }> {
  const st = readState()
  if (!st.chatId) return { ok: false, message: 'Pair your Telegram account first.' }
  try {
    await sendTo(st.chatId, `👋 Test from NextLead. Alerts will arrive here.\n\n${todayText()}`)
    return { ok: true, message: 'Sent — check Telegram.' }
  } catch (err) {
    return { ok: false, message: (err as Error).message }
  }
}

export type TelegramAlertKind = 'digest' | 'schedule' | 'search' | 'weekly' | 'reminder'

/** Send an alert if Telegram is paired and that kind is switched on. Never throws. */
export function telegramAlert(kind: TelegramAlertKind, title: string, body: string): void {
  const st = readState()
  if (!st.chatId) return
  const t = getSettings().telegram
  if (kind === 'reminder' && !getSettings().followUp.telegram) return
  if ((kind === 'weekly' && !t.weekly) || (kind === 'digest' && !t.digest) || (kind === 'schedule' && !t.scheduleResults) || (kind === 'search' && !t.searchAlerts)) return
  const html = kind === 'digest' ? todayText(true) : `<b>${esc(title)}</b>\n${esc(body)}`
  void sendTo(st.chatId, html).catch((err) => log.warn(`Telegram alert failed: ${(err as Error).message}`))
}

export function initTelegram(): void {
  void getSecret('telegramToken').then((t) => {
    if (t) void pollLoop()
  })
}
