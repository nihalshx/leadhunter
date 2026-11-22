// The NextLead agent chat (D5): used on the Agent screen and in the floating drawer on every page.
// Reads run at once; changes show an approval card (big ones need a typed "yes"); every change can be
// undone. Messages are prepared for you to send yourself — NextLead never sends anything.
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Check, Loader2, MessageCircle, Send, Undo2, X } from 'lucide-react'
import type { AgentActionLog, AgentPlan, AgentReply, AgentTurn } from '@shared/agent'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { VoiceNoteButton } from '@/components/VoiceNote'
import { emitMascot } from '@/lib/mascotBus'
import { Badge, Button, Input, Textarea } from '@/components/ui'

interface Msg {
  role: 'user' | 'assistant'
  text: string
  reply?: AgentReply
}
const KEY = 'nextlead-agent-chat'
const HELP = [
  'Show me Interested leads I haven’t called this week',
  'Set follow-up for Smile Dental tomorrow 4 pm and add a note: send price list',
  'Find 20 dental clinics in Kakkanad',
  'Move all Not now leads due this week to tomorrow 11 am',
  'Prepare WhatsApp messages for my hot leads',
  'What did Dr Ravi say about price?',
  'Make a to-do: send invoices on Friday'
]

function speak(text: string, mode: string) {
  if (mode === 'off' || !text) return
  const done = () => emitMascot({ type: 'talk', on: false })
  const sys = () => {
    try {
      window.speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.onstart = () => emitMascot({ type: 'talk', on: true })
      u.onend = done
      u.onerror = done
      window.speechSynthesis.speak(u)
    } catch {
      done()
    }
  }
  if (mode === 'elevenlabs')
    void api.agent.speak(text).then((url) => {
      if (!url) return sys()
      const a = new Audio(url)
      a.onplay = () => emitMascot({ type: 'talk', on: true })
      a.onended = done
      void a.play().catch(sys)
    })
  else sys()
}

