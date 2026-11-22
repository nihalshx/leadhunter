// Settings shared by the main process (storage) and the UI (forms).
// Defaults live here so a new setting added later automatically gets a value
// for people who already have a saved settings file.

import type { AiProviderId } from './aiProviders'
import type { WebhookConfig } from './integrations'

import { INDIA_STARTER_INPUTS, type EstimateInput } from './estimate'
import { INDIA_FESTIVALS, type Festival } from './followup'
import { DEFAULT_MASCOTS, type MascotSettings } from './mascot'

export type ThemeMode = 'system' | 'light' | 'dark'

export interface AgencyService {
  name: string
  startingPrice: string
}

export interface ScoringWeights {
  noWebsite: number
  notHttps: number
  notMobileFriendly: number
  slowSite: number
  missingSeoBasics: number
  brokenLinks: number
  notRunningAds: number
  noContactOrWhatsApp: number
  poorWebsiteDesign: number
  weakWebsiteDesign: number
  noInstagram: number
  instagramInactive: number
  poorPosters: number
  weakPosters: number
  lowReputation: number
  reviewComplaints: number
  /** Recently opened on Google Maps (radar, Feature 7a). */
  recentlyOpened: number
  /** Same stock photo / template as unrelated businesses (Feature 8, confirmed only). */
  templateImage: number
  /** Instagram feed full of near-identical posts (Feature 8). */
  repetitiveFeed: number
}

export interface AiPrice {
  provider: string
  model: string
  /** US$ per 1 million input tokens. */
  input: number
  /** US$ per 1 million output tokens. */
  output: number
}

/** Outside sources background work talks to; each has a daily cap and a health record. */
export const TASK_SOURCES = ['maps', 'maps_reviews', 'adlibrary', 'adstransparency', 'crtsh', 'website'] as const
export type TaskSource = (typeof TASK_SOURCES)[number]
export const TASK_SOURCE_LABELS: Record<TaskSource, string> = {
  maps: 'Google Maps',
  maps_reviews: 'Google reviews (signed in)',
  adlibrary: 'Meta Ad Library',
  adstransparency: 'Google Ads Transparency',
  crtsh: 'Website age (crt.sh)',
  website: 'Websites'
}

