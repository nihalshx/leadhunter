// Settings → Exclusion list: rules for leads that must never be pitched.
import { useEffect, useRef, useState } from 'react'
import { Trash2, Upload } from 'lucide-react'
import { EXCLUSION_LABELS, type ExclusionKind, type ExclusionRule } from '@shared/exclusions'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Input, Select } from '@/components/ui'

const ADDABLE: ExclusionKind[] = ['keyword', 'phone', 'domain']
const PLACEHOLDER: Record<string, string> = { keyword: 'e.g. Apollo (whole word)', phone: 'e.g. 98470 11202', domain: 'e.g. apollohospitals.com' }

export function ExclusionsTab() {
  const toast = useToast()
  const [rules, setRules] = useState<ExclusionRule[]>([])
  const [counts, setCounts] = useState({ rules: 0, excludedLeads: 0 })
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<ExclusionKind>('keyword')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const refresh = () => {
    void api.exclusions.list(search).then(setRules)
    void api.exclusions.counts().then(setCounts)
  }
  useEffect(refresh, [search])

  const add = async () => {
    const r = await api.exclusions.add(kind, value, reason || null)
    if (!r.added) toast(kind === 'phone' ? 'That phone number could not be read, or is already on the list' : 'Already on the list, or empty', 'error')
    else toast(`Added · ${r.excludedLeads} lead${r.excludedLeads === 1 ? '' : 's'} now excluded`)
    setValue('')
    refresh()
  }
  const importFile = async (f: File) => {
    const r = await api.exclusions.import(await f.text(), `Imported from ${f.name}`)
    toast(`Imported ${r.phones} phone numbers and ${r.domains} websites${r.skipped ? ` (${r.skipped} already on the list)` : ''} · ${r.excludedLeads} leads excluded`)
    refresh()
  }

  return (
    <Card className="mb-6">
      <CardHeader
        title="Exclusion list (never pitch)"
        description="Current clients, chains, franchises and do-not-call numbers. Matching leads are hidden from Leads, the Call tracker, sequences, Telegram/webhooks, exports, Google Sheets and AI apps. Nothing is deleted; remove a rule to bring them back."
      />
      <CardBody className="space-y-4">
        <p className="text-sm text-muted-foreground">
          {counts.rules} rule{counts.rules === 1 ? '' : 's'} · {counts.excludedLeads} lead{counts.excludedLeads === 1 ? '' : 's'} excluded
        </p>
        <div className="flex flex-wrap items-end gap-2">
          <Select className="w-44" value={kind} onChange={(e) => setKind(e.target.value as ExclusionKind)}>
            {ADDABLE.map((k) => (
              <option key={k} value={k}>
                {EXCLUSION_LABELS[k]}
              </option>
            ))}
          </Select>
          <Input className="w-64" value={value} placeholder={PLACEHOLDER[kind]} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && value && void add()} />
          <Input className="w-56" value={reason} placeholder="Reason (optional)" onChange={(e) => setReason(e.target.value)} />
          <Button onClick={() => void add()} disabled={!value.trim()}>
            Add
          </Button>
          <Button variant="outline" onClick={() => file.current?.click()} title="A CSV or text file with phone numbers and/or websites">
            <Upload className="h-4 w-4" /> Import do-not-call list…
          </Button>
          <input
            ref={file}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
        </div>
        <Input placeholder="Search rules…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="divide-y rounded-lg border">
          {rules.length === 0 && <p className="p-3 text-sm text-muted-foreground">No rules yet. Use “Exclude…” on a lead, or add one above.</p>}
          {rules.slice(0, 300).map((r) => (
            <div key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="w-36 shrink-0 text-xs text-muted-foreground">{EXCLUSION_LABELS[r.kind]}</span>
              <span className="min-w-0 flex-1 truncate font-medium">{r.kind === 'business' || r.kind === 'client' ? `Lead #${r.value}` : r.value}</span>
              {r.reason && <span className="truncate text-xs text-muted-foreground">{r.reason}</span>}
              <Button
                size="icon"
                variant="ghost"
                title="Remove this rule"
                onClick={async () => {
                  await api.exclusions.remove(r.id)
                  refresh()
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
  )
}
