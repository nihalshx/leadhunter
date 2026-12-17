import type { AdsState } from './insights'
// Lead (business) data as shown in the Leads table.

export const CRM_STATUSES = [
  'New',
  'No answer',
  'Call back',
  'Interested',
  'Not interested',
  'Meeting set',
  'Proposal sent',
  'Won',
  'Lost',
  // Side paths (Part C). Statuses are only ever added, never renamed or removed.
  'Not now',
  'Unreachable'
] as const
export type CrmStatus = (typeof CRM_STATUSES)[number]

export type PhoneType = 'mobile' | 'landline' | 'unknown'

export interface LeadRow {
  id: number
  /** Lead quality: is this worth a call (reachable, open, independent, established). */
  quality: import('./quality').LeadQuality
  qualityReasons: string[]
  businessStatus: import('./quality').BusinessStatus | null
  /** Company size guess (null = not scored yet) and its reasons; size points sort big ones first. */
  size: import('./size').CompanySize | null
  sizePoints: number
  sizeReasons: string[]
  /** Why this lead is on the never-pitch list (null = may be pitched). */
  excludedReason: string | null
  name: string
  category: string | null
  area: string | null
  city: string | null
  address: string | null
  phoneDisplay: string | null
  phoneE164: string | null
  phoneType: PhoneType | null
  websiteUrl: string | null
  rating: number | null
  reviewCount: number | null
  mapsUrl: string | null
  status: string
  followUpDate: string | null
  score: number | null
  /** none = no website; not_checked; down = didn't load; ok = loaded. */
  websiteStatus: 'none' | 'not_checked' | 'down' | 'ok'
  mobileFriendly: boolean | null
  runningAds: boolean | null
  /** Three states (R3): running / no ads found (checked) / unknown (only the pixel was checked). */
  adsState: AdsState
  /** Low end of the money estimate (only when it may be shown: high confidence, not hidden). */
  estimateLow: number | null
  /** Radar: recently_opened | new_domain | null */
  radarKind: string | null
  estimateCurrency: string | null
  emailCount: number
  socialCount: number
  /** none = no link; link = found but not checked; active / inactive after a check. */
  instagramStatus: 'none' | 'link' | 'active' | 'inactive'
  /** AI poster score (Instagram), if reviewed. */
  posterScore: number | null
  callable: boolean
  /** Searches (ids) this business was found in. */
  searchIds: number[]
  /** Searches in which this business was new (not already in your list). */
  newSearchIds: number[]
  niches: string
  createdAt: string
}

export interface LeadPhone {
  e164: string | null
  display: string
  type: PhoneType
  source: string
  isPrimary: boolean
}

export interface LeadDetail {
  id: number
  businessStatus: import('./quality').BusinessStatus | null
  quality: import('./quality').LeadQuality
  qualityReasons: string[]
  size: import('./size').CompanySize | null
  sizeReasons: string[]
  lostReason: string | null
  lostNote: string | null
  decisionMaker: string | null
  budget: string | null
  /** 6+ unanswered calls in 14 days: offer "Move to Unreachable". */
  suggestUnreachable: boolean
  radarKind: string | null
  /** On the never-pitch list (null = may be pitched). */
  excludedReason: string | null
  name: string
  category: string | null
  address: string | null
  area: string | null
  city: string | null
  lat: number | null
  lng: number | null
  mapsUrl: string | null
  rating: number | null
  reviewCount: number | null
  hours: Record<string, string[]> | null
  websiteUrl: string | null
  phones: LeadPhone[]
  emails: { email: string; sourceUrl: string | null }[]
  socials: import('./website').SocialLink[]
  website: import('./website').WebsiteAudit | null
  /** AI design review of the website (phase 6). */
  websiteAi: { score: number; issues: string[]; summary: string } | null
  aiPending: boolean
  instagram: import('./instagram').LeadInstagram | null
  status: string
  followUpDate: string | null
  followUpTime: string | null
  notes: string
  tags: string
  attempts: number
  insights: import('./insights').LeadInsights | null
  calls: import('./insights').CallLog[]
  searches: { id: number; niche: string; locationText: string; alreadyInList: boolean }[]
  createdAt: string
}

/** Filters on the Leads screen (also saved as named views). */
export interface LeadFilters {
  text: string
  searchId: number | null
  /** With searchId: only businesses that search found for the first time. */
  newOnly: boolean
  niche: string
  city: string
  status: string
  scoreMin: number | null
  scoreMax: number | null
  noWebsite: boolean
  websiteNotWorking: boolean
  notRunningAds: boolean
  poorInstagram: boolean
  hasEmail: boolean
  mobileOnly: boolean
  callableOnly: boolean
  /** Only High quality leads (see shared/quality.ts). */
  highQualityOnly?: boolean
  /** Only big and mid-size companies (see shared/size.ts). */
  bigCompaniesOnly?: boolean
  /** Also show leads on the never-pitch list (hidden by default). */
  showExcluded?: boolean
  recentlyOpened?: boolean
}

export const EMPTY_FILTERS: LeadFilters = {
  text: '',
  searchId: null,
  newOnly: false,
  niche: '',
  city: '',
  status: '',
  scoreMin: null,
  scoreMax: null,
  noWebsite: false,
  websiteNotWorking: false,
  notRunningAds: false,
  poorInstagram: false,
  hasEmail: false,
  mobileOnly: false,
  callableOnly: false
}

export interface SavedView {
  name: string
  filters: LeadFilters
}
