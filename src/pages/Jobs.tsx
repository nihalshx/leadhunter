import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Circle, ExternalLink, ListChecks, Loader2, Monitor, Pause, Play, Repeat, Square, Users } from 'lucide-react'
import { STAGES, type JobStage, type JobStatus, type JobView } from '@shared/jobs'
import { api } from '@/lib/api'
import type { AvatarState } from 'open-bot-avatar'
import { Mascot } from '@/components/Mascot'
import { useMascot } from '@/lib/useMascot'
import { AiPendingButton } from '@/components/AiPending'
import { LiveBrowserPanel } from '@/components/LiveBrowser'
import { BackgroundWorkPanel } from '@/components/BackgroundWork'
import { cn } from '@/lib/utils'
import { useJobLogs, useJobs } from '@/lib/useJobs'
import { Badge, Button, Card, CardBody, CardHeader, EmptyState, PageHeader, Switch } from '@/components/ui'

const STATUS_TONE: Record<JobStatus, 'default' | 'success' | 'warning' | 'danger' | 'primary'> = {
  queued: 'default',
  running: 'primary',
  paused: 'warning',
  cancelled: 'default',
  done: 'success',
  error: 'danger'
}
const STATUS_LABEL: Record<JobStatus, string> = {
  queued: 'Waiting',
  running: 'Running',
  paused: 'Paused',
  cancelled: 'Cancelled',
  done: 'Done',
  error: 'Error'
}

const IMPLEMENTED: JobStage[] = ['geocode', 'maps_search', 'place_details', 'website_audit', 'instagram_audit', 'ai_review', 'scoring']

function timeAgo(sqlDate: string): string {
  const d = new Date(sqlDate.includes('T') ? sqlDate : sqlDate.replace(' ', 'T') + 'Z')
  const s = Math.round((Date.now() - d.getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return d.toLocaleDateString()
}

export function StatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]}>
      {status === 'running' && <Loader2 className="h-3 w-3 animate-spin" />}
      {STATUS_LABEL[status]}
    </Badge>
  )
}

/** The user's mascot shows how the selected search is going. */
function JobMascot({ job }: { job: JobView }) {
  const m = useMascot()
  if (!m?.show.jobs) return null
  const s = job.status
  const state: AvatarState = s === 'running' ? 'working' : s === 'queued' ? 'thinking' : s === 'done' ? (Date.now() - new Date(job.updatedAt ?? 0).getTime() < 120_000 ? 'done' : 'idle') : s === 'error' ? 'blocked' : job.attention ? 'waiting' : 'idle'
  const line =
    state === 'working' ? 'On it — collecting leads…' : state === 'thinking' ? 'Getting ready…' : s === 'done' ? 'All done!' : state === 'blocked' ? 'Something went wrong — see below.' : state === 'waiting' ? 'I need you for a moment (see the message below).' : 'Paused.'
  return (
    <div className="mb-4 flex items-center gap-3 rounded-xl border bg-card px-4 py-2">
      <Mascot config={m} size={52} state={state} mood={s === 'done' ? 'happy' : undefined} reactive />
      <div className="text-sm">
        <b>{m.name}</b> <span className="text-muted-foreground">{line}</span>
      </div>
    </div>
  )
}

