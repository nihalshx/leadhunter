import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, Download, FileSpreadsheet, FolderOpen, Loader2 } from 'lucide-react'
import type { ExportOptions, ExportResult } from '@shared/export'
import type { JobView } from '@shared/jobs'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Select } from '@/components/ui'
import { SheetsExportCard } from '@/components/Sheets'

/** Strip Electron's "Error invoking remote method…" prefix from error messages. */
export function cleanError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

export function useExportRunner() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<ExportResult | null>(null)
  const run = async (opts: ExportOptions) => {
    setBusy(true)
    try {
      const res = await api.export.run(opts)
      if (res.filePath) {
        setLast(res)
        toast(`Saved ${res.rows} leads`)
      }
      return res
    } catch (err) {
      toast(cleanError(err), 'error')
      return null
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, last }
}

export function ExportDone({ result }: { result: ExportResult }) {
  if (!result.filePath) return null
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-success/30 bg-success/10 p-4 text-sm">
      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
      <div className="min-w-0 flex-1">
        <div className="font-medium">Saved {result.rows} leads</div>
        <div className="truncate text-xs text-muted-foreground">{result.filePath}</div>
      </div>
      <Button size="sm" onClick={() => api.export.openFile(result.filePath!)}>
        <FileSpreadsheet className="h-3.5 w-3.5" /> Open file
      </Button>
      <Button size="sm" variant="outline" onClick={() => api.export.showInFolder(result.filePath!)}>
        <FolderOpen className="h-3.5 w-3.5" /> Show in folder
      </Button>
    </div>
  )
}

export function ExportPage() {
  const [params] = useSearchParams()
  const [jobs, setJobs] = useState<JobView[]>([])
  const [scope, setScope] = useState<'all' | 'search'>(params.get('search') ? 'search' : 'all')
  const [searchId, setSearchId] = useState<number | null>(params.get('search') ? Number(params.get('search')) : null)
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx')
  const [onlyCallable, setOnlyCallable] = useState(false)
  const [highQualityOnly, setHighQualityOnly] = useState(false)
  const [bigCompaniesOnly, setBigCompaniesOnly] = useState(false)
  const [skipClosed, setSkipClosed] = useState(false)
  const [minScore, setMinScore] = useState(0)
  const [count, setCount] = useState<number | null>(null)
  const { run, busy, last } = useExportRunner()

  useEffect(() => {
    api.jobs.list().then((list) => {
      setJobs(list)
      if (searchId == null && list[0]) setSearchId(list[0].id)
    })
  }, [])

  const opts: ExportOptions | null = useMemo(() => {
    if (scope === 'search' && searchId == null) return null
    return {
      scope: scope === 'search' ? { kind: 'search', searchId: searchId! } : { kind: 'all' },
      format,
      onlyCallable,
      skipClosed,
      minScore,
      highQualityOnly,
      bigCompaniesOnly
    }
  }, [scope, searchId, format, onlyCallable, skipClosed, minScore, highQualityOnly, bigCompaniesOnly])

  useEffect(() => {
    if (!opts) return setCount(null)
    api.export.count(opts).then(setCount)
  }, [opts])

  return (
    <>
      <PageHeader title="Export" description="Save your leads as an Excel file. It also opens in Google Sheets (File → Import → Upload)." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader title="What to export" />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['all', 'All leads'],
                  ['search', 'One search']
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setScope(v)}
                  className={cn('cursor-pointer rounded-lg border p-3 text-left text-sm font-medium', scope === v ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted')}
                >
                  {label}
                </button>
              ))}
            </div>
            {scope === 'search' && (
              <Field label="Search">
                <Select value={searchId ?? ''} onChange={(e) => setSearchId(Number(e.target.value))}>
                  {jobs.map((j) => (
                    <option key={j.id} value={j.id}>
                      {j.niche} — {j.locationText} ({j.counts.kept} leads)
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <p className="text-xs text-muted-foreground">
              To export a filtered list, filter it on the <b>Leads</b> screen and click <b>Export these</b> there.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={highQualityOnly} onChange={(e) => setHighQualityOnly(e.target.checked)} /> Only high-quality leads (open, callable, established, not a chain)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={bigCompaniesOnly} onChange={(e) => setBigCompaniesOnly(e.target.checked)} /> Only big and mid-size companies (biggest first)
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyCallable} onChange={(e) => setOnlyCallable(e.target.checked)} /> Only leads with a phone number
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={skipClosed} onChange={(e) => setSkipClosed(e.target.checked)} /> Leave out Won, Lost and Not interested
            </label>
            <Field label="Minimum opportunity score" hint="0 = everything">
              <Input type="number" min={0} max={100} value={minScore} onChange={(e) => setMinScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
            </Field>
          </CardBody>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="File type" />
            <CardBody className="space-y-3">
              {(
                [
                  ['xlsx', 'Excel (.xlsx)', 'Recommended. 3 sheets: Call List (with Status dropdown, Call & WhatsApp links and colours), Full Details, Summary.'],
                  ['csv', 'CSV (.csv)', 'Plain table of the Call List. For other tools; no colours or dropdowns.']
                ] as const
              ).map(([v, label, hint]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setFormat(v)}
                  className={cn('block w-full cursor-pointer rounded-lg border p-3 text-left', format === v ? 'border-primary bg-accent' : 'hover:bg-muted')}
                >
                  <div className="text-sm font-medium">{label}</div>
                  <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
                </button>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardBody className="flex items-center justify-between gap-4">
              <div className="text-sm">
                <div className="text-2xl font-semibold tabular-nums">{count ?? '–'}</div>
                <div className="text-muted-foreground">leads will be exported</div>
              </div>
              <Button onClick={() => opts && run(opts)} disabled={busy || !opts || !count}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Save file…
              </Button>
            </CardBody>
          </Card>
          {last && <ExportDone result={last} />}
          <SheetsExportCard />
        </div>
      </div>
    </>
  )
}
