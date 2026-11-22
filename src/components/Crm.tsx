// Shared CRM bits: score badge, status select, follow-up quick dates.

import { cn } from '@/lib/utils'
import { CRM_STATUSES } from '@shared/leads'
import { describeFollowUp, followUpFromNote } from '@shared/followup'
import { CalendarClock } from 'lucide-react'

export function ScoreBadge({ score, className }: { score: number | null | undefined; className?: string }) {
  if (score == null) return <span className="text-xs text-muted-foreground">—</span>
  // Brand rule: grey under 40, amber 40–69, bold black/white from 70.
  const tone =
    score >= 70
      ? 'bg-primary text-primary-foreground font-bold'
      : score >= 40
        ? 'bg-warning/15 text-warning'
        : 'bg-muted text-muted-foreground'
  return (
    <span
      title="Opportunity score: higher = more problems you can help with"
      className={cn('inline-flex h-7 min-w-9 items-center justify-center rounded-md px-1.5 text-sm font-semibold tabular-nums', tone, className)}
    >
      {score}
    </span>
  )
}

export function StatusSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-8 cursor-pointer rounded-md border border-input bg-card px-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20',
        className
      )}
    >
      {CRM_STATUSES.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  )
}

/** YYYY-MM-DD in the owner's local time. */
export function localDate(offsetDays = 0): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function formatDate(ymd: string | null): string {
  if (!ymd) return '—'
  const [y, m, d] = ymd.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  const today = localDate()
  if (ymd === today) return 'Today'
  if (ymd === localDate(1)) return 'Tomorrow'
  if (ymd === localDate(-1)) return 'Yesterday'
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function isOverdue(ymd: string | null): boolean {
  return !!ymd && ymd < localDate()
}

export function FollowUpQuick({ onPick }: { onPick: (ymd: string | null) => void }) {
  const opts: [string, string | null][] = [
    ['Tomorrow', localDate(1)],
    ['+3 days', localDate(3)],
    ['+1 week', localDate(7)],
    ['Clear', null]
  ]
  return (
    <div className="flex flex-wrap gap-1">
      {opts.map(([label, v]) => (
        <button
          key={label}
          type="button"
          onClick={() => onPick(v)}
          className="cursor-pointer rounded-md border px-2 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Brand colours carry meaning: green = good, amber = needs a follow-up, red = closed / lost. */
export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'default' {
  if (status === 'Interested' || status === 'Meeting set' || status === 'Proposal sent' || status === 'Won') return 'success'
  if (status === 'Call back' || status === 'No answer' || status === 'Not now') return 'warning'
  if (status === 'Unreachable') return 'default'
  if (status === 'Not interested' || status === 'Lost') return 'danger'
  return 'default'
}

/** "Follow-up: Thu 27 Nov (from “next Thursday”)" under a call-note box. */
export function NoteDateHint({ note, className }: { note: string; className?: string }) {
  const found = followUpFromNote(note)
  if (!found) return null
  return (
    <p className={cn('flex items-center gap-1.5 text-xs text-warning', className)}>
      <CalendarClock className="h-3.5 w-3.5 shrink-0" />
      Call back: <b>{describeFollowUp(found.date, found.time)}</b> (from “{found.text}”) — change it in the box below if wrong
    </p>
  )
}

/** D1 quick picks: Today evening · Tomorrow 11 am · 3 days · 1 week · Pick date and time. */
export function CallbackPicker({ value, onChange }: { value: { date: string; time: string | null } | null; onChange: (v: { date: string; time: string | null } | null) => void }) {
  const opts: [string, string, string | null][] = [
    ['Today evening', localDate(0), '18:00'],
    ['Tomorrow 11 am', localDate(1), '11:00'],
    ['3 days', localDate(3), null],
    ['1 week', localDate(7), null]
  ]
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {opts.map(([label, date, time]) => (
          <button
            key={label}
            type="button"
            onClick={() => onChange({ date, time })}
            className={cn('rounded-md border px-2 py-0.5 text-xs hover:bg-muted', value?.date === date && value?.time === time && 'border-primary bg-accent')}
          >
            {label}
          </button>
        ))}
        <input
          type="datetime-local"
          className="h-6 rounded-md border bg-background px-1 text-xs"
          title="Pick date and time"
          onChange={(e) => (e.target.value ? onChange({ date: e.target.value.slice(0, 10), time: e.target.value.slice(11, 16) }) : onChange(null))}
        />
      </div>
      {value && (
        <p className="flex items-center gap-1.5 text-xs text-warning">
          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
          Call back: <b>{describeFollowUp(value.date, value.time)}</b>
          <button type="button" className="text-link hover:underline" onClick={() => onChange(null)}>
            Change
          </button>
        </p>
      )}
    </div>
  )
}
