// Agent screen (D5) and the floating mascot on every page.
import { useEffect, useRef, useState } from 'react'
import { Bot } from 'lucide-react'
import type { AvatarState } from 'open-bot-avatar'
import { AgentChat } from '@/components/AgentChat'
import { Mascot } from '@/components/Mascot'
import { Card, PageHeader } from '@/components/ui'
import { api } from '@/lib/api'
import { onMascot } from '@/lib/mascotBus'
import { useMascot } from '@/lib/useMascot'
import { MASCOT_PX } from '@shared/mascot'

/** The agent's state as the mascot shows it (thinking, working, waiting for you, blocked, done). */
function useAgentState(): { state: AvatarState; waiting: number } {
  const [s, setS] = useState<{ state: AvatarState; waiting: number }>({ state: 'idle', waiting: 0 })
  useEffect(
    () =>
      onMascot((e) => {
        if (e.type !== 'agent') return
        setS({ state: e.state, waiting: e.waiting ?? 0 })
        if (e.state === 'done') window.setTimeout(() => setS((x) => (x.state === 'done' ? { ...x, state: 'idle' } : x)), 4000)
      }),
    []
  )
  return s
}

export function AgentPage() {
  const m = useMascot()
  const { state } = useAgentState()
  const show = m?.show.agent
  return (
    <>
      <PageHeader
        title={show ? `Ask ${m!.name}` : 'Agent'}
        description="Talk or type: it plans, shows what it will do, and changes things only after you approve. Every change can be undone."
      />
      <Card className="p-4">
        {show && (
          <div className="mb-3 flex items-center gap-3">
            <Mascot config={m!} size={84} state={state} reactive dragToTurn />
            <div className="text-sm text-muted-foreground">
              <b className="text-foreground">{m!.name}</b> — poke me, or drag me to turn me around.
            </div>
          </div>
        )}
        <AgentChat name={show ? m!.name : undefined} />
      </Card>
    </>
  )
}

const POS_KEY = 'nextlead-mascot-pos'

/** Floating button on every page: the mascot (or a plain button). Drag it anywhere; click to chat. */
export function AgentButton() {
  const m = useMascot()
  const [open, setOpen] = useState(false)
  const { state, waiting } = useAgentState()
  const [bubble, setBubble] = useState<string | null>(null)
  const [pos, setPos] = useState<{ right: number; bottom: number }>(() => {
    try {
      return JSON.parse(localStorage.getItem(POS_KEY) ?? '') as { right: number; bottom: number }
    } catch {
      return { right: 20, bottom: 20 }
    }
  })
  const drag = useRef<{ x: number; y: number; r: number; b: number; moved: boolean } | null>(null)

  // A short hello when NextLead opens.
  useEffect(() => {
    if (!m?.show.greeting || !m.show.agent) return
    let alive = true
    void api.dashboard.get().then((d) => {
      if (!alive) return
      const due = d.today.overdue + d.today.dueToday
      setBubble(`Hi, I'm ${m.name}! ${due ? `${due} follow-up${due === 1 ? '' : 's'} waiting for you.` : 'Ask me anything about your leads.'}`)
      window.setTimeout(() => alive && setBubble(null), 9000)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m?.id])

  const usingMascot = !!m?.show.agent
  const px = usingMascot ? MASCOT_PX[m!.size] : 48
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, r: pos.right, b: pos.bottom, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || (usingMascot && !m!.play.drag)) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    d.moved = true
    setPos({ right: Math.max(4, Math.min(window.innerWidth - px - 4, d.r - dx)), bottom: Math.max(4, Math.min(window.innerHeight - px - 4, d.b - dy)) })
  }
  const onUp = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) {
      try {
        localStorage.setItem(POS_KEY, JSON.stringify(pos))
      } catch {
        /* storage blocked */
      }
    } else if (d) setOpen(true)
  }

  return (
    <>
      {!open && (
        <div className="fixed z-40" style={{ right: pos.right, bottom: pos.bottom }}>
          {bubble && (
            <button
              type="button"
              onClick={() => (setBubble(null), setOpen(true))}
              className="absolute bottom-full right-0 mb-2 w-56 rounded-xl border bg-card px-3 py-2 text-left text-xs shadow-lg"
            >
              {bubble}
            </button>
          )}
          <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} className="relative touch-none" title={usingMascot ? `${m!.name} — click to chat, drag to move` : 'Agent'}>
            {usingMascot ? (
              <Mascot config={m!} size={px} state={state} reactive className="drop-shadow-lg" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90">
                <Bot className="h-5 w-5" />
              </span>
            )}
            {waiting > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">{waiting}</span>
            )}
          </div>
        </div>
      )}
      {open && (
        <div className="fixed bottom-5 right-5 z-40 flex h-[70vh] w-[420px] max-w-[calc(100vw-2.5rem)] flex-col rounded-xl border bg-background p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <b className="flex items-center gap-2 text-sm">
              {usingMascot ? <Mascot config={m!} size={36} state={state} reactive dragToTurn /> : <Bot className="h-4 w-4" />}
              {usingMascot ? m!.name : 'Agent'}
            </b>
            <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <AgentChat compact name={usingMascot ? m!.name : undefined} />
          </div>
        </div>
      )}
    </>
  )
}
