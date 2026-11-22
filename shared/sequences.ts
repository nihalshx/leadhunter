// Follow-up sequences: a few planned touches (WhatsApp, call) on set days after you start.
// NextLead reminds you when each step is due; you press Send or make the call yourself.

/** scan_report = send the free scan report (opens WhatsApp with the file shown to attach). */
export type SequenceStepKind = 'whatsapp' | 'call' | 'scan_report'

export interface SequenceStep {
  /** Day 1 = the day you start the sequence. */
  day: number
  kind: SequenceStepKind
  /** WhatsApp message, or a reminder for the call. Placeholders: {name} {area} {owner} {agency} {pitch}. */
  text: string
}

export interface Sequence {
  id: number
  name: string
  steps: SequenceStep[]
  /** Leads on it right now. */
  active: number
}

export interface SequenceRunView {
  id: number
  businessId: number
  sequenceId: number
  sequenceName: string
  startDate: string
  status: 'active' | 'done' | 'stopped'
  stopReason: string | null
  /** Index of the next step to do (when active). */
  step: number
  steps: (SequenceStep & { due: string; result: 'done' | 'skipped' | null; at: string | null })[]
}

/** A step due today (or overdue), ready to act on in the Call Tracker. */
export interface SequenceTask {
  runId: number
  businessId: number
  name: string
  area: string | null
  score: number
  status: string
  sequenceName: string
  stepIndex: number
  stepCount: number
  kind: SequenceStepKind
  /** Message with the placeholders filled in. */
  text: string
  due: string
  phoneE164: string | null
  phoneDisplay: string | null
  /** Only mobiles get WhatsApp. */
  mobile: boolean
}

export const PLACEHOLDERS = ['{name}', '{area}', '{owner}', '{agency}', '{pitch}'] as const

/** Statuses that end a sequence: they replied (or said no, or you won them). */
export const SEQUENCE_STOP_STATUSES = ['Interested', 'Meeting set', 'Proposal sent', 'Won', 'Not interested', 'Lost', 'Not now', 'Unreachable']
