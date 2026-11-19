// Settings → Telegram & webhooks.

import { useEffect, useState } from 'react'
import { Check, Copy, Loader2, Plus, Send, Trash2, Unplug, Webhook } from 'lucide-react'
import type { TelegramStatus, WebhookConfig, WebhookDelivery } from '@shared/integrations'
import { WEBHOOK_EVENTS } from '@shared/integrations'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, Switch } from '@/components/ui'

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5 text-sm leading-relaxed">{children}</div>
    </li>
  )
}

export function TelegramCard({ children }: { children?: React.ReactNode }) {
  const toast = useToast()
  const [st, setSt] = useState<TelegramStatus | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void api.telegram.status().then(setSt)
  }, [])
  // While waiting for you to press Start in Telegram, check every few seconds.
  useEffect(() => {
    if (!st?.pairing) return
    const t = setInterval(() => void api.telegram.status().then(setSt), 3000)
    return () => clearInterval(t)
  }, [st?.pairing?.code])

  async function run<T>(fn: () => Promise<T>, after?: (r: T) => void) {
    setBusy(true)
    try {
      const r = await fn()
      after?.(r)
    } catch (err) {
      toast((err as Error).message, 'error')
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
            <Send className="h-4 w-4" /> Telegram alerts
            {st.paired && (
              <Badge tone="success">
                <Check className="h-3 w-3" /> Connected
              </Badge>
            )}
          </span>
        }
        description="Free. Get your morning plan, schedule results and “Google needs you” alerts on your phone, and send /calls for today’s call list."
        action={
          st.hasToken && (
            <Button size="sm" variant="ghost" onClick={() => run(() => api.telegram.disconnect(), (s) => (setSt(s), toast('Telegram disconnected')))}>
              <Unplug className="h-3.5 w-3.5" /> Disconnect
            </Button>
          )
        }
      />
      <CardBody className="space-y-5">
        {!st.hasToken && (
          <ol className="space-y-4">
            <Step n={1}>
              In Telegram, open{' '}
              <a href="https://t.me/BotFather" target="_blank" rel="noreferrer" className="text-link hover:underline">
                @BotFather
              </a>
              , send <code>/newbot</code>, choose a name (e.g. <i>My NextLead</i>) and a username ending in <code>bot</code>.
            </Step>
            <Step n={2}>
              BotFather replies with a key like <code>123456789:AAH…</code>. Paste it here:
              <div className="mt-2 flex gap-2">
                <Input type="password" autoComplete="off" placeholder="Bot key from @BotFather" value={token} onChange={(e) => setToken(e.target.value)} />
                <Button disabled={busy || !token.trim()} onClick={() => run(() => api.telegram.connect(token), (s) => (setSt(s), setToken('')))}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Connect bot
                </Button>
              </div>
            </Step>
          </ol>
        )}

        {st.hasToken && !st.paired && (
          <div className="space-y-3 rounded-lg border p-4 text-sm">
            <div className="font-medium">Link your Telegram account to @{st.botUsername}</div>
            {st.pairing ? (
              <>
                <p>
                  Open this link on your phone or computer and press <b>Start</b>:{' '}
                  <a href={st.pairing.link} target="_blank" rel="noreferrer" className="text-link hover:underline">
                    {st.pairing.link.replace('https://', '')}
                  </a>
                </p>
                <p className="text-muted-foreground">
                  Or send the code <b className="text-foreground tabular-nums">{st.pairing.code}</b> to @{st.botUsername}. It works for 15 minutes. Only the
                  account that uses it can talk to your bot.
                </p>
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for you in Telegram…
                </p>
              </>
            ) : (
              <Button size="sm" variant="outline" onClick={() => run(() => api.telegram.newCode(), setSt)}>
                Get a new code
              </Button>
            )}
          </div>
        )}

        {st.paired && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>
              Sending to <b>{st.chatName}</b> via @{st.botUsername}
            </span>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api.telegram.test(), (r) => toast(r.message, r.ok ? 'success' : 'error'))}>
              <Send className="h-3.5 w-3.5" /> Send a test
            </Button>
          </div>
        )}
        {st.lastError && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm">{st.lastError}</div>}
        {st.paired && children}
      </CardBody>
    </Card>
  )
}

