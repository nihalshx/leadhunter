// Google Sheets connection: setup steps (Settings) and the sync card (Export page).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, ExternalLink, Loader2, RefreshCw, Sheet, Unplug } from 'lucide-react'
import type { SheetsStatus } from '@shared/sheets'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Input } from '@/components/ui'

export function useSheets() {
  const [status, setStatus] = useState<SheetsStatus | null>(null)
  useEffect(() => {
    void api.sheets.status().then(setStatus)
    return api.sheets.onChange(setStatus)
  }, [])
  return [status, setStatus] as const
}

function when(iso: string | null): string {
  if (!iso) return 'never'
  const d = new Date(iso)
  const mins = Math.round((Date.now() - d.getTime()) / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
}

export function useSheetsSync() {
  const toast = useToast()
  return async () => {
    try {
      const r = await api.sheets.sync()
      toast(`Google Sheet updated: ${r.rows} leads${r.pulled ? ` · ${r.pulled} changes from the Sheet brought into NextLead` : ''}`)
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
}

/** Connected status line + Sync now / Open Sheet buttons. */
export function SheetsStatusRow({ status }: { status: SheetsStatus }) {
  const sync = useSheetsSync()
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone="success">
          <Check className="h-3 w-3" /> Connected
        </Badge>
        <span className="font-medium">{status.sheetName ?? 'Google Sheet'}</span>
        <span className="text-muted-foreground">
          · last updated {when(status.lastSyncAt)}
          {status.lastSyncAt ? ` (${status.lastRows} leads)` : ''}
        </span>
      </div>
      {status.lastError && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm">{status.lastError}</div>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={sync} disabled={status.syncing}>
          {status.syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {status.syncing ? 'Updating Sheet…' : 'Sync now'}
        </Button>
        {status.sheetUrl && (
          <Button variant="outline" onClick={() => api.sheets.openSheet()}>
            <ExternalLink className="h-4 w-4" /> Open Sheet
          </Button>
        )}
      </div>
    </div>
  )
}

/** Card on the Export page. */
export function SheetsExportCard() {
  const [status] = useSheets()
  if (!status) return null
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Sheet className="h-4 w-4" /> Google Sheets
          </span>
        }
        description="Keep a live copy of your leads in Google Sheets. Status, follow-up date and notes you change in the Sheet come back into NextLead."
      />
      <CardBody>
        {status.connected ? (
          <SheetsStatusRow status={status} />
        ) : (
          <p className="text-sm text-muted-foreground">
            Not connected. Set it up once (about 3 minutes) in{' '}
            <Link to="/settings?tab=Google%20Sheets" className="text-link hover:underline">
              Settings → Google Sheets
            </Link>
            .
          </p>
        )}
      </CardBody>
    </Card>
  )
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5 text-sm leading-relaxed">{children}</div>
    </li>
  )
}

/** Settings → Google Sheets: connection card with step-by-step setup. */
export function SheetsConnectCard() {
  const toast = useToast()
  const [status, setStatus] = useSheets()
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  async function copyScript() {
    try {
      await navigator.clipboard.writeText(await api.sheets.script())
      setCopied(true)
      toast('Script copied. Paste it in Apps Script.')
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast('Could not copy the script', 'error')
    }
  }

  async function connect() {
    setBusy(true)
    try {
      const s = await api.sheets.connect(url)
      setStatus(s)
      setUrl('')
      toast(`Connected to "${s.sheetName}". Click Sync now to fill it.`)
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    setStatus(await api.sheets.disconnect())
    toast('Google Sheet disconnected (the Sheet itself is not deleted)')
  }

  if (!status) return null

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Sheet className="h-4 w-4" /> Google Sheets connection
          </span>
        }
        description="Free. NextLead writes your leads into your own Google Sheet, and reads back Status, Follow-up date and Notes changed there."
        action={
          status.connected ? (
            <Button variant="ghost" size="sm" onClick={disconnect}>
              <Unplug className="h-3.5 w-3.5" /> Disconnect
            </Button>
          ) : undefined
        }
      />
      <CardBody className="space-y-5">
        {status.connected && <SheetsStatusRow status={status} />}
        {!status.connected && (
          <ol className="space-y-4">
            <Step n={1}>
              Create a new Google Sheet and give it a name, e.g. <i>NextLead Leads</i>.{' '}
              <a href="https://sheets.new" target="_blank" rel="noreferrer" className="text-link hover:underline">
                Open a new Sheet
              </a>
            </Step>
            <Step n={2}>
              In the Sheet click <b>Extensions → Apps Script</b>. Delete the code you see there, then paste NextLead's script and click the
              save icon.
              <div className="mt-2">
                <Button size="sm" variant="outline" onClick={copyScript}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy script'}
                </Button>
              </div>
            </Step>
            <Step n={3}>
              Click <b>Deploy → New deployment</b>. Click the gear ⚙ next to "Select type" and pick <b>Web app</b>. Set <b>Execute as: Me</b> and{' '}
              <b>Who has access: Anyone</b>, then <b>Deploy</b>.
            </Step>
            <Step n={4}>
              Google asks for permission: <b>Authorize access</b> → choose your account. If you see "Google hasn't verified this app", click{' '}
              <b>Advanced → Go to … (unsafe)</b> → <b>Allow</b>. This is normal: it's your own script, in your own account.
            </Step>
            <Step n={5}>
              Copy the <b>Web app URL</b> (it ends with <code>/exec</code>), paste it here and click Connect.
              <div className="mt-2 flex gap-2">
                <Input placeholder="https://script.google.com/macros/s/…/exec" value={url} onChange={(e) => setUrl(e.target.value)} />
                <Button onClick={connect} disabled={busy || !url.trim()}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Connect
                </Button>
              </div>
            </Step>
          </ol>
        )}
        {status.connected && (
          <div className="space-y-1.5 border-t pt-4">
            <div className="text-xs font-medium">Moving to a different Sheet?</div>
            <p className="text-xs text-muted-foreground">Disconnect, paste the same script into the new Sheet, deploy it, and connect the new Web app link.</p>
            <Button size="sm" variant="outline" onClick={copyScript}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy script
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
