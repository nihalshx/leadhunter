// Jobs → Background work: the queue of small re-checks that run between searches,
// how much of each outside source was used today, and which sources are paused.
import { useEffect, useState } from 'react'
import { Activity, PauseCircle, RotateCcw } from 'lucide-react'
import type { BackgroundState } from '@shared/tasks'
import { api } from '@/lib/api'
import { Badge, Button, Card, CardBody, CardHeader, Switch } from '@/components/ui'

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })

export function BackgroundWorkPanel() {
  const [s, setS] = useState<BackgroundState | null>(null)
  const [testing, setTesting] = useState(false)
  useEffect(() => {
    void api.tasks.state().then(setS)
    const off = api.tasks.onState(setS)
    const t = setInterval(() => void api.tasks.state().then(setS), 15_000)
    return () => {
      off()
      clearInterval(t)
    }
  }, [])
  if (!s) return null
  const busy = s.browsers.filter((b) => b.busy)
  return (
    <Card className="mt-6">
      <CardHeader
        icon={<Activity className="h-4 w-4" />}
        title="Background work"
        description="Small re-checks (rival ratings, ads, review counts) that run slowly between searches. Searches always go first."
        action={<Switch checked={!s.paused} onChange={(on) => void api.tasks.setPaused(!on).then(setS)} label={s.paused ? 'Paused' : 'On'} />}
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge>{s.queued} waiting</Badge>
          {s.running > 0 && <Badge tone="primary">{s.running} running</Badge>}
          <Badge tone="success">{s.doneToday} done today</Badge>
          {s.failed > 0 && (
            <>
              <Badge tone="danger">{s.failed} failed</Badge>
              <Button size="sm" variant="outline" onClick={() => void api.tasks.retryFailed().then(setS)}>
                <RotateCcw className="h-3.5 w-3.5" /> Retry failed
              </Button>
            </>
          )}
          {busy.map((b) => (
            <Badge key={b.partition} tone="warning">
              {b.holder || b.partition.replace('persist:', '')} browser busy{b.waiting ? ` · ${b.waiting} waiting` : ''}
            </Badge>
          ))}
        </div>
        {s.byKind.length > 0 && (
          <ul className="text-sm text-muted-foreground">
            {s.byKind.map((k) => (
              <li key={k.kind}>
                {k.label}: {k.queued} waiting{k.failed ? `, ${k.failed} failed` : ''}
              </li>
            ))}
          </ul>
        )}
        {s.lastError && (
          <p className="text-xs text-muted-foreground">
            Last problem ({when(s.lastError.at + 'Z')}): {s.lastError.message}
          </p>
        )}
        <div>
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Today's use of outside sources</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {s.sources.map((src) => {
              const pct = src.cap > 0 ? Math.min(100, Math.round((src.usedToday / src.cap) * 100)) : 0
              return (
                <div key={src.source} className="rounded-lg border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{src.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {src.usedToday} / {src.cap} today
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className={pct >= 100 ? 'h-full bg-amber-500' : 'h-full bg-foreground/70'} style={{ width: `${pct}%` }} />
                  </div>
                  {src.pausedUntil && (
                    <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-amber-600 dark:text-amber-400">
                        <PauseCircle className="mr-1 inline h-3.5 w-3.5" />
                        Paused until {when(src.pausedUntil)}. {src.reason}
                      </span>
                      <Button size="sm" variant="outline" onClick={() => void api.tasks.testSource(src.source).then(setS)}>
                        Test now
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
        {s.sources.some((x) => x.cap > 0 && x.usedToday / x.cap >= 0.8) && (
          <p className="rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
            {s.sources
              .filter((x) => x.cap > 0 && x.usedToday / x.cap >= 0.8)
              .map((x) => x.label)
              .join(', ')}{' '}
            used most of today's limit. The rest waits until tomorrow, which keeps the risk of being blocked low.
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
          <div>
            <span className="font-medium">Daily self-test: </span>
            {s.selfTest ? (
              <span className={s.selfTest.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}>
                {s.selfTest.ok ? 'passed' : 'failed'} {when(s.selfTest.at)}
                {!s.selfTest.ok && ` — ${s.selfTest.results.filter((r) => !r.ok).map((r) => `${r.name}: ${r.detail}`).join(' ')}`}
              </span>
            ) : (
              <span className="text-muted-foreground">not run yet</span>
            )}
            <span className="ml-2 text-xs text-muted-foreground">Reading rules v{s.selectorsVersion} (updates itself)</span>
          </div>
          <Button size="sm" variant="outline" disabled={testing} onClick={() => { setTesting(true); void api.tasks.runSelfTest().then(setS).finally(() => setTesting(false)) }}>
            {testing ? 'Testing…' : 'Test now'}
          </Button>
        </div>
        <Switch
          checked={s.pauseDuringSearch}
          onChange={(v) => void api.settings.save({ tasks: { pauseDuringSearch: v } }).then(() => api.tasks.state().then(setS))}
          label="Hold background work while a search runs"
        />
        <Switch
          checked={s.hotRefresh}
          onChange={(v) => void api.settings.save({ tasks: { hotRefresh: v } }).then(() => api.tasks.state().then(setS))}
          label="Keep hot leads fresh (Call back, Interested, in a sequence, today's calls, top 30) and their 3 nearest rivals"
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Only check outside sites between</span>
          <HourSelect value={s.activeFrom} onChange={(v) => void api.settings.save({ tasks: { activeFrom: v } }).then(() => api.tasks.state().then(setS))} />
          <span className="text-muted-foreground">and</span>
          <HourSelect value={s.activeTo} onChange={(v) => void api.settings.save({ tasks: { activeTo: v } }).then(() => api.tasks.state().then(setS))} />
        </div>
      </CardBody>
    </Card>
  )
}

function HourSelect({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <select className="h-8 rounded-lg border bg-background px-2 text-sm" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {Array.from({ length: 25 }, (_, h) => (
        <option key={h} value={h}>
          {h === 24 ? 'midnight' : new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}
        </option>
      ))}
    </select>
  )
}

/** "Fail politely" (R10.5): shown on New Search while Google Maps is paused after a block or layout change. */
export function SourcePausedBanner({ source = 'maps' }: { source?: string }) {
  const [s, setS] = useState<BackgroundState | null>(null)
  useEffect(() => {
    void api.tasks.state().then(setS)
    return api.tasks.onState(setS)
  }, [])
  const src = s?.sources.find((x) => x.source === source)
  if (!src?.pausedUntil) return null
  return (
    <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200">
      <b>{src.label} paused</b> until {when(src.pausedUntil)} — a fix is usually available within a day, and NextLead updates itself.
      Your leads and everything else keep working. You can still start a search (if Google asks you to confirm, the window opens for you).
    </div>
  )
}
