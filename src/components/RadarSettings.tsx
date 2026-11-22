// Settings → Radar (Feature 7): recently opened, ad checks for hot leads, new-website watch (R7).
import { useEffect, useState } from 'react'
import { Plus, Radar, Trash2 } from 'lucide-react'
import type { AppSettings } from '@shared/settings'
import { FEW_DOMAINS_MARKETS } from '@shared/radar'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Input, Switch } from '@/components/ui'

type Update = <K extends keyof AppSettings>(section: K, patch: Partial<AppSettings[K]> | AppSettings[K]) => void
type Stats = Awaited<ReturnType<typeof api.radar.stats>>
const ENDINGS: Record<string, string> = { IN: '.in, .co.in, .com', AE: '.ae, .com', GB: '.co.uk, .uk, .com', US: '.com, .us', AU: '.com.au, .au', DE: '.de, .com' }

export function RadarSettingsTab({ s, update }: { s: AppSettings; update: Update }) {
  const toast = useToast()
  const r = s.radar
  const [stats, setStats] = useState<Stats | null>(null)
  useEffect(() => void api.radar.stats().then(setStats), [])
  const lists = r.domainWatch
  const setList = (i: number, patch: Partial<(typeof lists)[number]>) => update('radar', { domainWatch: lists.map((l, j) => (j === i ? { ...l, ...patch } : l)) })
  return (
    <>
      <Card className="mb-6">
        <CardHeader icon={<Radar className="h-4 w-4" />} title="New-business radar" description="Find businesses just as they open or start spending — they need a website, social media and ads all at once." />
        <CardBody className="space-y-3">
          <Switch
            checked={r.recentlyOpened}
            onChange={(v) => update('radar', { recentlyOpened: v })}
            label="Flag “Recently opened” businesses (new label on Google Maps, first review under 6 months old, or few reviews and new in a repeated search). They get a score bonus (Scoring tab), go first in Review, and appear in the morning digest."
          />
          <Switch
            checked={r.adChecks}
            onChange={(v) => update('radar', { adChecks: v })}
            label="Check the Meta Ad Library and Google Ads Transparency for hot leads (slowly, a few a day). Needed before NextLead will ever say “No ads found”."
          />
          <Switch
            checked={r.imageMatch}
            onChange={(v) => update('radar', { imageMatch: v })}
            label="Spot stock photos and templates (optional): compares Instagram and website images between businesses. A match needs 3+ unrelated businesses in 2+ areas, a business's own branches are never flagged, and nothing is pitched until you press Confirm."
          />
        </CardBody>
      </Card>
      <Card className="mb-6">
        <CardHeader
          title="New websites (certificate logs)"
          description="When someone in your area puts up a new website, it shows up in public certificate logs. NextLead checks them every 6 hours for your words (business type + place names) and turns real sites into leads."
          action={
            <Button size="sm" variant="outline" onClick={() => update('radar', { domainWatch: [...lists, { market: 'AE', enabled: true, keywords: [], endings: ['.ae', '.com'] }] })}>
              <Plus className="h-3.5 w-3.5" /> Add market
            </Button>
          }
        />
        <CardBody className="space-y-4">
          {lists.map((l, i) => (
            <div key={i} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Input className="w-20" maxLength={2} value={l.market} onChange={(e) => setList(i, { market: e.target.value.toUpperCase() })} />
                <Switch
                  checked={l.enabled}
                  onChange={(v) => {
                    if (v && FEW_DOMAINS_MARKETS.includes(l.market))
                      toast("Most small businesses in India don't buy a website, so this may find fewer leads here. You can turn it off any time.")
                    setList(i, { enabled: v })
                  }}
                  label={l.enabled ? 'On' : FEW_DOMAINS_MARKETS.includes(l.market) ? 'Off (turn on for this market)' : 'Off'}
                />
                <div className="flex-1" />
                <Button size="icon" variant="ghost" title="Remove market" onClick={() => update('radar', { domainWatch: lists.filter((_, j) => j !== i) })}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <label className="block text-sm">
                <span className="text-muted-foreground">Words (business type and place names, also in the local language):</span>
                <Input className="mt-1" value={l.keywords.join(', ')} placeholder="dental, clinic, kochi, kakkanad" onChange={(e) => setList(i, { keywords: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
              </label>
              <label className="block text-sm">
                <span className="text-muted-foreground">Website endings to keep:</span>
                <Input className="mt-1" value={l.endings.join(', ')} placeholder={ENDINGS[l.market] ?? '.com'} onChange={(e) => setList(i, { endings: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
              </label>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Button size="sm" variant="outline" onClick={() => void api.radar.pollNow().then((n) => toast(n ? `${n} checks queued — see Jobs → Background work (save settings first)` : 'Nothing to check: turn on a market with words, or ad checks'))}>
              Check now
            </Button>
            {stats && (
              <span className="text-muted-foreground">
                Last 30 days: {stats.found30} new sites found, {stats.leads30} became leads
                {stats.hitRate != null && ` (hit rate ${(stats.hitRate * 100).toFixed(1)}%)`}
              </span>
            )}
          </div>
          {stats?.suggestOff && (
            <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">Fewer than 2% of new sites became leads in the last 30 days. You may want to turn this market off.</p>
          )}
          {stats && stats.recent.length > 0 && (
            <ul className="max-h-64 divide-y overflow-y-auto rounded-lg border text-xs">
              {stats.recent.map((d) => (
                <li key={d.domain} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span className="truncate">{d.domain}</span>
                  <Badge tone={d.status === 'lead' ? 'success' : d.status === 'parked' ? 'warning' : 'default'}>{d.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </>
  )
}
