// "Your week" on Home: this week so far (or last week) next to the week before, with highlights.

import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, CalendarRange, Copy, Minus } from 'lucide-react'
import type { WeekNumbers, WeeklyReport } from '@shared/report'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader } from '@/components/ui'

const TILES: { key: keyof WeekNumbers; label: string }[] = [
  { key: 'calls', label: 'Calls' },
  { key: 'meetings', label: 'Meetings recorded' },
  { key: 'interested', label: 'Became interested' },
  { key: 'meetingSet', label: 'Meetings set' },
  { key: 'won', label: 'Won' },
  { key: 'newLeads', label: 'New leads' }
]

function Delta({ now, before }: { now: number; before: number }) {
  if (now === before) return <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground"><Minus className="h-3 w-3" /> same</span>
  const up = now > before
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold', up ? 'text-success' : 'text-danger')} title={`The week before: ${before}`}>
      {up ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
      {before === 0 ? `+${now}` : `${up ? '+' : ''}${Math.round(((now - before) / before) * 100)}%`}
    </span>
  )
}

export function WeeklyReportCard() {
  const toast = useToast()
  const [offset, setOffset] = useState(0)
  const [r, setR] = useState<WeeklyReport | null>(null)
  useEffect(() => {
    const load = () => void api.report.weekly(offset).then(setR)
    load()
    window.addEventListener('nextlead:activity', load)
    window.addEventListener('focus', load)
    return () => {
      window.removeEventListener('nextlead:activity', load)
      window.removeEventListener('focus', load)
    }
  }, [offset])
  if (!r) return null
  return (
    <Card className="mb-6">
      <CardHeader
        icon={<CalendarRange />}
        title={offset === 0 ? 'This week' : 'Last week'}
        description={`${r.label} · compared with the week before${offset === 0 ? ' (same days)' : ''}`}
        action={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
              {[0, 1].map((o) => (
                <button key={o} type="button" onClick={() => setOffset(o)} className={cn('rounded-md px-2.5 py-1', o === offset ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                  {o === 0 ? 'This week' : 'Last week'}
                </button>
              ))}
            </div>
            <Button size="sm" variant="ghost" onClick={() => (void navigator.clipboard.writeText(r.text), toast('Report copied — paste it anywhere'))} title="Copy as text">
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
        }
      />
      <CardBody className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {TILES.map((t) => (
            <div key={t.key} className="rounded-xl bg-muted p-3.5">
              <div className="label-caps">{t.label}</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-bold tracking-tight tabular-nums">{r.now[t.key]}</span>
                <Delta now={r.now[t.key]} before={r.before[t.key]} />
              </div>
            </div>
          ))}
        </div>
        <div className="min-w-0">
          <div className="label-caps mb-2">Highlights</div>
          <ul className="space-y-1.5 text-sm">
            {r.highlights.map((h) => (
              <li key={h} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-foreground/40" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>
      </CardBody>
    </Card>
  )
}
