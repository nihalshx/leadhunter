// Settings → Calendar & AI apps: the calendar link (today's meetings) and read-only access for AI apps (MCP).

import { useEffect, useState } from 'react'
import { Bot, CalendarDays, Check, Copy, Eye, EyeOff, Loader2, RefreshCw, Unplug } from 'lucide-react'
import type { CalendarStatus } from '@shared/calendar'
import type { McpStatus } from '@shared/mcp'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Switch } from '@/components/ui'

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''
}

export function CalendarCard() {
  const toast = useToast()
  const [st, setSt] = useState<CalendarStatus | null>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void api.calendar.status().then(setSt)
  }, [])

  async function connect() {
    setBusy(true)
    try {
      const s = await api.calendar.connect(url)
      setSt(s)
      setUrl('')
      const today = await api.calendar.meetings()
      toast(`Calendar connected — ${today.length} meeting${today.length === 1 ? '' : 's'} today`)
    } catch (err) {
      toast((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error')
    } finally {
      setBusy(false)
    }
  }

  if (!st) return null
  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4" /> Calendar
            {st.connected && (
              <Badge tone="success">
                <Check className="h-3 w-3" /> {st.source}
              </Badge>
            )}
          </span>
        }
        description="Free and read-only. Shows today's meetings on Home and links each one to the lead (by phone number, email or business name)."
        action={
          st.connected && (
            <Button size="sm" variant="ghost" onClick={async () => (setSt(await api.calendar.disconnect()), toast('Calendar disconnected'))}>
              <Unplug className="h-3.5 w-3.5" /> Disconnect
            </Button>
          )
        }
      />
      <CardBody className="space-y-4">
        {st.connected ? (
          <div className="space-y-1 text-sm">
            <div>NextLead reads your calendar every 10 minutes{st.lastSync ? ` (last read ${when(st.lastSync)})` : ''}.</div>
            {st.error && <div className="text-danger">{st.error}</div>}
            <div className="text-xs text-muted-foreground">Tip: put the client's phone number or business name in the meeting title or notes so NextLead can link it.</div>
          </div>
        ) : (
          <>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
              <li>
                <b>Google Calendar:</b> open calendar.google.com on a computer → ⚙ Settings → click your calendar on the left → <i>Integrate calendar</i> → copy{' '}
                <b>Secret address in iCal format</b>.
              </li>
              <li>
                <b>Outlook:</b> Settings → Calendar → Shared calendars → <i>Publish a calendar</i> → copy the <b>ICS</b> link.
              </li>
              <li>
                <b>iPhone / iCloud:</b> icloud.com → Calendar → share icon next to the calendar → <i>Public calendar</i> → copy the link.
              </li>
            </ol>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                className="flex-1"
                placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && url.trim() && void connect()}
              />
              <Button onClick={connect} disabled={!url.trim() || busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Connect
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">The address is stored encrypted on this laptop only. Keep it private — anyone with it can see your calendar.</p>
          </>
        )}
      </CardBody>
    </Card>
  )
}

function CopyBlock({ label, text, copy }: { label: string; text: string; copy: string }) {
  const toast = useToast()
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium text-muted-foreground">{label}</div>
        <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(copy).then(() => toast('Copied'))}>
          <Copy className="h-3.5 w-3.5" /> Copy
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 text-xs leading-relaxed">{text}</pre>
    </div>
  )
}

export function McpCard() {
  const toast = useToast()
  const [st, setSt] = useState<McpStatus | null>(null)
  const [port, setPort] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const s = await api.mcp.status()
    setSt(s)
    setPort(String(new URL(s.url).port))
  }
  useEffect(() => {
    void load()
  }, [])

  async function save(patch: { enabled?: boolean; port?: number }) {
    setBusy(true)
    try {
      await api.settings.save({ mcp: patch })
      // The server starts or stops in the background; give it a moment.
      await new Promise((r) => setTimeout(r, 400))
      await load()
    } finally {
      setBusy(false)
    }
  }

  if (!st) return null
  const token = st.token ?? ''
  const shown = show ? token : token.replace(/./g, '•')
  const claudeCode = `claude mcp add --transport http nextlead ${st.url} --header "Authorization: Bearer ${shown}"`
  const jsonCfg = JSON.stringify({ mcpServers: { nextlead: { url: st.url, headers: { Authorization: `Bearer ${shown}` } } } }, null, 2)
  const desktopCfg = JSON.stringify(
    { mcpServers: { nextlead: { command: 'npx', args: ['-y', 'mcp-remote', st.url, '--header', 'Authorization:${NEXTLEAD_AUTH}'], env: { NEXTLEAD_AUTH: `Bearer ${shown}` } } } },
    null,
    2
  )
  // Copy always copies the real key, even while it is hidden on screen.
  const copyable = (s: string) => (show || !token ? s : s.split(shown).join(token))

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Bot className="h-4 w-4" /> AI apps on this laptop (MCP)
            {st.running ? <Badge tone="success">On — read-only</Badge> : <Badge>Off</Badge>}
          </span>
        }
        description="Let Claude Desktop, Claude Code, Cursor or another MCP app search and read your leads. They can never change, delete or export anything. Only this computer can connect."
      />
      <CardBody className="space-y-5">
        <Switch checked={st.enabled} onChange={(v) => void save({ enabled: v })} label={busy ? 'Saving…' : 'Allow AI apps to read my leads'} />
        {st.error && <div className="text-sm text-danger">{st.error}</div>}
        {st.enabled && (
          <>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="Address">
                <Input readOnly value={st.url} />
              </Field>
              <div className="flex gap-2">
                <Input className="w-24" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, '').slice(0, 5))} aria-label="Port" />
                <Button variant="outline" disabled={busy || !port || Number(port) < 1024 || Number(port) > 65535 || port === String(new URL(st.url).port)} onClick={() => void save({ port: Number(port) })}>
                  Change port
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">Secret key:</span>
              <code className="rounded bg-muted px-2 py-0.5 text-xs">{shown}</code>
              <Button size="sm" variant="ghost" onClick={() => setShow((v) => !v)}>
                {show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {show ? 'Hide' : 'Show'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  if (!confirm('Make a new key? AI apps using the old key will stop working until you paste the new one.')) return
                  setSt(await api.mcp.newToken())
                  toast('New key made')
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" /> New key
              </Button>
            </div>
            {st.lastUse && <div className="text-xs text-muted-foreground">Last used by {st.lastUse.client} on {when(st.lastUse.at)}.</div>}
            <CopyBlock label="Claude Code (paste in a terminal)" text={claudeCode} copy={copyable(claudeCode)} />
            <CopyBlock label="Cursor, Windsurf, VS Code and other apps (mcp.json)" text={jsonCfg} copy={copyable(jsonCfg)} />
            <CopyBlock label="Claude Desktop (Settings → Developer → Edit config; needs Node.js installed)" text={desktopCfg} copy={copyable(desktopCfg)} />
            {!show && <p className="text-xs text-muted-foreground">The Copy buttons copy the real key even while it is hidden.</p>}
            <p className="text-xs text-muted-foreground">
              AI apps can use: search leads, read one lead, pipeline numbers and today's plan. NextLead must be open (or running in the tray) for them to connect.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  )
}
