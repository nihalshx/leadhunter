// Google reviews: the latest reviews of a lead and what they say (complaints, praise).
// Google only shows reviews to signed-in visitors, so this needs a Google login (Settings).

export interface ReviewItem {
  /** 1–5 stars. */
  rating: number | null
  text: string
  /** As Google shows it, e.g. "2 weeks ago". */
  when: string
  ownerReplied: boolean
}

export interface ReviewTheme {
  theme: string
  count: number
  /** A short example from a review. */
  quote: string
}

export interface ReviewInsights {
  complaints: ReviewTheme[]
  praise: ReviewTheme[]
  summary: string
  /** Average stars of the reviews read. */
  recentAvg: number | null
  /** Share of reviews the owner replied to (0–1). */
  ownerReplyRate: number | null
  read: number
  generatedBy: 'ai' | 'rules'
}

export interface LeadReviews {
  status: 'none' | 'ok' | 'no_reviews' | 'error'
  checkedAt: string | null
  error: string | null
  reviews: ReviewItem[]
  insights: ReviewInsights | null
}

export interface ReviewsLoginStatus {
  loggedIn: boolean
  checkedToday: number
  dailyCap: number
}

export interface ReviewRunState {
  running: boolean
  done: number
  total: number
  current: string | null
  /** Why it stopped (cap, login, Google check) or the last error. */
  message: string | null
}

/** Complaint themes NextLead's services can fix (they feed the opportunity score). */
export const FIXABLE_THEMES: Record<string, ('Website' | 'SEO' | 'Social media management / poster design' | 'Meta / Google Ads' | 'WhatsApp / automation')[]> = {
  'Hard to reach by phone': ['WhatsApp / automation'],
  'Hard to book an appointment': ['Website', 'WhatsApp / automation'],
  'Long waiting time': ['WhatsApp / automation'],
  'Slow to reply': ['WhatsApp / automation']
}