export interface AppSettings {
  theme: ThemeMode
  /** Named filter sets on the Leads screen. */
  savedViews: { name: string; filters: Record<string, unknown> }[]
  ai: {
    /** AI mode switch: off = rules and templates only (no AI requests), even with a key saved. */
    enabled: boolean
    /** Which AI service to use (Settings → AI models). */
    provider: AiProviderId
    /** Model name for the chosen provider. */
    model: string
    /** Address of a local Ollama server. */
    ollamaUrl: string
    /** Address for "Other (OpenAI-compatible)", e.g. http://localhost:1234/v1 for LM Studio. */
    customUrl: string
    /** Picture reviews (website screenshots, Instagram grids): 'same' or another provider. */
    visionProvider: AiProviderId | 'same'
    /** Model for picture reviews ('' = that provider's suggested model). */
    visionModel: string
    /** Your prices in US$ per 1 million tokens (input / output), to estimate cost. */
    prices: AiPrice[]
    /** Stop AI for the month once the estimated cost reaches this many rupees (0 = no limit). */
    monthlyBudgetInr: number
    /** Your currency per US dollar (AI providers price in dollars). Kept under its old name. */
    usdToInr: number
    requestsPerMinute: number
    requestsPerDay: number
    usePageSpeed: boolean
  }
  instagram: {
    dailyCap: number
    minDelaySec: number
    maxDelaySec: number
    lowFollowerThreshold: number
  }
  /** The user's own animated mascot for the Agent. */
  mascot: MascotSettings
  /** AI agent (D5). */
  agent: {
    /** Read replies aloud: off, the computer's own voices (free, offline), or ElevenLabs (needs a key, costs money beyond its small free tier). */
    speakReplies: 'off' | 'system' | 'elevenlabs'
    elevenVoiceId: string
  }
  /** Lead chat (D4). */
  chat: {
    /** Keep the audio of voice notes (stored on this computer) so you can listen again. */
    keepAudio: boolean
  }
  /** Callback times and reminders (D1). */
  followUp: {
    morning: string
    afternoon: string
    evening: string
    night: string
    /** Remind this many minutes before a callback with a time. */
    remindMinutes: number
    /** Also send the reminder to Telegram. */
    telegram: boolean
    /** "after Diwali" etc.: names and dates (one per year). */
    festivals: Festival[]
  }
  /** Simple CRM rules (Part C). */
  crm: {
    /** Logging a call on an open lead asks for a next step (off = only suggested). */
    requireNextStep: boolean
    /** Offer "Unreachable" after this many unanswered calls … */
    attemptLimit: number
    /** … within this many days. */
    attemptDays: number
    /** Unreachable leads come back for one more try after this many days. */
    unreachableDays: number
    /** "Follow up on proposal" when Proposal sent has had no reply for this many days. */
    proposalStaleDays: number
    /** "Renewal / upsell call" this many days before a retainer ends. */
    renewalDays: number
  }
  /** New-business radar (Feature 7). */
  radar: {
    /** Flag businesses that opened recently (new on Maps, first review < 6 months, few reviews in a new area). */
    recentlyOpened: boolean
    /** Check the Meta Ad Library and Google Ads Transparency for hot leads. */
    adChecks: boolean
    /** New websites from certificate logs, one list per market. Off for India by default (R7). */
    domainWatch: { market: string; enabled: boolean; keywords: string[]; endings: string[] }[]
    /** Template / stock-photo detection (Feature 8). Off by default (R9). */
    imageMatch: boolean
  }
  /** Review screen (Feature 6): approve / skip new leads before they reach the call lists. */
  review: {
    enabled: boolean
    /** New leads with at least this score skip the Review screen (0 = never). */
    autoApproveMin: number
    /** New leads without a phone number are skipped automatically. */
    autoSkipNoPhone: boolean
  }
  /** "Money left on the table" estimate (Feature 3, R2). */
  estimate: {
    enabled: boolean
    /** Never show money anywhere (only the review comparison). */
    hideMoney: boolean
    /** Niches (words) where money is never shown. */
    hiddenNiches: string[]
    /** Add "could be missing at least …" to template pitches (high confidence only). */
    pitchLine: boolean
    /** Average customer value and review rate per niche × country. */
    inputs: EstimateInput[]
  }
  /** Proof shown with problems (Feature 2). */
  evidence: {
    /** Facts older than this many days show "may be outdated — Check again" and are left out of pitches. */
    staleDays: number
  }
  privacy: {
    /** Send an anonymous note (source name, versions, time — nothing else) when a source breaks. Off by default. */
    healthReports: boolean
  }
  /** Background work (re-checks, rival refreshes, ad checks) that runs between searches. */
  tasks: {
    /** Stop all background work. */
    paused: boolean
    /** Hold background work while a search is running (searches are faster that way). */
    pauseDuringSearch: boolean
    /** Most requests per day to each outside source. */
    caps: Record<TaskSource, number>
    /** Outside checks only run between these hours (your computer's time), spread out over the day. */
    activeFrom: number
    activeTo: number
    /** Refresh hot leads (and their 3 nearest rivals) in the background. */
    hotRefresh: boolean
  }
  /** Reading Google reviews (needs a Google login in Settings). */
  reviews: {
    dailyCap: number
    minDelaySec: number
    maxDelaySec: number
  }
  agency: {
    agencyName: string
    ownerName: string
    /** Shown on proposals. */
    phone: string
    email: string
    website: string
    /** Logo for proposals (a file inside the app's data folder), or ''. */
    logoFile: string
    /** Currency of your prices, deals and revenue (ISO code, e.g. INR, AED, USD). */
    currency: string
    services: AgencyService[]
    pitchLanguage: string
    /** Rules every AI pitch follows, one per line ("never mention price first"). */
    pitchRules: string
    /** 1–3 of your own best messages; the AI copies their tone. */
    styleExamples: string
  }
  scraping: {
    minDelaySec: number
    maxDelaySec: number
    defaultRegion: string
    proxy: string
    userAgent: string
    concurrency: number
  }
  scoring: ScoringWeights
  desktop: {
    /** Morning desktop notification: follow-ups due, overdue, hot new leads. */
    dailyDigest: boolean
    /** When to show it, "HH:MM" in local time. */
    digestTime: string
    /** Notify when a search finishes or needs you (only while the window is not in front). */
    jobAlerts: boolean
    /** Closing the window keeps NextLead running in the tray (searches and reminders continue). */
    closeToTray: boolean
    /** Open NextLead (in the tray) when the computer starts. */
    startAtLogin: boolean
    /** Stop the computer sleeping while a search or background work is running (released when done). */
    keepAwake: boolean
    /** Monday-morning note with last week's report. */
    weeklyReport: boolean
  }
  /** Automatic daily copy of the database. */
  backup: {
    auto: boolean
    /** Folder for automatic backups; '' = Documents/NextLead backups. */
    folder: string
    /** How many daily backups to keep. */
    keep: number
  }
  /** First-run guide and the Getting started checklist on Home. */
  onboarding: {
    done: boolean
    checklistHidden: boolean
  }
  telegram: {
    /** Monday-morning weekly report. */
    weekly: boolean
    /** Morning plan (same time as the desktop reminder). */
    digest: boolean
    /** Results of schedules (new businesses, changes on leads). */
    scheduleResults: boolean
    /** A search finished or needs you (e.g. Google asks for a check). */
    searchAlerts: boolean
  }
  webhooks: WebhookConfig[]
  voice: {
    /** offline = Whisper on this laptop (free, private); gemini = Google Gemini (free key, better for Malayalam). */
    engine: 'offline' | 'gemini'
    /** Offline speech model: base (fast, ~80 MB) or small (more accurate, ~250 MB). */
    model: 'base' | 'small'
    /** Language you speak in notes ('auto' = detect). */
    language: 'auto' | 'english' | 'malayalam' | 'hindi' | 'tamil' | 'telugu' | 'kannada'
  }
  updates: {
    /** Check for new versions every few hours (Windows also downloads them). */
    auto: boolean
  }
  mcp: {
    /** Let AI apps on this laptop (Claude Desktop, Claude Code, Cursor) READ your leads. Off by default. */
    enabled: boolean
    /** Local port (only this computer can connect). */
    port: number
  }
  sheets: {
    /** Send leads to the connected Google Sheet after every search and every 30 minutes. */
    autoSync: boolean
    /** Leave out Won / Lost / Not interested. */
    skipClosed: boolean
  }
}

