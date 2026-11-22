// Settings → Estimate inputs (Feature 3 / R2): per niche × country values, money switches,
// and "Test on businesses you know" (owner checks nudge the niche's ratio).
import { useEffect, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import type { AppSettings } from '@shared/settings'
import type { EstimateInput } from '@shared/estimate'
import type { EstimateView } from '@shared/api'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Input, Switch } from '@/components/ui'

type Update = <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]> | AppSettings[K]) => void

export function EstimateSettingsTab({ s, update }: { s: AppSettings; update: Update }) {
  const toast = useToast()
  const e = s.estimate
  const [rows, setRows] = useState<EstimateInput[]>(e.inputs)
  const [tests, setTests] = useState<{ id: number; name: string; area: string | null; view: EstimateView }[]>([])
  useEffect(() => void api.estimate.testList().then(setTests), [])

  const setRow = (i: number, patch: Partial<EstimateInput>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch, starter: false } : r)))
  const saveRows = async () => {
    const clean = rows
      .map((r) => ({ ...r, niche: r.niche.trim().toLowerCase(), country: r.country.trim().toUpperCase() }))
      .filter((r) => r.niche && /^[A-Z]{2}$/.test(r.country) && r.avgValue > 0 && r.reviewsPer100Low > 0 && r.reviewsPer100High >= r.reviewsPer100Low)
    update('estimate', { inputs: clean })
    await api.settings.save({ estimate: { inputs: clean } })
    const n = await api.estimate.recomputeAll()
    toast(`Saved · ${n} lead${n === 1 ? '' : 's'} now have an estimate`)
  }

  return (
    <>
      <Card className="mb-6">
        <CardHeader
          title="Money estimate"
          description="NextLead compares how fast a lead gets new Google reviews with the busiest similar businesses nearby. It always shows that comparison first, and shows money only when it is confident (after 3 of your own clients told you their customer numbers). Pitches only ever say the low end."
        />
        <CardBody className="space-y-3">
          <Switch checked={e.enabled} onChange={(v) => update('estimate', { enabled: v })} label="Work out estimates" />
          <Switch checked={e.hideMoney} onChange={(v) => update('estimate', { hideMoney: v })} label="Never show money (only the review comparison)" />
          <Switch checked={e.pitchLine} onChange={(v) => update('estimate', { pitchLine: v })} label="Add “could be at least … a month” to call openers (high confidence only)" />
          <label className="block text-sm">
            <span className="text-muted-foreground">Never show money for these kinds of business (comma-separated words):</span>
            <Input
              className="mt-1"
              value={e.hiddenNiches.join(', ')}
              onChange={(ev) => update('estimate', { hiddenNiches: ev.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
              placeholder="e.g. hospital, school"
            />
          </label>
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader
          title="Estimate inputs"
          description="One row per kind of business and country. “Value” is what one customer is worth (one visit or order) in that country's currency. “Reviews per 100 customers” is a guess until your clients' answers replace it. Rows marked starter are rough India values."
          action={
            <Button size="sm" variant="outline" onClick={() => setRows((rs) => [...rs, { niche: '', country: s.scraping.defaultRegion, avgValue: 0, reviewsPer100Low: 2, reviewsPer100High: 5 }])}>
              <Plus className="h-3.5 w-3.5" /> Add row
            </Button>
          }
        />
        <CardBody className="space-y-2">
          <div className="grid grid-cols-[1fr_70px_110px_80px_80px_32px] gap-2 text-xs font-medium text-muted-foreground">
            <span>Kind of business (word)</span>
            <span>Country</span>
            <span>Value of 1 customer</span>
            <span>Reviews /100 low</span>
            <span>high</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_70px_110px_80px_80px_32px] items-center gap-2">
              <span className="flex items-center gap-1">
                <Input value={r.niche} onChange={(ev) => setRow(i, { niche: ev.target.value })} placeholder="dental" />
                {r.starter && <span className="text-[10px] text-muted-foreground">starter</span>}
              </span>
              <Input value={r.country} maxLength={2} onChange={(ev) => setRow(i, { country: ev.target.value.toUpperCase() })} />
              <Input type="number" min={0} value={r.avgValue || ''} onChange={(ev) => setRow(i, { avgValue: Number(ev.target.value) })} />
              <Input type="number" min={0.1} step={0.5} value={r.reviewsPer100Low} onChange={(ev) => setRow(i, { reviewsPer100Low: Number(ev.target.value) })} />
              <Input type="number" min={0.1} step={0.5} value={r.reviewsPer100High} onChange={(ev) => setRow(i, { reviewsPer100High: Number(ev.target.value) })} />
              <Button size="icon" variant="ghost" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} title="Remove row">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          <Button onClick={() => void saveRows()}>Save inputs</Button>
        </CardBody>
      </Card>

      <Card className="mb-6">
        <CardHeader
          title="Test on businesses you know"
          description="If you know roughly how busy these businesses are, say whether the estimate feels too high, OK or too low. Your answers adjust the numbers for that kind of business."
        />
        <CardBody className="space-y-2">
          {tests.length === 0 && <p className="text-sm text-muted-foreground">No estimates yet. They appear once reviews were read for leads and their rivals.</p>}
          {tests.map((t) => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 text-sm">
              <span className="min-w-0">
                <b>{t.name}</b> {t.area && <span className="text-muted-foreground">· {t.area}</span>}
                <span className="block text-xs text-muted-foreground">
                  {t.view.comparison}
                  {t.view.rangeText && ` · estimate ${t.view.rangeText}/month`}
                </span>
              </span>
              <span className="flex gap-1">
                {(['too_high', 'ok', 'too_low'] as const).map((v) => (
                  <Button key={v} size="sm" variant="outline" onClick={() => void api.estimate.verdict(t.id, v).then((l) => (setTests(l), toast('Thanks — noted')))}>
                    {v === 'too_high' ? 'Too high' : v === 'ok' ? 'OK' : 'Too low'}
                  </Button>
                ))}
              </span>
            </div>
          ))}
        </CardBody>
      </Card>
    </>
  )
}
