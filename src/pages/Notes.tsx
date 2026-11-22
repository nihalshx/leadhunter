// Notes and to-dos (D3): pages on the left (pinned first, nested), a block editor on the right.
// "/" inserts a block, "@tomorrow 4pm" on a to-do gives it a date (Calendar + Today), "@name" links a
// lead. Autosaves every 2 seconds; the last 20 versions can be restored.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { FilePlus, History, Pin, PinOff, Search, Trash2 } from 'lucide-react'
import { BLOCK_LABELS, LEAD_LINK, newBlockId, type Block, type BlockType, type Note, type NoteListItem } from '@shared/notes'
import { describeFollowUp, followUpFromNote } from '@shared/followup'
import type { LeadRow } from '@shared/leads'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { VoiceNoteButton } from '@/components/VoiceNote'
import { Button, Card, Input, PageHeader, Select } from '@/components/ui'

const STYLE: Partial<Record<BlockType, string>> = {
  h1: 'text-2xl font-semibold',
  h2: 'text-xl font-semibold',
  h3: 'text-lg font-semibold',
  quote: 'border-l-4 pl-3 italic text-muted-foreground'
}

function dueOf(b: Block): string | null {
  if (b.due) return b.due
  const t = b.text.replace(LEAD_LINK, '')
  const i = t.lastIndexOf('@')
  if (i < 0) return null
  const f = followUpFromNote(t.slice(i + 1)) ?? followUpFromNote(`on ${t.slice(i + 1)}`)
  return f ? (f.time ? `${f.date}T${f.time}` : f.date) : null
}

