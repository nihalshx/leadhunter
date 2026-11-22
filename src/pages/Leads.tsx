import { formatMoney } from '@shared/money'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Sequence } from '@shared/sequences'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type RowSelectionState,
  type SortingState
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, Bookmark, Download, Globe, MapPin, MessageCircle, MessageSquareQuote, Phone, Search, Star, Trash2, Users, X, Ban, FileText } from 'lucide-react'
import { CRM_STATUSES, EMPTY_FILTERS, type LeadFilters, type LeadRow, type SavedView } from '@shared/leads'
import type { AppSettings } from '@shared/settings'
import { useToast } from '@/components/Toast'
import type { JobView } from '@shared/jobs'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ScoreBadge, formatDate, isOverdue, statusTone } from '@/components/Crm'
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select } from '@/components/ui'
import { ExportDone, useExportRunner } from '@/pages/Export'

const col = createColumnHelper<LeadRow>()

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

const columns = [
  col.accessor((r) => r.score ?? -1, {
    id: 'score',
    header: 'Score',
    cell: (info) => <ScoreBadge score={info.row.original.score} />
  }),
  col.accessor('name', {
    header: 'Business',
    cell: (info) => {
      const r = info.row.original
      return (
        <div className="min-w-40 max-w-64">
          <Link to={`/leads/${r.id}`} className="font-medium hover:text-link hover:underline">
            {r.name}
          </Link>
          <div className="text-xs text-muted-foreground">
            {[r.category, r.area ?? r.city, r.emailCount ? `${r.emailCount} email` : null, r.socialCount ? `${r.socialCount} social` : null, r.instagramStatus === 'inactive' ? 'IG inactive' : r.instagramStatus === 'active' ? 'IG active' : null].filter(Boolean).join(' · ') || '—'}
          </div>
        </div>
      )
    }
  }),
  col.accessor('phoneDisplay', {
    header: 'Phone',
    cell: (info) => {
      const r = info.row.original
      if (!r.phoneE164) return <Badge tone="danger">No phone</Badge>
      return (
        <div className="whitespace-nowrap">
          <a href={`tel:${r.phoneE164}`} className="inline-flex items-center gap-1.5 text-sm hover:text-primary">
            <Phone className="h-3.5 w-3.5" /> {r.phoneDisplay}
          </a>
          <div className="text-xs text-muted-foreground">{r.phoneType === 'mobile' ? 'Mobile' : r.phoneType === 'landline' ? 'Landline' : 'Unknown type'}</div>
        </div>
      )
    }
  }),
  col.display({
    id: 'whatsapp',
    header: 'WhatsApp',
    cell: (info) => {
      const r = info.row.original
      if (!r.phoneE164 || r.phoneType !== 'mobile') return <span className="text-xs text-muted-foreground">—</span>
      return (
        <a
          href={`https://wa.me/${r.phoneE164.replace('+', '')}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-md bg-success/15 px-2 py-1 text-xs font-medium text-success hover:bg-success/25"
        >
          <MessageCircle className="h-3.5 w-3.5" /> Chat
        </a>
      )
    }
  }),
  col.accessor('websiteUrl', {
    header: 'Website',
    sortingFn: (a, b) => Number(!!a.original.websiteUrl) - Number(!!b.original.websiteUrl),
    cell: (info) => {
      const url = info.getValue()
      if (!url) return <Badge tone="warning">No website</Badge>
      const r = info.row.original
      return (
        <div className="max-w-44">
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-sm text-link hover:underline">
            <Globe className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{hostname(url)}</span>
          </a>
          <div className="text-xs text-muted-foreground">
            {r.websiteStatus === 'not_checked' && 'Not checked'}
            {r.websiteStatus === 'down' && <span className="text-danger">Not working</span>}
            {r.websiteStatus === 'ok' &&
              [r.mobileFriendly ? null : 'Not mobile-friendly', r.adsState === 'running' ? 'Runs ads' : r.adsState === 'none_found' ? 'No ads found' : null].filter(Boolean).join(' · ')}
          </div>
        </div>
      )
    }
  }),
  col.accessor('rating', {
    header: 'Rating',
    sortUndefined: 'last',
    cell: (info) => {
      const r = info.row.original
      if (r.rating == null) return <span className="text-xs text-muted-foreground">—</span>
      return (
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-sm">
          <Star className="h-3.5 w-3.5 fill-warning text-warning" /> {r.rating.toFixed(1)}
          {r.reviewCount != null && <span className="text-xs text-muted-foreground">({r.reviewCount})</span>}
        </span>
      )
    }
  }),
  col.accessor((r) => r.estimateLow ?? -1, {
    id: 'estimate',
    header: 'Est. monthly gap',
    sortDescFirst: true,
    cell: (info) => {
      const r = info.row.original
      if (r.estimateLow == null || !r.estimateCurrency) return <span className="text-xs text-muted-foreground">—</span>
      return (
        <span className="whitespace-nowrap text-sm" title="Estimate (low end): customers who may be going to nearby competitors each month. Open the lead to see the working.">
          {formatMoney(r.estimateLow, r.estimateCurrency)}+
        </span>
      )
    }
  }),
  col.accessor('status', {
    header: 'Status',
    cell: (info) => <Badge tone={statusTone(info.getValue())}>{info.getValue()}</Badge>
  }),
  col.accessor((r) => r.followUpDate ?? '9999', {
    id: 'followUp',
    header: 'Follow-up',
    cell: (info) => {
      const d = info.row.original.followUpDate
      if (!d) return <span className="text-xs text-muted-foreground">—</span>
      return <span className={cn('text-sm whitespace-nowrap', isOverdue(d) && 'font-medium text-danger')}>{formatDate(d)}</span>
    }
  }),
  col.display({
    id: 'maps',
    header: '',
    cell: (info) =>
      info.row.original.mapsUrl ? (
        <a href={info.row.original.mapsUrl} target="_blank" rel="noreferrer" title="Open in Google Maps" className="text-muted-foreground hover:text-primary">
          <MapPin className="h-4 w-4" />
        </a>
      ) : null
  })
]

function applyFilters(leads: LeadRow[], f: LeadFilters): LeadRow[] {
  const text = f.text.trim().toLowerCase()
  return leads.filter((l) => {
    if (f.searchId != null && !l.searchIds.includes(f.searchId)) return false
    if (f.searchId != null && f.newOnly && !l.newSearchIds.includes(f.searchId)) return false
    if (f.niche && !l.niches.split(',').includes(f.niche)) return false
    if (f.city && (l.city ?? '') !== f.city) return false
    if (f.status && l.status !== f.status) return false
    if (f.scoreMin != null && (l.score ?? 0) < f.scoreMin) return false
    if (f.scoreMax != null && (l.score ?? 0) > f.scoreMax) return false
    if (f.noWebsite && l.websiteUrl) return false
    if (f.websiteNotWorking && l.websiteStatus !== 'down') return false
    if (f.notRunningAds && l.adsState !== 'none_found') return false
    if (f.poorInstagram && !(l.instagramStatus === 'none' || l.instagramStatus === 'inactive' || (l.posterScore != null && l.posterScore <= 6))) return false
    if (f.hasEmail && !l.emailCount) return false
    if (f.mobileOnly && l.phoneType !== 'mobile') return false
    if (f.callableOnly && !l.callable) return false
    if (!f.showExcluded && l.excludedReason) return false
    if (f.recentlyOpened && !l.radarKind) return false
    if (text) {
      const hay = `${l.name} ${l.category ?? ''} ${l.area ?? ''} ${l.city ?? ''} ${l.phoneDisplay ?? ''} ${l.phoneE164 ?? ''} ${l.address ?? ''}`.toLowerCase()
      if (!hay.includes(text)) return false
    }
    return true
  })
}

function describeFilters(f: LeadFilters, jobs: JobView[]): string {
  const job = jobs.find((j) => j.id === f.searchId)
  return [
    job ? `${job.niche} ${job.locationText}` : 'Leads',
    f.niche,
    f.city,
    f.status,
    f.noWebsite && 'no website',
    f.websiteNotWorking && 'website down',
    f.notRunningAds && 'no ads found',
    f.poorInstagram && 'poor Instagram',
    f.hasEmail && 'with email',
    f.mobileOnly && 'mobile',
    f.scoreMin != null && `score ${f.scoreMin}+`,
    f.text && `matching ${f.text}`
  ]
    .filter(Boolean)
    .join(' ')
}

const CHECKS: [keyof LeadFilters, string][] = [
  ['noWebsite', 'No website'],
  ['websiteNotWorking', 'Website not working'],
  ['notRunningAds', 'No ads found'],
  ['poorInstagram', 'Poor / no Instagram'],
  ['hasEmail', 'Has email'],
  ['mobileOnly', 'Mobile only'],
  ['callableOnly', 'Callable only'],
  ['recentlyOpened', 'New businesses (radar)'],
  ['showExcluded', 'Show excluded']
]

export function LeadsPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [leads, setLeads] = useState<LeadRow[] | null>(null)
  const [jobs, setJobs] = useState<JobView[]>([])
  const [filters, setFilters] = useState<LeadFilters>(() => ({
    ...EMPTY_FILTERS,
    searchId: params.get('search') ? Number(params.get('search')) : null,
    newOnly: params.get('new') === '1',
    status: params.get('status') ?? EMPTY_FILTERS.status
  }))
  const [sequences, setSequences] = useState<Sequence[]>([])
  const [views, setViews] = useState<SavedView[]>([])
  const [savingView, setSavingView] = useState(false)
  const [viewName, setViewName] = useState('')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'score', desc: true }])
  const [selection, setSelection] = useState<RowSelectionState>({})
  const exporter = useExportRunner()

  const reload = () => api.leads.list().then(setLeads)
  useEffect(() => {
    void reload()
    api.jobs.list().then(setJobs)
    api.settings.get().then((s) => setViews(s.savedViews as unknown as SavedView[]))
    api.sequences.list().then(setSequences)
    // Refresh while a search is running.
    const off = api.jobs.onUpdate(() => void reload())
    return off
  }, [])

  // Keep ?search= in the address in step with the filter (links from Jobs / Home use it).
  useEffect(() => {
    const id = params.get('search') ? Number(params.get('search')) : null
    const newOnly = params.get('new') === '1'
    setFilters((f) => (f.searchId === id && f.newOnly === newOnly ? f : { ...f, searchId: id, newOnly }))
  }, [params])

  const set = <K extends keyof LeadFilters>(key: K, value: LeadFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }))
    if (key === 'searchId') setParams(value ? { search: String(value) } : {})
    if (key === 'newOnly' && filters.searchId) setParams(value ? { search: String(filters.searchId), new: '1' } : { search: String(filters.searchId) })
  }
  const numOrNull = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v))

  const data = useMemo(() => (leads ? applyFilters(leads, filters) : []), [leads, filters])
  const niches = useMemo(() => [...new Set((leads ?? []).flatMap((l) => l.niches.split(',')).filter(Boolean))].sort(), [leads])
  const cities = useMemo(() => [...new Set((leads ?? []).map((l) => l.city).filter((c): c is string => !!c))].sort(), [leads])
  const activeCount = useMemo(
    () => (Object.keys(EMPTY_FILTERS) as (keyof LeadFilters)[]).filter((k) => filters[k] !== EMPTY_FILTERS[k]).length,
    [filters]
  )

  const allColumns = useMemo(
    () => [
      col.display({
        id: 'select',
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="Select all"
            checked={table.getIsAllRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomeRowsSelected()
            }}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => <input type="checkbox" aria-label="Select" checked={row.getIsSelected()} onChange={row.getToggleSelectedHandler()} />
      }),
      ...columns
    ],
    []
  )

  const table = useReactTable({
    data,
    columns: allColumns,
    state: { sorting, rowSelection: selection },
    getRowId: (r) => String(r.id),
    onSortingChange: setSorting,
    onRowSelectionChange: setSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel()
  })

  // Drop selections that are no longer visible.
  const visibleIds = useMemo(() => new Set(data.map((d) => String(d.id))), [data])
  const selectedIds = Object.keys(selection).filter((id) => selection[id] && visibleIds.has(id)).map(Number)

  async function saveViews(next: SavedView[]) {
    setViews(next)
    await api.settings.save({ savedViews: next as unknown as AppSettings['savedViews'] })
  }
  async function saveCurrentView() {
    const name = viewName.trim()
    if (!name) return
    await saveViews([...views.filter((v) => v.name !== name), { name, filters }])
    setSavingView(false)
    setViewName('')
    toast(`View “${name}” saved`)
  }
  function applyView(v: SavedView) {
    const f = { ...EMPTY_FILTERS, ...v.filters }
    setFilters(f)
    setParams(f.searchId ? { search: String(f.searchId) } : {})
  }

  async function bulkStatus(status: string) {
    if (!status) return
    await api.leads.setStatus(selectedIds, status)
    toast(`${selectedIds.length} lead${selectedIds.length === 1 ? '' : 's'} set to “${status}”`)
    await reload()
  }
  async function bulkSequence(id: number) {
    if (!id) return
    const r = await api.sequences.start(selectedIds, id)
    toast(`${r.started} lead${r.started === 1 ? '' : 's'} put on “${sequences.find((x) => x.id === id)?.name}”${r.skipped ? ` · ${r.skipped} skipped (already closed)` : ''}`)
    void reload()
  }

  async function bulkReviews() {
    const s = await api.reviews.start(selectedIds)
    toast(s.running ? `Reading Google reviews for ${s.total} lead${s.total === 1 ? '' : 's'} in the background` : (s.message ?? 'Could not start'), s.running ? undefined : 'error')
  }

  async function bulkExclude() {
    const reason = window.prompt(`Never pitch these ${selectedIds.length} lead${selectedIds.length === 1 ? '' : 's'}? They are hidden from calls, sequences, alerts and exports (nothing is deleted). Reason (optional):`, '')
    if (reason === null) return
    for (const id of selectedIds) await api.exclusions.excludeLead(id, 'business', reason || null)
    setSelection({})
    toast(`${selectedIds.length} lead${selectedIds.length === 1 ? '' : 's'} added to the never-pitch list`)
    await reload()
  }

  async function bulkDelete() {
    if (!window.confirm(`Delete ${selectedIds.length} lead${selectedIds.length === 1 ? '' : 's'} for good? Their notes, call logs and screenshots are deleted too. This can't be undone.`)) return
    const n = await api.leads.remove(selectedIds)
    setSelection({})
    toast(`Deleted ${n} lead${n === 1 ? '' : 's'}`)
    await reload()
  }

  if (leads && leads.length === 0) {
    return (
      <>
        <PageHeader title="Leads" description="Every business you have found." />
        <EmptyState icon={<Users className="h-5 w-5" />} title="No leads yet">
          Run your first search from <Link to="/search" className="text-link hover:underline">New Search</Link>.
        </EmptyState>
      </>
    )
  }

  const rows = table.getRowModel().rows
  const exportIds = (ids: number[], label: string) =>
    exporter.run({ scope: { kind: 'ids', ids, label }, format: 'xlsx', onlyCallable: false, skipClosed: false, minScore: 0 })

  return (
    <>
      <PageHeader
        title="Leads"
        description={`${rows.length} of ${leads?.length ?? 0} businesses`}
        actions={
          <Button variant="outline" disabled={!rows.length || exporter.busy} onClick={() => exportIds(rows.map((r) => r.original.id), describeFilters(filters, jobs))}>
            <Download className="h-4 w-4" /> Export these {rows.length}
          </Button>
        }
      />
      {exporter.last && (
        <div className="mb-4">
          <ExportDone result={exporter.last} />
        </div>
      )}

      <Card className="mb-4 space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Search name, area, phone…" value={filters.text} onChange={(e) => set('text', e.target.value)} />
          </div>
          <Select className="w-56" value={filters.searchId ?? ''} onChange={(e) => set('searchId', e.target.value ? Number(e.target.value) : null)}>
            <option value="">All searches</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.niche} — {j.locationText}
              </option>
            ))}
          </Select>
          {filters.searchId != null && (
            <label className="flex items-center gap-1.5 text-sm whitespace-nowrap">
              <input type="checkbox" checked={filters.newOnly} onChange={(e) => set('newOnly', e.target.checked)} /> Only new in this search
            </label>
          )}
          <Select className="w-48" value={filters.niche} onChange={(e) => set('niche', e.target.value)}>
            <option value="">Any business type</option>
            {niches.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </Select>
          <Select className="w-36" value={filters.city} onChange={(e) => set('city', e.target.value)}>
            <option value="">Any city</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
          <Select className="w-36" value={filters.status} onChange={(e) => set('status', e.target.value)}>
            <option value="">Any status</option>
            {CRM_STATUSES.map((st) => (
              <option key={st}>{st}</option>
            ))}
          </Select>
          <div className="flex items-center gap-1 text-sm">
            <span className="text-muted-foreground">Score</span>
            <Input className="w-16" placeholder="min" value={filters.scoreMin ?? ''} onChange={(e) => set('scoreMin', numOrNull(e.target.value))} />
            <span className="text-muted-foreground">–</span>
            <Input className="w-16" placeholder="max" value={filters.scoreMax ?? ''} onChange={(e) => set('scoreMax', numOrNull(e.target.value))} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {CHECKS.map(([key, label]) => (
            <label key={key} className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={!!filters[key]} onChange={(e) => set(key, e.target.checked as never)} /> {label}
            </label>
          ))}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {activeCount > 0 && (
              <Button size="sm" variant="ghost" onClick={() => applyView({ name: '', filters: EMPTY_FILTERS })}>
                <X className="h-3.5 w-3.5" /> Clear filters
              </Button>
            )}
            {views.length > 0 && (
              <Select
                className="h-8 w-44"
                value=""
                onChange={(e) => {
                  const v = views.find((x) => x.name === e.target.value)
                  if (v) applyView(v)
                }}
              >
                <option value="">Saved views…</option>
                {views.map((v) => (
                  <option key={v.name}>{v.name}</option>
                ))}
              </Select>
            )}
            {savingView ? (
              <form
                className="flex items-center gap-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void saveCurrentView()
                }}
              >
                <Input autoFocus className="h-8 w-40" placeholder="View name" value={viewName} onChange={(e) => setViewName(e.target.value)} />
                <Button size="sm" type="submit" disabled={!viewName.trim()}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSavingView(false)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <Button size="sm" variant="outline" disabled={!activeCount} onClick={() => setSavingView(true)}>
                <Bookmark className="h-3.5 w-3.5" /> Save view
              </Button>
            )}
          </div>
        </div>
        {views.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">Views:</span>
            {views.map((v) => (
              <span key={v.name} className="inline-flex items-center gap-1 rounded-full border bg-card pr-1 pl-2.5">
                <button type="button" className="cursor-pointer py-0.5 hover:text-primary" onClick={() => applyView(v)}>
                  {v.name}
                </button>
                <button
                  type="button"
                  title="Delete this view"
                  className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-danger"
                  onClick={() => saveViews(views.filter((x) => x.name !== v.name))}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </Card>

      {selectedIds.length > 0 && (
        <div className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-accent px-4 py-2.5 text-sm shadow-sm">
          <b>{selectedIds.length} selected</b>
          <Select className="h-8 w-44" value="" onChange={(e) => bulkStatus(e.target.value)}>
            <option value="">Set status…</option>
            {CRM_STATUSES.map((st) => (
              <option key={st}>{st}</option>
            ))}
          </Select>
          {sequences.length > 0 && (
            <Select className="h-8 w-52" value="" onChange={(e) => bulkSequence(Number(e.target.value))}>
              <option value="">Start follow-up sequence…</option>
              {sequences.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" variant="outline" onClick={bulkReviews} title="Needs a Google login (Settings → Google reviews)">
            <MessageSquareQuote className="h-3.5 w-3.5" /> Read Google reviews
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportIds(selectedIds, `${selectedIds.length} selected leads`)}>
            <Download className="h-3.5 w-3.5" /> Export selected
          </Button>
          <Button
            size="sm"
            variant="outline"
            title="One-page reports (PDF + phone image), made one at a time in the background"
            onClick={async () => {
              const n = await api.scan.bulk(selectedIds)
              toast(`${n} scan report${n === 1 ? '' : 's'} queued — see Jobs → Background work`)
            }}
          >
            <FileText className="h-3.5 w-3.5" /> Make scan reports
          </Button>
          <Button size="sm" variant="outline" onClick={bulkExclude} title="Never pitch: hide from calls, sequences, alerts and exports">
            <Ban className="h-3.5 w-3.5" /> Exclude
          </Button>
          <Button size="sm" variant="danger" onClick={bulkDelete}>
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelection({})}>
            Clear selection
          </Button>
        </div>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b bg-muted/40 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th key={h.id} className="px-3 py-2.5 font-medium whitespace-nowrap">
                    {h.column.getCanSort() ? (
                      <button type="button" onClick={h.column.getToggleSortingHandler()} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                        {flexRender(h.column.columnDef.header, h.getContext())}
                        {h.column.getIsSorted() === 'asc' && <ArrowUp className="h-3 w-3" />}
                        {h.column.getIsSorted() === 'desc' && <ArrowDown className="h-3 w-3" />}
                      </button>
                    ) : (
                      flexRender(h.column.columnDef.header, h.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className={cn('border-b last:border-0 hover:bg-muted/40', row.getIsSelected() && 'bg-accent/50')}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2.5 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={allColumns.length} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  No leads match these filters.{' '}
                  <button type="button" className="cursor-pointer text-link hover:underline" onClick={() => applyView({ name: '', filters: EMPTY_FILTERS })}>
                    Clear filters
                  </button>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </>
  )
}
