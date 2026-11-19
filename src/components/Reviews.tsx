// Google reviews: the lead's review insights card, the background-run pill, and Settings.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, LogIn, LogOut, MessageSquareQuote, RefreshCw, Square, Star, ThumbsDown, ThumbsUp } from 'lucide-react'
import type { LeadReviews, ReviewRunState, ReviewsLoginStatus } from '@shared/reviews'
import type { AppSettings } from '@shared/settings'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui'

/** The background review run, shared by every screen. */
export function useReviewRun(): ReviewRunState | null {
  const [s, setS] = useState<ReviewRunState | null>(null)
  useEffect(() => {
    void api.reviews.state().then(setS)
    return api.reviews.onState(setS)
  }, [])
  return s
}

const ago = (iso: string) => {
  const d = new Date(iso.endsWith('Z') ? iso : iso + 'Z')
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

export function ReviewsPanel({ leadId, hasMaps, onRescored }: { leadId: number; hasMaps: boolean; onRescored: () => void }) {
  const toast = useToast()
  const run = useReviewRun()
  const [r, setR] = useState<LeadReviews | null>(null)
  const [login, setLogin] = useState<ReviewsLoginStatus | null>(null)
  const [waiting, setWaiting] = useState(false)
  useEffect(() => {
    void api.reviews.get(leadId).then(setR)
    void api.reviews.status().then(setLogin)
  }, [leadId])
  // When our read finishes, show the result.
  useEffect(() => {
    if (waiting && run && !run.running) {
      setWaiting(false)
      void api.reviews.get(leadId).then(setR)
      if (run.message && !/^Read reviews/.test(run.message)) toast(run.message, 'error')
      onRescored()
    }
  }, [run?.running])

  async function read() {
    const s = await api.reviews.start([leadId])
    if (!s.running) return toast(s.message ?? 'Could not start', 'error')
    setWaiting(true)
  }

  const busy = waiting || (run?.running && run.current != null && waiting)
  const ins = r?.insights
  const action =
    login && !login.loggedIn ? (
      <Link to="/settings?tab=Google%20reviews">
        <Button size="sm" variant="outline">
          <LogIn className="h-3.5 w-3.5" /> Log in to Google first
        </Button>
      </Link>
    ) : (
      <Button size="sm" variant={r?.status === 'none' ? 'primary' : 'outline'} onClick={read} disabled={!hasMaps || !!busy || !!run?.running}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {r?.status === 'none' ? 'Read reviews' : 'Read again'}
      </Button>
    )

  return (
    <Card>
      <CardHeader
        icon={<MessageSquareQuote className="h-4 w-4" />}
        title="What reviews say"
        description={
          busy
            ? 'Reading the latest Google reviews…'
            : r?.status === 'ok' && ins
              ? `${ins.read} latest Google reviews · read ${ago(r.checkedAt!)} · ${ins.generatedBy === 'ai' ? 'AI summary' : 'keyword summary'}`
              : r?.status === 'no_reviews'
                ? 'No Google reviews yet.'
                : r?.status === 'error'
                  ? `Could not read: ${r.error}`
                  : 'Read the latest Google reviews to find complaints you can solve.'
        }
        action={action}
      />
      {r?.status === 'ok' && ins && (
        <CardBody className="space-y-4 pt-0">
          <p className="text-sm">{ins.summary}</p>
          <div className="flex flex-wrap gap-2 text-xs">
            {ins.recentAvg != null && (
              <Badge>
                <Star className="h-3 w-3 fill-warning text-warning" /> {ins.recentAvg} average in recent reviews
              </Badge>
            )}
            {ins.ownerReplyRate != null && (
              <Badge tone={ins.ownerReplyRate < 0.2 ? 'warning' : 'default'}>Owner replies to {Math.round(ins.ownerReplyRate * 100)}%</Badge>
            )}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Themes title="Complaints" icon={<ThumbsDown className="h-3.5 w-3.5 text-danger" />} list={ins.complaints} empty="No common complaints. 👍" />
            <Themes title="What customers like" icon={<ThumbsUp className="h-3.5 w-3.5 text-success" />} list={ins.praise} empty="—" />
          </div>
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">Read the reviews ({r.reviews.length})</summary>
            <div className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1">
              {r.reviews.map((x, i) => (
                <div key={i} className="rounded-lg border p-2.5">
                  <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span className={cn('font-semibold', (x.rating ?? 5) <= 3 ? 'text-danger' : 'text-foreground')}>{x.rating != null ? `${x.rating}★` : ''}</span>
                    <span>{x.when}</span>
                    {x.ownerReplied && <span>· owner replied</span>}
                  </div>
                  <p className="leading-relaxed">{x.text || <i className="text-muted-foreground">(stars only, no text)</i>}</p>
                </div>
              ))}
            </div>
          </details>
        </CardBody>
      )}
    </Card>
  )
}

function Themes({ title, icon, list, empty }: { title: string; icon: React.ReactNode; list: { theme: string; count: number; quote: string }[]; empty: string }) {
  return (
    <div>
      <div className="label-caps mb-2 flex items-center gap-1.5">
        {icon} {title}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="space-y-2">
          {list.map((t) => (
            <li key={t.theme} className="text-sm">
              <div className="font-medium">
                {t.theme} <span className="text-xs font-normal text-muted-foreground">· {t.count} review{t.count === 1 ? '' : 's'}</span>
              </div>
              {t.quote && <div className="text-xs text-muted-foreground italic">“{t.quote}”</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Small floating status while reviews are being read in the background. */
export function ReviewRunPill() {
  const run = useReviewRun()
  if (!run?.running) return null
  return (
    <div className="fixed right-5 bottom-5 z-40 flex items-center gap-3 rounded-xl border bg-card px-4 py-2.5 text-sm shadow-[var(--shadow-pop)]">
      <Loader2 className="h-4 w-4 animate-spin" />
      <span>
        Reading Google reviews {run.done + 1 > run.total ? run.total : run.done + 1} of {run.total}
        {run.current ? <span className="text-muted-foreground"> · {run.current}</span> : null}
      </span>
      <Button size="sm" variant="ghost" onClick={() => void api.reviews.stop()}>
        <Square className="h-3.5 w-3.5" /> Stop
      </Button>
    </div>
  )
}

type Updater = <S extends keyof AppSettings>(section: S, value: Partial<AppSettings[S]>) => void

export function ReviewsSettings({ s, update }: { s: AppSettings; update: Updater }) {
  const toast = useToast()
  const [status, setStatus] = useState<ReviewsLoginStatus | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void api.reviews.status().then(setStatus), [])
  const num = (v: string, fallback: number) => (Number.isFinite(Number(v)) && v.trim() !== '' ? Number(v) : fallback)
  return (
    <Card>
      <CardHeader
        title="Google reviews"
        description="Google shows reviews only to people who are signed in. Sign in once with a spare Google account (not your main one). NextLead uses its own separate browser for this, so your Google Maps searches stay signed out. It never types your password or solves Google's checks."
      />
      <CardBody className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={status?.loggedIn ? 'success' : 'default'}>{status?.loggedIn ? 'Signed in to Google' : 'Not signed in'}</Badge>
          {status && (
            <span className="text-sm text-muted-foreground">
              {status.checkedToday} of {status.dailyCap} review checks used today
            </span>
          )}
          <div className="flex-1" />
          <Button
            variant={status?.loggedIn ? 'outline' : 'primary'}
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const r = await api.reviews.login()
                setStatus(r)
                toast(r.loggedIn ? 'Signed in to Google' : 'Not signed in')
              } finally {
                setBusy(false)
              }
            }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />} {status?.loggedIn ? 'Open Google window' : 'Log in to Google'}
          </Button>
          {status?.loggedIn && (
            <Button variant="ghost" onClick={async () => (setStatus(await api.reviews.logout()), toast('Signed out of Google'))}>
              <LogOut className="h-4 w-4" /> Log out
            </Button>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Field label="Leads per day" hint="A safe daily limit.">
            <Input type="number" min={1} value={s.reviews.dailyCap} onChange={(e) => update('reviews', { dailyCap: num(e.target.value, s.reviews.dailyCap) })} />
          </Field>
          <Field label="Minimum wait between leads (seconds)">
            <Input type="number" min={1} value={s.reviews.minDelaySec} onChange={(e) => update('reviews', { minDelaySec: num(e.target.value, s.reviews.minDelaySec) })} />
          </Field>
          <Field label="Maximum wait between leads (seconds)">
            <Input type="number" min={1} value={s.reviews.maxDelaySec} onChange={(e) => update('reviews', { maxDelaySec: num(e.target.value, s.reviews.maxDelaySec) })} />
          </Field>
        </div>
        <p className="text-xs text-muted-foreground">
          Read reviews from a lead's page (<b>What reviews say → Read reviews</b>) or for many leads at once (select them in <b>Leads → Read Google reviews</b>). NextLead
          keeps the review text and stars, not the reviewers' names.
        </p>
      </CardBody>
    </Card>
  )
}
