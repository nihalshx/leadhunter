// Settings → AI usage & budget, and the "Picture reviews" model choice on the AI models tab.

import { formatMoneyPrecise } from '@shared/money'
import { useMoney } from '@/lib/money'
import { useEffect, useState } from 'react'
import { Download, Eye, KeyRound, Loader2 } from 'lucide-react'
import type { AppSettings, AiPrice } from '@shared/settings'
import type { AiUsageSummary } from '@shared/aiUsage'
import { AI_PROVIDERS, providerInfo, type AiProviderId } from '@shared/aiProviders'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Select } from '@/components/ui'

type Updater = <S extends keyof AppSettings>(section: S, value: Partial<AppSettings[S]> | AppSettings[S]) => void

const usd = (n: number) => `$${n < 1 ? n.toFixed(4) : n.toFixed(2)}`
/** Every day of this month up to today, as YYYY-MM-DD. */
function monthDays(month: string): string[] {
  const today = new Date()
  const last = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}` ? today.getDate() : 31
  return Array.from({ length: last }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
}
const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} k` : String(n))

/** AI models tab: a separate provider/model for website and Instagram picture reviews. */
export function VisionCard({ s, update, dirty }: { s: AppSettings; update: Updater; dirty: boolean }) {
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(null)
  const main = providerInfo(s.ai.provider)
  const same = s.ai.visionProvider === 'same'
  const vp = same ? main : providerInfo(s.ai.visionProvider)
  const visionCapable = AI_PROVIDERS.filter((p) => p.vision)

  async function test() {
    setTesting(true)
    try {
      setResult(await api.ai.testKey('vision'))
    } finally {
      setTesting(false)
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Eye className="h-4 w-4" /> Picture reviews (website screenshots, Instagram posts)
          </span>
        }
        description="Can use a different AI than pitches — e.g. a cheap or free text model for pitches and Gemini for looking at pictures."
      />
      <CardBody className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Provider for picture reviews">
            <Select
              value={s.ai.visionProvider}
              onChange={(e) => {
                const v = e.target.value as AiProviderId | 'same'
                update('ai', { visionProvider: v, visionModel: v === 'same' ? '' : providerInfo(v).defaultModel })
                setResult(null)
              }}
            >
              <option value="same">Same as pitches ({main.name})</option>
              {visionCapable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          {!same && (
            <Field label="Model" hint={`Suggested: ${vp.defaultModel || 'choose one after Test'}`}>
              <Input list="vision-models" value={s.ai.visionModel} placeholder={vp.defaultModel} onChange={(e) => update('ai', { visionModel: e.target.value })} />
            </Field>
          )}
        </div>
        {same && !main.vision && (
          <p className="rounded-md bg-warning/10 p-2 text-xs">
            {main.name} can't look at pictures, so picture reviews are skipped. Choose a provider here (Google Gemini is free) to turn them on.
          </p>
        )}
        {!same && vp.secret && <p className="text-xs text-muted-foreground">Uses your {vp.name} key from the provider list above (select it there once to save its key).</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" disabled={testing || dirty || (same && !main.vision)} onClick={test} title={dirty ? 'Save changes first' : undefined}>
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />} Test picture-review model
          </Button>
          {dirty && <span className="text-xs text-muted-foreground">Save changes at the top, then test.</span>}
        </div>
        {result && <div className={cn('rounded-md p-2 text-sm', result.ok ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>{result.message}</div>}
        <datalist id="vision-models">
          {(result?.models ?? []).map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </CardBody>
    </Card>
  )
}

/** Settings → AI usage & budget. */
export function AiUsageTab({ s, update }: { s: AppSettings; update: Updater }) {
  const { currency, symbol } = useMoney()
  const inr = (n: number) => formatMoneyPrecise(n, currency)
  const toast = useToast()
  const [sum, setSum] = useState<AiUsageSummary | null>(null)
  useEffect(() => {
    void api.ai.usageSummary().then(setSum)
  }, [s.ai.prices, s.ai.usdToInr, s.ai.monthlyBudgetInr])

  if (!sum) return null
  const rate = s.ai.usdToInr || 88
  const maxDay = Math.max(1, ...sum.days.map((d) => d.requests))

  const priceOf = (provider: string, model: string): AiPrice | undefined => s.ai.prices.find((p) => p.provider === provider && p.model === model)
  const setPrice = (provider: string, model: string, patch: Partial<AiPrice>) => {
    const existing = priceOf(provider, model) ?? { provider, model, input: 0, output: 0 }
    const next = { ...existing, ...patch }
    update('ai', { prices: [...s.ai.prices.filter((p) => !(p.provider === provider && p.model === model)), next] })
  }
  const clearPrice = (provider: string, model: string) =>
    update('ai', { prices: s.ai.prices.filter((p) => !(p.provider === provider && p.model === model)) })

  async function exportCsv() {
    const path = await api.ai.exportUsage()
    if (path) toast('AI usage saved as CSV')
  }

  return (
    <>
      <Card>
        <CardHeader
          title={`AI this month (${new Date(sum.month + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })})`}
          description="Every AI request NextLead makes, with its tokens. Cost is an estimate from the prices below; your provider's bill is the final word."
          action={
            <Button size="sm" variant="outline" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          }
        />
        <CardBody className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Requests', sum.requests.toLocaleString('en-IN')],
              ['Tokens in / out', `${tokens(sum.inputTokens)} / ${tokens(sum.outputTokens)}`],
              ['Estimated cost', `${inr(sum.costInr)} (${usd(sum.costUsd)})`],
              ['Budget', sum.budgetInr ? `${inr(sum.costInr)} of ${inr(sum.budgetInr)}` : 'No limit']
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted px-3 py-2">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-lg font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
          {sum.overBudget && (
            <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm">
              The monthly budget is used up: paid AI is paused until next month (free models keep working). New leads get template pitches and are marked
              “AI pending”. Raise the budget below to continue.
            </div>
          )}
          {sum.unpricedRequests > 0 && (
            <p className="rounded-md bg-warning/10 p-2 text-xs">
              {sum.unpricedRequests} request{sum.unpricedRequests === 1 ? '' : 's'} used a model with no price yet, so they aren't in the cost. Enter its price below
              (from your provider's pricing page) to include it.
            </p>
          )}
          {sum.days.length > 0 && (
            <div>
              <div className="mb-2 text-xs font-medium text-muted-foreground">Requests per day</div>
              <div className="flex h-24 items-end gap-[3px]">
                {monthDays(sum.month).map((day) => {
                  const d = sum.days.find((x) => x.day === day)
                  return (
                    <div key={day} className="flex h-full max-w-6 min-w-0 flex-1 flex-col justify-end" title={`${day}: ${d?.requests ?? 0} requests${d ? `, ${inr(d.costUsd * rate)}` : ''}`}>
                      <div className={cn('rounded-t', d ? 'bg-primary/80' : 'bg-muted')} style={{ height: `${d ? Math.max(4, (d.requests / maxDay) * 76) : 2}px` }} />
                      <div className="mt-1 h-3 text-center text-[9px] leading-3 text-muted-foreground">{Number(day.slice(8)) % 5 === 0 || day.slice(8) === '01' ? Number(day.slice(8)) : ''}</div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Monthly budget" description="Click Save changes at the top after changing these." />
        <CardBody className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={`Stop paid AI for the month at (${symbol})`} hint="0 = no limit. Free models (Gemini free tier, Groq, Ollama, OpenRouter :free) keep working.">
            <Input type="number" min={0} value={s.ai.monthlyBudgetInr} onChange={(e) => update('ai', { monthlyBudgetInr: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
          <Field label={`${currency} per US dollar`} hint={`Providers price in dollars; used to show costs in ${currency}.`}>
            <Input type="number" min={1} step="0.01" value={s.ai.usdToInr} onChange={(e) => update('ai', { usdToInr: Math.max(1, Number(e.target.value) || 88) })} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Models used and their prices"
          description="Prices in US$ per 1 million tokens, from your provider's pricing page. Free providers count as zero unless you enter a price (e.g. a paid Gemini key)."
        />
        <CardBody className="pt-2">
          {sum.byModel.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Model</th>
                    <th className="py-2 pr-3 font-medium">Requests</th>
                    <th className="py-2 pr-3 font-medium">Tokens in / out</th>
                    <th className="py-2 pr-3 font-medium">$ / 1M in</th>
                    <th className="py-2 pr-3 font-medium">$ / 1M out</th>
                    <th className="py-2 font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sum.byModel.map((r) => {
                    const own = priceOf(r.provider, r.model)
                    return (
                      <tr key={`${r.provider}/${r.model}`}>
                        <td className="py-2 pr-3">
                          <div className="font-medium">{r.model}</div>
                          <div className="text-xs text-muted-foreground">
                            {providerInfo(r.provider).name}
                            {r.failed ? ` · ${r.failed} failed` : ''}
                          </div>
                        </td>
                        <td className="py-2 pr-3 tabular-nums">{r.requests}</td>
                        <td className="py-2 pr-3 tabular-nums">
                          {tokens(r.inputTokens)} / {tokens(r.outputTokens)}
                        </td>
                        <td className="py-2 pr-3">
                          <Input
                            className="h-8 w-24"
                            type="number"
                            min={0}
                            step="0.01"
                            placeholder={r.free ? 'free' : '—'}
                            value={own?.input ?? ''}
                            onChange={(e) => (e.target.value === '' ? clearPrice(r.provider, r.model) : setPrice(r.provider, r.model, { input: Math.max(0, Number(e.target.value)) }))}
                          />
                        </td>
                        <td className="py-2 pr-3">
                          <Input
                            className="h-8 w-24"
                            type="number"
                            min={0}
                            step="0.01"
                            placeholder={r.free ? 'free' : '—'}
                            value={own?.output ?? ''}
                            onChange={(e) => (e.target.value === '' ? clearPrice(r.provider, r.model) : setPrice(r.provider, r.model, { output: Math.max(0, Number(e.target.value)) }))}
                          />
                        </td>
                        <td className="py-2 tabular-nums">
                          {r.costUsd == null ? <Badge tone="warning">No price</Badge> : r.free && !own ? <Badge tone="success">Free</Badge> : inr(r.costUsd * rate)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No AI requests this month yet.</p>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Latest AI requests" />
        <CardBody className="pt-2">
          {sum.recent.length ? (
            <ul className="max-h-72 divide-y overflow-y-auto text-xs">
              {sum.recent.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-1.5">
                  <span className={cn('h-2 w-2 rounded-full', c.ok ? 'bg-success' : 'bg-danger')} />
                  <span className="w-32 text-muted-foreground">
                    {new Date(c.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                  </span>
                  <span className="font-medium">{c.label}</span>
                  <span className="text-muted-foreground">
                    {c.model}
                    {c.purpose === 'vision' ? ' · picture' : ''}
                  </span>
                  <span className="ml-auto tabular-nums text-muted-foreground">
                    {c.ok ? `${tokens(c.inputTokens)} → ${tokens(c.outputTokens)}${c.costUsd ? ` · ${inr(c.costUsd * rate)}` : ''}` : c.error}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nothing yet.</p>
          )}
        </CardBody>
      </Card>
    </>
  )
}
