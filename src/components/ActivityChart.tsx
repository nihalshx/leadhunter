// A GitHub-style contribution chart: one square per day, darker green = more calls and meetings.
// Plus the streak counters (current, longest, best day).

import { useEffect, useMemo, useRef, useState } from 'react'
import { Flame, Trophy, CalendarCheck } from 'lucide-react'
import type { ActivityData, ActivityDay } from '@shared/activity'
import { cn } from '@/lib/utils'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const total = (d: ActivityDay) => d.calls + d.meetings

function niceDate(ymd: string) {
  return new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

/** Four steps of green, scaled to your own busiest day (so a quiet month still shows its shape). */
function levelFor(n: number, max: number) {
  if (n <= 0) return 0
  if (max <= 4) return Math.min(4, n)
  const q = max / 4
  return n <= q ? 1 : n <= q * 2 ? 2 : n <= q * 3 ? 3 : 4
}

export function StreakStats({ data, className }: { data: ActivityData; className?: string }) {
  const items = [
    { icon: Flame, label: 'Current streak', value: `${data.currentStreak} day${data.currentStreak === 1 ? '' : 's'}`, hot: data.currentStreak > 0 },
    { icon: Trophy, label: 'Longest streak', value: `${data.longestStreak} day${data.longestStreak === 1 ? '' : 's'}` },
    { icon: CalendarCheck, label: 'Best day', value: data.bestDay ? `${data.bestDay.count} on ${new Date(`${data.bestDay.date}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : '—' }
  ]
  return (
    <div className={cn('grid grid-cols-3 gap-3', className)}>
      {items.map(({ icon: Icon, label, value, hot }) => (
        <div key={label} className="rounded-xl border bg-background/60 px-4 py-3">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Icon className={cn('h-3.5 w-3.5', hot && 'text-orange-500')} /> {label}
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums tracking-tight">{value}</div>
        </div>
      ))}
    </div>
  )
}

/** `cell` is the largest square size; with `fit` the squares shrink or grow to fill the width. */
export function ActivityGrid({ data, cell: maxCell = 13, gap = 3, showLabels = true, fit = false }: { data: ActivityData; cell?: number; gap?: number; showLabels?: boolean; fit?: boolean }) {
  const [tip, setTip] = useState<{ day: ActivityDay; x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [avail, setAvail] = useState(0)
  useEffect(() => {
    if (!fit || !box.current) return
    const ro = new ResizeObserver(([e]) => setAvail(e.contentRect.width))
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [fit])
  const { weeks, max, months } = useMemo(() => {
    const weeks: ActivityDay[][] = []
    data.days.forEach((d, i) => {
      if (i % 7 === 0) weeks.push([])
      weeks[weeks.length - 1].push(d)
    })
    const max = Math.max(1, ...data.days.map(total))
    // A month label over the first week that starts in that month.
    const months: { col: number; label: string }[] = []
    let last = -1
    weeks.forEach((w, col) => {
      const m = new Date(`${w[0].date}T12:00:00`).getMonth()
      if (m !== last) {
        if ((col > 0 || w[0].date.endsWith('-01') || weeks.length < 6) && col < weeks.length - 2) months.push({ col, label: MONTHS[m] })
        last = m
      }
    })
    return { weeks, max, months }
  }, [data])
  const left = showLabels ? 30 : 0
  const cell = fit && avail ? Math.max(8, Math.min(maxCell, Math.floor((avail - left) / weeks.length) - gap)) : maxCell
  const step = cell + gap
  const top = showLabels ? 18 : 0
  const width = left + weeks.length * step
  const height = top + 7 * step

  return (
    <div ref={box} className={cn('relative max-w-full', fit ? 'w-full min-w-0' : 'overflow-x-auto pb-1')}>
      <svg width={width} height={height} role="img" aria-label={`${data.totals.calls} calls and ${data.totals.meetings} meetings since ${niceDate(data.from)}`} className="block">
        {showLabels &&
          months.map((m) => (
            <text key={`${m.col}-${m.label}`} x={left + m.col * step} y={11} className="fill-muted-foreground" style={{ fontSize: 11 }}>
              {m.label}
            </text>
          ))}
        {showLabels &&
          [
            [0, 'Mon'],
            [2, 'Wed'],
            [4, 'Fri']
          ].map(([row, label]) => (
            <text key={label} x={0} y={top + (row as number) * step + cell - 2} className="fill-muted-foreground" style={{ fontSize: 10 }}>
              {label}
            </text>
          ))}
        {weeks.map((w, col) =>
          w.map((d, row) => {
            const lvl = levelFor(total(d), max)
            const isToday = d.date === data.today
            return (
              <rect
                key={d.date}
                x={left + col * step}
                y={top + row * step}
                width={cell}
                height={cell}
                rx={3}
                style={{ fill: `var(--heat-${lvl})` }}
                stroke={isToday ? 'var(--foreground)' : 'var(--heat-border)'}
                strokeWidth={isToday ? 1.5 : 1}
                onMouseEnter={(e) => setTip({ day: d, x: (e.currentTarget as SVGRectElement).getBoundingClientRect().left, y: (e.currentTarget as SVGRectElement).getBoundingClientRect().top })}
                onMouseLeave={() => setTip(null)}
              />
            )
          })
        )}
      </svg>
      {tip && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-background shadow-lg"
          style={{ left: tip.x + cell / 2, top: tip.y - 6 }}
        >
          {total(tip.day) === 0
            ? 'No calls'
            : [tip.day.calls && `${tip.day.calls} call${tip.day.calls === 1 ? '' : 's'}`, tip.day.meetings && `${tip.day.meetings} meeting${tip.day.meetings === 1 ? '' : 's'}`].filter(Boolean).join(', ')}{' '}
          <span className="opacity-70">on {niceDate(tip.day.date)}</span>
        </div>
      )}
    </div>
  )
}

export function HeatLegend() {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      Less
      {[0, 1, 2, 3, 4].map((l) => (
        <span key={l} className="inline-block h-3 w-3 rounded-[3px] border" style={{ background: `var(--heat-${l})`, borderColor: 'var(--heat-border)' }} />
      ))}
      More
    </div>
  )
}
