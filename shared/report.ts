// The weekly report: what you did this week (or last week) next to the week before.

export interface WeekNumbers {
  calls: number
  meetings: number
  activeDays: number
  newLeads: number
  searches: number
  interested: number
  meetingSet: number
  won: number
  proposals: number
  proposalValue: number
  wonOneTime: number
  wonMonthly: number
}

export interface WeeklyReport {
  /** 0 = this week so far, 1 = last week. */
  offset: number
  from: string
  to: string
  /** "11–17 Nov" */
  label: string
  now: WeekNumbers
  /** The week before, over the same number of days. */
  before: WeekNumbers
  bestDay: { date: string; calls: number } | null
  streak: number
  followUpsNextWeek: number
  /** Short plain-English lines. */
  highlights: string[]
  /** The whole report as plain text (copy / Telegram). */
  text: string
}
