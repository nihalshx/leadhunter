// New-version banner (top of every screen) and Settings → About & updates.

import { useEffect, useState } from 'react'
import { BookOpen, Download, Loader2, RefreshCw, RotateCw, X } from 'lucide-react'
import { openGuide } from '@/components/Onboarding'
import type { UpdateStatus } from '@shared/updates'
import type { AppSettings } from '@shared/settings'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Switch } from '@/components/ui'

export function useUpdates() {
  const [st, setSt] = useState<UpdateStatus | null>(null)
  useEffect(() => {
    void api.updates.status().then(setSt)
    return api.updates.onStatus(setSt)
  }, [])
  return [st, setSt] as const
}

const DISMISS_KEY = 'nextlead-update-dismissed'

export function UpdateBanner() {
  const toast = useToast()
  const [st] = useUpdates()
  const [dismissed, setDismissed] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY)
    } catch {
      return null
    }
  })
  if (!st || !st.version || (st.state !== 'ready' && st.state !== 'available') || dismissed === st.version) return null

  const dismiss = () => {
    setDismissed(st.version)
    try {
      localStorage.setItem(DISMISS_KEY, st.version!)
    } catch {
      /* ignore */
    }
  }
  const restart = async () => {
    const r = await api.updates.install()
    if (!r.ok) toast(r.message, 'error')
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-primary px-6 py-2 text-sm text-primary-foreground">
      <span className="font-medium">
        {st.state === 'ready' ? `NextLead ${st.version} is ready.` : `NextLead ${st.version} is available (you have ${st.current}).`}
      </span>
      <span className="opacity-80">{st.state === 'ready' ? 'Restart to install it — takes a few seconds, your data stays.' : 'Download it and install over this one — your data stays.'}</span>
      <span className="ml-auto flex items-center gap-2">
        {st.state === 'ready' ? (
          <Button size="sm" variant="outline" className="h-7 border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10" onClick={restart}>
            <RotateCw className="h-3.5 w-3.5" /> Restart to update
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="h-7 border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10" onClick={() => api.updates.openDownload()}>
            <Download className="h-3.5 w-3.5" /> Download
          </Button>
        )}
        <button type="button" title="Later" className="cursor-pointer rounded p-1 opacity-70 hover:opacity-100" onClick={dismiss}>
          <X className="h-4 w-4" />
        </button>
      </span>
    </div>
  )
}

function describe(st: UpdateStatus): string {
  switch (st.state) {
    case 'disabled':
      return 'Updates are checked only in the installed app.'
    case 'checking':
      return 'Checking for a new version…'
    case 'none':
      return 'You have the latest version.'
    case 'available':
      return `NextLead ${st.version} is available. Download it from the website and install it over this one — your leads and settings stay.`
    case 'downloading':
      return `Downloading NextLead ${st.version}… ${st.percent ?? 0}%`
    case 'ready':
      return `NextLead ${st.version} is downloaded. Restart to install it (or it installs next time you quit).`
    case 'error':
      return st.error ?? 'The update check failed.'
    default:
      return 'Not checked yet.'
  }
}

type Updater = <S extends keyof AppSettings>(section: S, value: Partial<AppSettings[S]> | AppSettings[S]) => void

export function AboutUpdatesTab({ s, update }: { s: AppSettings; update: Updater }) {
  const toast = useToast()
  const [st, setSt] = useUpdates()
  const [busy, setBusy] = useState(false)
  if (!st) return null
  return (
    <Card>
      <CardHeader
        title={`NextLead ${st.current}`}
        description="by Codifykit. Your leads, notes and settings stay when you update."
        action={
          <Button size="sm" variant="outline" onClick={openGuide} title="Walk through the setup guide again">
            <BookOpen className="h-4 w-4" /> Open guide
          </Button>
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm">
          {st.state === 'checking' || st.state === 'downloading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4 text-muted-foreground" />}
          <span className="min-w-0 flex-1">{describe(st)}</span>
          {st.state === 'ready' && (
            <Button size="sm" onClick={async () => {
              const r = await api.updates.install()
              if (!r.ok) toast(r.message, 'error')
            }}>
              <RotateCw className="h-3.5 w-3.5" /> Restart to update
            </Button>
          )}
          {st.state === 'available' && (
            <Button size="sm" onClick={() => api.updates.openDownload()}>
              <Download className="h-3.5 w-3.5" /> Download
            </Button>
          )}
          {st.state !== 'disabled' && st.state !== 'ready' && st.state !== 'downloading' && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || st.state === 'checking'}
              onClick={async () => {
                setBusy(true)
                try {
                  setSt(await api.updates.check())
                } finally {
                  setBusy(false)
                }
              }}
            >
              Check now
            </Button>
          )}
        </div>
        {st.checkedAt && <p className="text-xs text-muted-foreground">Last checked {new Date(st.checkedAt).toLocaleString()}</p>}
        <Switch
          checked={s.updates.auto}
          onChange={(v) => update('updates', { auto: v })}
          label={st.manual ? 'Check for new versions automatically (every few hours)' : 'Download new versions automatically (installs when you restart)'}
        />
        <p className="text-xs text-muted-foreground">
          {st.manual
            ? 'On Mac, Apple only lets apps from a paid developer account update themselves, so NextLead tells you and you download the new version.'
            : 'NextLead never restarts by itself and never during a running search.'}
        </p>
      </CardBody>
    </Card>
  )
}
