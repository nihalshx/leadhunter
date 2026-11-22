// Calendar (D2): its own page, separate from the Pipeline board. Day / Week / Month / Agenda.
// Drag a callback or to-do to another day or time to reschedule it (with Undo). Click opens the lead
// or note; double-click an empty slot adds a to-do there. Your own calendar stays read-only.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { CAL_KIND_LABELS, type CalItem, type CalKind } from '@shared/agenda'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { cn } from '@/lib/utils'
import { Button, Card, PageHeader } from '@/components/ui'

type View = 'day' | 'week' | 'month' | 'agenda'
const HOURS = Array.from({ length: 15 }, (_, i) => i + 7) // 7 am – 9 pm
const COLORS: Record<CalKind, string> = {
  callback: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-100',
  meeting: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-100',
  reengage: 'bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-500/20 dark:text-violet-100',
  sequence: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-500/20 dark:text-sky-100',
  renewal: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/20 dark:text-rose-100',
  ical: 'bg-zinc-100 text-zinc-900 border-zinc-300 dark:bg-zinc-500/20 dark:text-zinc-100',
  todo: 'bg-lime-100 text-lime-900 border-lime-300 dark:bg-lime-500/20 dark:text-lime-100'
}
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const startOfWeek = (d: Date) => addDays(d, -((d.getDay() + 6) % 7)) // Monday

