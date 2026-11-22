// Proposals (branded PDF) and the deal you won, on a lead's page.

import { useEffect, useRef, useState } from 'react'
import { BadgeIndianRupee, Check, Copy, FileText, FolderOpen, Loader2, Plus, Trash2, X } from 'lucide-react'
import type { LeadDetail } from '@shared/leads'
import type { Deal, ProposalDraft, ProposalRecord } from '@shared/deals'
import { useMoney } from '@/lib/money'
import { api } from '@/lib/api'
import { activityChanged } from '@/lib/activity'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Textarea } from '@/components/ui'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const when = (iso: string) =>
  new Date(iso.endsWith('Z') ? iso : iso + 'Z').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })

// ---------- Proposals ----------

export function ProposalsPanel({ lead }: { lead: LeadDetail }) {
  const { fmt: money } = useMoney()
  const toast = useToast()
  const [list, setList] = useState<ProposalRecord[]>([])
  const [open, setOpen] = useState(false)
  const [made, setMade] = useState<ProposalRecord | null>(null)
  const refresh = () => void api.proposals.list(lead.id).then(setList)
  useEffect(refresh, [lead.id])

  const act = (fn: () => Promise<void>) => fn().catch((e: Error) => toast(e.message, 'error'))
  const waText = (p: ProposalRecord) =>
    `Hi, thank you for your time today. I've attached our proposal for ${lead.name}` +
    `${p.oneTime || p.monthly ? ` (${[p.oneTime && money(p.oneTime) + ' one-time', p.monthly && money(p.monthly) + '/month'].filter(Boolean).join(' + ')})` : ''}. Happy to answer any questions.`

  return (
    <Card>
      <CardHeader
        icon={<FileText className="h-4 w-4" />}
        title="Proposals"
        description={list.length ? `${list.length} sent` : 'A branded PDF with what you found and your prices.'}
        action={
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Make proposal
          </Button>
        }
      />
      {(made || list.length > 0) && (
        <CardBody className="space-y-3 pt-0">
          {made && (
            <div className="rounded-xl border border-success/30 bg-success/10 p-3 text-sm">
              <div className="mb-2 flex items-center gap-2 font-semibold">
                <Check className="h-4 w-4 text-success" /> Proposal ready
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                Saved in Documents → NextLead proposals. To send it on WhatsApp: open the chat, attach this PDF, and paste the message.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => act(() => api.proposals.open(made.id))}>
                  <FileText className="h-3.5 w-3.5" /> Open PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => act(() => api.proposals.show(made.id))}>
                  <FolderOpen className="h-3.5 w-3.5" /> Show in folder
                </Button>
                <Button size="sm" variant="outline" onClick={() => (void navigator.clipboard.writeText(waText(made)), toast('Message copied'))}>
                  <Copy className="h-3.5 w-3.5" /> Copy WhatsApp message
                </Button>
              </div>
            </div>
          )}
          {list.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-lg border px-3 py-2 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium" title={p.fileName}>
                  {when(p.createdAt)}
                </div>
                <div className="text-xs text-muted-foreground">
                  {[p.oneTime && `${money(p.oneTime)} one-time`, p.monthly && `${money(p.monthly)}/month`].filter(Boolean).join(' + ') ||
                    'Prices on request'}
                  {!p.exists && ' · file moved or deleted'}
                </div>
              </div>
              {p.exists && (
                <>
                  <Button size="sm" variant="ghost" title="Open" onClick={() => act(() => api.proposals.open(p.id))}>
                    <FileText className="h-3.5 w-3.5" />
                  </Button>
                  <Button size="sm" variant="ghost" title="Show in folder" onClick={() => act(() => api.proposals.show(p.id))}>
                    <FolderOpen className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
              <Button
                size="sm"
                variant="ghost"
                title="Remove from this list (the file stays)"
                onClick={() =>
                  act(async () => {
                    await api.proposals.remove(p.id)
                    refresh()
                    if (made?.id === p.id) setMade(null)
                  })
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </CardBody>
      )}
      {open && (
        <ProposalDialog
          leadId={lead.id}
          onClose={() => setOpen(false)}
          onMade={(p) => {
            setOpen(false)
            setMade(p)
            refresh()
            void api.proposals.open(p.id).catch(() => undefined)
          }}
        />
      )}
    </Card>
  )
}

function ProposalDialog({ leadId, onClose, onMade }: { leadId: number; onClose: () => void; onMade: (p: ProposalRecord) => void }) {
  const { fmt: money, symbol } = useMoney()
  const toast = useToast()
  const [d, setD] = useState<ProposalDraft | null>(null)
  const [busy, setBusy] = useState(false)
  const [hasProfile, setHasProfile] = useState(true)
  const [compare, setCompare] = useState(true)
  useEffect(() => {
    void api.proposals.draft(leadId).then(setD)
    void api.settings.get().then((s) => setHasProfile(!!s.agency.agencyName.trim() && !!(s.agency.phone.trim() || s.agency.email.trim())))
  }, [leadId])

  const setItem = (i: number, patch: Partial<ProposalDraft['items'][number]>) =>
    d &&
    setD({
      ...d,
      items: d.items.map((x, j) => (j === i ? { ...x, ...patch } : x))
    })
  const chosen = d?.items.filter((i) => i.selected && i.name.trim()) ?? []
  const oneTime = chosen.filter((i) => !i.monthly).reduce((s, i) => s + i.price, 0)
  const monthly = chosen.filter((i) => i.monthly).reduce((s, i) => s + i.price, 0)

  async function make() {
    if (!d) return
    setBusy(true)
    try {
      onMade(
        await api.proposals.create({
          businessId: leadId,
          intro: d.intro,
          findings: d.findings,
          items: chosen,
          validDays: d.validDays,
          compare
        })
      )
      toast('Proposal saved')
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <Card className="flex max-h-[92vh] w-full max-w-2xl flex-col">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2 font-semibold">
            <FileText className="h-4 w-4" /> Proposal
            {d ? ` for ${d.businessName}` : ''}
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {!d ? (
          <div className="flex h-48 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <CardBody className="space-y-5 overflow-y-auto">
            {!hasProfile && (
              <div className="rounded-lg bg-warning/10 p-3 text-xs">
                Tip: add your agency name, phone, email and logo in <b>Settings → Agency profile</b> so they appear on the proposal.
              </div>
            )}
            <Field label="Opening paragraph">
              <Textarea rows={3} value={d.intro} onChange={(e) => setD({ ...d, intro: e.target.value })} />
            </Field>
            <Field label="What we found" hint="One per line. Taken from this lead's problems; edit freely.">
              <Textarea
                rows={Math.min(6, Math.max(2, d.findings.length))}
                value={d.findings.join('\n')}
                onChange={(e) => setD({ ...d, findings: e.target.value.split('\n') })}
              />
            </Field>
            <div>
              <div className="mb-2 text-[13px] font-semibold">Services and prices</div>
              <div className="space-y-2">
                {d.items.map((it, i) => (
                  <div key={i} className={cn('rounded-xl border p-3', it.selected ? 'border-foreground/30' : 'opacity-60')}>
                    <div className="flex flex-wrap items-center gap-2">
                      <input type="checkbox" checked={it.selected} onChange={(e) => setItem(i, { selected: e.target.checked })} aria-label="Include" />
                      <Input className="min-w-40 flex-1" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} />
                      <div className="flex items-center gap-1">
                        <span className="text-sm text-muted-foreground">{symbol}</span>
                        <Input
                          className="w-28"
                          inputMode="numeric"
                          value={it.price ? String(it.price) : ''}
                          placeholder="On request"
                          onChange={(e) =>
                            setItem(i, {
                              price: Number(e.target.value.replace(/\D/g, '')) || 0
                            })
                          }
                        />
                      </div>
                      <label className="flex items-center gap-1 text-xs">
                        <input type="checkbox" checked={it.monthly} onChange={(e) => setItem(i, { monthly: e.target.checked })} /> per month
                      </label>
                    </div>
                    {it.selected && (
                      <Input
                        className="mt-2 text-xs"
                        value={it.description}
                        placeholder="One line about what they get"
                        onChange={(e) => setItem(i, { description: e.target.value })}
                      />
                    )}
                  </div>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setD({
                      ...d,
                      items: [
                        ...d.items,
                        {
                          name: '',
                          description: '',
                          price: 0,
                          monthly: false,
                          selected: true
                        }
                      ]
                    })
                  }
                >
                  <Plus className="h-3.5 w-3.5" /> Add a line
                </Button>
              </div>
            </div>
            {d.canCompare && (
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
                <span>
                  Add <b>How you compare</b>: this business next to the strongest similar one nearby and the area average (no names shown).
                </span>
              </label>
            )}
            <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
              <Field label="Valid for (days)">
                <Input
                  className="w-24"
                  inputMode="numeric"
                  value={String(d.validDays)}
                  onChange={(e) =>
                    setD({
                      ...d,
                      validDays: Number(e.target.value.replace(/\D/g, '')) || 0
                    })
                  }
                />
              </Field>
              <div className="text-right text-sm">
                {oneTime > 0 && (
                  <div>
                    One-time <b>{money(oneTime)}</b>
                  </div>
                )}
                {monthly > 0 && (
                  <div>
                    Monthly <b>{money(monthly)}</b>
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button onClick={make} disabled={busy || !chosen.length}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} Make PDF
              </Button>
            </div>
          </CardBody>
        )}
      </Card>
    </div>
  )
}

// ---------- Deal ----------

/** A new deal, with the services this lead needs picked from your own service names. */
const blank = (lead: LeadDetail, mine: string[]): Deal => {
  const needs = (lead.insights?.services ?? []).map((g) => g.toLowerCase().split(/[\s/]+/)[0])
  return {
    businessId: lead.id,
    services: mine.filter((m) => needs.some((n) => m.toLowerCase().includes(n))),
    oneTime: 0,
    monthly: 0,
    months: null,
    startDate: today(),
    notes: ''
  }
}

export function DealPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const { fmt: money, symbol } = useMoney()
  const toast = useToast()
  const [deal, setDeal] = useState<Deal | null | undefined>(undefined)
  const [edit, setEdit] = useState<Deal | null>(null)
  const [services, setServices] = useState<string[]>([])
  const box = useRef<HTMLDivElement>(null)
  const auto = useRef(false)
  useEffect(() => {
    void api.deals.get(lead.id).then(setDeal)
    void api.settings.get().then((s) => setServices(s.agency.services.map((x) => x.name).filter(Boolean)))
  }, [lead.id])
  // Just marked Won and no deal yet: open the form.
  useEffect(() => {
    if (deal === null && lead.status === 'Won' && !edit && services.length) {
      auto.current = true
      setEdit(blank(lead, services))
    }
  }, [deal, lead.status, services])
  useEffect(() => {
    if (edit && auto.current) {
      auto.current = false
      setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
    }
  }, [edit])

  if (deal === undefined) return null

  async function save() {
    if (!edit) return
    try {
      const saved = await api.deals.save(edit)
      setDeal(saved)
      setEdit(null)
      toast('Deal saved')
      if (lead.status !== 'Won') onChange(await api.leads.get(lead.id))
      activityChanged()
      window.dispatchEvent(new Event('nextlead:revenue'))
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  async function remove() {
    await api.deals.remove(lead.id)
    setDeal(null)
    setEdit(null)
    window.dispatchEvent(new Event('nextlead:revenue'))
  }

  if (edit) {
    const all = [...new Set([...services, ...edit.services])]
    const toggle = (s: string) =>
      setEdit({
        ...edit,
        services: edit.services.includes(s) ? edit.services.filter((x) => x !== s) : [...edit.services, s]
      })
    const num = (v: string) => Number(v.replace(/\D/g, '')) || 0
    return (
      <div ref={box}>
        <Card className={cn(!deal && 'ring-2 ring-success/40')}>
          <CardHeader
            icon={<BadgeIndianRupee className="h-4 w-4" />}
            title={deal ? 'Edit deal' : 'Record the deal'}
            description="Counts towards revenue on Home."
          />
          <CardBody className="space-y-4">
            <Field label="What you sold">
              <div className="flex flex-wrap gap-1.5">
                {all.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => toggle(s)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-xs font-medium',
                      edit.services.includes(s) ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`One-time (${symbol})`}>
                <Input
                  inputMode="numeric"
                  value={edit.oneTime ? String(edit.oneTime) : ''}
                  placeholder="0"
                  onChange={(e) => setEdit({ ...edit, oneTime: num(e.target.value) })}
                />
              </Field>
              <Field label={`Monthly (${symbol})`}>
                <Input
                  inputMode="numeric"
                  value={edit.monthly ? String(edit.monthly) : ''}
                  placeholder="0"
                  onChange={(e) => setEdit({ ...edit, monthly: num(e.target.value) })}
                />
              </Field>
              <Field label="Start date">
                <Input type="date" value={edit.startDate} onChange={(e) => setEdit({ ...edit, startDate: e.target.value || today() })} />
              </Field>
              <Field label="Months" hint="Empty = ongoing">
                <Input
                  inputMode="numeric"
                  value={edit.months == null ? '' : String(edit.months)}
                  placeholder="Ongoing"
                  disabled={!edit.monthly}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      months: e.target.value.trim() ? num(e.target.value) || 1 : null
                    })
                  }
                />
              </Field>
            </div>
            <Field label="Notes">
              <Input value={edit.notes} placeholder="e.g. 50% advance paid" onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
            </Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setEdit(null)}>
                {deal ? 'Cancel' : 'Later'}
              </Button>
              <Button size="sm" onClick={save} disabled={!edit.oneTime && !edit.monthly}>
                <Check className="h-3.5 w-3.5" /> Save deal
                {lead.status !== 'Won' ? ' (marks Won)' : ''}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
    )
  }

  if (!deal)
    return (
      <Card>
        <CardHeader
          icon={<BadgeIndianRupee className="h-4 w-4" />}
          title="Deal"
          description={lead.status === 'Won' ? 'Add what you sold to see it in revenue.' : 'Record it when they say yes.'}
          action={
            <Button size="sm" variant="outline" onClick={() => setEdit(blank(lead, services))}>
              <Plus className="h-3.5 w-3.5" /> Add
            </Button>
          }
        />
      </Card>
    )

  return (
    <Card>
      <CardHeader
        icon={<BadgeIndianRupee className="h-4 w-4" />}
        title="Deal"
        description={`Since ${new Date(deal.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}
        action={
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={() => setEdit(deal)}>
              Edit
            </Button>
            <Button size="sm" variant="ghost" title="Delete deal" onClick={remove}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-3 pt-0 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-muted p-3">
            <div className="label-caps">One-time</div>
            <div className="mt-1 text-lg font-bold">{money(deal.oneTime)}</div>
          </div>
          <div className="rounded-xl bg-muted p-3">
            <div className="label-caps">Monthly</div>
            <div className="mt-1 text-lg font-bold">{money(deal.monthly)}</div>
            {deal.monthly > 0 && <div className="text-xs text-muted-foreground">{deal.months ? `for ${deal.months} months` : 'ongoing'}</div>}
          </div>
        </div>
        {deal.services.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {deal.services.map((s) => (
              <Badge key={s}>{s}</Badge>
            ))}
          </div>
        )}
        {deal.notes && <p className="text-muted-foreground">{deal.notes}</p>}
      </CardBody>
    </Card>
  )
}
