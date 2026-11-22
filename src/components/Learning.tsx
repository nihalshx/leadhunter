// Settings → Scoring → "Learn from your results" (Feature 6b / R8). Suggestions only; the owner
// presses Apply or Ignore, and every version can be rolled back.
import { useEffect, useState } from 'react'
import { GraduationCap, RotateCcw } from 'lucide-react'
import type { LearningStatus } from '@shared/api'
import { SCORING_LABELS, type ScoringWeights } from '@shared/settings'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Select } from '@/components/ui'

type History = Awaited<ReturnType<typeof api.learning.history>>
const NICHES = ['dental', 'salon', 'gym', 'restaurant', 'real estate']

export function LearningCard({ onApplied }: { onApplied: (w: ScoringWeights) => void }) {
  const toast = useToast()
  const [st, setSt] = useState<LearningStatus | null>(null)
  const [hist, setHist] = useState<History>([])
  const [ignored, setIgnored] = useState(false)
  const refresh = () => {
    void api.learning.status().then(setSt)
    void api.learning.history().then(setHist)
  }
  useEffect(refresh, [])
  const done = (w: ScoringWeights, msg: string) => {
    onApplied(w)
    toast(msg)
    refresh()
  }
  if (!st) return null
  const pct = Math.min(100, Math.round((st.useful / st.need) * 100))
  const keys = Object.keys(st.current) as (keyof ScoringWeights)[]
  return (
    <Card className="mb-6">
      <CardHeader
        icon={<GraduationCap className="h-4 w-4" />}
        title="Learn from your results"
        description="NextLead looks at which leads became Interested, Won or Lost (and what you approved or skipped in Review) and suggests better weights. Nothing changes until you press Apply."
      />
      <CardBody className="space-y-4 text-sm">
        <div>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              Learning: {Math.min(st.useful, st.need)} of {st.need} useful results · {st.pos} good · {st.neg} not good
            </span>
            <span>{pct}%</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
            <div className="h-full bg-foreground/70" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-muted-foreground">{st.message}</p>
        </div>
        {st.ready && st.suggested && !ignored && (
          <div className="space-y-2 rounded-lg border p-3">
            <div className="grid grid-cols-[1fr_60px_60px] gap-x-3 gap-y-1 text-xs">
              <b>Signal</b>
              <b className="text-right">Now</b>
              <b className="text-right">Suggested</b>
              {keys.map((k) => {
                const a = st.current[k]
                const b = st.suggested![k] ?? a
                return (
                  <div key={k} className="contents">
                    <span>{SCORING_LABELS[k]}</span>
                    <span className="text-right tabular-nums">{a}</span>
                    <span className={`text-right tabular-nums ${b > a ? 'text-emerald-600' : b < a ? 'text-red-600' : ''}`}>{b}</span>
                  </div>
                )
              })}
            </div>
            {st.metrics && (
              <p className="text-xs text-muted-foreground">
                Tested on your newest {st.metrics.testSize} results: would have found {st.metrics.hitsNew} good leads in the top {st.metrics.topN} (now: {st.metrics.hitsNow}).
              </p>
            )}
            <div className="flex gap-2">
              <Button size="sm" onClick={() => void api.learning.apply().then((w) => done(w, 'New weights applied — all leads re-scored'))}>
                Apply
              </Button>
              <Button size="sm" variant="outline" onClick={() => setIgnored(true)}>
                Ignore
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">Starter weights for:</span>
          <Select
            className="h-8 w-40"
            value=""
            onChange={(e) => {
              const n = e.target.value
              if (n && window.confirm(`Use the starter weights for ${n}? You can roll back below.`)) void api.learning.starter(n).then((w) => done(w, `Starter weights for ${n} applied`))
            }}
          >
            <option value="">Pick a kind…</option>
            {NICHES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </div>
        {hist.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">History</div>
            <ul className="divide-y rounded-lg border text-xs">
              {hist.slice(0, 8).map((h, i) => (
                <li key={h.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span>
                    {new Date(h.appliedAt.replace(' ', 'T') + 'Z').toLocaleString()} · {h.source}
                    {i === 0 && ' (in use)'}
                  </span>
                  {i > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => void api.learning.rollback(h.id).then((w) => done(w, 'Rolled back'))}>
                      <RotateCcw className="h-3 w-3" /> Roll back
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
