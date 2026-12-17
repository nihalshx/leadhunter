// "Ask NextLead" chat.

export interface AskTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface AskAction {
  id: string
  /** e.g. "status → Call back, follow-up → 2026-11-20 for 6 leads" */
  summary: string
  count: number
}

export interface AskReply {
  answer: string
  leads: LeadBrief[]
  /** A change the AI proposes; applied only when you click Confirm. */
  action?: AskAction
}

/** One lead in a short form, for answers. */
export interface LeadBrief {
  id: number
  name: string
  category: string | null
  area: string | null
  city: string | null
  phone: string | null
  phoneType: string | null
  score: number | null
  status: string
  followUpDate: string | null
  rating: number | null
  reviews: number | null
  website: string
  instagram: string
  companySize?: string
  problems: string[]
}
