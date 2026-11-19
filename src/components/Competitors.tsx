// "Competitors nearby": the lead next to the strongest similar business nearby and the area
// average, from data NextLead already collected. Plus a pitch line to copy.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Minus, Swords, X } from 'lucide-react'
import type { CompetitorComparison, CompetitorFacts } from '@shared/competitors'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader } from '@/components/ui'

function YesNo({ v }: { v: boolean | null }) {
  if (v == null) return <Minus className="mx-auto h-4 w-4 text-muted-foreground/60" aria-label="Not checked" />
  return v ? <Check className="mx-auto h-4 w-4 text-success" aria-label="Yes" /> : <X className="mx-auto h-4 w-4 text-danger" aria-label="No" />
}

export function CompetitorsPanel({ leadId }: { leadId: number }) {
  const toast = useToast()
  const [c, setC] = useState<CompetitorComparison | null | undefined>(undefined)
  useEffect(() => void api.competitors.get(leadId).then(setC), [leadId])
  if (c === undefined) return null
  if (!c || c.area.count === 0)
    return (
      <Card>
        <CardHeader icon={<Swords className="h-4 w-4" />} title="Competitors nearby" description="No similar businesses near this one in your data yet. Search this niche in nearby areas to compare." />
      </Card>
    )
  const b = c.best
  const copy = (t: string) => (void navigator.clipboard.writeText(t), toast('Copied'))
  const rows: { label: string; lead: React.ReactNode; best: React.ReactNode; avg: React.ReactNode }[] = [
    { label: 'Google rating', lead: c.lead.rating?.toFixed(1) ?? '—', best: b?.rating?.toFixed(1) ?? '—', avg: c.area.avgRating?.toFixed(1) ?? '—' },
    { label: 'Google reviews', lead: c.lead.reviewCount ?? '—', best: b?.reviewCount ?? '—', avg: c.area.avgReviews ?? '—' },
    { label: 'Website', lead: <YesNo v={c.lead.hasWebsite} />, best: b ? <YesNo v={b.hasWebsite} /> : '—', avg: `${c.area.withWebsite}%` },
    { label: 'Mobile-friendly', lead: <YesNo v={c.lead.mobileFriendly} />, best: b ? <YesNo v={b.mobileFriendly} /> : '—', avg: '' },
    { label: 'Running ads', lead: <YesNo v={c.lead.runningAds} />, best: b ? <YesNo v={b.runningAds} /> : '—', avg: `${c.area.runningAds}%` },
    { label: 'Active on Instagram', lead: <YesNo v={c.lead.instagramActive} />, best: b ? <YesNo v={b.instagramActive} /> : '—', avg: `${c.area.instagramActive}%` },
    { label: 'Online strength', lead: <Strength n={c.lead.strength} />, best: b ? <Strength n={b.strength} /> : '—', avg: '' }
  ]
  return (
    <Card>
      <CardHeader
        icon={<Swords className="h-4 w-4" />}
        title="Competitors nearby"
        description={`Compared with ${c.area.count} similar ${c.area.label} (from your searches).`}
      />
      <CardBody className="space-y-4 pt-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-[11px] tracking-wider text-muted-foreground uppercase">
                <th className="py-2 pr-3 font-semibold" />
                <th className="px-3 py-2 text-center font-semibold">This lead</th>
                <th className="px-3 py-2 text-center font-semibold">
                  {b ? (
                    <Link to={`/leads/${b.id}`} className="normal-case hover:underline" title={b.name}>
                      <span className="block max-w-40 truncate text-[12px] tracking-normal text-foreground">{b.name}</span>
                      <span className="text-[11px] tracking-normal">{b.distanceKm} km away</span>
                    </Link>
                  ) : (
                    'Strongest nearby'
                  )}
                </th>
                <th className="px-3 py-2 text-center font-semibold">Area average</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b last:border-0">
                  <td className="py-2 pr-3 text-muted-foreground">{r.label}</td>
                  <td className="px-3 py-2 text-center font-semibold tabular-nums">{r.lead}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{r.best}</td>
                  <td className="px-3 py-2 text-center text-muted-foreground tabular-nums">{r.avg}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {b ? (
          c.gaps.length > 0 && (
            <div className="space-y-2">
              <div className="label-caps">Use in your pitch</div>
              {[c.pitchAnonymous, c.pitchNamed].filter((x): x is string => !!x).map((t, i) => (
                <div key={i} className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-sm">
                  <p className="flex-1 leading-relaxed">
                    {t}
                    <span className="ml-1.5 text-xs text-muted-foreground">{i === 0 ? '(no names)' : '(names them)'}</span>
                  </p>
                  <Button size="sm" variant="ghost" onClick={() => copy(t)} title="Copy">
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )
        ) : (
          <p className="rounded-xl bg-success/10 p-3 text-sm">This lead is already one of the strongest nearby online — pitch keeping ahead, not catching up.</p>
        )}
        {c.others.length > 0 && <Others list={c.others} />}
      </CardBody>
    </Card>
  )
}

function Strength({ n }: { n: number }) {
  return <span className={cn('inline-block min-w-9 rounded-md px-1.5 py-0.5 text-xs font-bold', n >= 60 ? 'bg-success/15 text-success' : n >= 35 ? 'bg-warning/15 text-warning' : 'bg-muted')}>{n}</span>
}

function Others({ list }: { list: CompetitorFacts[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">Other similar businesses nearby ({list.length})</summary>
      <div className="mt-2 space-y-1">
        {list.map((o) => (
          <Link key={o.id} to={`/leads/${o.id}`} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/60">
            <span title="Online strength">
              <Strength n={o.strength} />
            </span>
            <span className="min-w-0 flex-1 truncate">{o.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">
              {o.rating != null ? `★ ${o.rating.toFixed(1)} · ` : ''}
              {o.distanceKm} km
            </span>
          </Link>
        ))}
      </div>
    </details>
  )
}
