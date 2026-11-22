// Lead chat (D4): the timeline item shape, WhatsApp export parsing and rules-based suggestions.
// Pure functions only. Suggestions never change anything until the owner taps Apply.

import { followUpFromNote, type FollowUpOptions } from './followup'
import { formatMoney, parsePrice } from './money'

export type ChatKind = 'note' | 'call' | 'status' | 'sequence' | 'meeting' | 'proposal' | 'scan' | 'whatsapp'

export interface ChatItem {
  id: string
  kind: ChatKind
  /** ISO time. */
  at: string
  /** For notes / WhatsApp: who wrote it ("You", or the name in the chat). */
  author?: string | null
  text: string
  /** Saved voice note (media path), if kept. */
  audio?: string | null
  /** WhatsApp: message from the lead (true) or from you (false). */
  incoming?: boolean
}

// ---------- WhatsApp "Export chat" (.txt, without media) ----------

export interface WaMessage {
  at: string
  author: string | null
  text: string
}

// Android:  12/01/2026, 4:05 pm - Name: message      (also 12/01/26, 16:05 - Name: message)
const ANDROID = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\s+[-–]\s+(.*)$/i
// iPhone:   [12/01/26, 4:05:12 PM] Name: message
const IPHONE = /^‎?\[(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]\.?\s?m\.?)?\]\s+(.*)$/i

function toIso(d: string, m: string, y: string, h: string, min: string, s: string | undefined, ampm: string | undefined, dayFirst: boolean): string {
  let year = Number(y)
  if (year < 100) year += 2000
  let hour = Number(h)
  const ap = ampm?.replace(/[.\s]/g, '').toLowerCase()
  if (ap === 'pm' && hour < 12) hour += 12
  if (ap === 'am' && hour === 12) hour = 0
  const [day, month] = dayFirst ? [Number(d), Number(m)] : [Number(m), Number(d)]
  return new Date(year, month - 1, day, hour, Number(min), Number(s ?? 0)).toISOString()
}

/** Messages from a WhatsApp export. dayFirst: true for India/UK formats (default); US exports use month first. */
export function parseWhatsAppExport(text: string, dayFirst = true): WaMessage[] {
  const out: WaMessage[] = []
  // If any first number > 12 in the second slot, the file is month-first.
  const lines = text.replace(/\r/g, '').split('\n')
  if (dayFirst && lines.some((l) => { const m = l.match(ANDROID) ?? l.match(IPHONE); return !!m && Number(m[2]) > 12 })) dayFirst = false
  for (const raw of lines) {
    const line = raw.replace(/^‎/, '')
    const m = line.match(IPHONE) ?? line.match(ANDROID)
    if (m) {
      const rest = m[8]
      const i = rest.indexOf(': ')
      const author = i > 0 && i < 60 ? rest.slice(0, i).trim() : null
      const msg = (i > 0 && i < 60 ? rest.slice(i + 2) : rest).replace(/^‎/, '')
      // Skip system lines ("Messages and calls are end-to-end encrypted", "<Media omitted>").
      if (!author || /end-to-end encrypted|<media omitted>|image omitted|video omitted|this message was deleted/i.test(msg)) continue
      out.push({ at: toIso(m[1], m[2], m[3], m[4], m[5], m[6], m[7], dayFirst), author, text: msg })
    } else if (out.length && line.trim()) {
      out[out.length - 1].text += `\n${line}` // a message that runs over several lines
    }
  }
  return out
}

/** "WhatsApp Chat with +91 98470 11202.txt" → "+919847011202"-ish digits, or null. */
export function phoneFromExportName(fileName: string): string | null {
  const m = fileName.match(/\+?[\d\s()-]{8,}/)
  const d = m ? m[0].replace(/[^\d+]/g, '') : ''
  return d.replace(/\D/g, '').length >= 8 ? d : null
}

// ---------- Suggestions after a note ----------

export type Suggestion =
  | { kind: 'followUp'; label: string; date: string; time: string | null }
  | { kind: 'status'; label: string; status: string }
  | { kind: 'budget'; label: string; budget: string }
  | { kind: 'decisionMaker'; label: string; name: string }
  | { kind: 'todo'; label: string; text: string; due: string | null }

const STATUS_WORDS: [RegExp, string][] = [
  [/\bnot interested\b|\bno thanks\b|\bdon'?t want\b/i, 'Not interested'],
  [/\bmeeting (set|fixed|booked)\b|\bmeet (on|at|tomorrow|next)\b/i, 'Meeting set'],
  [/\bnot now\b|\blater (this|next) (year|month)\b|\bafter (diwali|onam|pongal|eid)\b/i, 'Not now'],
  [/\binterested\b|\bwants?\b|\blooking for\b|\bneeds?\b/i, 'Interested'],
  [/\bcall (me |him |her )?back\b|\bbusy\b/i, 'Call back']
]

/** Rules: follow-up date/time, a status, budget, decision maker, to-dos ("send …", "need to …"). */
export function suggestFromNote(note: string, currency: string, opts: FollowUpOptions = {}, now = new Date()): Suggestion[] {
  const out: Suggestion[] = []
  const fu = followUpFromNote(note, now, opts)
  if (fu) out.push({ kind: 'followUp', label: `Follow-up ${new Date(`${fu.date}T${fu.time ?? '12:00'}:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}${fu.time ? ` ${fu.time}` : ''}`, date: fu.date, time: fu.time ?? null })
  for (const [re, status] of STATUS_WORDS)
    if (re.test(note)) {
      out.push({ kind: 'status', label: status, status })
      break
    }
  const b = note.match(/\bbudget\b[^\d\u20B9$]{0,20}([\u20B9$]?\s?[\d.,]+\s?(?:k|l|lakh|lakhs|cr|crore|m)?)/i)
  if (b) {
    const p = parsePrice(b[1])
    if (p.price) out.push({ kind: 'budget', label: `Budget ${formatMoney(p.price, currency)}`, budget: String(p.price) })
  }
  const dm = note.match(/\b(?:[Ss]poke (?:to|with)|[Tt]alked to|[Oo]wner(?: is)?|[Dd]ecision maker(?: is)?)\s+((?:[Dd]r\.?\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)/)
  if (dm) out.push({ kind: 'decisionMaker', label: `Decision maker: ${dm[1]}`, name: dm[1] })
  for (const t of note.matchAll(/\b(?:need to|have to|must|to do:?|todo:?)\s+([^.,;!?]{3,60})|\b(send (?:the |a |him |her |them )?[^.,;!?]{3,50})/gi)) {
    const text = (t[1] ?? t[2]).trim()
    out.push({ kind: 'todo', label: `To-do: ${text}`, text: text[0].toUpperCase() + text.slice(1), due: null })
  }
  return out
}
