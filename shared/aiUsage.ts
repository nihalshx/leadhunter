// AI usage & cost (idea from n8n's Nod): every request is recorded with its tokens;
// cost is estimated from prices (free providers count as zero).

export interface AiUsageRow {
  provider: string
  model: string
  requests: number
  failed: number
  inputTokens: number
  outputTokens: number
  /** null = no price known for this model. */
  costUsd: number | null
  free: boolean
}

export interface AiUsageCall {
  id: number
  at: string
  provider: string
  model: string
  purpose: string
  label: string
  inputTokens: number
  outputTokens: number
  ok: boolean
  error: string | null
  costUsd: number | null
}

export interface AiUsageSummary {
  /** "2026-11" in local time. */
  month: string
  requests: number
  inputTokens: number
  outputTokens: number
  /** Priced cost this month (models without a price are not counted). */
  costUsd: number
  costInr: number
  /** Requests on models with no known price (cost unknown). */
  unpricedRequests: number
  budgetInr: number
  /** The budget is reached: AI is paused until next month (or you raise it). */
  overBudget: boolean
  /** Cost per day this month, for the chart. */
  days: { day: string; requests: number; costUsd: number }[]
  byModel: AiUsageRow[]
  recent: AiUsageCall[]
}