export function WebhooksCard() {
  const toast = useToast()
  const [hooks, setHooks] = useState<WebhookConfig[] | null>(null)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([])
  const [shown, setShown] = useState<string | null>(null)

  const reloadLog = () => void api.webhooks.deliveries().then(setDeliveries)
  useEffect(() => {
    void api.settings.get().then((s) => setHooks(s.webhooks))
    reloadLog()
  }, [])

  if (!hooks) return null

  const change = (id: string, patch: Partial<WebhookConfig>) => {
    setHooks(hooks.map((h) => (h.id === id ? { ...h, ...patch } : h)))
    setDirty(true)
  }

  async function save(list = hooks!) {
    try {
      setHooks(await api.webhooks.save(list))
      setDirty(false)
      toast('Webhooks saved')
      return true
    } catch (err) {
      toast((err as Error).message, 'error')
      return false
    }
  }

  async function test(h: WebhookConfig) {
    setBusy(h.id)
    try {
      const r = await api.webhooks.test(h)
      toast(r.message, r.ok ? 'success' : 'error')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(null)
      reloadLog()
    }
  }

  async function sendAll(h: WebhookConfig) {
    if (dirty && !(await save())) return
    if (!confirm(`Send every lead in NextLead to “${h.name}” once? Useful to fill a new CRM or sheet.`)) return
    setBusy(h.id)
    try {
      const r = await api.webhooks.sendAll(h.id)
      toast(`Sent ${r.sent} leads${r.failed ? `, ${r.failed} failed` : ''}`, r.failed ? 'error' : 'success')
    } catch (err) {
      toast((err as Error).message, 'error')
    } finally {
      setBusy(null)
      reloadLog()
    }
  }

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            <Webhook className="h-4 w-4" /> Webhooks — send leads to n8n, Make, Zapier…
          </span>
        }
        description="NextLead posts each event as JSON to the address you give: new leads after a search, status changes, logged calls, changes found by re-checks. Build any automation from there."
        action={
          <div className="flex gap-2">
            {dirty && <Button size="sm" onClick={() => save()}>Save webhooks</Button>}
            <Button
              size="sm"
              variant="outline"
              disabled={hooks.length >= 10}
              onClick={async () => {
                setHooks([...hooks, await api.webhooks.create()])
                setDirty(true)
              }}
            >
              <Plus className="h-3.5 w-3.5" /> Add webhook
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {!hooks.length && (
          <p className="text-sm text-muted-foreground">
            In n8n: add a <b>Webhook</b> node (method POST), copy its <b>Production URL</b>, activate the workflow, then click <b>Add webhook</b> here and paste it.
          </p>
        )}
        {hooks.map((h) => (
          <div key={h.id} className={cn('space-y-3 rounded-lg border p-4', !h.enabled && 'opacity-70')}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_1fr]">
              <Field label="Name">
                <Input value={h.name} onChange={(e) => change(h.id, { name: e.target.value })} />
              </Field>
              <Field label="Address (URL)">
                <Input placeholder="https://you.app.n8n.cloud/webhook/…" value={h.url} onChange={(e) => change(h.id, { url: e.target.value })} />
              </Field>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {WEBHOOK_EVENTS.map((ev) => (
                <label key={ev.id} className="flex items-center gap-1.5 text-sm" title={ev.hint}>
                  <input
                    type="checkbox"
                    checked={h.events.includes(ev.id)}
                    onChange={(e) => change(h.id, { events: e.target.checked ? [...h.events, ev.id] : h.events.filter((x) => x !== ev.id) })}
                  />
                  {ev.label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Switch checked={h.enabled} onChange={(v) => change(h.id, { enabled: v })} label={h.enabled ? 'On' : 'Off'} />
              <Button size="sm" variant="outline" disabled={!h.url.trim() || busy === h.id} onClick={() => test(h)}>
                {busy === h.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />} Send test
              </Button>
              <Button size="sm" variant="outline" disabled={!h.url.trim() || busy === h.id} onClick={() => sendAll(h)}>
                Send all leads once
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShown(shown === h.id ? null : h.id)}>
                Signing secret
              </Button>
              <Button
                size="icon"
                variant="ghost"
                title="Remove"
                onClick={() => {
                  if (confirm(`Remove the webhook “${h.name}”?`)) void save(hooks.filter((x) => x.id !== h.id))
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            {shown === h.id && (
              <div className="space-y-1 rounded-md bg-muted p-3 text-xs">
                <p>
                  Each request has the header <code>X-NextLead-Signature: sha256=…</code> — an HMAC-SHA256 of the body with this secret. Check it in your
                  workflow if you want to be sure a request came from your NextLead (optional).
                </p>
                <div className="flex items-center gap-2">
                  <code className="truncate">{h.secret}</code>
                  <Button size="icon" variant="ghost" title="Copy" onClick={() => void navigator.clipboard.writeText(h.secret).then(() => toast('Secret copied'))}>
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        ))}
        {deliveries.length > 0 && (
          <div>
            <div className="mb-1 text-xs font-medium text-muted-foreground">Recent deliveries</div>
            <ul className="max-h-48 divide-y overflow-y-auto rounded-md border text-xs">
              {deliveries.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                  <span className={cn('h-2 w-2 rounded-full', d.ok ? 'bg-success' : 'bg-danger')} />
                  <span className="font-medium">{hooks.find((h) => h.id === d.hookId)?.name ?? 'removed'}</span>
                  <span>{d.event}</span>
                  <span className="text-muted-foreground">{d.ok ? `HTTP ${d.status ?? ''}` : d.error}</span>
                  <span className="ml-auto text-muted-foreground">{new Date(d.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
