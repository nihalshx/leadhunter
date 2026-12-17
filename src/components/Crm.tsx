// Shared CRM bits: score badge, status select, follow-up quick dates.

import { cn } from '@/lib/utils'
import { CRM_STATUSES } from '@shared/leads'
import { describeFollowUp, followUpFromNote } from '@shared/followup'
import { Building2, CalendarClock } from 'lucide-react'

/**
 * The NextLead signal: three arcs, like the outer signal arc of the logo. 1 arc lit under 40,
 * 2 arcs for 40–69, all 3 from 70. Sized in em so it follows the text size.
 */
export function SignalArcs({ level, className }: { level: 0 | 1 | 2 | 3; className?: string }) {
  // Arcs open to the right from a dot on the left, like a signal going out.
  const a = (52 * Math.PI) / 180
  const arc = (r: number) => `M ${(2 + r * Math.cos(a)).toFixed(2)} ${(8 - r * Math.sin(a)).toFixed(2)} A ${r} ${r} 0 0 1 ${(2 + r * Math.cos(a)).toFixed(2)} ${(8 + r * Math.sin(a)).toFixed(2)}`
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('h-[0.95em] w-[0.95em] shrink-0', className)} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round">
      <circle cx="2.4" cy="8" r="1.5" fill="currentColor" stroke="none" />
      {[5, 9, 13].map((r, i) => (
        <path key={r} d={arc(r)} className="signal-arc" opacity={i < level ? 1 : 0.22} />
      ))}
    </svg>
  )
}

export function scoreLevel(score: number): 1 | 2 | 3 {
  return score >= 70 ? 3 : score >= 40 ? 2 : 1
}

export function ScoreBadge({ score, className }: { score: number | null | undefined; className?: string }) {
  if (score == null) return <span className="text-xs text-muted-foreground">—</span>
  // Brand rule: grey under 40, amber 40–69, bold black/white from 70.
  const tone =
    score >= 70
      ? 'bg-primary text-primary-foreground font-bold'
      : score >= 40
        ? 'bg-warning/10 text-warning ring-1 ring-inset ring-warning/25'
        : 'bg-muted text-muted-foreground ring-1 ring-inset ring-border'
  return (
    <span
      title={`Opportunity score ${score} of 100: higher = more problems you can help with`}
      className={cn('inline-flex h-7 min-w-12 items-center justify-center gap-1 rounded-md px-1.5 text-[13px] font-semibold tabular-nums', tone, className)}
    >
      <SignalArcs level={scoreLevel(score)} />
      {score}
    </span>
  )
}

/** Lead quality chip: High / Good / Low, with the reasons on hover. */
export function QualityBadge({ quality, reasons, className, short }: { quality: 'high' | 'good' | 'low' | null | undefined; reasons?: string[]; className?: string; short?: boolean }) {
  if (!quality) return null
  const label = quality === 'high' ? 'High' : quality === 'good' ? 'Good' : 'Low'
  const dots = quality === 'high' ? 3 : quality === 'good' ? 2 : 1
  return (
    <span
      title={`Lead quality: ${label}${reasons?.length ? '\n• ' + reasons.join('\n• ') : ''}`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        quality === 'high' ? 'text-foreground' : quality === 'good' ? 'text-foreground/70' : 'text-muted-foreground/80',
        className
      )}
    >
      <span className="flex gap-[2px]" aria-hidden>
        {[0, 1, 2].map((i) => (
          <span key={i} className={cn('h-2.5 w-[3px] rounded-full', i < dots ? 'bg-current' : 'bg-current opacity-20')} />
        ))}
      </span>
      {short ? label : `${label}${quality === 'low' ? '' : ' quality'}`}
    </span>
  )
}

/** Company size: "Big company" / "Mid-size" (small ones show nothing). Hover for the reasons. */
export function SizeBadge({ size, reasons, className, short }: { size: 'large' | 'medium' | 'small' | null | undefined; reasons?: string[]; className?: string; short?: boolean }) {
  if (size !== 'large' && size !== 'medium') return null
  const label = size === 'large' ? (short ? 'Big' : 'Big company') : short ? 'Mid' : 'Mid-size'
  return (
    <span
      title={`${size === 'large' ? 'Big company' : 'Mid-size company'}: bigger projects${reasons?.length ? '\n• ' + reasons.join('\n• ') : ''}`}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset',
        size === 'large' ? 'bg-foreground text-background ring-foreground' : 'text-foreground/75 ring-foreground/20',
        className
      )}
    >
      <Building2 className="size-3" aria-hidden />
      {label}
    </span>
  )
}

export function StatusSelect({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-8 cursor-pointer rounded-lg border border-border bg-card px-2 text-[13px] font-medium outline-none hover:border-input focus:border-foreground/50 focus:ring-[3px] focus:ring-[var(--ring)]',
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
