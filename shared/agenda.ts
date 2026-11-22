// Calendar items (D2): everything with a date, from leads, sequences, deals, the owner's calendar and notes.

export type CalKind = 'callback' | 'meeting' | 'reengage' | 'sequence' | 'renewal' | 'ical' | 'todo'

export interface CalItem {
  /** "callback:12", "todo:5", "ical:3" … */
  id: string
  kind: CalKind
  title: string
  /** YYYY-MM-DD (local). */
  date: string
  /** HH:MM, or null for all-day. */
  time: string | null
  /** End HH:MM (calendar meetings). */
  endTime?: string | null
  businessId?: number | null
  noteId?: number | null
  todoId?: number | null
  done?: boolean
  /** Can be dragged to another day / time. */
  movable: boolean
  url?: string | null
}

export const CAL_KIND_LABELS: Record<CalKind, string> = {
  callback: 'Callbacks',
  meeting: 'Meetings (leads)',
  reengage: 'Not now / retry',
  sequence: 'Sequence steps',
  renewal: 'Renewals',
  ical: 'My calendar',
  todo: 'To-dos'
}
