// Ask NextLead: plain-language questions about your leads. Changes are proposed, then you confirm.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Loader2, MessageSquare, Phone, Send, Sparkles, X } from 'lucide-react'
import type { AskReply, AskTurn, LeadBrief } from '@shared/ask'
import { api } from '@/lib/api'
import { useAiMode } from '@/lib/aiMode'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { ScoreBadge, formatDate, statusTone } from '@/components/Crm'
import { Badge, Button, Card, PageHeader, Textarea } from '@/components/ui'

interface Msg {
  role: 'user' | 'assistant'
  text: string
  leads?: LeadBrief[]
  action?: AskReply['action'] & { state?: 'done' | 'cancelled' }
}

const EXAMPLES = [
  'Which leads should I call first today?',
  'Dental clinics in Kakkanad with no website and a rating above 4',
  'Who is interested but has no follow-up date?',
  'Set every “No answer” lead from last week to call back tomorrow',
  'How is my pipeline looking?'
]

const KEY = 'nextlead-ask-chat'

export function AskPage() {
  const toast = useToast()
  const ai = useAiMode()
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
    } catch {
      return []
    }
  })
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-40)))
    } catch {
      /* ignore */
    }
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [msgs, busy])

  async function send(message = text) {
    const m = message.trim()
    if (!m || busy) return
    const history: AskTurn[] = msgs.map((x) => ({ role: x.role, text: x.text }))
    setMsgs((cur) => [...cur, { role: 'user', text: m }])
    setText('')
    setBusy(true)
    try {
      const r = await api.ask.send(history, m)
      setMsgs((cur) => [...cur, { role: 'assistant', text: r.answer, leads: r.leads, action: r.action }])
    } catch (err) {
      setMsgs((cur) => [...cur, { role: 'assistant', text: `Sorry — ${(err as Error).message}` }])
    } finally {
      setBusy(false)
    }
  }

  async function decide(i: number, ok: boolean) {
    const a = msgs[i].action
    if (!a) return
    if (ok) {
      const r = await api.ask.confirm(a.id)
      toast(r.message, r.ok ? 'success' : 'error')
    } else await api.ask.cancel(a.id)
    setMsgs((cur) => cur.map((m, j) => (j === i && m.action ? { ...m, action: { ...m.action, state: ok ? 'done' : 'cancelled' } } : m)))
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col">
      <PageHeader
        title="Ask NextLead"
        description="Ask about your leads in plain words. NextLead looks them up and can prepare changes — nothing changes until you click Confirm."
        actions={
          msgs.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setMsgs([])}>
              New chat
            </Button>
          )
        }
      />
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pb-4">
        {!msgs.length && (
          <Card className="p-6">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Sparkles className="h-4 w-4" /> Try asking
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => void send(e)} className="cursor-pointer rounded-full border px-3 py-1.5 text-sm hover:bg-muted">
                  {e}
                </button>
              ))}
            </div>
            {!ai.active && (
              <p className="mt-4 text-sm text-warning">
                Ask NextLead needs an AI model: turn AI mode on and connect one in{' '}
                <Link className="text-link hover:underline" to="/settings">
                  Settings → AI models
                </Link>{' '}
                (free Gemini or the free offline AI).
              </p>
            )}
          </Card>
        )}
        {msgs.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <div className="max-w-[75%] rounded-2xl rounded-br-md bg-primary px-4 py-2 text-sm whitespace-pre-wrap text-primary-foreground">{m.text}</div>
            </div>
          ) : (
            <div key={i} className="flex gap-3">
              <span className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted">
                <MessageSquare className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1 space-y-3">
                <div className="text-sm leading-relaxed whitespace-pre-wrap">{m.text}</div>
                {m.leads && m.leads.length > 0 && <LeadList leads={m.leads} />}
                {m.action && (
                  <div className={cn('flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm', !m.action.state && 'border-warning/50 bg-warning/5')}>
                    <span className="min-w-0 flex-1">
                      <b>Proposed change:</b> {m.action.summary}
                    </span>
                    {m.action.state === 'done' ? (
                      <Badge tone="success">
                        <Check className="h-3 w-3" /> Done
                      </Badge>
                    ) : m.action.state === 'cancelled' ? (
                      <Badge>Cancelled</Badge>
                    ) : (
                      <>
                        <Button size="sm" onClick={() => void decide(i, true)}>
                          <Check className="h-3.5 w-3.5" /> Confirm
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void decide(i, false)}>
                          <X className="h-3.5 w-3.5" /> Cancel
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        )}
        {busy && (
          <div className="flex items-center gap-2 pl-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Looking through your leads…
          </div>
        )}
        <div ref={end} />
      </div>
      <div className="flex items-end gap-2 border-t pt-3">
        <Textarea
          rows={2}
          className="min-h-0 flex-1 resize-none"
          placeholder="e.g. Which interested leads haven't I called this week?"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void send()
            }
          }}
        />
        <Button onClick={() => void send()} disabled={busy || !text.trim()}>
          <Send className="h-4 w-4" /> Ask
        </Button>
      </div>
    </div>
  )
}

function LeadList({ leads }: { leads: LeadBrief[] }) {
  return (
    <Card className="divide-y overflow-hidden">
      {leads.slice(0, 20).map((l) => (
        <div key={l.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <ScoreBadge score={l.score} />
          <div className="min-w-0 flex-1">
            <Link to={`/leads/${l.id}`} className="font-medium hover:text-link hover:underline">
              {l.name}
            </Link>
            <div className="truncate text-xs text-muted-foreground">
              {[...new Map([l.category, l.area, l.website === 'working' ? 'website OK' : l.website, ...l.problems.slice(0, 2)].filter((x): x is string => !!x).map((x) => [x.toLowerCase(), x])).values()].join(' · ')}
            </div>
          </div>
          {l.status !== 'New' && <Badge tone={statusTone(l.status)}>{l.status}</Badge>}
          {l.followUpDate && <span className="text-xs text-muted-foreground">{formatDate(l.followUpDate)}</span>}
          {l.phone && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Phone className="h-3 w-3" /> {l.phone}
            </span>
          )}
        </div>
      ))}
      {leads.length > 20 && <div className="px-3 py-2 text-xs text-muted-foreground">…and {leads.length - 20} more</div>}
    </Card>
  )
}
