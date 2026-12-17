import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Keyboard, MessageCircle, Phone, PhoneCall, Sparkles, Flame } from 'lucide-react'
import type { CallOutcome, CallQueueRow } from '@shared/insights'
import { activityChanged, useActivity } from '@/lib/activity'
import { ActivityGrid } from '@/components/ActivityChart'
import { api } from '@/lib/api'
import { VoiceNoteButton } from '@/components/VoiceNote'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { FollowUpQuick, NoteDateHint, QualityBadge, ScoreBadge, SizeBadge, formatDate, isOverdue, statusTone } from '@/components/Crm'
import { Badge, Card, CardHeader, EmptyState, Input, PageHeader } from '@/components/ui'
import { SequenceTasksCard } from '@/components/Sequences'
import { ScanToCall } from '@/components/QrCode'
import type { SequenceTask } from '@shared/sequences'

/** Quick outcome buttons, with their keyboard keys. */
const QUICK: { outcome: CallOutcome; key: string; tone: string }[] = [
  { outcome: 'No answer', key: '1', tone: 'hover:bg-muted' },
  { outcome: 'Call back', key: '2', tone: 'hover:bg-muted' },
  { outcome: 'Interested', key: '3', tone: 'hover:bg-success/15 hover:text-success' },
  { outcome: 'Not interested', key: '4', tone: 'hover:bg-danger/10 hover:text-danger' },
  { outcome: 'Meeting set', key: '5', tone: 'hover:bg-success/15 hover:text-success' }
]

type Queue = { due: CallQueueRow[]; fresh: CallQueueRow[]; today: string }

