// Recorded client meetings (idea from Yogurt): audio → transcript → summary on the lead.

export type MeetingStatus = 'recording' | 'recorded' | 'transcribing' | 'summarising' | 'done' | 'failed'

export interface MeetingSummary {
  /** 2–4 sentences. */
  summary: string
  /** What the client wants / their problems, in their words. */
  clientWants: string[]
  nextSteps: string[]
  /** Services that came up (Website, SEO, Social media, Ads, WhatsApp…). */
  services: string[]
  /** Suggested follow-up date (YYYY-MM-DD), from what was agreed. */
  followUpDate: string | null
  /** Words the date came from, e.g. "next Thursday". */
  followUpText: string | null
  suggestedStatus: string | null
}

export interface MeetingView {
  id: number
  businessId: number | null
  businessName: string | null
  title: string
  startedAt: string
  durationS: number
  /** lh-media address for the audio player, or null once deleted. */
  audioUrl: string | null
  audioBytes: number
  sources: 'mic' | 'mic+system'
  status: MeetingStatus
  transcript: string | null
  transcribedBy: 'offline' | 'gemini' | null
  summary: MeetingSummary | null
  summarisedBy: 'ai' | 'none' | null
  applied: boolean
  error: string | null
}

export interface StartMeetingInput {
  businessId: number | null
  title: string
  sources: 'mic' | 'mic+system'
}
