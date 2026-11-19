// The activity chart (like GitHub's contribution graph): calls logged and meetings recorded per day.

export interface ActivityDay {
  /** Local date, YYYY-MM-DD. */
  date: string
  calls: number
  meetings: number
}

export interface ActivityData {
  /** Every day from `from` to today (inclusive), oldest first. */
  days: ActivityDay[]
  from: string
  today: string
  totals: { calls: number; meetings: number; activeDays: number }
  /** Days in a row with at least one call or meeting, up to today (today may still be empty). */
  currentStreak: number
  longestStreak: number
  bestDay: { date: string; count: number } | null
  todayCount: number
}
