// Opportunity score, problems found, services to pitch, and CRM types.

export const SERVICES = [
  'Website',
  'SEO',
  'Social media management / poster design',
  'Meta / Google Ads',
  'WhatsApp / automation'
] as const
export type Service = (typeof SERVICES)[number]

/** Proof for a problem: a picture crop, a text snippet, a link, a date or a number. */
export interface Evidence {
  type: 'screenshot_crop' | 'text' | 'url' | 'date' | 'metric' | 'image_match'
  /** Picture inside the media folder. */
  file?: string
  rect?: { x: number; y: number; w: number; h: number }
  text?: string
  url?: string
  date?: string
  metric?: { name: string; value: number | string }
}

export type Confidence = 'high' | 'medium' | 'low'
export type EvidenceSource = 'website_audit' | 'instagram_audit' | 'maps' | 'reviews' | 'adlibrary' | 'image_match'

/** Ads, in three states (R3): never "not running ads" from a pixel check alone. */
export type AdsState = 'running' | 'none_found' | 'unknown'
export const ADS_STATE_LABELS: Record<AdsState, string> = { running: 'Running ads', none_found: 'No ads found', unknown: 'Ads unknown' }

export interface Problem {
  key: string
  /** Plain-English problem, e.g. "No website". */
  text: string
  points: number
  services: Service[]
  /** Proof (all optional; older rows have none). */
  evidence?: Evidence[]
  /** low = shown as "Unsure", never pitched, 0 points. */
  confidence?: Confidence
  /** When the fact was checked (ISO). Older than the setting → "may be outdated". */
  checkedAt?: string
  source?: EvidenceSource
}

export interface LeadInsights {
  score: number
  callable: boolean
  problems: Problem[]
  services: Service[]
  pitchCall: string
  pitchWhatsapp: string
  generatedBy: 'ai' | 'rules'
}

/** Outcomes you can pick when logging a call. Each one also sets the lead's status. */
export const CALL_OUTCOMES = [
  'No answer',
  'Call back',
  'Interested',
  'Not interested',
  'Meeting set',
  'Won',
  'Lost',
  'Wrong number'
] as const
export type CallOutcome = (typeof CALL_OUTCOMES)[number]

/** Statuses that mean "nothing more to do". */
export const CLOSED_STATUSES = ['Won', 'Lost', 'Not interested']

export interface CallLog {
  id: number
  at: string
  outcome: string
  note: string
}

export interface CrmUpdate {
  status?: string
  followUpDate?: string | null
  tags?: string
  notes?: string
}

export interface LogCallInput {
  outcome: CallOutcome
  note: string
  /** YYYY-MM-DD, or null to clear. Undefined = automatic (see logCall). */
  followUpDate?: string | null
}

export interface CallQueueRow {
  id: number
  name: string
  category: string | null
  area: string | null
  score: number
  phoneE164: string | null
  phoneDisplay: string | null
  phoneType: string | null
  status: string
  followUpDate: string | null
  attempts: number
  pitchCall: string | null
  pitchWhatsapp: string | null
  topProblems: string[]
  lastCallAt: string | null
}

export interface DashboardData {
  totals: { leads: number; callable: number; followUpsDue: number; meetingsSet: number; won: number }
  byStatus: { status: string; count: number }[]
  topOpportunities: { id: number; name: string; category: string | null; area: string | null; score: number; status: string; problems: string[] }[]
  recentSearches: { id: number; niche: string; locationText: string; status: string; kept: number; createdAt: string }[]
  callsToday: number
  today: TodayPlan
}

/** "What to do today": the morning digest on Home and in the desktop notification. */
export interface TodayPlan {
  overdue: number
  dueToday: number
  /** Score 70+, status New, has a phone number. */
  hotNew: number
  hotLeads: { id: number; name: string; area: string | null; score: number }[]
  /** New reasons to call found by re-checks in the last 14 days, not yet looked at. */
  changes: number
  recentChanges: { id: number; businessId: number; name: string; text: string; opener?: string | null }[]
}
