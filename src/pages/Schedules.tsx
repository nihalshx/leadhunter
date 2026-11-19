// Schedules: repeat a search and see only the NEW businesses, or re-check your leads and see
// what changed (started ads, website down, Instagram went quiet…).

import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CalendarClock, Loader2, Pencil, Play, Plus, RefreshCcw, Repeat, Search, Trash2, X } from 'lucide-react'
import type { JobView } from '@shared/jobs'
import { WEEKDAYS, type LeadChange, type RecheckTarget, type ScheduleFreq, type ScheduleInput, type ScheduleKind, type ScheduleView } from '@shared/schedules'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { StatusBadge } from '@/pages/Jobs'
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, Field, Input, PageHeader, Select, Switch } from '@/components/ui'

function when(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

interface Draft {
  id: number | null
  kind: ScheduleKind
  name: string
  freq: ScheduleFreq
  weekday: number
  monthday: number
  time: string
  fromSearchId: number | null
  recheck: RecheckTarget
}

const NEW_DRAFT: Draft = {
  id: null,
  kind: 'search',
  name: '',
  freq: 'weekly',
  weekday: 1,
  monthday: 1,
  time: '09:00',
  fromSearchId: null,
  recheck: { scope: 'open', searchId: null, instagram: true, ai: false, maxLeads: 100 }
}

export function SchedulesPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [schedules, setSchedules] = useState<ScheduleView[] | null>(null)
  const [jobs, setJobs] = useState<JobView[]>([])
  const [changes, setChanges] = useState<LeadChange[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)

  const searches = useMemo(() => jobs.filter((j) => j.kind === 'search' && j.status === 'done'), [jobs])

  const reload = () => {
    void api.schedules.list().then(setSchedules)
    void api.changes.list({ days: 30, limit: 50 }).then(setChanges)
  }
  useEffect(() => {
    reload()
    void api.jobs.list().then(setJobs)
    return api.jobs.onUpdate(() => {
      reload()
      void api.jobs.list().then(setJobs)
    })
  }, [])

  // "Repeat automatically" from the Jobs screen: /schedules?repeat=<search id>
  useEffect(() => {
    const repeat = Number(params.get('repeat'))
    if (!repeat || !jobs.length) return
    const j = jobs.find((x) => x.id === repeat)
    if (j) setDraft({ ...NEW_DRAFT, fromSearchId: j.id, name: `${j.niche} — ${j.locationText}` })
    setParams({})
  }, [params, jobs])

  async function act(fn: () => Promise<ScheduleView[]>, ok: string) {
    try {
      setSchedules(await fn())
      toast(ok)
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  async function save() {
    if (!draft) return
    setBusy(true)
    const input: ScheduleInput = {
      kind: draft.kind,
      name: draft.name,
      freq: draft.freq,
      weekday: draft.weekday,
      monthday: draft.monthday,
      time: draft.time,
      enabled: true,
      ...(draft.kind === 'search' ? { fromSearchId: draft.fromSearchId ?? undefined } : { recheck: draft.recheck })
    }
    // Editing a search schedule without picking another search keeps its saved settings.
    if (draft.id && draft.kind === 'search' && !draft.fromSearchId) {
      input.search = schedules?.find((s) => s.id === draft.id)?.search
    }
    try {
      setSchedules(await api.schedules.save(draft.id, input))
      toast(draft.id ? 'Schedule saved' : 'Schedule created')
      setDraft(null)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  function edit(s: ScheduleView) {
    setDraft({
      id: s.id,
      kind: s.kind,
      name: s.name,
      freq: s.freq,
      weekday: s.weekday,
      monthday: s.monthday,
      time: s.time,
      fromSearchId: null,
      recheck: s.recheck ?? NEW_DRAFT.recheck
    })
  }

  if (!schedules) return null

  return (
    <>
      <PageHeader
        title="Schedules"
        description="Let NextLead repeat your searches and re-check your leads on its own. Runs while NextLead is open (it keeps running in the tray)."
        actions={
          !draft && (
            <Button onClick={() => setDraft({ ...NEW_DRAFT })}>
              <Plus className="h-4 w-4" /> New schedule
            </Button>
          )
        }
      />

      {draft && (
        <ScheduleForm draft={draft} setDraft={setDraft} searches={searches} busy={busy} onSave={save} onCancel={() => setDraft(null)} />
      )}

      {!schedules.length && !draft ? (
        <EmptyState icon={<Repeat className="h-5 w-5" />} title="No schedules yet">
          Example: “Every Monday at 9:00, repeat <i>Dental clinics — Kakkanad</i> and show me only the new businesses”, or “On the 1st of every month,
          re-check my open leads for changes”.{' '}
          <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => setDraft({ ...NEW_DRAFT })}>
            Create one
          </button>
          .
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {schedules.map((s) => (
            <Card key={s.id}>
              <CardHeader
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    {s.kind === 'search' ? <Search className="h-4 w-4" /> : <RefreshCcw className="h-4 w-4" />}
                    {s.name}
                    <Badge>{s.kind === 'search' ? 'Find new businesses' : 'Re-check leads'}</Badge>
                    {!s.enabled && <Badge tone="warning">Paused</Badge>}
                  </span>
                }
                description={
                  <span>
                    {s.when}
                    {s.enabled && s.nextRunAt ? ` · next run ${when(s.nextRunAt)}` : ''}
                    {s.kind === 'recheck' && s.recheck
                      ? ` · ${s.recheck.scope === 'open' ? 'all open leads' : 'leads from one search'}, up to ${s.recheck.maxLeads}${s.recheck.instagram ? ', with Instagram' : ''}`
                      : ''}
                  </span>
                }
                action={
                  <div className="flex items-center gap-2">
                    <Switch checked={s.enabled} onChange={(v) => act(() => api.schedules.setEnabled(s.id, v), v ? 'Schedule on' : 'Schedule paused')} />
                    <Button size="sm" variant="outline" disabled={!!s.activeSearchId} onClick={() => act(() => api.schedules.runNow(s.id), 'Started — see Jobs for progress')}>
                      <Play className="h-3.5 w-3.5" /> Run now
                    </Button>
                    <Button size="icon" variant="ghost" title="Edit" onClick={() => edit(s)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Delete schedule"
                      onClick={() => {
                        if (confirm(`Delete the schedule “${s.name}”? Past results stay in Jobs and Leads.`)) void act(() => api.schedules.remove(s.id), 'Schedule deleted')
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                }
              />
              <CardBody className="pt-3">
                {s.activeSearchId && (
                  <p className="mb-2 flex items-center gap-2 text-sm">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running now —{' '}
                    <Link to="/jobs" className="text-link hover:underline">
                      open Jobs
                    </Link>
                  </p>
                )}
                {s.runs.length ? (
                  <ul className="divide-y text-sm">
                    {s.runs.slice(0, 5).map((r) => (
                      <li key={r.searchId} className="flex flex-wrap items-center gap-3 py-2">
                        <span className="w-40 text-muted-foreground">{when(r.at)}</span>
                        <StatusBadge status={r.status as JobView['status']} />
                        {s.kind === 'search' ? (
                          r.newCount ? (
                            <Link to={`/leads?search=${r.searchId}&new=1`} className="text-link hover:underline">
                              {r.newCount} new business{r.newCount === 1 ? '' : 'es'}
                              {r.hotNew ? ` (${r.hotNew} hot)` : ''} →
                            </Link>
                          ) : (
                            <span className="text-muted-foreground">{r.status === 'done' ? 'No new businesses' : `${r.checked} found so far`}</span>
                          )
                        ) : (
                          <span>
                            {r.checked} lead{r.checked === 1 ? '' : 's'} re-checked
                            {r.changes ? <b> · {r.changes} change{r.changes === 1 ? '' : 's'}</b> : r.status === 'done' ? ' · nothing important changed' : ''}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">Not run yet.</p>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      <ChangesCard changes={changes} onSeen={async () => (await api.changes.markSeen(), reload())} />
    </>
  )
}

function ScheduleForm({
  draft,
  setDraft,
  searches,
  busy,
  onSave,
  onCancel
}: {
  draft: Draft
  setDraft: (d: Draft) => void
  searches: JobView[]
  busy: boolean
  onSave: () => void
  onCancel: () => void
}) {
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch })
  const setR = (patch: Partial<RecheckTarget>) => set({ recheck: { ...draft.recheck, ...patch } })
  return (
    <Card className="mb-6">
      <CardHeader
        title={draft.id ? 'Edit schedule' : 'New schedule'}
        action={
          <Button size="icon" variant="ghost" onClick={onCancel} title="Close">
            <X className="h-4 w-4" />
          </Button>
        }
      />
      <CardBody className="space-y-5">
        {!draft.id && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {(
              [
                ['search', 'Repeat a search', 'Runs one of your searches again and shows only the businesses that are new to your list.'],
                ['recheck', 'Re-check my leads', 'Looks at websites and Instagram again and tells you what changed — fresh reasons to call.']
              ] as const
            ).map(([k, label, hint]) => (
              <button
                key={k}
                type="button"
                onClick={() => set({ kind: k, name: k === 'recheck' && !draft.name ? 'Monthly re-check' : draft.name, freq: k === 'recheck' ? 'monthly' : draft.freq })}
                className={cn('cursor-pointer rounded-lg border p-3 text-left', draft.kind === k ? 'border-primary bg-accent' : 'hover:bg-muted')}
              >
                <div className="text-sm font-semibold">{label}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
              </button>
            ))}
          </div>
        )}

        {draft.kind === 'search' ? (
          <Field label={draft.id ? 'Search to repeat (leave as is to keep the current one)' : 'Search to repeat'} hint="Its business type, area, number of results and checks are copied.">
            <Select
              value={draft.fromSearchId ?? ''}
              onChange={(e) => {
                const id = Number(e.target.value) || null
                const j = searches.find((x) => x.id === id)
                set({ fromSearchId: id, name: draft.name || (j ? `${j.niche} — ${j.locationText}` : '') })
              }}
            >
              <option value="">{draft.id ? 'Keep the current search' : 'Choose a finished search…'}</option>
              {searches.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.niche} — {j.locationText} (up to {j.maxResults})
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Which leads">
              <Select value={draft.recheck.scope} onChange={(e) => setR({ scope: e.target.value as RecheckTarget['scope'] })}>
                <option value="open">All open leads (not Won / Lost / Not interested)</option>
                <option value="search">Leads from one search</option>
              </Select>
            </Field>
            {draft.recheck.scope === 'search' ? (
              <Field label="Search">
                <Select value={draft.recheck.searchId ?? ''} onChange={(e) => setR({ searchId: Number(e.target.value) || null })}>
                  <option value="">Choose…</option>
                  {searches.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.niche} — {j.locationText}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div />
            )}
            <Field label="Most leads per run" hint="Longest-unchecked first. About 20–40 s per website.">
              <Input type="number" min={1} max={1000} value={draft.recheck.maxLeads} onChange={(e) => setR({ maxLeads: Math.max(1, Number(e.target.value) || 100) })} />
            </Field>
            <div className="space-y-2 pt-6">
              <Switch checked={draft.recheck.instagram} onChange={(v) => setR({ instagram: v })} label="Also re-check Instagram (uses your daily Instagram limit)" />
              <Switch checked={draft.recheck.ai} onChange={(v) => setR({ ai: v })} label="New AI design reviews (uses AI requests)" />
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Field label="How often">
            <Select value={draft.freq} onChange={(e) => set({ freq: e.target.value as ScheduleFreq })}>
              <option value="daily">Every day</option>
              <option value="weekly">Every week</option>
              <option value="monthly">Every month</option>
            </Select>
          </Field>
          {draft.freq === 'weekly' && (
            <Field label="On">
              <Select value={draft.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
                {WEEKDAYS.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {draft.freq === 'monthly' && (
            <Field label="Day of the month" hint="1–28">
              <Input type="number" min={1} max={28} value={draft.monthday} onChange={(e) => set({ monthday: Number(e.target.value) || 1 })} />
            </Field>
          )}
          <Field label="At">
            <Input type="time" value={draft.time} onChange={(e) => set({ time: e.target.value || '09:00' })} />
          </Field>
        </div>

        <Field label="Name">
          <Input value={draft.name} placeholder="e.g. Dental clinics — Kakkanad" onChange={(e) => set({ name: e.target.value })} />
        </Field>

        <div className="flex gap-2">
          <Button onClick={onSave} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />} {draft.id ? 'Save schedule' : 'Create schedule'}
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}

export function ChangesCard({ changes, onSeen }: { changes: LeadChange[]; onSeen: () => void }) {
  const unseen = changes.filter((c) => !c.seen).length
  return (
    <Card className="mt-6">
      <CardHeader
        title="What changed on your leads (last 30 days)"
        description="Found when a lead's website or Instagram was checked again. Red = a new reason to call; grey = they fixed something."
        action={
          unseen > 0 && (
            <Button size="sm" variant="ghost" onClick={onSeen}>
              Mark all as seen
            </Button>
          )
        }
      />
      <CardBody className="pt-2">
        {changes.length ? (
          <ul className="divide-y text-sm">
            {changes.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className={cn('h-2 w-2 shrink-0 rounded-full', c.goodForUs ? 'bg-danger' : 'bg-muted-foreground/40')} />
                <Link to={`/leads/${c.businessId}`} className={cn('font-medium hover:text-link hover:underline', c.seen && 'font-normal')}>
                  {c.name}
                </Link>
                <span className="text-muted-foreground">{c.text}</span>
                <span className="ml-auto text-xs text-muted-foreground">{when(c.at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing yet. Changes appear after a lead is checked a second time — set up a “Re-check my leads” schedule.</p>
        )}
      </CardBody>
    </Card>
  )
}
