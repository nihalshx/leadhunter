// The pipeline board: leads in columns by status.

export interface PipelineCard {
  id: number
  name: string
  area: string | null
  category: string | null
  score: number
  followUpDate: string | null
  phoneDisplay: string | null
  /** Deal value (Won) or the latest proposal's value, in rupees: one-time + 12 × monthly. */
  value: number
  valueKind: 'deal' | 'proposal' | null
  /** On an active follow-up sequence (name). */
  sequence: string | null
  updatedAt: string | null
}

export interface PipelineColumn {
  status: string
  count: number
  /** Sum of card values in the whole column. */
  value: number
  /** Highest score first, at most `limit`. */
  cards: PipelineCard[]
}

export interface PipelineQuery {
  search?: string
  searchId?: number | null
  /** Cards per column (default 60). */
  limit?: number
}