export function AgentChat({ compact = false, name }: { compact?: boolean; name?: string }) {
  const toast = useToast()
  const nav = useNavigate()
  const loc = useLocation()
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Msg[]
    } catch {
      return []
    }
  })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [yes, setYes] = useState<Record<string, string>>({})
  const [actions, setActions] = useState<AgentActionLog[] | null>(null)
  const [voice, setVoice] = useState('off')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => void api.settings.get().then((s) => setVoice(s.agent.speakReplies)), [])
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(msgs.slice(-40)))
    } catch {
      /* storage blocked */
    }
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [msgs])

  const updatePlan = (plan: AgentPlan | null) => {
    if (!plan) return
    setMsgs((m) => m.map((x) => (x.reply?.plan?.id === plan.id ? { ...x, reply: { ...x.reply!, plan } } : x)))
    const waiting = plan.steps.filter((s) => s.status === 'waiting' || s.status === 'needs_choice').length
    const failed = plan.steps.some((s) => s.status === 'failed')
    emitMascot({ type: 'agent', state: failed ? 'blocked' : waiting ? 'waiting' : 'done', waiting })
  }
  /** Approving: the mascot works while the steps run. */
  const approving = (p: Promise<AgentPlan | null>) => {
    emitMascot({ type: 'agent', state: 'working' })
    return p.then(updatePlan)
  }

  const lastPlan = [...msgs].reverse().find((m) => m.reply?.plan?.steps.some((s) => s.status === 'waiting'))?.reply?.plan

  async function send(input = text) {
    const t = input.trim()
    if (!t || busy) return
    // Saying "yes, approve" approves normal changes (never big ones).
    if (/^(yes|ok|okay|approve|yes,? approve|do it)\.?$/i.test(t) && lastPlan && lastPlan.steps.every((s) => s.risk !== 'big')) {
      setMsgs((m) => [...m, { role: 'user', text: t }])
      setText('')
      await approving(api.agent.approve(lastPlan.id))
      return
    }
    const history: AgentTurn[] = msgs.slice(-12).map((m) => ({ role: m.role, text: m.text }))
    setMsgs((m) => [...m, { role: 'user', text: t }])
    setText('')
    setBusy(true)
    emitMascot({ type: 'agent', state: 'thinking' })
    try {
      const reply = await api.agent.send(history, t, { route: loc.pathname })
      setMsgs((m) => [...m, { role: 'assistant', text: reply.answer, reply }])
      const waiting = reply.plan?.steps.filter((s) => s.status === 'waiting' || s.status === 'needs_choice').length ?? 0
      emitMascot({ type: 'agent', state: waiting ? 'waiting' : /needs an AI model|could not answer/i.test(reply.answer) ? 'blocked' : 'idle', waiting })
      speak(reply.answer, voice)
    } catch (e) {
      emitMascot({ type: 'agent', state: 'blocked' })
      setMsgs((m) => [...m, { role: 'assistant', text: `Sorry — ${(e as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  const planCard = (plan: AgentPlan) => {
    const waiting = plan.steps.filter((s) => s.status === 'waiting')
    const big = waiting.some((s) => s.risk === 'big')
    return (
      <div className="mt-2 space-y-2 rounded-lg border bg-card p-2 text-sm text-foreground">
        <div className="text-xs font-medium text-muted-foreground">Plan — nothing changes until you approve</div>
        <ol className="space-y-1.5">
          {plan.steps.map((s, i) => (
            <li key={s.id} className="rounded-md bg-muted/50 p-2">
              <div className="flex flex-wrap items-center gap-2">
                <span>
                  {i + 1}. {s.summary}
                </span>
                {s.risk === 'big' && <Badge tone="danger">Big change</Badge>}
                {s.status === 'done' && <Badge tone="success">Done</Badge>}
                {s.status === 'failed' && <Badge tone="danger">Failed</Badge>}
                {s.status === 'cancelled' && <Badge>Cancelled</Badge>}
              </div>
              {s.preview && s.preview.length > 1 && <div className="mt-1 text-xs text-muted-foreground">{s.preview.slice(0, 10).map((p) => p.name).join(', ')}{s.preview.length > 10 ? ` +${s.preview.length - 10} more` : ''}</div>}
              {s.status === 'needs_choice' && s.choices && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {s.choices.map((c) => (
                    <Button key={c.id} size="sm" variant="outline" onClick={() => void api.agent.choose(plan.id, s.id, c.id).then(updatePlan)}>
                      {c.name}
                      {c.area ? ` (${c.area})` : ''}
                    </Button>
                  ))}
                </div>
              )}
              {s.result && <div className="mt-1 text-xs text-muted-foreground">{s.result}</div>}
              {s.error && (
                <div className="mt-1 text-xs text-danger">
                  {s.error}{' '}
                  {s.status === 'failed' && (
                    <button type="button" className="underline" onClick={() => void approving(api.agent.approve(plan.id, [s.id]))}>
                      Retry
                    </button>
                  )}
                </div>
              )}
              {s.status === 'waiting' && waiting.length > 1 && s.risk !== 'big' && (
                <button type="button" className="mt-1 text-xs text-link hover:underline" onClick={() => void approving(api.agent.approve(plan.id, [s.id]))}>
                  Approve this step only
                </button>
              )}
            </li>
          ))}
        </ol>
        {waiting.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            {big && <Input className="h-8 w-40" placeholder='Type "yes" to confirm' value={yes[plan.id] ?? ''} onChange={(e) => setYes((y) => ({ ...y, [plan.id]: e.target.value }))} />}
            <Button size="sm" disabled={big && (yes[plan.id] ?? '').trim().toLowerCase() !== 'yes'} onClick={() => void approving(api.agent.approve(plan.id, undefined, yes[plan.id]))}>
              <Check className="h-3.5 w-3.5" /> Approve all
            </Button>
            <Button size="sm" variant="outline" onClick={() => void api.agent.cancel(plan.id).then((p) => (updatePlan(p), emitMascot({ type: 'agent', state: 'idle' })))}>
              <X className="h-3.5 w-3.5" /> Cancel
            </Button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col', compact ? 'h-full' : 'min-h-[60vh]')}>
      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {!msgs.length && (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>{name ? `Hi, I'm ${name}! ` : ''}Ask or tell me what to do. I show a plan and only change things after you approve. I never send messages for you.</p>
            <div className="flex flex-wrap gap-1.5">
              {HELP.map((h) => (
                <button key={h} type="button" className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted" onClick={() => void send(h)}>
                  {h}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[90%] rounded-xl px-3 py-2 text-sm', m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted')}>
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.reply?.hint && <div className="mt-1 text-[11px] opacity-70">{m.reply.hint}</div>}
              {m.reply?.leads && m.reply.leads.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-xs">
                  {m.reply.leads.map((l) => (
                    <li key={l.id}>
                      <Link to={`/leads/${l.id}`} className="text-link hover:underline">
                        {l.name}
                      </Link>{' '}
                      <span className="opacity-70">
                        {l.status}
                        {l.area ? ` · ${l.area}` : ''}
                        {l.score != null ? ` · ${l.score}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {m.reply?.messages && m.reply.messages.length > 0 && (
                <div className="mt-2 space-y-1">
                  <div className="text-xs opacity-70">Open each one and press Send yourself:</div>
                  {m.reply.messages.map((x) => (
                    <a key={x.businessId} href={x.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-link hover:underline">
                      <MessageCircle className="h-3 w-3" /> {x.name}
                    </a>
                  ))}
                </div>
              )}
              {m.reply?.openRoute && (
                <Button size="sm" variant="outline" className="mt-2" onClick={() => nav(m.reply!.openRoute!)}>
                  Open
                </Button>
              )}
              {m.reply?.plan && planCard(m.reply.plan)}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Thinking…
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="mt-3 space-y-2">
        <Textarea
          rows={compact ? 2 : 3}
          value={text}
          placeholder={`Ask or tell ${name ?? 'NextLead'}… (Enter to send, Shift+Enter for a new line)`}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <VoiceNoteButton onText={(t) => void send(t)} hotkey="F8" />
          <span className="text-xs text-muted-foreground">F8 = talk</span>
          <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => void api.agent.actions().then(setActions)}>
            Recent actions
          </button>
          {msgs.length > 0 && (
            <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setMsgs([])}>
              Clear
            </button>
          )}
          <Button size="sm" className="ml-auto" disabled={busy || !text.trim()} onClick={() => void send()}>
            <Send className="h-3.5 w-3.5" /> Send
          </Button>
        </div>
        {actions && (
          <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2 text-xs">
            {!actions.length && <p className="text-muted-foreground">No actions yet.</p>}
            {actions.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2">
                <span className={cn(a.undone && 'line-through opacity-60')}>{a.summary}</span>
                {a.canUndo && (
                  <button
                    type="button"
                    className="flex items-center gap-1 text-link hover:underline"
                    onClick={() =>
                      void api.agent
                        .undo(a.id)
                        .then((m) => (toast(m), api.agent.actions().then(setActions)))
                        .catch((e: Error) => toast(e.message, 'error'))
                    }
                  >
                    <Undo2 className="h-3 w-3" /> Undo
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
