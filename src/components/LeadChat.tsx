// Lead detail → Chat (D4): everything about the lead in one timeline, newest at the bottom.
// Type or hold-to-talk a note; suggestions appear as Apply chips and change nothing until tapped.
import { useEffect, useRef, useState } from 'react'
import { MessageSquareText, Search, Upload } from 'lucide-react'
import type { ChatItem, Suggestion } from '@shared/leadChat'
import type { LeadDetail } from '@shared/leads'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { VoiceNoteButton } from '@/components/VoiceNote'
import { Button, Card, CardBody, CardHeader, Input, Textarea } from '@/components/ui'

const KIND: Record<ChatItem['kind'], string> = {
  note: 'Note',
  call: 'Call',
  status: 'Status',
  sequence: 'Sequence',
  meeting: 'Meeting',
  proposal: 'Proposal',
  scan: 'Scan report',
  whatsapp: 'WhatsApp'
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((res) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.readAsDataURL(b)
  })

export function LeadChatPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const toast = useToast()
  const [items, setItems] = useState<ChatItem[]>([])
  const [text, setText] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const [chips, setChips] = useState<Suggestion[]>([])
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => void api.chat.timeline(lead.id).then(setItems), [lead.id, lead.status, lead.followUpDate])
  // Keep the chat box scrolled to the newest message — without scrolling the whole page
  // (scrollIntoView moved the lead page down to the chat every time it opened).
  useEffect(() => {
    let box = end.current?.parentElement ?? null
    while (box && box.tagName !== 'MAIN' && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    if (box && box.tagName !== 'MAIN') box.scrollTop = box.scrollHeight
  }, [items.length])

  const send = async () => {
    if (!text.trim()) return
    setBusy(true)
    try {
      const r = await api.chat.add(lead.id, text, audio ? await toDataUrl(audio) : null)
      setItems(r.timeline)
      setChips(r.suggestions)
      setText('')
      setAudio(null)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const apply = async (s: Suggestion) => {
    onChange(await api.chat.apply(lead.id, s))
    setChips((c) => c.filter((x) => x !== s))
    toast(`Applied: ${s.label}`)
    void api.chat.timeline(lead.id).then(setItems)
  }
  const shown = q.trim() ? items.filter((i) => i.text.toLowerCase().includes(q.trim().toLowerCase())) : items

  return (
    <Card>
      <CardHeader
        icon={<MessageSquareText className="h-4 w-4" />}
        title="Chat"
        description="Notes, calls, status changes, meetings, proposals and WhatsApp in one place."
        action={
          <Button size="sm" variant="ghost" title="Import a WhatsApp chat (Export chat → Without media → .txt)" onClick={() => file.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> WhatsApp
          </Button>
        }
      />
      <input
        ref={file}
        type="file"
        accept=".txt,text/plain"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          const r = await api.chat.importWhatsApp(lead.id, await f.text(), f.name)
          toast(`Imported ${r.added} WhatsApp message${r.added === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} already there)` : ''}`)
          if (r.warning) toast(r.warning, 'error')
          setItems(await api.chat.timeline(lead.id))
        }}
      />
      <CardBody className="space-y-3">
        <div className="relative">
          <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
          <Input className="h-8 pl-7" placeholder="Search this chat" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
          {!shown.length && <p className="text-sm text-muted-foreground">Nothing here yet. Add a note below, or hold the mic and talk.</p>}
          {shown.map((i) => {
            const mine = i.kind === 'note' || (i.kind === 'whatsapp' && !i.incoming)
            const event = !['note', 'whatsapp'].includes(i.kind)
            return (
              <div key={i.id} className={cn('flex', event ? 'justify-center' : mine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-xl px-3 py-1.5 text-sm',
                    event ? 'bg-muted/60 text-xs text-muted-foreground' : mine ? 'bg-primary text-primary-foreground' : 'bg-emerald-500/15'
                  )}
                >
                  {!event && i.kind === 'whatsapp' && <div className="text-[10px] opacity-70">{i.author} · WhatsApp</div>}
                  {event && <b className="mr-1">{KIND[i.kind]}:</b>}
                  <span className="whitespace-pre-wrap">{i.text}</span>
                  {i.audio && <audio controls src={`lh-media://${i.audio}`} className="mt-1 h-8 w-full" />}
                  <div className="text-[10px] opacity-60">{new Date(i.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</div>
                </div>
              </div>
            )
          })}
          <div ref={end} />
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            <span className="self-center text-xs text-muted-foreground">Suggestions:</span>
            {chips.map((s, i) => (
              <Button key={i} size="sm" variant="outline" onClick={() => void apply(s)} title="Nothing changes until you tap">
                Apply · {s.label}
              </Button>
            ))}
          </div>
        )}
        <Textarea rows={2} placeholder="Type a note, or hold the mic and talk (any language)…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && void send()} />
        <div className="flex items-center gap-2">
          <VoiceNoteButton onAudio={setAudio} onText={(t) => setText((x) => (x.trim() ? `${x.trim()} ${t}` : t))} hotkey="F9" />
          <span className="text-xs text-muted-foreground">F9 = start / stop talking</span>
          <Button className="ml-auto" size="sm" onClick={() => void send()} disabled={busy || !text.trim()}>
            Save note
          </Button>
        </div>
      </CardBody>
    </Card>
  )
}