export function CalendarPage() {
  const toast = useToast()
  const nav = useNavigate()
  const [view, setView] = useState<View>(() => (window.innerWidth < 700 ? 'agenda' : 'week'))
  const [anchor, setAnchor] = useState(() => new Date())
  const [items, setItems] = useState<CalItem[]>([])
  const [hidden, setHidden] = useState<Set<CalKind>>(new Set())
  const days = useMemo(() => {
    if (view === 'day') return [anchor]
    if (view === 'week') return Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i))
    if (view === 'agenda') return Array.from({ length: 14 }, (_, i) => addDays(anchor, i))
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
    const start = startOfWeek(first)
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  }, [view, anchor])
  const load = useCallback(() => void api.agenda.items(ymd(days[0]), ymd(days[days.length - 1])).then(setItems), [days])
  useEffect(load, [load])

  const shown = items.filter((i) => !hidden.has(i.kind))
  const on = (d: Date) => shown.filter((i) => i.date === ymd(d))
  const step = (n: number) => setAnchor((a) => (view === 'month' ? new Date(a.getFullYear(), a.getMonth() + n, 1) : addDays(a, n * (view === 'day' ? 1 : view === 'week' ? 7 : 14))))

  const move = async (id: string, date: string, time: string | null) => {
    try {
      const r = await api.agenda.move(id, date, time)
      load()
      toast('Moved', undefined)
      setUndo(r.undo)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const [undo, setUndo] = useState<{ id: string; date: string; time: string | null } | null>(null)
  const open = (i: CalItem) => {
    if (i.url) window.open(i.url, '_blank')
    else if (i.noteId) nav(`/notes?id=${i.noteId}`)
    else if (i.businessId) nav(`/leads/${i.businessId}`)
  }
  const addHere = async (date: string, time: string | null) => {
    const text = window.prompt(`New to-do on ${date}${time ? ` at ${time}` : ''}:`)
    if (!text?.trim()) return
    await api.notes.addTodo(text.trim(), time ? `${date}T${time}` : date)
    load()
  }

  const chip = (i: CalItem) => (
    <div
      key={i.id}
      draggable={i.movable}
      onDragStart={(e) => e.dataTransfer.setData('text/plain', i.id)}
      onClick={(e) => (e.stopPropagation(), open(i))}
      title={`${CAL_KIND_LABELS[i.kind]}${i.movable ? ' — drag to reschedule' : ''}`}
      className={cn('mb-1 cursor-pointer truncate rounded border px-1.5 py-0.5 text-[11px] leading-tight', COLORS[i.kind], i.done && 'line-through opacity-60')}
    >
      {i.kind === 'todo' && (
        <input
          type="checkbox"
          className="mr-1 align-middle"
          checked={!!i.done}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => void api.agenda.todoDone(i.todoId!, e.target.checked).then(load)}
        />
      )}
      {i.time && <b className="mr-1">{i.time}</b>}
      {i.title}
    </div>
  )
  const drop = (date: string, time: string | null) => ({
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: (e: React.DragEvent) => {
      const id = e.dataTransfer.getData('text/plain')
      if (id) void move(id, date, time)
    },
    onDoubleClick: () => void addHere(date, time)
  })

  const title =
    view === 'month'
      ? anchor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : `${days[0].toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${days[days.length - 1].toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`

  return (
    <>
      <PageHeader title="Calendar" description="Callbacks, meetings, sequence steps, renewals, to-dos and your own calendar. Drag to reschedule; double-click to add a to-do." />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => step(-1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button size="sm" variant="outline" onClick={() => setAnchor(new Date())}>
          Today
        </Button>
        <Button size="sm" variant="outline" onClick={() => step(1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
        <b className="ml-2 text-sm">{title}</b>
        <div className="ml-auto flex rounded-lg border p-0.5 text-xs">
          {(['day', 'week', 'month', 'agenda'] as View[]).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} className={cn('rounded-md px-2.5 py-1 capitalize', view === v ? 'bg-accent font-medium' : 'text-muted-foreground')}>
              {v}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {(Object.keys(CAL_KIND_LABELS) as CalKind[]).map((k) => (
          <label key={k} className={cn('flex cursor-pointer items-center gap-1 rounded border px-2 py-0.5', COLORS[k], hidden.has(k) && 'opacity-40')}>
            <input type="checkbox" checked={!hidden.has(k)} onChange={() => setHidden((h) => (h.has(k) ? new Set([...h].filter((x) => x !== k)) : new Set([...h, k])))} />
            {CAL_KIND_LABELS[k]}
          </label>
        ))}
        {undo && (
          <Button size="sm" variant="outline" onClick={() => void api.agenda.move(undo.id, undo.date, undo.time).then(() => (setUndo(null), load(), toast('Undone')))}>
            Undo move
          </Button>
        )}
      </div>

      {view === 'agenda' && (
        <Card className="divide-y">
          {days.map((d) => (
            <div key={ymd(d)} className="flex gap-3 p-3" {...drop(ymd(d), null)}>
              <div className="w-24 shrink-0 text-xs text-muted-foreground">{d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</div>
              <div className="min-w-0 flex-1">{on(d).length ? on(d).map(chip) : <span className="text-xs text-muted-foreground">—</span>}</div>
            </div>
          ))}
        </Card>
      )}

      {view === 'month' && (
        <Card className="grid grid-cols-7 overflow-hidden">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <div key={w} className="border-b p-1 text-center text-xs font-medium text-muted-foreground">
              {w}
            </div>
          ))}
          {days.map((d) => (
            <div key={ymd(d)} className={cn('min-h-24 border-b border-r p-1', d.getMonth() !== anchor.getMonth() && 'bg-muted/40', ymd(d) === ymd(new Date()) && 'bg-accent/60')} {...drop(ymd(d), null)}>
              <div className="mb-1 text-[11px] text-muted-foreground">{d.getDate()}</div>
              {on(d).slice(0, 4).map(chip)}
              {on(d).length > 4 && <div className="text-[10px] text-muted-foreground">+{on(d).length - 4} more</div>}
            </div>
          ))}
        </Card>
      )}

      {(view === 'week' || view === 'day') && (
        <Card className="overflow-x-auto">
          <div className="grid min-w-[640px]" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0, 1fr))` }}>
            <div />
            {days.map((d) => (
              <div key={ymd(d)} className={cn('border-b p-1 text-center text-xs font-medium', ymd(d) === ymd(new Date()) && 'text-primary')}>
                {d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })}
              </div>
            ))}
            <div className="border-b p-1 text-[10px] text-muted-foreground">All day</div>
            {days.map((d) => (
              <div key={`all-${ymd(d)}`} className="min-h-8 border-b border-l p-1" {...drop(ymd(d), null)}>
                {on(d).filter((i) => !i.time).map(chip)}
              </div>
            ))}
            {HOURS.map((h) => (
              <div key={h} className="contents">
                <div className="border-b p-1 text-right text-[10px] text-muted-foreground">{new Date(2026, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</div>
                {days.map((d) => {
                  const slot = `${String(h).padStart(2, '0')}:00`
                  return (
                    <div key={`${ymd(d)}-${h}`} className="min-h-10 border-b border-l p-0.5 hover:bg-muted/40" {...drop(ymd(d), slot)}>
                      {on(d).filter((i) => i.time && Number(i.time.slice(0, 2)) === h).map(chip)}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  )
}
