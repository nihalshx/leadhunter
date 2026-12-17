// Quick search (Ctrl/⌘ + K): jump to any screen or lead by typing a few letters.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CornerDownLeft, Search } from 'lucide-react'
import type { LeadRow } from '@shared/leads'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { QualityBadge, ScoreBadge } from './Crm'

export interface PaletteScreen {
  to: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  keywords?: string
}

type Item = { kind: 'screen'; screen: PaletteScreen } | { kind: 'lead'; lead: LeadRow }

const OPEN_EVENT = 'nextlead:palette'
/** Open the quick search from anywhere (e.g. the search box in the top bar). */
export function openPalette(): void {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function CommandPalette({ screens }: { screens: PaletteScreen[] }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [active, setActive] = useState(0)
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    const onOpen = () => setOpen(true)
    window.addEventListener('keydown', onKey)
    window.addEventListener(OPEN_EVENT, onOpen)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener(OPEN_EVENT, onOpen)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setQ('')
    setActive(0)
    void api.leads.list().then(setLeads).catch(() => setLeads([]))
    window.setTimeout(() => input.current?.focus(), 0)
  }, [open])

  const items = useMemo<Item[]>(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = (hay: string) => words.every((w) => hay.toLowerCase().includes(w))
    const s = screens.filter((x) => !words.length || hit(`${x.label} ${x.keywords ?? ''}`)).map((screen) => ({ kind: 'screen' as const, screen }))
    if (!words.length) return s
    const digits = q.replace(/\D/g, '')
    const l = leads
      .filter((x) => hit(`${x.name} ${x.category ?? ''} ${x.area ?? ''} ${x.city ?? ''}`) || (digits.length >= 4 && (x.phoneE164 ?? '').includes(digits)))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 8)
      .map((lead) => ({ kind: 'lead' as const, lead }))
    return [...s.slice(0, 4), ...l]
  }, [q, leads, screens])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!open) return null
  const choose = (it: Item | undefined) => {
    if (!it) return
    setOpen(false)
    navigate(it.kind === 'screen' ? it.screen.to : `/leads/${it.lead.id}`)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false)
    else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(items.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') choose(items[active])
  }
  const firstLead = items.findIndex((x) => x.kind === 'lead')

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/25 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={() => setOpen(false)}>
      <div
        role="dialog"
        aria-label="Quick search"
        className="pop-in w-full max-w-xl overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-pop)]"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type a lead's name, area, phone, or a screen…"
            className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70 focus-visible:outline-none"
          />
          <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Esc</kbd>
        </div>
        <div ref={list} className="max-h-[52vh] overflow-y-auto p-1.5">
          {!items.length && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Nothing matches “{q}”.</p>}
          {items.map((it, i) => (
            <div key={it.kind === 'screen' ? it.screen.to : it.lead.id}>
              {i === 0 && it.kind === 'screen' && <div className="px-3 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">Go to</div>}
              {i === firstLead && <div className="px-3 pt-2.5 pb-1 text-xs font-medium text-muted-foreground">Leads</div>}
              <button
                type="button"
                data-i={i}
                onMouseMove={() => setActive(i)}
                onClick={() => choose(it)}
                className={cn('flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-sm', i === active ? 'bg-muted' : '')}
              >
                {it.kind === 'screen' ? (
                  <>
                    <it.screen.icon className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1 font-medium">{it.screen.label}</span>
                  </>
                ) : (
                  <>
                    <ScoreBadge score={it.lead.score} className="h-6 min-w-11 text-xs" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{it.lead.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[it.lead.category, it.lead.area, it.lead.status].filter(Boolean).join(', ')}</span>
                    </span>
                    <QualityBadge quality={it.lead.quality} short />
                  </>
                )}
                {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-muted-foreground" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
