// Records every AI request (provider, model, tokens, success) and estimates cost from prices.
// Free providers (Gemini free tier, Groq, Ollama, OpenRouter ":free" models) count as zero
// unless you enter a price yourself. A model without a known price shows "no price".

import { formatMoney } from '@shared/money'
import { getDb } from '../db'
import { DailyLimitError } from './limiter'
import { getSettings } from '../settings'
import { providerInfo } from '@shared/aiProviders'
import type { AiUsageCall, AiUsageRow, AiUsageSummary } from '@shared/aiUsage'

/** Treated like a used-up daily quota: the rest of the job uses templates and is marked "AI pending". */
export class BudgetError extends DailyLimitError {
  constructor(public budgetInr: number) {
    super(`This month's AI budget (${formatMoney(budgetInr, getSettings().agency.currency)}) is used up. The rest uses template pitches; raise the budget in Settings → AI usage & budget, or wait for next month.`)
  }
}

export function recordUsage(r: {
  provider: string
  model: string
  purpose: 'text' | 'vision' | 'test'
  label: string
  inputTokens?: number
  outputTokens?: number
  ok: boolean
  error?: string | null
}): void {
  try {
    getDb()
      .prepare('INSERT INTO ai_usage (provider, model, purpose, label, input_tokens, output_tokens, ok, error) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(r.provider, r.model, r.purpose, r.label.slice(0, 120), Math.max(0, r.inputTokens ?? 0), Math.max(0, r.outputTokens ?? 0), r.ok ? 1 : 0, r.error?.slice(0, 200) ?? null)
  } catch {
    /* usage logging must never break an AI call */
  }
}

/** US$ per 1M tokens for this provider/model; free = 0; null = unknown. */
export function priceFor(provider: string, model: string): { input: number; output: number; free: boolean } | null {
  const own = getSettings().ai.prices.find((p) => p.provider === provider && p.model === model)
  if (own) return { input: own.input, output: own.output, free: own.input === 0 && own.output === 0 }
  const info = providerInfo(provider)
  if (info.id !== provider) return null
  if (provider === 'openrouter') return model.endsWith(':free') ? { input: 0, output: 0, free: true } : null
  if (provider === 'local' || provider === 'ollama' || provider === 'groq' || provider === 'google' || provider === 'mistral') return { input: 0, output: 0, free: true }
  return null
}

function cost(provider: string, model: string, input: number, output: number): number | null {
  const p = priceFor(provider, model)
  if (!p) return null
  return (input * p.input + output * p.output) / 1e6
}

/** Start of this month in local time, as an ISO string. */
function monthStartIso(d = new Date()): string {
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString()
}

export function monthCostUsd(): number {
  const rows = getDb()
    .prepare('SELECT provider, model, SUM(input_tokens) AS i, SUM(output_tokens) AS o FROM ai_usage WHERE at >= ? GROUP BY provider, model')
    .all(monthStartIso()) as { provider: string; model: string; i: number; o: number }[]
  return rows.reduce((sum, r) => sum + (cost(r.provider, r.model, r.i, r.o) ?? 0), 0)
}

/** Throws BudgetError when this month's estimated cost has reached the budget. */
export function checkBudget(provider: string, model: string): void {
  const { monthlyBudgetInr, usdToInr } = getSettings().ai
  if (!monthlyBudgetInr || monthlyBudgetInr <= 0) return
  // Free models never cost anything, so they keep working over budget.
  if (priceFor(provider, model)?.free) return
  if (monthCostUsd() * (usdToInr || 88) >= monthlyBudgetInr) throw new BudgetError(monthlyBudgetInr)
}

export function usageSummary(): AiUsageSummary {
  const db = getDb()
  const start = monthStartIso()
  const { usdToInr, monthlyBudgetInr } = getSettings().ai
  const byModelRaw = db
    .prepare(
      `SELECT provider, model, COUNT(*) AS n, SUM(1 - ok) AS failed, SUM(input_tokens) AS i, SUM(output_tokens) AS o
       FROM ai_usage WHERE at >= ? GROUP BY provider, model ORDER BY n DESC`
    )
    .all(start) as { provider: string; model: string; n: number; failed: number; i: number; o: number }[]
  const byModel: AiUsageRow[] = byModelRaw.map((r) => {
    const p = priceFor(r.provider, r.model)
    return {
      provider: r.provider,
      model: r.model,
      requests: r.n,
      failed: r.failed,
      inputTokens: r.i,
      outputTokens: r.o,
      costUsd: p ? (r.i * p.input + r.o * p.output) / 1e6 : null,
      free: !!p?.free
    }
  })
  const costUsd = byModel.reduce((s, r) => s + (r.costUsd ?? 0), 0)
  const dayRows = db
    .prepare(
      `SELECT substr(at, 1, 10) AS day, provider, model, COUNT(*) AS n, SUM(input_tokens) AS i, SUM(output_tokens) AS o
       FROM ai_usage WHERE at >= ? GROUP BY day, provider, model ORDER BY day`
    )
    .all(start) as { day: string; provider: string; model: string; n: number; i: number; o: number }[]
  const days = new Map<string, { day: string; requests: number; costUsd: number }>()
  for (const r of dayRows) {
    const d = days.get(r.day) ?? { day: r.day, requests: 0, costUsd: 0 }
    d.requests += r.n
    d.costUsd += cost(r.provider, r.model, r.i, r.o) ?? 0
    days.set(r.day, d)
  }
  const recent: AiUsageCall[] = (db.prepare('SELECT * FROM ai_usage ORDER BY id DESC LIMIT 50').all() as any[]).map((r) => ({
    id: r.id,
    at: r.at,
    provider: r.provider,
    model: r.model,
    purpose: r.purpose,
    label: r.label,
    inputTokens: r.input_tokens,
    outputTokens: r.output_tokens,
    ok: !!r.ok,
    error: r.error,
    costUsd: cost(r.provider, r.model, r.input_tokens, r.output_tokens)
  }))
  const now = new Date()
  const costInr = costUsd * (usdToInr || 88)
  return {
    month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    requests: byModel.reduce((s, r) => s + r.requests, 0),
    inputTokens: byModel.reduce((s, r) => s + r.inputTokens, 0),
    outputTokens: byModel.reduce((s, r) => s + r.outputTokens, 0),
    costUsd,
    costInr,
    unpricedRequests: byModel.filter((r) => r.costUsd == null).reduce((s, r) => s + r.requests, 0),
    budgetInr: monthlyBudgetInr,
    overBudget: monthlyBudgetInr > 0 && costInr >= monthlyBudgetInr,
    days: [...days.values()],
    byModel,
    recent
  }
}

/** All AI requests as CSV (for your records). */
export function usageCsv(): string {
  const rows = getDb().prepare('SELECT * FROM ai_usage ORDER BY id').all() as any[]
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = 'time,provider,model,purpose,what,input_tokens,output_tokens,ok,error,estimated_cost_usd'
  return [
    head,
    ...rows.map((r) => {
      const c = cost(r.provider, r.model, r.input_tokens, r.output_tokens)
      return [r.at, r.provider, r.model, r.purpose, r.label, r.input_tokens, r.output_tokens, r.ok ? 'yes' : 'no', r.error ?? '', c == null ? '' : c.toFixed(6)].map(q).join(',')
    })
  ].join('\n')
}
