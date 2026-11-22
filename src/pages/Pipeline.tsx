// Pipeline board: every lead in a column by status. Drag a card to another column to change
// its status (or use the menu on the card).

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import { BadgeIndianRupee, CalendarClock, Eye, EyeOff, Kanban, Repeat, Search } from 'lucide-react'
import type { PipelineCard, PipelineColumn } from '@shared/pipeline'
import { useMoney } from '@/lib/money'
import { CRM_STATUSES } from '@shared/leads'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { ScoreBadge, formatDate, isOverdue } from '@/components/Crm'
import { emitMascot } from '@/lib/mascotBus'
import { Button, EmptyState, Input, PageHeader } from '@/components/ui'

const CLOSED = ['Not interested', 'Lost']
/** A thin colour line on top of each column (meaning only: amber = waiting, green = good, red = closed). */
const ACCENT: Record<string, string> = {
  New: 'bg-foreground/25',
  'No answer': 'bg-warning/60',
  'Call back': 'bg-warning',
  Interested: 'bg-success/70',
  'Meeting set': 'bg-success',
  Won: 'bg-success',
  'Not interested': 'bg-danger/60',
  Lost: 'bg-danger/60'
}

export function PipelinePage() {
  const { short } = useMoney()
  const toast = useToast()
  const [cols, setCols] = useState<PipelineColumn[] | null>(null)
  const [search, setSearch] = useState('')
  const [showClosed, setShowClosed] = useState(() => {
    try {
      return localStorage.getItem('pipeline.closed') === '1'
    } catch {
      return false
    }
  })
  const [dragId, setDragId] = useState<number | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const query = useRef('')

  const load = useCallback(() => api.pipeline.get({ search: query.current, limit: 80 }).then(setCols), [])
  useEffect(() => {
    query.current = search
    const t = setTimeout(() => void load(), 200)
    return () => clearTimeout(t)
  }, [search, load])
  useEffect(() => {
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [load])

  const visible = useMemo(() => (cols ?? []).filter((c) => showClosed || !CLOSED.includes(c.status)), [cols, showClosed])
  const total = (cols ?? []).reduce((s, c) => s + c.count, 0)

  async function move(card: PipelineCard, from: string, to: string) {
    if (from === to || !cols) return
    // Move it on screen at once; the database follows.
    setCols(
      cols.map((c) =>
        c.status === from
          ? { ...c, count: c.count - 1, value: c.value - card.value, cards: c.cards.filter((x) => x.id !== card.id) }
          : c.status === to
            ? { ...c, count: c.count + 1, value: c.value + card.value, cards: [card, ...c.cards].sort((a, b) => b.score - a.score) }
            : c
      )
    )
    try {
      await api.crm.update(card.id, { status: to })
      toast(`${card.name}: ${to}${to === 'Won' && card.valueKind !== 'deal' ? ' — open the lead to record the deal' : ''}`)
      window.dispatchEvent(new Event('nextlead:revenue'))
      if (to === 'Won') emitMascot({ type: 'celebrate' })
    } catch {
      toast('Could not change the status', 'error')
    }
    void load()
  }

  function onDrop(e: DragEvent, to: string) {
    e.preventDefault()
    setOver(null)
    const id = Number(e.dataTransfer.getData('text/plain'))
    const from = cols?.find((c) => c.cards.some((x) => x.id === id))
    const card = from?.cards.find((x) => x.id === id)
    if (from && card) void move(card, from.status, to)
    setDragId(null)
  }

  const toggleClosed = () => {
    const v = !showClosed
    setShowClosed(v)
    try {
      localStorage.setItem('pipeline.closed', v ? '1' : '0')
    } catch {
      /* fine */
    }
  }

  return (
    <div>
      <PageHeader
        title="Pipeline"
        description="Drag a lead to another column to change its status."
        actions={
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="w-64 pl-9" placeholder="Find a lead, area or type" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Button variant="outline" onClick={toggleClosed}>
              {showClosed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} {showClosed ? 'Hide' : 'Show'} closed
            </Button>
          </>
        }
      />
      {cols && total === 0 && !search ? (
        <EmptyState icon={<Kanban className="h-5 w-5" />} title="No leads yet">
          Run a <Link to="/search" className="text-link hover:underline">new search</Link> and your leads appear here, one column per status.
        </EmptyState>
      ) : (
        <div className="-mx-8 flex h-[calc(100vh-12rem)] min-h-80 gap-3 overflow-x-auto px-8 pb-2">
          {visible.map((col) => (
            <div
              key={col.status}
              data-status={col.status}
              onDragOver={(e) => {
                if (dragId == null) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                if (over !== col.status) setOver(col.status)
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
              onDrop={(e) => onDrop(e, col.status)}
              className={cn(
                'flex w-[260px] min-w-[240px] max-w-[340px] flex-1 shrink-0 flex-col overflow-hidden rounded-2xl border bg-muted/40 transition-colors',
                over === col.status && 'border-foreground/40 bg-accent/60'
              )}
            >
              <div className={cn('h-1 shrink-0', ACCENT[col.status])} />
              <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold">{col.status}</span>
                  <span className="rounded-full bg-card px-2 py-px text-[11px] font-semibold text-muted-foreground tabular-nums shadow-sm">{col.count}</span>
                </div>
                {col.value > 0 && (
                  <span className="text-xs font-semibold text-muted-foreground tabular-nums" title={col.status === 'Won' ? 'Deals won (12 months of retainers)' : 'Value of proposals sent'}>
                    {short(col.value)}
                  </span>
                )}
              </div>
              <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pb-3">
                {col.cards.map((card) => (
                  <Card
                    key={card.id}
                    card={card}
                    status={col.status}
                    dragging={dragId === card.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', String(card.id))
                      e.dataTransfer.effectAllowed = 'move'
                      setDragId(card.id)
                    }}
                    onDragEnd={() => (setDragId(null), setOver(null))}
                    onMove={(to) => void move(card, col.status, to)}
                  />
                ))}
                {col.count > col.cards.length && (
                  <Link to={`/leads?status=${encodeURIComponent(col.status)}`} className="px-1 py-1 text-center text-xs text-link hover:underline">
                    + {col.count - col.cards.length} more in Leads
                  </Link>
                )}
                {col.count === 0 && <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed py-6 text-xs text-muted-foreground">Drop here</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Card({
  card,
  status,
  dragging,
  onDragStart,
  onDragEnd,
  onMove
}: {
  card: PipelineCard
  status: string
  dragging: boolean
  onDragStart: (e: DragEvent) => void
  onDragEnd: () => void
  onMove: (to: string) => void
}) {
  const { short } = useMoney()
  const overdue = isOverdue(card.followUpDate) && !['Won', ...CLOSED].includes(status)
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        'group cursor-grab rounded-xl border bg-card p-3 shadow-[var(--shadow-card)] transition active:cursor-grabbing hover:border-foreground/25',
        dragging && 'opacity-40'
      )}
    >
      <div className="flex items-start gap-2.5">
        <ScoreBadge score={card.score} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <Link to={`/leads/${card.id}`} draggable={false} className="line-clamp-2 text-[13px] leading-snug font-semibold hover:underline">
            {card.name}
          </Link>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{[card.category, card.area].filter(Boolean).join(' · ') || '—'}</div>
        </div>
      </div>
      {(card.followUpDate || card.value > 0 || card.sequence) && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
          {card.followUpDate && !['Won', ...CLOSED].includes(status) && (
            <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5', overdue ? 'bg-danger/12 text-danger' : 'bg-warning/12 text-warning')}>
              <CalendarClock className="h-3 w-3" /> {formatDate(card.followUpDate)}
            </span>
          )}
          {card.value > 0 && (
            <span
              className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5', card.valueKind === 'deal' ? 'bg-success/12 text-success' : 'bg-muted text-muted-foreground')}
              title={card.valueKind === 'deal' ? 'Deal value' : 'Latest proposal'}
            >
              <BadgeIndianRupee className="h-3 w-3" /> {short(card.value)}
            </span>
          )}
          {card.sequence && (
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground" title={`On follow-up sequence: ${card.sequence}`}>
              <Repeat className="h-3 w-3" /> Sequence
            </span>
          )}
        </div>
      )}
      {status === 'Won' && card.valueKind !== 'deal' && (
        <Link to={`/leads/${card.id}`} draggable={false} className="mt-2 block text-[11px] font-medium text-link hover:underline">
          Add the deal value →
        </Link>
      )}
      <select
        aria-label="Move to"
        className="mt-2 hidden h-7 w-full rounded-md border bg-card px-1.5 text-xs text-muted-foreground group-focus-within:block group-hover:block"
        value={status}
        onChange={(e) => onMove(e.target.value)}
      >
        {CRM_STATUSES.map((s) => (
          <option key={s} value={s}>
            {s === status ? `Move to…` : s}
          </option>
        ))}
      </select>
    </div>
  )
}