export const DEFAULT_SCORING: ScoringWeights = {
  noWebsite: 35,
  notHttps: 8,
  notMobileFriendly: 10,
  slowSite: 6,
  missingSeoBasics: 5,
  brokenLinks: 4,
  notRunningAds: 10,
  noContactOrWhatsApp: 5,
  poorWebsiteDesign: 12,
  weakWebsiteDesign: 6,
  noInstagram: 12,
  instagramInactive: 10,
  poorPosters: 12,
  weakPosters: 6,
  lowReputation: 5,
  reviewComplaints: 6,
  recentlyOpened: 15,
  templateImage: 8,
  repetitiveFeed: 6
}

export const SCORING_LABELS: Record<keyof ScoringWeights, string> = {
  noWebsite: 'No website',
  notHttps: 'Website not HTTPS',
  notMobileFriendly: 'Not mobile-friendly',
  slowSite: 'Slow website (over 3 s)',
  missingSeoBasics: 'Missing title / meta description',
  brokenLinks: 'Broken links found',
  notRunningAds: 'No ads found (Ad Library / Ads Transparency checked)',
  noContactOrWhatsApp: 'No contact form / WhatsApp button',
  poorWebsiteDesign: 'AI website design score 4 or below',
  weakWebsiteDesign: 'AI website design score 5–6',
  noInstagram: 'No Instagram',
  instagramInactive: 'Instagram inactive 90+ days',
  poorPosters: 'AI poster score 4 or below',
  weakPosters: 'AI poster score 5–6',
  lowReputation: 'Rating under 4.0 or under 20 reviews',
  reviewComplaints: 'Reviews complain about something you can fix (phone, booking, waiting)',
  recentlyOpened: 'Recently opened (new on Google Maps)',
  templateImage: 'Stock photo / template used by other businesses (confirmed)',
  repetitiveFeed: 'Instagram feed of near-identical posts'
}

