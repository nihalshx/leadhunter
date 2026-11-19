// Follow-up dates from everyday words in a call note: "call back next Thursday",
// "try again in 3 days", "after 2/12 4 pm" (day/month, as in India). Uses chrono-node
// (MIT, the same library Frigade's Yogurt uses). Works offline, no AI.

import * as chrono from 'chrono-node'

export interface NoteDate {
  /** YYYY-MM-DD in the owner's local time. */
  date: string
  /** The words it came from, e.g. "next Thursday". */
  text: string
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const PAST = /\b(called|rang|spoke|talked|met|visited|was|were|did|had|went|since)\b[^.!?]*$/i

/** The first future date mentioned in a note (today counts), or null. */
export function followUpFromNote(note: string, now = new Date()): NoteDate | null {
  if (!note.trim()) return null
  const today = ymd(now)
  const limit = new Date(now)
  limit.setFullYear(limit.getFullYear() + 1)
  // en.GB reads 2/12 as 2 December (day first), like Indian dates.
  for (const r of chrono.en.GB.parse(note, now, { forwardDate: true })) {
    // "called on Monday", "spoke last week": about the past, not a follow-up.
    if (PAST.test(note.slice(Math.max(0, r.index - 24), r.index)) || /\blast\b|\bago\b/i.test(r.text)) continue
    const d = r.start.date()
    const date = ymd(d)
    if (date >= today && d <= limit) return { date, text: r.text }
  }
  return null
}