export function NotesPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [list, setList] = useState<NoteListItem[]>([])
  const [note, setNote] = useState<Note | null>(null)
  const [title, setTitle] = useState('')
  const [blocks, setBlocks] = useState<Block[]>([])
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ id: number; title: string; snippet: string }[]>([])
  const [templates, setTemplates] = useState<{ id: number; title: string }[]>([])
  const [versions, setVersions] = useState<{ id: number; title: string; savedAt: string }[] | null>(null)
  const [leads, setLeads] = useState<LeadRow[]>([])
  const [focus, setFocus] = useState<number>(0)
  const [slash, setSlash] = useState<number | null>(null)
  const dirty = useRef(false)
  const refs = useRef<(HTMLTextAreaElement | null)[]>([])

  const refresh = () => void api.notes.list().then(setList)
  useEffect(() => {
    refresh()
    void api.notes.templates().then(setTemplates)
    void api.leads.list().then(setLeads)
  }, [])
  const openId = Number(params.get('id')) || null
  useEffect(() => {
    if (!openId) return
    void api.notes.get(openId).then((n) => {
      setNote(n)
      setTitle(n?.title ?? '')
      setBlocks(n?.doc.blocks.length ? n.doc.blocks : [{ id: newBlockId(), type: 'p', text: '' }])
      setVersions(null)
      dirty.current = false
    })
  }, [openId])
  useEffect(() => {
    if (!openId && list.length) setParams({ id: String(list.find((n) => n.title !== 'Templates')?.id ?? list[0].id) })
  }, [list, openId])

  // Autosave every 2 seconds.
  const save = useCallback(async () => {
    if (!note || !dirty.current) return
    dirty.current = false
    const n = await api.notes.save(note.id, title, { blocks })
    setNote(n)
    refresh()
  }, [note, title, blocks])
  useEffect(() => {
    const t = setInterval(() => void save(), 2000)
    return () => clearInterval(t)
  }, [save])
  // …and straight away when you leave the page or open another note, so nothing typed is lost.
  const saveNow = useRef(save)
  saveNow.current = save
  useEffect(() => () => void saveNow.current(), [openId])

  const change = (i: number, patch: Partial<Block>) => {
    dirty.current = true
    setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)))
  }
  const insertAfter = (i: number, type: BlockType = 'p') => {
    dirty.current = true
    setBlocks((bs) => [...bs.slice(0, i + 1), { id: newBlockId(), type, text: '', ...(type === 'todo' ? { checked: false } : {}) }, ...bs.slice(i + 1)])
    setFocus(i + 1)
    setTimeout(() => refs.current[i + 1]?.focus(), 0)
  }
  const remove = (i: number) => {
    if (blocks.length <= 1) return
    dirty.current = true
    setBlocks((bs) => bs.filter((_, j) => j !== i))
    setTimeout(() => refs.current[Math.max(0, i - 1)]?.focus(), 0)
  }

  const mention = useMemo(() => {
    const b = blocks[focus]
    const m = b?.text.match(/@([\p{L}\p{N} ]{2,30})$/u)
    if (!m) return null
    const word = m[1].toLowerCase()
    const found = leads.filter((l) => l.name.toLowerCase().includes(word)).slice(0, 6)
    return found.length ? { word: m[1], found } : null
  }, [blocks, focus, leads])

  const create = async (templateId?: number) => {
    const n = await api.notes.create(templateId ? { templateId } : {})
    refresh()
    setParams({ id: String(n.id) })
  }
  const onPaste = async (i: number, e: React.ClipboardEvent) => {
    const f = [...e.clipboardData.files].find((x) => x.type.startsWith('image/'))
    if (!f) return
    e.preventDefault()
    const url = await new Promise<string>((res) => {
      const r = new FileReader()
      r.onload = () => res(String(r.result))
      r.readAsDataURL(f)
    })
    try {
      const file = await api.notes.saveImage(url)
      dirty.current = true
      setBlocks((bs) => [...bs.slice(0, i + 1), { id: newBlockId(), type: 'image', text: '', file }, ...bs.slice(i + 1)])
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  const tree = (parent: number | null, depth = 0): React.ReactNode =>
    list
      .filter((n) => n.parentId === parent)
      .map((n) => (
        <div key={n.id}>
          <button
            type="button"
            onClick={() => (void save(), setParams({ id: String(n.id) }))}
            className={cn('flex w-full items-center gap-1 truncate rounded-md px-2 py-1 text-left text-sm hover:bg-muted', n.id === openId && 'bg-accent font-medium')}
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            {n.pinned && <Pin className="h-3 w-3 shrink-0 text-muted-foreground" />}
            <span className="truncate">{n.title || 'Untitled'}</span>
          </button>
          {tree(n.id, depth + 1)}
        </div>
      ))

  let num = 0
  return (
    <>
      <PageHeader title="Notes" description="Your own plans and to-dos. Type / for blocks, @tomorrow 4pm on a to-do to give it a date, @name to link a lead." />
      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <Card className="h-fit space-y-2 p-2">
          <div className="flex gap-1">
            <Button size="sm" className="flex-1" onClick={() => void create()}>
              <FilePlus className="h-3.5 w-3.5" /> New page
            </Button>
            <Select className="h-8 w-28" value="" onChange={(e) => e.target.value && void create(Number(e.target.value))}>
              <option value="">Template…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </div>
          <div className="relative">
            <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="h-8 pl-7"
              placeholder="Search all notes"
              value={q}
              onChange={(e) => {
                setQ(e.target.value)
                if (e.target.value.trim()) void api.notes.search(e.target.value).then(setHits)
                else setHits([])
              }}
            />
          </div>
          {q.trim() ? (
            <div className="space-y-1">
              {hits.map((h) => (
                <button key={h.id} type="button" onClick={() => setParams({ id: String(h.id) })} className="block w-full rounded-md px-2 py-1 text-left text-xs hover:bg-muted">
                  <b>{h.title}</b>
                  <span className="block truncate text-muted-foreground">{h.snippet}</span>
                </button>
              ))}
              {!hits.length && <p className="px-2 text-xs text-muted-foreground">Nothing found.</p>}
            </div>
          ) : (
            <div className="max-h-[65vh] overflow-y-auto">{tree(null)}</div>
          )}
        </Card>

        {note ? (
          <Card className="min-h-[60vh] p-5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Input className="h-10 flex-1 border-0 px-0 text-2xl font-bold shadow-none focus-visible:ring-0" value={title} onChange={(e) => ((dirty.current = true), setTitle(e.target.value))} />
              <VoiceNoteButton onText={(t) => change(focus, { text: `${blocks[focus]?.text ?? ''}${blocks[focus]?.text ? ' ' : ''}${t}` })} />
              <Button size="icon" variant="ghost" title={note.pinned ? 'Unpin' : 'Pin'} onClick={() => void api.notes.pin(note.id, !note.pinned).then(() => (refresh(), setNote({ ...note, pinned: !note.pinned })))}>
                {note.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </Button>
              <Button size="icon" variant="ghost" title="Version history" onClick={() => void api.notes.versions(note.id).then(setVersions)}>
                <History className="h-4 w-4" />
              </Button>
              <Select className="h-8 w-36" value={note.parentId ?? ''} title="Put inside another page" onChange={(e) => void api.notes.move(note.id, e.target.value ? Number(e.target.value) : null).then(refresh)}>
                <option value="">Top level</option>
                {list.filter((n) => n.id !== note.id).map((n) => (
                  <option key={n.id} value={n.id}>
                    Inside: {n.title}
                  </option>
                ))}
              </Select>
              <Button
                size="icon"
                variant="ghost"
                title="Delete page"
                onClick={() => {
                  if (!window.confirm(`Delete “${title}” and the pages inside it?`)) return
                  void api.notes.remove(note.id).then(() => (setNote(null), setParams({}), refresh()))
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            {versions && (
              <div className="mb-3 rounded-lg border p-2 text-xs">
                <div className="mb-1 font-medium">Earlier versions (last 20)</div>
                {!versions.length && <p className="text-muted-foreground">No earlier versions yet.</p>}
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between py-0.5">
                    <span>{new Date(v.savedAt.replace(' ', 'T') + 'Z').toLocaleString()}</span>
                    <button type="button" className="text-link hover:underline" onClick={() => void api.notes.restore(v.id).then((n) => (setBlocks(n.doc.blocks), setTitle(n.title), setVersions(null), toast('Restored')))}>
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-1">
              {blocks.map((b, i) => {
                num = b.type === 'number' ? num + 1 : 0
                if (b.type === 'divider') return <hr key={b.id} className="my-3" onClick={() => remove(i)} title="Click to remove" />
                if (b.type === 'image')
                  return (
                    <div key={b.id} className="group relative">
                      <img src={`lh-media://${b.file}`} alt="" className="max-h-96 rounded-lg border" />
                      <button type="button" className="absolute right-1 top-1 hidden rounded bg-background px-1 text-xs group-hover:block" onClick={() => remove(i)}>
                        Remove
                      </button>
                    </div>
                  )
                const due = b.type === 'todo' ? dueOf(b) : null
                const links = [...b.text.matchAll(LEAD_LINK)]
                return (
                  <div key={b.id} className="relative flex items-start gap-2">
                    {b.type === 'bullet' && <span className="mt-1.5 select-none">•</span>}
                    {b.type === 'number' && <span className="mt-1 select-none text-sm text-muted-foreground">{num}.</span>}
                    {b.type === 'todo' && <input type="checkbox" className="mt-2" checked={!!b.checked} onChange={(e) => change(i, { checked: e.target.checked })} />}
                    <div className="min-w-0 flex-1">
                      <textarea
                        ref={(el) => {
                          refs.current[i] = el
                        }}
                        rows={1}
                        value={b.text}
                        placeholder={i === 0 && blocks.length === 1 ? 'Start writing, or type / for blocks…' : b.type === 'todo' ? 'To-do (add @tomorrow 4pm for a date)' : ''}
                        onFocus={() => setFocus(i)}
                        onPaste={(e) => void onPaste(i, e)}
                        onChange={(e) => {
                          change(i, { text: e.target.value, ...(b.type === 'todo' ? { due: null } : {}) })
                          setSlash(e.target.value === '/' ? i : null)
                          e.target.style.height = 'auto'
                          e.target.style.height = `${e.target.scrollHeight}px`
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.shiftKey) {
                            e.preventDefault()
                            insertAfter(i, ['bullet', 'number', 'todo'].includes(b.type) && b.text ? b.type : 'p')
                          } else if (e.key === 'Backspace' && !b.text) {
                            e.preventDefault()
                            if (b.type !== 'p') change(i, { type: 'p' })
                            else remove(i)
                          }
                        }}
                        className={cn('w-full resize-none overflow-hidden bg-transparent py-1 text-sm outline-none', STYLE[b.type], b.checked && 'text-muted-foreground line-through')}
                      />
                      {(due || links.length > 0) && (
                        <div className="flex flex-wrap gap-2 text-xs">
                          {due && <span className="rounded bg-amber-500/15 px-1.5 text-amber-700 dark:text-amber-300">📅 {describeFollowUp(due.slice(0, 10), due.length > 10 ? due.slice(11, 16) : null)}</span>}
                          {links.map((m) => (
                            <Link key={m[2]} to={`/leads/${m[2]}`} className="text-link hover:underline">
                              → {m[1]}
                            </Link>
                          ))}
                        </div>
                      )}
                      {slash === i && (
                        <div className="absolute z-20 mt-1 w-48 rounded-lg border bg-card p-1 shadow-lg">
                          {(Object.keys(BLOCK_LABELS) as BlockType[])
                            .filter((t) => t !== 'image')
                            .map((t) => (
                              <button
                                key={t}
                                type="button"
                                className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-muted"
                                onClick={() => {
                                  change(i, { type: t, text: '', ...(t === 'todo' ? { checked: false } : {}) })
                                  setSlash(null)
                                  if (t === 'divider') insertAfter(i)
                                  else setTimeout(() => refs.current[i]?.focus(), 0)
                                }}
                              >
                                {BLOCK_LABELS[t]}
                              </button>
                            ))}
                        </div>
                      )}
                      {focus === i && mention && (
                        <div className="absolute z-20 mt-1 w-64 rounded-lg border bg-card p-1 shadow-lg">
                          {mention.found.map((l) => (
                            <button
                              key={l.id}
                              type="button"
                              className="block w-full truncate rounded px-2 py-1 text-left text-sm hover:bg-muted"
                              onMouseDown={(e) => {
                                e.preventDefault()
                                change(i, { text: b.text.slice(0, b.text.length - mention.word.length - 1) + `@[${l.name}](lead:${l.id}) ` })
                              }}
                            >
                              {l.name} <span className="text-xs text-muted-foreground">{l.area ?? ''}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
            <button type="button" className="mt-3 text-xs text-muted-foreground hover:underline" onClick={() => insertAfter(blocks.length - 1)}>
              + Add a line
            </button>
          </Card>
        ) : (
          <Card className="p-8 text-center text-sm text-muted-foreground">Make your first page with “New page”, or start from a template.</Card>
        )}
      </div>
    </>
  )
}