export const PITCH_LANGUAGES = [
  'English',
  'Hindi',
  'Malayalam',
  'Tamil',
  'Telugu',
  'Kannada',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Punjabi',
  'Urdu',
  'Arabic'
]

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  savedViews: [],
  ai: {
    enabled: true,
    provider: 'google',
    // Alias that always points at Google's current Flash-Lite model, which has the
    // most generous free-tier quota. Editable in Settings; "Test key" lists the models a key can use.
    model: 'gemini-flash-lite-latest',
    ollamaUrl: 'http://localhost:11434/v1',
    customUrl: '',
    visionProvider: 'same',
    visionModel: '',
    prices: [],
    monthlyBudgetInr: 0,
    usdToInr: 88,
    requestsPerMinute: 8,
    requestsPerDay: 200,
    usePageSpeed: false
  },
  instagram: {
    dailyCap: 120,
    minDelaySec: 10,
    maxDelaySec: 25,
    lowFollowerThreshold: 500
  },
  mascot: DEFAULT_MASCOTS,
  agent: { speakReplies: 'off', elevenVoiceId: '' },
  chat: { keepAudio: false },
  followUp: { morning: '10:00', afternoon: '15:00', evening: '18:00', night: '20:00', remindMinutes: 10, telegram: false, festivals: INDIA_FESTIVALS },
  crm: { requireNextStep: true, attemptLimit: 6, attemptDays: 14, unreachableDays: 60, proposalStaleDays: 5, renewalDays: 30 },
  radar: { recentlyOpened: true, adChecks: false, domainWatch: [{ market: 'IN', enabled: false, keywords: [], endings: ['.in', '.co.in', '.com'] }], imageMatch: false },
  review: { enabled: true, autoApproveMin: 70, autoSkipNoPhone: true },
  estimate: { enabled: true, hideMoney: false, hiddenNiches: [], pitchLine: true, inputs: INDIA_STARTER_INPUTS },
  evidence: { staleDays: 30 },
  privacy: { healthReports: false },
  tasks: {
    paused: false,
    pauseDuringSearch: true,
    caps: { maps: 300, maps_reviews: 60, adlibrary: 100, adstransparency: 100, crtsh: 50, website: 500 },
    activeFrom: 9,
    activeTo: 20,
    hotRefresh: true
  },
  reviews: {
    dailyCap: 60,
    minDelaySec: 8,
    maxDelaySec: 20
  },
  agency: {
    agencyName: '',
    ownerName: '',
    phone: '',
    email: '',
    website: '',
    logoFile: '',
    currency: 'INR',
    services: [
      { name: 'Website design', startingPrice: '' },
      { name: 'SEO', startingPrice: '' },
      { name: 'Social media management / poster design', startingPrice: '' },
      { name: 'Meta / Google Ads', startingPrice: '' },
      { name: 'WhatsApp / automation', startingPrice: '' }
    ],
    pitchLanguage: 'English',
    pitchRules: '',
    styleExamples: ''
  },
  scraping: {
    minDelaySec: 2,
    maxDelaySec: 5,
    defaultRegion: 'IN',
    proxy: '',
    userAgent: '',
    concurrency: 1
  },
  scoring: { ...DEFAULT_SCORING },
  desktop: {
    dailyDigest: true,
    digestTime: '09:00',
    jobAlerts: true,
    closeToTray: true,
    // R6: on for new installs, so morning digests and background checks happen; explained in Settings.
    startAtLogin: true,
    keepAwake: true,
    weeklyReport: true
  },
  backup: {
    auto: true,
    folder: '',
    keep: 14
  },
  onboarding: {
    done: false,
    checklistHidden: false
  },
  telegram: {
    weekly: true,
    digest: true,
    scheduleResults: true,
    searchAlerts: true
  },
  webhooks: [],
  voice: {
    engine: 'offline',
    model: 'base',
    language: 'auto'
  },
  updates: {
    auto: true
  },
  mcp: {
    enabled: false,
    port: 47817
  },
  sheets: {
    autoSync: true,
    skipClosed: false
  }
}

/** Secrets are stored encrypted and never sent back to the UI in full. */
export const SECRET_KEYS = [
  'geminiApiKey',
  'pageSpeedApiKey',
  'sheetsUrl',
  'sheetsToken',
  'openaiApiKey',
  'anthropicApiKey',
  'openrouterApiKey',
  'groqApiKey',
  'deepseekApiKey',
  'mistralApiKey',
  'xaiApiKey',
  'togetherApiKey',
  'compatibleApiKey',
  'telegramToken',
  'calendarUrl',
  'mcpToken',
  'elevenlabsApiKey'
] as const
export type SecretKey = (typeof SECRET_KEYS)[number]

export interface SecretStatus {
  set: boolean
  /** Last 4 characters, so the owner can recognise which key is saved. */
  hint: string
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K]
}

/** Merge saved values over defaults (arrays are replaced, objects merged). */
export function mergeSettings<T>(base: T, patch: unknown): T {
  if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) return base
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (!(key in out) || value === undefined) continue
    const current = out[key]
    if (current && typeof current === 'object' && !Array.isArray(current)) {
      out[key] = mergeSettings(current, value)
    } else if (typeof value === typeof current || current === null) {
      out[key] = value
    }
  }
  return out as T
}
