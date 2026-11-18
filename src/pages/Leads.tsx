import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, Download, Globe, MapPin, MessageCircle, Phone, Search, Star, Users } from 'lucide-react'
import type { LeadRow } from '@shared/leads'
import type { JobView } from '@shared/jobs'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ScoreBadge, formatDate, isOverdue } from '@/components/Crm'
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
          <Link to={`/leads/${r.id}`} className="font-medium hover:text-primary hover:underline">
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
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-sm text-primary hover:underline">
            <Globe className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{hostname(url)}</span>
          </a>
          <div className="text-xs text-muted-foreground">
            {r.websiteStatus === 'not_checked' && 'Not checked'}
            {r.websiteStatus === 'down' && <span className="text-danger">Not working</span>}
            {r.websiteStatus === 'ok' &&
              [r.mobileFriendly ? null : 'Not mobile-friendly', r.runningAds ? 'Runs ads' : 'No ads'].filter(Boolean).join(' · ')}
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
          <span className="text-xs text-muted-foreground">({r.reviewCount ?? 0})</span>
        </span>
      )
    }
  }),
  col.accessor('status', {
    header: 'Status',
    cell: (info) => <Badge tone="primary">{info.getValue()}</Badge>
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

export function LeadsPage() {
  const [params, setParams] = useSearchParams()
  const [leads, setLeads] = useState<LeadRow[] | null>(null)
  const [jobs, setJobs] = useState<JobView[]>([])
  const [text, setText] = useState('')
  const [onlyNoWebsite, setOnlyNoWebsite] = useState(false)
  const [mobileOnly, setMobileOnly] = useState(false)
  const [sorting, setSorting] = useState<SortingState>([{ id: 'score', desc: true }])
  const searchId = params.get('search') ? Number(params.get('search')) : null
  const exporter = useExportRunner()

  useEffect(() => {
    api.leads.list().then(setLeads)
    api.jobs.list().then(setJobs)
    // Refresh while a search is running.
    const off = api.jobs.onUpdate(() => api.leads.list().then(setLeads))
    return off
  }, [])

  const data = useMemo(() => {
    if (!leads) return []
    return leads.filter(
      (l) =>
        (searchId == null || l.searchIds.includes(searchId)) &&
        (!onlyNoWebsite || !l.websiteUrl) &&
        (!mobileOnly || l.phoneType === 'mobile')
    )
  }, [leads, searchId, onlyNoWebsite, mobileOnly])

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter: text },
    onSortingChange: setSorting,
    onGlobalFilterChange: setText,
    globalFilterFn: (row, _id, value: string) => {
      const r = row.original
      const hay = `${r.name} ${r.category ?? ''} ${r.area ?? ''} ${r.city ?? ''} ${r.phoneDisplay ?? ''} ${r.phoneE164 ?? ''} ${r.address ?? ''}`.toLowerCase()
      return hay.includes(value.toLowerCase())
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel()
  })

  if (leads && leads.length === 0) {
    return (
      <>
        <PageHeader title="Leads" description="Every business you have found." />
        <EmptyState icon={<Users className="h-5 w-5" />} title="No leads yet">
          Run your first search from <Link to="/search" className="text-primary hover:underline">New Search</Link>.
        </EmptyState>
      </>
    )
  }

  const rows = table.getRowModel().rows
  const job = jobs.find((j) => j.id === searchId)
  const exportLabel = [job ? `${job.niche} ${job.locationText}` : 'Leads', onlyNoWebsite && 'no website', mobileOnly && 'mobile', text && `matching ${text}`].filter(Boolean).join(' ')

  return (
    <>
      <PageHeader
        title="Leads"
        description={`${rows.length} of ${leads?.length ?? 0} businesses`}
        actions={
          <Button
            variant="outline"
            disabled={!rows.length || exporter.busy}
            onClick={() =>
              exporter.run({
                scope: { kind: 'ids', ids: rows.map((r) => r.original.id), label: exportLabel },
                format: 'xlsx',
                onlyCallable: false,
                skipClosed: false,
                minScore: 0
              })
            }
          >
            <Download className="h-4 w-4" /> Export these {rows.length}
          </Button>
        }
      />
      {exporter.last && (
        <div className="mb-4">
          <ExportDone result={exporter.last} />
        </div>
      )}
      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search name, area, phone…" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Select
          className="w-64"
          value={searchId ?? ''}
          onChange={(e) => {
            if (e.target.value) setParams({ search: e.target.value })
            else setParams({})
          }}
        >
          <option value="">All searches</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.niche} — {j.locationText}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyNoWebsite} onChange={(e) => setOnlyNoWebsite(e.target.checked)} /> No website
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={mobileOnly} onChange={(e) => setMobileOnly(e.target.checked)} /> Mobile only
        </label>
      </Card>
      <Card className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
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
              <tr key={row.id} className="border-b last:border-0 hover:bg-muted/40">
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-2.5 align-middle">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-muted-foreground">
                  No leads match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </>
  )
}
