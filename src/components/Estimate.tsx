// Lead detail → "Money left on the table" (Feature 3 with the R2 safety rules).
// The safe comparison comes first; money only at high confidence, always labelled "estimate".
import { useEffect, useState } from 'react'
import { Calculator, RefreshCw } from 'lucide-react'
import type { EstimateView } from '@shared/api'
import type { Estimate } from '@shared/estimate'
import { api } from '@/lib/api'
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'

const CONF: Record<Estimate['confidence'], { label: string; tone: 'success' | 'warning' | 'default' }> = {
  high: { label: 'High confidence', tone: 'success' },
  medium: { label: 'Medium confidence', tone: 'warning' },
  low: { label: 'Low confidence', tone: 'default' }
}

export function EstimatePanel({ leadId, version = 0 }: { leadId: number; version?: number }) {
  const [v, setV] = useState<EstimateView | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => void api.estimate.get(leadId).then(setV), [leadId, version])
  if (!v) return null
  const e = v.result && !('skipped' in v.result) ? (v.result as Estimate) : null
  return (
    <Card>
      <CardHeader
        icon={<Calculator className="h-4 w-4" />}
        title="Customers going to rivals (estimate)"
        description="From review speed: this lead vs the busiest similar businesses nearby."
        action={
          <Button size="sm" variant="ghost" title="Work it out again" onClick={() => void api.estimate.recompute(leadId).then(setV)}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        }
      />
      <CardBody className="space-y-3 text-sm">
        {!e ? (
          <p className="text-muted-foreground">
            Not enough data yet{v.result && 'skipped' in v.result ? ` — ${v.result.skipped}.` : '.'} Reading Google reviews for this lead and its rivals helps.
          </p>
        ) : (
          <>
            <p className="text-base font-medium">{v.comparison}.</p>
            {v.money ? (
              <p>
                Estimate: about <b>{v.rangeText}</b> a month could be going to nearby competitors.
                <span className="block text-xs text-muted-foreground">Pitches and reports only ever say the low end (“at least {v.lowText}”).</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                No money shown: {e.showMoney ? 'hidden in Settings.' : 'confidence is not high yet. It becomes high once 3 of your own clients have told you their customer numbers (asked when you mark a lead Won) and reviews were read for this lead and 3 rivals.'}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Badge tone={CONF[e.confidence].tone}>{CONF[e.confidence].label}</Badge>
              {v.calibratedFrom > 0 && <Badge>Calibrated from {v.calibratedFrom} of your clients</Badge>}
            </div>
            {e.reasons.length > 0 && (
              <ul className="list-disc pl-5 text-muted-foreground">
                {e.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}
            <button type="button" className="text-xs text-link hover:underline" onClick={() => setOpen((x) => !x)}>
              {open ? '▾' : '▸'} How is this worked out?
            </button>
            {open && (
              <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                {e.working.map((w) => (
                  <li key={w}>{w}</li>
                ))}
                <li>This is an estimate from public reviews, not their real numbers. Say “could be” and “about”, and offer to show this working.</li>
              </ol>
            )}
          </>
        )}
      </CardBody>
    </Card>
  )
}