export function CallTrackerPage() {
  const toast = useToast()
  const [queue, setQueue] = useState<Queue | null>(null)
  const [selected, setSelected] = useState(0)
  const [note, setNote] = useState('')
  const noteRef = useRef<HTMLInputElement>(null)

  const [tasks, setTasks] = useState<SequenceTask[]>([])
  const [qrFor, setQrFor] = useState<number | null>(null)
  const [reviewOn, setReviewOn] = useState(false)
  useEffect(() => void api.settings.get().then((st) => setReviewOn(!!st.review?.enabled)), [])
  const refresh = useCallback(
    () =>
      Promise.all([api.crm.queue(), api.sequences.tasks()]).then(([q, t]) => {
        setQueue(q)
        setTasks(t)
      }),
    []
  )
  useEffect(() => {
    void refresh()
  }, [refresh])

  const rows = useMemo(() => (queue ? [...queue.due, ...queue.fresh] : []), [queue])
  const current = rows[Math.min(selected, rows.length - 1)]

  const log = useCallback(
    async (row: CallQueueRow, outcome: CallOutcome) => {
      await api.crm.logCall(row.id, { outcome, note })
      activityChanged()
      setNote('')
      toast(`${row.name}: ${outcome}`)
      await refresh()
    },
    [note, refresh, toast]
  )

  const setFollowUp = async (row: CallQueueRow, v: string | null) => {
    await api.crm.update(row.id, { followUpDate: v })
    toast(v ? `${row.name}: follow up ${formatDate(v)}` : 'Follow-up cleared')
    await refresh()
  }

  // Keyboard: ↑/↓ or j/k move, Enter or c = call, w = WhatsApp, 1–5 = outcome, n = note.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') {
        if (e.key === 'Escape') target.blur()
        return
      }
      if (!rows.length) return
      const row = rows[Math.min(selected, rows.length - 1)]
      if (e.key === 'ArrowDown' || e.key === 'j') setSelected((i) => Math.min(rows.length - 1, i + 1))
      else if (e.key === 'ArrowUp' || e.key === 'k') setSelected((i) => Math.max(0, i - 1))
      else if ((e.key === 'Enter' || e.key === 'c') && row.phoneE164) window.open(`tel:${row.phoneE164}`)
      else if (e.key === 'w' && row.phoneE164 && row.phoneType === 'mobile') window.open(waLink(row))
      else if (e.key === 'q' && row.phoneE164) setQrFor((v) => (v === row.id ? null : row.id))
      else if (e.key === 'n') {
        e.preventDefault()
        noteRef.current?.focus()
      } else {
        const q = QUICK.find((x) => x.key === e.key)
        if (q) void log(row, q.outcome)
        else return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rows, selected, log])

  useEffect(() => {
    document.querySelector(`[data-row="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  if (!queue) return null
  if (!rows.length && !tasks.length) {
    return (
      <>
        <PageHeader title="Call Tracker" description="Today's follow-ups and the best new leads to call." />
        <EmptyState icon={<PhoneCall className="h-5 w-5" />} title="Nothing to call right now">
          No follow-ups are due and there are no new leads with a phone number. Run a <Link to="/search" className="text-link hover:underline">new search</Link>.
        </EmptyState>
      </>
    )
  }

  const renderRow = (row: CallQueueRow, index: number) => {
    const active = current?.id === row.id && index === Math.min(selected, rows.length - 1)
    const overdue = isOverdue(row.followUpDate)
    return (
      <div
        key={`${row.id}-${index}`}
        data-row={index}
        onClick={() => setSelected(index)}
        className={cn(
          'grid cursor-pointer grid-cols-[auto_1fr_auto] items-center gap-4 border-b px-4 py-3 last:border-0',
          active ? 'bg-accent/60' : 'hover:bg-muted/40',
          overdue && 'border-l-4 border-l-danger'
        )}
      >
        <ScoreBadge score={row.score} />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/leads/${row.id}`} className="truncate font-medium hover:text-link hover:underline" onClick={(e) => e.stopPropagation()}>
              {row.name}
            </Link>
            {row.status === 'New' && <QualityBadge quality={row.quality} short />}
            <SizeBadge size={row.size} short />
            {row.status !== 'New' && <Badge tone={statusTone(row.status)}>{row.status}</Badge>}
            {row.followUpDate && (
              <Badge tone={overdue ? 'danger' : 'warning'}>
                <CalendarClock className="h-3 w-3" /> {overdue ? `Overdue · ${formatDate(row.followUpDate)}` : formatDate(row.followUpDate)}{row.followUpTime ? ` · ${row.followUpTime}` : ''}
              </Badge>
            )}
            {row.attempts > 0 && <span className="text-xs text-muted-foreground">{row.attempts} call{row.attempts > 1 ? 's' : ''}</span>}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">
            {[row.category, row.area, ...row.topProblems].filter(Boolean).join(' · ')}
          </div>
          {active && (
            <div className="mt-3 space-y-2" onClick={(e) => e.stopPropagation()}>
              {row.pitchCall && <p className="rounded-lg bg-card p-3 text-sm leading-relaxed shadow-sm">{row.pitchCall}</p>}
              <div className="flex flex-wrap items-center gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q.outcome}
                    type="button"
                    onClick={() => log(row, q.outcome)}
                    className={cn('cursor-pointer rounded-md border bg-card px-2.5 py-1 text-xs font-medium', q.tone)}
                  >
                    <kbd className="mr-1 text-muted-foreground">{q.key}</kbd>
                    {q.outcome}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Input ref={noteRef} className="h-8 max-w-sm" placeholder="Note, e.g. “call back Monday” (press n)" value={note} onChange={(e) => setNote(e.target.value)} />
                <VoiceNoteButton hotkey="v" onText={(t) => setNote((n) => (n.trim() ? `${n.trim()} ${t}` : t))} />
                <span className="text-xs text-muted-foreground">Follow up:</span>
                <FollowUpQuick onPick={(v) => setFollowUp(row, v)} />
              </div>
              <NoteDateHint note={note} />
            </div>
          )}
        </div>
        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
          {row.phoneE164 ? (
            <>
              <a href={`tel:${row.phoneE164}`} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium whitespace-nowrap text-primary-foreground hover:opacity-90">
                <Phone className="h-3.5 w-3.5" /> {row.phoneDisplay}
              </a>
              {row.phoneType === 'mobile' && (
                <a href={waLink(row)} target="_blank" rel="noreferrer" title="WhatsApp (w)" className="rounded-lg bg-success/15 p-2 text-success hover:bg-success/25">
                  <MessageCircle className="h-4 w-4" />
                </a>
              )}
              <ScanToCall
                e164={row.phoneE164}
                display={row.phoneDisplay ?? row.phoneE164}
                mobile={row.phoneType === 'mobile'}
                whatsappText={row.pitchWhatsapp}
                size="sm"
                label={false}
                open={qrFor === row.id}
                onOpenChange={(v) => setQrFor(v ? row.id : null)}
              />
            </>
          ) : (
            <Badge tone="danger">No phone</Badge>
          )}
        </div>
      </div>
    )
  }

  return (
    <>
      <PageHeader title="Call Tracker" description="Work down the list: call, pick what happened, move on." actions={<StreakChip />} />
      <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Keyboard className="h-4 w-4" />
        <span>
          <kbd>↑</kbd>/<kbd>↓</kbd> move · <kbd>Enter</kbd> call · <kbd>w</kbd> WhatsApp · <kbd>q</kbd> QR to call from your phone · <kbd>1</kbd>–<kbd>5</kbd> what happened · <kbd>n</kbd> note · <kbd>v</kbd> voice note
        </span>
      </div>
      <div className="space-y-6">
        <SequenceTasksCard tasks={tasks} onChange={() => void refresh()} />
        <Card className="overflow-hidden">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4" /> Today — follow-ups due ({queue.due.length})
              </span>
            }
            description="Overdue ones have a red edge."
          />
          {queue.due.length ? queue.due.map((r, i) => renderRow(r, i)) : <p className="px-5 py-6 text-sm text-muted-foreground">No follow-ups due today. 🎉</p>}
        </Card>
        <Card className="overflow-hidden">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" /> New leads to call ({queue.fresh.length})
              </span>
            }
            description="High-quality leads first, then the highest opportunity score."
          />
          {queue.fresh.length ? (
            queue.fresh.map((r, i) => renderRow(r, queue.due.length + i))
          ) : (
            <p className="px-5 py-6 text-sm text-muted-foreground">
              No new leads ready to call.{' '}
              {reviewOn ? (
                <>
                  New leads wait on{' '}
                  <Link to="/review" className="font-medium text-link hover:underline">
                    Review
                  </Link>{' '}
                  until you approve them (press A).
                </>
              ) : (
                <>
                  Run a{' '}
                  <Link to="/search" className="font-medium text-link hover:underline">
                    new search
                  </Link>{' '}
                  to find more.
                </>
              )}
            </p>
          )}
        </Card>
      </div>
    </>
  )
}

function waLink(row: CallQueueRow): string {
  const base = `https://wa.me/${row.phoneE164!.replace('+', '')}`
  return row.pitchWhatsapp ? `${base}?text=${encodeURIComponent(row.pitchWhatsapp)}` : base
}

/** Streak and the last 16 weeks of calls, next to the page title. */
function StreakChip() {
  const a = useActivity(16)
  if (!a) return null
  return (
    <div className="flex items-center gap-4 rounded-2xl border bg-card px-4 py-3 shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-2">
        <Flame className={a.currentStreak > 0 ? 'h-5 w-5 text-orange-500' : 'h-5 w-5 text-muted-foreground'} />
        <div>
          <div className="text-sm font-semibold tabular-nums">{a.currentStreak}-day streak</div>
          <div className="text-[11px] text-muted-foreground">{a.todayCount} call{a.todayCount === 1 ? '' : 's'} today · best {a.longestStreak} days</div>
        </div>
      </div>
      <ActivityGrid data={a} cell={9} gap={2} showLabels={false} />
    </div>
  )
}
