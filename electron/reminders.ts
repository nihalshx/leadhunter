// Callback reminders (D1): a desktop notification a few minutes before a callback with a time,
// with Call / WhatsApp / Snooze 1 h / Tomorrow (buttons on macOS; a click opens the lead everywhere).
// Optional Telegram reminder. Nothing is ever sent to the lead.

import { Notification, shell } from 'electron'
import { getDb } from './db'
import { getSettings } from './settings'
import { mascotTitle } from '@shared/mascot'
import { log } from './logger'
import { showWindow } from './desktop'
import { telegramAlert } from './telegram'
import { todayLocal, updateCrm } from './db/crm'
import { normalisePhone, telLink, whatsAppLink } from './phone'
import { CLOSED_STATUSES } from '@shared/insights'

const localStamp = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

export interface DueReminder {
  id: number
  name: string
  at: string
  e164: string | null
  type: string | null
  pitchWhatsapp: string | null
}

/** Callbacks whose reminder time has come (and not shown yet). */
export function dueReminders(now = new Date()): DueReminder[] {
  const before = getSettings().followUp.remindMinutes
  const from = localStamp(new Date(now.getTime() - 60 * 60_000))
  const to = localStamp(new Date(now.getTime() + before * 60_000))
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  return getDb()
    .prepare(
      `SELECT b.id, b.name, c.follow_up_at AS at, p.e164, p.type, li.pitch_whatsapp AS pitchWhatsapp FROM crm c JOIN businesses b ON b.id = c.business_id
       LEFT JOIN lead_insights li ON li.business_id = b.id
       LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL AND invalid = 0 ORDER BY is_primary DESC, id LIMIT 1)
       WHERE c.follow_up_at IS NOT NULL AND c.follow_up_at BETWEEN ? AND ? AND (c.reminded_at IS NULL OR c.reminded_at != c.follow_up_at)
         AND c.status NOT IN (${closed}) AND b.excluded_reason IS NULL`
    )
    .all(from, to, ...CLOSED_STATUSES) as DueReminder[]
}

function show(r: DueReminder): void {
  const time = new Date(`${r.at}:00`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const phone = r.e164 ? normalisePhone(r.e164)?.display ?? r.e164 : null
  const body = `Call back at ${time}${phone ? ` · ${phone}` : ''}`
  telegramAlert('reminder', `Callback: ${r.name}`, body)
  if (!Notification.isSupported()) return
  const actions = [{ type: 'button' as const, text: 'Call' }, { type: 'button' as const, text: 'WhatsApp' }, { type: 'button' as const, text: 'Snooze 1 h' }, { type: 'button' as const, text: 'Tomorrow' }]
  const n = new Notification({ title: mascotTitle(getSettings().mascot, `Callback: ${r.name}`), body, actions, timeoutType: 'never' })
  n.on('click', () => showWindow(`/leads/${r.id}`))
  n.on('action', (_e, i) => {
    try {
      if (i === 0 && r.e164) void shell.openExternal(telLink(r.e164))
      else if (i === 1 && r.e164) void shell.openExternal(whatsAppLink(r.e164))
      else if (i === 2) snooze(r.id, 60)
      else if (i === 3) {
        const [, hm] = r.at.split('T')
        updateCrm(r.id, { followUpDate: todayLocal(1), followUpTime: hm })
      }
    } catch (err) {
      log.warn('Reminder action failed', err)
    }
  })
  n.show()
}

export function snooze(businessId: number, minutes: number): void {
  const at = localStamp(new Date(Date.now() + minutes * 60_000))
  updateCrm(businessId, { followUpDate: at.slice(0, 10), followUpTime: at.slice(11, 16) })
}

export function checkReminders(): number {
  const due = dueReminders()
  const mark = getDb().prepare('UPDATE crm SET reminded_at = follow_up_at WHERE business_id = ?')
  for (const r of due) {
    mark.run(r.id)
    show(r)
  }
  if (due.length) log.info(`Callback reminders shown: ${due.length}`)
  return due.length
}

let timer: NodeJS.Timeout | null = null
export function startReminders(): void {
  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    try {
      checkReminders()
    } catch (err) {
      log.warn('Reminder check failed', err)
    }
  }, 60_000)
}