export function JobsPage() {
  const jobs = useJobs()
  const [selected, setSelected] = useState<number | null>(null)
  const current = jobs.find((j) => j.id === selected) ?? jobs[0] ?? null

  if (!jobs.length) {
    return (
      <>
        <PageHeader title="Jobs" description="Live progress of your searches." />
        <EmptyState icon={<ListChecks className="h-5 w-5" />} title="No searches yet">
          Start one from <Link to="/search" className="text-link hover:underline">New Search</Link>.
        </EmptyState>
        <BackgroundWorkPanel />
      </>
    )
  }

  return (
    <>
      <PageHeader title="Jobs" description="Live progress of your searches. You can pause, close the app, and resume later." />
      {current && <JobMascot job={current} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
        <Card className="h-fit overflow-hidden">
          <div className="max-h-[70vh] overflow-y-auto">
            {jobs.map((j) => (
              <button
                key={j.id}
                type="button"
                onClick={() => setSelected(j.id)}
                className={cn(
                  'block w-full cursor-pointer border-b px-4 py-3 text-left last:border-0 hover:bg-muted',
                  current?.id === j.id && 'bg-accent'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {j.scheduleId != null && <Repeat className="mr-1 inline h-3 w-3 text-muted-foreground" />}
                    {j.niche}
                  </span>
                  <StatusBadge status={j.status} />
                </div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">{j.locationText}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {j.counts.kept} saved · {timeAgo(j.createdAt)}
                </div>
              </button>
            ))}
          </div>
        </Card>
        {current && <JobDetail job={current} />}
      </div>
      <BackgroundWorkPanel />
    </>
  )
}

function StageRow({ job, stage, label }: { job: JobView; stage: JobStage; label: string }) {
  const order = STAGES.findIndex((s) => s.id === stage)
  const currentIdx = job.stage === 'done' ? STAGES.length : STAGES.findIndex((s) => s.id === job.stage)
  const implemented = IMPLEMENTED.includes(stage)
  const done = implemented && (job.stage === 'done' || order < currentIdx)
  const active = implemented && order === currentIdx && job.status !== 'done'
  const c = job.counts
  let progress: number | null = null
  let detail = ''
  if (stage === 'maps_search') {
    progress = done ? 1 : Math.min(1, c.kept / Math.max(1, job.maxResults))
    detail = `${c.kept} of up to ${job.maxResults} saved${c.tilesTotal > 1 ? ` · area part ${Math.min(c.tilesDone + 1, c.tilesTotal)}/${c.tilesTotal}` : ''}`
  } else if (stage === 'instagram_audit') {
    progress = c.instagramTotal ? c.instagram / c.instagramTotal : done ? 1 : 0
    detail = c.instagramTotal ? `${c.instagram} of ${c.instagramTotal} profiles` : done ? 'no Instagram links found' : ''
  } else if (stage === 'ai_review') {
    progress = c.aiTotal ? c.ai / c.aiTotal : done ? 1 : 0
    const queue = c.aiTotal - c.ai
    detail = c.aiTotal
      ? `${c.ai} of ${c.aiTotal}${active && queue > 0 ? ` · AI queue: ${queue} waiting` : ''}${c.aiPending ? ` · ${c.aiPending} pending` : ''}`
      : done
        ? 'skipped (no key or turned off)'
        : ''
  } else if (stage === 'website_audit') {
    progress = c.websitesTotal ? c.websites / c.websitesTotal : done ? 1 : 0
    detail = c.websitesTotal ? `${c.websites} of ${c.websitesTotal}` : ''
  } else if (stage === 'place_details') {
    progress = c.detailsTotal ? c.details / c.detailsTotal : done ? 1 : 0
    detail = c.detailsTotal ? `${c.details} of ${c.detailsTotal}` : ''
  }
  return (
    <div className="flex items-center gap-3 py-2">
      {done ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
      ) : active && job.status === 'running' ? (
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" />
      ) : (
        <Circle className={cn('h-4 w-4 shrink-0', implemented ? 'text-muted-foreground' : 'text-border')} />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2 text-sm">
          <span className={cn(!implemented && 'text-muted-foreground')}>{label}</span>
          <span className="text-xs text-muted-foreground">{implemented ? detail : 'coming in a later phase'}</span>
        </div>
        {implemented && progress != null && (
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        )}
      </div>
    </div>
  )
}

function JobDetail({ job }: { job: JobView }) {
  const lines = useJobLogs(job.id)
  const logRef = useRef<HTMLDivElement>(null)
  // The live browser panel; opens by itself when Google or Instagram needs you.
  const needsBrowser = job.status === 'paused' && !!job.attention && ['captcha', 'instagram', 'layout'].includes(job.attention.kind)
  const [browserVisible, setBrowserVisible] = useState(needsBrowser)
  useEffect(() => {
    if (needsBrowser) setBrowserVisible(true)
  }, [job.id, needsBrowser])

  useEffect(() => {
    logRef.current?.scrollTo(0, logRef.current.scrollHeight)
  }, [lines.length])

  const toggleBrowser = (v: boolean) => setBrowserVisible(v)

  const c = job.counts
  const canPause = job.status === 'running' || job.status === 'queued'
  const canResume = job.status === 'paused' || job.status === 'error'
  const canCancel = !['done', 'cancelled'].includes(job.status)

  return (
    <div className="min-w-0 space-y-6">
      {job.attention && job.status === 'paused' && (
        <div
          className={cn(
            'flex flex-wrap items-center gap-3 rounded-xl border p-4 text-sm',
            job.attention.kind === 'interrupted' ? 'border-border bg-muted' : 'border-warning/40 bg-warning/10'
          )}
        >
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" />
          <div className="min-w-0 flex-1">{job.attention.message}</div>
          {job.attention.kind !== 'interrupted' && !browserVisible && (
            <Button size="sm" variant="outline" onClick={() => toggleBrowser(true)}>
              <Monitor className="h-3.5 w-3.5" /> Show browser
            </Button>
          )}
          <Button size="sm" onClick={() => api.jobs.resume(job.id)}>
            <Play className="h-3.5 w-3.5" /> {needsBrowser ? "I'm done — continue" : 'Resume'}
          </Button>
        </div>
      )}
      {browserVisible && !['done', 'cancelled'].includes(job.status) && <LiveBrowserPanel job={job} />}
      {job.status === 'error' && job.error && (
        <div className="rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm">
          <b>Stopped:</b> {job.error}
        </div>
      )}

      <Card>
        <CardHeader
          title={
            <span className="flex items-center gap-2">
              {job.niche} <StatusBadge status={job.status} />
            </span>
          }
          description={job.resolvedName || job.locationText}
          action={
            <div className="flex gap-2">
              {canPause && (
                <Button size="sm" variant="outline" onClick={() => api.jobs.pause(job.id)}>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </Button>
              )}
              {canResume && (
                <Button size="sm" onClick={() => api.jobs.resume(job.id)}>
                  <Play className="h-3.5 w-3.5" /> Resume
                </Button>
              )}
              {canCancel && (
                <Button size="sm" variant="ghost" onClick={() => api.jobs.cancel(job.id)}>
                  <Square className="h-3.5 w-3.5" /> Cancel
                </Button>
              )}
            </div>
          }
        />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Found on Maps', c.found],
              ['Saved', c.kept],
              ['Already in list', c.duplicates],
              ['Skipped by filters', c.skipped]
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg bg-muted px-3 py-2">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="text-lg font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
          <div className="divide-y">
            {STAGES.map((s) => (
              <StageRow key={s.id} job={job} stage={s.id} label={s.label} />
            ))}
          </div>
          {c.aiPending > 0 && job.status !== 'running' && (
            <div className="rounded-lg bg-warning/10 p-3 text-sm">
              <p className="mb-2">{c.aiPending} leads used template pitches because the AI wasn't available. You can run AI for them later:</p>
              <AiPendingButton always />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <Switch
              checked={browserVisible}
              onChange={toggleBrowser}
              label={
                <span className="flex items-center gap-1.5">
                  <Monitor className="h-4 w-4" /> Show live browser
                </span>
              }
            />
            <div className="flex flex-wrap gap-2">
              {job.kind === 'search' && job.status === 'done' && (
                <Link to={`/schedules?repeat=${job.id}`}>
                  <Button size="sm" variant="outline">
                    <Repeat className="h-3.5 w-3.5" /> Repeat automatically
                  </Button>
                </Link>
              )}
              {c.kept > 0 && (
                <Link to={`/leads?search=${job.id}`}>
                  <Button size="sm" variant="outline">
                    <Users className="h-3.5 w-3.5" /> View {c.kept} leads
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Activity" />
        <div ref={logRef} className="max-h-72 overflow-y-auto px-5 py-3 font-mono text-xs leading-relaxed">
          {lines.map((l) => (
            <div key={l.id} className={cn(l.level === 'warn' && 'text-warning', l.level === 'error' && 'text-danger')}>
              <span className="text-muted-foreground">{new Date(l.at).toLocaleTimeString()}</span> {l.message}
            </div>
          ))}
          {!lines.length && <div className="text-muted-foreground">Nothing yet.</div>}
        </div>
      </Card>
    </div>
  )
}
