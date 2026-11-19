// Meeting recordings: the "Record a meeting" box, the recording bar, and the meeting cards shown on
// a lead and on the Meetings screen.

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Circle,
  FileText,
  Link2,
  Loader2,
  Mic,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X
} from 'lucide-react'
import type { LeadRow } from '@shared/leads'
import type { MeetingView } from '@shared/meetings'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { formatDate } from '@/components/Crm'
import { Badge, Button, Card, CardBody, Field, Input } from '@/components/ui'
import {
  closeRecordDialog,
  levels,
  meetingChanged,
  onMeetingChanged,
  processMeeting,
  startMeetingRecording,
  stopMeetingRecording,
  summariseAgain,
  useRecorder
} from '@/lib/meetingRecorder'

export function duration(s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = Math.floor(s % 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`
}

function LeadPicker({ value, onChange }: { value: { id: number; name: string } | null; onChange: (v: { id: number; name: string } | null) => void }) {
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    void api.leads.list().then(setLeads)
  }, [])
  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    return (t ? leads.filter((l) => `${l.name} ${l.area ?? ''} ${l.phoneDisplay ?? ''}`.toLowerCase().includes(t)) : leads).slice(0, 8)
  }, [q, leads])
  if (value)
    return (
      <div className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
        <span className="flex-1 truncate font-medium">{value.name}</span>
        <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => onChange(null)} aria-label="Remove lead">
          <X className="h-4 w-4" />
        </button>
      </div>
    )
  return (
    <div className="relative">
      <Input placeholder="Type a business name (optional)" value={q} onChange={(e) => (setQ(e.target.value), setOpen(true))} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && matches.length > 0 && (
        <ul className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border bg-card py-1 shadow-lg">
          {matches.map((l) => (
            <li key={l.id}>
              <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-muted" onMouseDown={() => onChange({ id: l.id, name: l.name })}>
                {l.name} <span className="text-xs text-muted-foreground">{l.area}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** "Record a meeting": title, lead and the reminder to tell people they're being recorded. */
export function RecordMeetingDialog() {
  const r = useRecorder()
  const toast = useToast()
  const d = r.dialog
  const [title, setTitle] = useState('')
  const [lead, setLead] = useState<{ id: number; name: string } | null>(null)
  const [told, setTold] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!d) return
    setTitle(d.title || (d.businessName ? `Meeting with ${d.businessName}` : ''))
    setLead(d.businessId && d.businessName ? { id: d.businessId, name: d.businessName } : null)
    setTold(false)
  }, [d])
  if (!d) return null

  async function start() {
    setBusy(true)
    try {
      await startMeetingRecording({ businessId: lead?.id ?? null, title: title.trim() || (lead ? `Meeting with ${lead.name}` : 'Meeting') })
      closeRecordDialog()
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && closeRecordDialog()}>
      <Card className="w-full max-w-lg">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <Mic className="h-4 w-4" /> Record a meeting
          </div>
          <button type="button" onClick={closeRecordDialog} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <CardBody className="space-y-4">
          <Field label="Title">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Website demo" autoFocus />
          </Field>
          <Field label="Lead" hint="The summary and next steps are saved on this lead.">
            <LeadPicker value={lead} onChange={setLead} />
          </Field>
          <div className="rounded-lg bg-muted p-3 text-xs leading-relaxed text-muted-foreground">
            NextLead records your microphone and, on Windows and newer Macs, the call's sound (Zoom, Google Meet, WhatsApp Desktop) — no bot joins the call. Everything stays on this laptop.
            On a Mac, allow <b>Screen & System Audio Recording</b> the first time if asked. Calls on your phone can't be recorded from here.
          </div>
          <label className="flex cursor-pointer items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={told} onChange={(e) => setTold(e.target.checked)} />
            <span>I have told everyone in the meeting that I am recording, and they agreed.</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={closeRecordDialog}>
              Cancel
            </Button>
            <Button onClick={start} disabled={!told || busy || r.phase !== 'idle'}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Circle className="h-4 w-4 fill-current text-danger" />} Start recording
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function Meter({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex items-center gap-1 text-[11px] text-muted-foreground" title={label}>
      {label === 'You' ? <Mic className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
      <span className="h-1.5 w-10 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-success transition-[width] duration-100" style={{ width: `${Math.round(value * 100)}%` }} />
      </span>
    </span>
  )
}

/** Shown at the top of every screen while recording (and while a meeting is being transcribed). */
export function RecordingBar() {
  const r = useRecorder()
  const [, tick] = useState(0)
  useEffect(() => {
    if (r.phase !== 'recording') return
    const t = setInterval(() => tick((n) => n + 1), 150)
    return () => clearInterval(t)
  }, [r.phase])
  const busy = Object.entries(r.processing)
  if (r.phase === 'idle' && !busy.length) return null
  const l = levels()
  return (
    <div className="sticky top-0 z-40 space-y-px">
      {r.phase !== 'idle' && (
        <div className="flex flex-wrap items-center gap-3 border-b border-danger/30 bg-danger/10 px-6 py-2 text-sm">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-danger" />
          </span>
          <span className="font-medium">{r.phase === 'starting' ? 'Starting…' : r.phase === 'stopping' ? 'Saving…' : 'Recording'}</span>
          <span className="tabular-nums">{r.startedAt ? duration((Date.now() - r.startedAt) / 1000) : '0:00'}</span>
          <span className="min-w-0 truncate text-muted-foreground">{r.meeting?.title}</span>
          <Meter value={l.mic} label="You" />
          {r.systemAudio ? <Meter value={l.system} label="Call sound" /> : <span className="text-[11px] text-muted-foreground">microphone only</span>}
          {r.error && <span className="text-xs text-danger">{r.error}</span>}
          <Button size="sm" className="ml-auto" onClick={() => void stopMeetingRecording()} disabled={r.phase !== 'recording'}>
            <Square className="h-3.5 w-3.5 fill-current" /> Stop
          </Button>
        </div>
      )}
      {busy.map(([id, p]) => (
        <div key={id} className="flex items-center gap-3 border-b bg-muted px-6 py-1.5 text-xs">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Meeting: {p.step}</span>
          {p.progress != null && (
            <span className="h-1.5 w-32 overflow-hidden rounded-full bg-background">
              <span className="block h-full bg-primary" style={{ width: `${Math.round(p.progress * 100)}%` }} />
            </span>
          )}
          <Link to="/meetings" className="ml-auto text-link hover:underline">
            Meetings
          </Link>
        </div>
      ))}
    </div>
  )
}

const STATUS: Record<MeetingView['status'], { label: string; tone: 'default' | 'success' | 'warning' | 'danger' | 'primary' }> = {
  recording: { label: 'Recording', tone: 'danger' },
  recorded: { label: 'Not transcribed yet', tone: 'warning' },
  transcribing: { label: 'Transcribing…', tone: 'primary' },
  summarising: { label: 'Summarising…', tone: 'primary' },
  done: { label: 'Ready', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' }
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-muted-foreground">{title}</div>
      <ul className="list-disc space-y-0.5 pl-5 text-sm">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  )
}

/** One meeting: summary, Apply to lead, transcript, audio and actions. */
export function MeetingCard({ meeting, showLead = true, onChange }: { meeting: MeetingView; showLead?: boolean; onChange: (m: MeetingView | null) => void }) {
  const toast = useToast()
  const r = useRecorder()
  const [showText, setShowText] = useState(false)
  const [linking, setLinking] = useState(false)
  const m = meeting
  const proc = r.processing[m.id]
  const s = m.summary
  const st = proc ? { label: 'Working…', tone: 'primary' as const } : STATUS[m.status]

  async function act(fn: () => Promise<MeetingView>, done?: string) {
    try {
      const out = await fn()
      onChange(out)
      meetingChanged(out)
      if (done) toast(done)
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const applyText = s && [s.suggestedStatus && `status → ${s.suggestedStatus}`, s.followUpDate && `follow-up → ${formatDate(s.followUpDate)}`, 'add the summary to notes'].filter(Boolean).join(', ')

  return (
    <div className="rounded-xl border bg-card">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1 border-b px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{m.title}</span>
            <Badge tone={st.tone}>{st.label}</Badge>
            {m.sources === 'mic' && m.status !== 'recording' && <span className="text-[11px] text-muted-foreground">microphone only</span>}
          </div>
          <div className="text-xs text-muted-foreground">
            {new Date(m.startedAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {duration(m.durationS)}
            {showLead &&
              (m.businessId ? (
                <>
                  {' · '}
                  <Link to={`/leads/${m.businessId}`} className="text-link hover:underline">
                    {m.businessName}
                  </Link>
                </>
              ) : (
                ' · not linked to a lead'
              ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {(m.status === 'recorded' || (m.status === 'failed' && m.audioUrl)) && !proc && (
            <Button size="sm" onClick={() => void processMeeting(m.id)}>
              <FileText className="h-3.5 w-3.5" /> Transcribe
            </Button>
          )}
          {m.status === 'done' && m.transcript && !proc && (
            <Button size="sm" variant="ghost" title="Write the summary again with the AI" onClick={() => void summariseAgain(m.id)}>
              <RefreshCw className="h-3.5 w-3.5" /> {s ? 'Summarise again' : 'Summarise'}
            </Button>
          )}
          {showLead && (
            <Button size="sm" variant="ghost" onClick={() => setLinking((v) => !v)}>
              <Link2 className="h-3.5 w-3.5" /> {m.businessId ? 'Change lead' : 'Link to lead'}
            </Button>
          )}
          {m.audioUrl && m.transcript && (
            <Button size="sm" variant="ghost" title="Keep the transcript and summary, delete the sound file" onClick={() => confirm('Delete the sound file? The transcript and summary stay.') && void act(() => api.meetings.deleteAudio(m.id), 'Recording deleted')}>
              <Volume2 className="h-3.5 w-3.5" /> Delete audio
            </Button>
          )}
          {m.status !== 'recording' && (
            <Button
              size="sm"
              variant="ghost"
              title="Delete this meeting"
              onClick={async () => {
                if (!confirm('Delete this meeting, its recording and its transcript?')) return
                try {
                  await api.meetings.delete(m.id)
                  onChange(null)
                  toast('Meeting deleted')
                } catch (err) {
                  toast((err as Error).message, 'error')
                }
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      <div className="space-y-3 px-4 py-3">
        {linking && (
          <div className="max-w-sm">
            <LeadPicker value={null} onChange={(v) => v && (setLinking(false), void act(() => api.meetings.link(m.id, v.id), `Linked to ${v.name}`))} />
          </div>
        )}
        {proc && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {proc.step}
          </div>
        )}
        {m.error && (
          <div className="flex items-start gap-2 text-sm text-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {m.error}
          </div>
        )}
        {s ? (
          <div className="space-y-3">
            <p className="text-sm leading-relaxed">{s.summary}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <List title="What the client wants" items={s.clientWants} />
              <List title="Next steps" items={s.nextSteps} />
            </div>
            {(s.services.length > 0 || s.followUpDate) && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {s.services.map((x) => (
                  <Badge key={x} tone="primary">
                    {x}
                  </Badge>
                ))}
                {s.followUpDate && (
                  <span className="text-muted-foreground">
                    Follow up: <b className="text-foreground">{formatDate(s.followUpDate)}</b>
                    {s.followUpText ? ` (“${s.followUpText}”)` : ''}
                  </span>
                )}
              </div>
            )}
            {m.businessId &&
              (m.applied ? (
                <div className="flex items-center gap-1.5 text-xs text-success">
                  <Check className="h-3.5 w-3.5" /> Added to the lead
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
                  <Sparkles className="h-4 w-4 shrink-0" />
                  <span className="flex-1">
                    <b>Apply to lead:</b> {applyText}
                  </span>
                  <Button size="sm" onClick={() => void act(() => api.meetings.apply(m.id), 'Lead updated')}>
                    <Check className="h-3.5 w-3.5" /> Apply
                  </Button>
                </div>
              ))}
          </div>
        ) : (
          m.status === 'done' &&
          m.summarisedBy === 'none' && <p className="text-sm text-muted-foreground">Transcript ready. Turn on AI mode (or connect the free offline AI) for a summary and next steps.</p>
        )}
        {m.audioUrl && m.status !== 'recording' && <audio controls preload="none" src={m.audioUrl} className="h-9 w-full max-w-md" />}
        {m.transcript && (
          <div>
            <button type="button" className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => setShowText((v) => !v)}>
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showText && 'rotate-180')} /> Transcript
              {m.transcribedBy && <span className="font-normal">({m.transcribedBy === 'gemini' ? 'Gemini' : 'offline'})</span>}
            </button>
            {showText && (
              <div className="mt-2 max-h-80 overflow-y-auto rounded-lg bg-muted/60 p-3 text-sm leading-relaxed whitespace-pre-wrap">
                {m.transcript}
                <div className="mt-2">
                  <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(m.transcript ?? '').then(() => toast('Transcript copied'))}>
                    Copy
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/** Keep a list of meetings fresh as recordings finish and summaries arrive. */
export function useMeetings(businessId: number | null | undefined): [MeetingView[] | null, (m: MeetingView | null, id?: number) => void] {
  const [list, setList] = useState<MeetingView[] | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => void api.meetings.list(businessId ?? null).then((l) => alive && setList(l))
    load()
    const off = onMeetingChanged((m) => {
      if (businessId == null || m.businessId === businessId) load()
    })
    return () => {
      alive = false
      off()
    }
  }, [businessId])
  const update = (m: MeetingView | null, id?: number) =>
    setList((l) => (l ? (m ? (l.some((x) => x.id === m.id) ? l.map((x) => (x.id === m.id ? m : x)) : [m, ...l]) : l.filter((x) => x.id !== id)) : l))
  return [list, update]
}

/** On a lead: its meetings and a Record button. */
export function LeadMeetingsPanel({ leadId, leadName, askToRecord }: { leadId: number; leadName: string; askToRecord: () => void }) {
  const [list, update] = useMeetings(leadId)
  const r = useRecorder()
  return (
    <Card>
      <div className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <div>
          <div className="font-semibold">Meetings</div>
          <div className="text-xs text-muted-foreground">Record a Zoom / Meet call with {leadName}: transcript, summary and next steps land here.</div>
        </div>
        <Button size="sm" variant="outline" onClick={askToRecord} disabled={r.phase !== 'idle'}>
          <Circle className="h-3.5 w-3.5 fill-current text-danger" /> Record meeting
        </Button>
      </div>
      {list && list.length > 0 && (
        <CardBody className="space-y-3">
          {list.map((m) => (
            <MeetingCard key={m.id} meeting={m} showLead={false} onChange={(x) => update(x, m.id)} />
          ))}
        </CardBody>
      )}
    </Card>
  )
}
