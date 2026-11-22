// Follow-up sequences: due steps in the Call Tracker, the lead's sequence panel, and the editor
// in Settings. NextLead never sends anything: you open WhatsApp (message filled in) and press Send.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, CheckCircle2, Circle, Copy, MessageCircle, Phone, Plus, Repeat, SkipForward, Square, Trash2 } from 'lucide-react'
import { PLACEHOLDERS, SEQUENCE_STOP_STATUSES, type Sequence, type SequenceRunView, type SequenceStep, type SequenceTask } from '@shared/sequences'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { ScoreBadge, formatDate, isOverdue } from '@/components/Crm'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Select, Textarea } from '@/components/ui'

const KIND = { whatsapp: 'WhatsApp', call: 'Call', scan_report: 'Scan report' } as const
const todayYmd = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const changed = () => window.dispatchEvent(new Event('nextlead:activity'))

// ---------- Call Tracker ----------

export function SequenceTasksCard({ tasks, onChange }: { tasks: SequenceTask[]; onChange: () => void }) {
  const toast = useToast()
  const [opened, setOpened] = useState<Record<number, boolean>>({})
  if (!tasks.length) return null

  async function complete(t: SequenceTask, result: 'done' | 'skipped') {
    await api.sequences.complete(t.runId, result)
    toast(`${t.name}: step ${t.stepIndex + 1} ${result === 'done' ? 'done' : 'skipped'}${t.stepIndex + 1 >= t.stepCount ? ' · sequence finished' : ''}`)
    changed()
    onChange()
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Repeat className="h-4 w-4" /> Follow-up sequence steps ({tasks.length})
          </span>
        }
        description="Open WhatsApp with the message ready and press Send, or make the call. Logging a call ticks off a call step."
      />
      {tasks.map((t) => {
        const overdue = isOverdue(t.due)
        const wa = t.kind === 'whatsapp' && t.mobile && t.phoneE164 ? `https://wa.me/${t.phoneE164.replace('+', '')}?text=${encodeURIComponent(t.text)}` : null
        return (
          <div key={t.runId} className={cn('grid grid-cols-[auto_1fr] gap-4 border-b px-4 py-3 last:border-0', overdue && 'border-l-4 border-l-danger')}>
            <ScoreBadge score={t.score} />
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/leads/${t.businessId}`} className="font-medium hover:text-link hover:underline">
                  {t.name}
                </Link>
                <Badge tone={t.kind === 'whatsapp' ? 'success' : 'default'}>
                  {t.kind === 'whatsapp' ? <MessageCircle className="h-3 w-3" /> : <Phone className="h-3 w-3" />} {KIND[t.kind]} · step {t.stepIndex + 1} of {t.stepCount}
                </Badge>
                <span className={cn('text-xs', overdue ? 'font-medium text-danger' : 'text-muted-foreground')}>
                  {overdue ? `Due ${formatDate(t.due)}` : 'Due today'} · {t.sequenceName}
                </span>
              </div>
              <p className="rounded-lg bg-muted/60 p-3 text-sm leading-relaxed whitespace-pre-wrap">{t.text}</p>
              <div className="flex flex-wrap items-center gap-2">
                {t.kind === 'scan_report' ? null : t.kind === 'whatsapp' ? (
                  wa ? (
                    opened[t.runId] ? (
                      <Button size="sm" onClick={() => complete(t, 'done')}>
                        <Check className="h-3.5 w-3.5" /> I sent it
                      </Button>
                    ) : (
                      <a href={wa} target="_blank" rel="noreferrer" onClick={() => setOpened((o) => ({ ...o, [t.runId]: true }))}>
                        <Button size="sm" className="bg-success">
                          <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp
                        </Button>
                      </a>
                    )
                  ) : (
                    <span className="text-xs text-muted-foreground">No mobile number for WhatsApp — call instead, or skip.</span>
                  )
                ) : t.phoneE164 ? (
                  <a href={`tel:${t.phoneE164}`}>
                    <Button size="sm">
                      <Phone className="h-3.5 w-3.5" /> {t.phoneDisplay}
                    </Button>
                  </a>
                ) : null}
                {t.kind === 'scan_report' && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      try {
                        await api.scan.send(t.businessId, 'whatsapp')
                        await complete(t, 'done')
                      } catch (e) {
                        toast((e as Error).message, 'error')
                      }
                    }}
                  >
                    <MessageCircle className="h-3.5 w-3.5" /> Send scan report
                  </Button>
                )}
                {t.kind === 'call' && (
                  <Button size="sm" variant="outline" onClick={() => complete(t, 'done')}>
                    <Check className="h-3.5 w-3.5" /> Done
                  </Button>
                )}
                {wa && opened[t.runId] && (
                  <a href={wa} target="_blank" rel="noreferrer" className="text-xs text-link hover:underline">
                    Open again
                  </a>
                )}
                <Button size="sm" variant="ghost" onClick={() => (void navigator.clipboard.writeText(t.text), toast('Message copied'))}>
                  <Copy className="h-3.5 w-3.5" /> Copy
                </Button>
                <Button size="sm" variant="ghost" onClick={() => complete(t, 'skipped')}>
                  <SkipForward className="h-3.5 w-3.5" /> Skip
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </Card>
  )
}

// ---------- Lead page ----------

export function LeadSequencePanel({ leadId, status }: { leadId: number; status: string }) {
  const toast = useToast()
  const [run, setRun] = useState<SequenceRunView | null | undefined>(undefined)
  const [list, setList] = useState<Sequence[]>([])
  const [pick, setPick] = useState(0)
  const load = () => void api.sequences.run(leadId).then(setRun)
  useEffect(() => {
    load()
    void api.sequences.list().then((l) => (setList(l), setPick(l[0]?.id ?? 0)))
  }, [leadId])
  // Status changes (e.g. to Interested) stop the sequence in the background.
  useEffect(() => {
    const t = setTimeout(load, 300)
    return () => clearTimeout(t)
  }, [status])
  if (run === undefined) return null
  const active = run?.status === 'active'
  const closed = SEQUENCE_STOP_STATUSES.includes(status)

  async function start() {
    const r = await api.sequences.start([leadId], pick)
    if (!r.started) return toast('This lead is closed, so no sequence was started.', 'error')
    toast('Sequence started — step 1 is in the Call Tracker today')
    load()
    changed()
  }

  return (
    <Card>
      <CardHeader
        icon={<Repeat className="h-4 w-4" />}
        title="Follow-up sequence"
        description={
          active
            ? `${run!.sequenceName} · started ${formatDate(run!.startDate)}`
            : run
              ? `${run.sequenceName}: ${run.status === 'done' ? 'finished' : `stopped (${run.stopReason ?? 'by you'})`}`
              : 'Planned WhatsApp messages and calls, reminded in the Call Tracker.'
        }
        action={
          active ? (
            <Button size="sm" variant="ghost" onClick={async () => (await api.sequences.stop(leadId), load(), changed(), toast('Sequence stopped'))}>
              <Square className="h-3.5 w-3.5" /> Stop
            </Button>
          ) : undefined
        }
      />
      <CardBody className="space-y-3 pt-0">
        {run && (
          <ol className="space-y-2">
            {run.steps.map((s, i) => {
              const next = active && i === run.step
              const due = next && s.due <= todayYmd()
              return (
                <li key={i} className={cn('flex items-start gap-2.5 text-sm', !s.result && !next && 'text-muted-foreground')}>
                  {s.result === 'done' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  ) : s.result === 'skipped' ? (
                    <SkipForward className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <Circle className={cn('mt-0.5 h-4 w-4 shrink-0', next ? 'text-foreground' : 'text-muted-foreground/60')} />
                  )}
                  <div className="min-w-0">
                    <div className={cn(next && 'font-semibold')}>
                      Day {s.day} · {KIND[s.kind]}
                      <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                        {s.result ? `${s.result === 'done' ? 'done' : 'skipped'}` : next ? (due ? '· due now (Call Tracker)' : `· ${formatDate(s.due)}`) : formatDate(s.due)}
                      </span>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {!active && !closed && list.length > 0 && (
          <div className="flex gap-2">
            <Select className="flex-1" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {list.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={start} disabled={!pick}>
              <Repeat className="h-3.5 w-3.5" /> Start
            </Button>
          </div>
        )}
        {!active && closed && !run && <p className="text-xs text-muted-foreground">Not needed: this lead is {status}.</p>}
      </CardBody>
    </Card>
  )
}

// ---------- Settings ----------

const blankStep = (day: number): SequenceStep => ({ day, kind: 'whatsapp', text: '' })

export function SequencesSettings() {
  const toast = useToast()
  const [list, setList] = useState<Sequence[] | null>(null)
  const [edit, setEdit] = useState<{ id: number | null; name: string; steps: SequenceStep[] } | null>(null)
  useEffect(() => void api.sequences.list().then(setList), [])
  if (!list) return null

  async function save() {
    if (!edit) return
    try {
      setList(await api.sequences.save(edit))
      setEdit(null)
      toast('Sequence saved')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  async function remove(q: Sequence) {
    if (!window.confirm(`Delete “${q.name}”?${q.active ? ` ${q.active} lead${q.active === 1 ? ' is' : 's are'} on it; they stop.` : ''}`)) return
    setList(await api.sequences.remove(q.id))
    if (edit?.id === q.id) setEdit(null)
  }
  const setStep = (i: number, patch: Partial<SequenceStep>) => edit && setEdit({ ...edit, steps: edit.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) })

  return (
    <Card>
      <CardHeader
        title="Follow-up sequences"
        description="Planned touches after you start a sequence on a lead (lead page, or select leads in Leads). Due steps appear in the Call Tracker; NextLead never sends anything itself. A sequence stops when the lead becomes Interested, Meeting set, Won, Not interested or Lost."
        action={
          !edit && (
            <Button size="sm" onClick={() => setEdit({ id: null, name: '', steps: [blankStep(1), { day: 3, kind: 'call', text: '' }] })}>
              <Plus className="h-3.5 w-3.5" /> New sequence
            </Button>
          )
        }
      />
      <CardBody className="space-y-3">
        {!edit &&
          list.map((q) => (
            <div key={q.id} className="flex items-center gap-3 rounded-xl border px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium">{q.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {q.steps.map((s) => `Day ${s.day} ${KIND[s.kind]}`).join(' → ')}
                  {q.active ? ` · ${q.active} lead${q.active === 1 ? '' : 's'} on it` : ''}
                </div>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEdit({ id: q.id, name: q.name, steps: q.steps })}>
                Edit
              </Button>
              <Button size="sm" variant="ghost" title="Delete" onClick={() => remove(q)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        {!edit && !list.length && <p className="text-sm text-muted-foreground">No sequences yet.</p>}
        {edit && (
          <div className="space-y-4">
            <Field label="Name">
              <Input value={edit.name} placeholder="e.g. Dentists — 3 touches" onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
            </Field>
            {edit.steps.map((s, i) => (
              <div key={i} className="space-y-2 rounded-xl border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">Step {i + 1}</span>
                  <span className="text-sm text-muted-foreground">on day</span>
                  <Input
                    className="h-8 w-16"
                    inputMode="numeric"
                    value={String(s.day)}
                    onChange={(e) => setStep(i, { day: Number(e.target.value.replace(/\D/g, '')) || 1 })}
                  />
                  <Select className="h-8 w-36" value={s.kind} onChange={(e) => setStep(i, { kind: e.target.value as SequenceStep['kind'] })}>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="call">Call</option>
                    <option value="scan_report">Send scan report</option>
                  </Select>
                  <div className="flex-1" />
                  <Button size="sm" variant="ghost" title="Remove step" disabled={edit.steps.length <= 1} onClick={() => setEdit({ ...edit, steps: edit.steps.filter((_, j) => j !== i) })}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <Textarea
                  rows={s.kind === 'whatsapp' ? 3 : 2}
                  value={s.text}
                  placeholder={s.kind === 'scan_report' ? 'Note for yourself (the report message is written for you)' : s.kind === 'whatsapp' ? 'Message, e.g. Hi! Following up on {name}… ({pitch} = the lead’s opening message)' : 'Reminder for the call, e.g. Ask if they saw the message'}
                  onChange={(e) => setStep(i, { text: e.target.value })}
                />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              You can use {PLACEHOLDERS.join(' ')} — the business name, its area, your name, your agency, and the lead's own opening message. Day 1 is the day you start.
            </p>
            <div className="flex flex-wrap justify-between gap-2">
              <Button size="sm" variant="outline" disabled={edit.steps.length >= 10} onClick={() => setEdit({ ...edit, steps: [...edit.steps, blankStep((edit.steps.at(-1)?.day ?? 0) + 3)] })}>
                <Plus className="h-3.5 w-3.5" /> Add step
              </Button>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit(null)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={save}>
                  <Check className="h-3.5 w-3.5" /> Save sequence
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
