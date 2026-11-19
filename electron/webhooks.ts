// Webhooks: send leads to n8n, Make, Zapier or any server you choose (idea from n8n's Nod).
// Each delivery is a JSON POST signed with HMAC-SHA256 (header X-NextLead-Signature), so the
// receiver can check it really came from your NextLead. Failed deliveries are retried 3 times.

import crypto from 'node:crypto'
import { app, net } from 'electron'
import { getDb } from './db'
import { getSettings, saveSettings } from './settings'
import { log } from './logger'
import { onEvent } from './events'
import { loadLeads, type ExportLead } from './export/excel'
import { whatsAppLink } from './phone'
import type { WebhookConfig, WebhookDelivery, WebhookEvent } from '@shared/integrations'

const RETRY_DELAYS_MS = [10_000, 60_000, 300_000]
const MAX_LOG = 200

// ---------- Lead payload ----------

export function leadPayload(l: ExportLead) {
  const p = l.phones[0]
  return {
    id: l.id,
    name: l.name,
    category: l.category,
    area: l.area,
    city: l.city,
    address: l.address,
    phone: p?.e164 ?? null,
    phoneDisplay: p?.display ?? null,
    phoneType: p?.type ?? null,
    whatsappUrl: p && p.type === 'mobile' ? whatsAppLink(p.e164, l.pitchWhatsapp) : null,
    otherPhones: l.phones.slice(1).map((x) => x.e164),
    emails: l.emails,
    website: l.websiteUrl,
    mapsUrl: l.mapsUrl,
    rating: l.rating,
    reviews: l.reviewCount,
    socials: Object.fromEntries(l.socials.map((s) => [s.platform, s.url])),
    score: l.score,
    callable: l.callable,
    problems: l.problems.map((x) => x.text),
    services: l.services,
    pitchCall: l.pitchCall,
    pitchWhatsapp: l.pitchWhatsapp,
    status: l.status,
    followUpDate: l.followUpDate,
    attempts: l.attempts,
    tags: l.tags,
    notes: l.notes,
    addedAt: l.createdAt
  }
}

function leadsById(ids: number[]): Map<number, ExportLead> {
  if (!ids.length) return new Map()
  const leads = loadLeads({ scope: { kind: 'ids', ids, label: 'webhook' }, format: 'xlsx', onlyCallable: false, skipClosed: false, minScore: 0 })
  return new Map(leads.map((l) => [l.id, l]))
}

// ---------- Delivery ----------

function sign(secret: string, body: string): string {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex')
}

function logDelivery(hookId: string, event: string, ok: boolean, status: number | null, error: string | null): void {
  const db = getDb()
  db.prepare('INSERT INTO webhook_deliveries (hook_id, event, ok, status, error) VALUES (?, ?, ?, ?, ?)').run(hookId, event, ok ? 1 : 0, status, error)
  db.prepare('DELETE FROM webhook_deliveries WHERE id NOT IN (SELECT id FROM webhook_deliveries ORDER BY id DESC LIMIT ?)').run(MAX_LOG)
}

async function post(hook: WebhookConfig, event: string, data: unknown): Promise<{ ok: boolean; status: number | null; error: string | null }> {
  const body = JSON.stringify({ event, sentAt: new Date().toISOString(), source: { app: 'NextLead', version: app.getVersion() }, data })
  try {
    const res = await net.fetch(hook.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': `NextLead/${app.getVersion()}`,
        'x-nextlead-event': event,
        'x-nextlead-signature': sign(hook.secret, body)
      },
      body,
      signal: AbortSignal.timeout(20_000)
    })
    const ok = res.status >= 200 && res.status < 300
    return { ok, status: res.status, error: ok ? null : (await res.text().catch(() => '')).slice(0, 200) || `HTTP ${res.status}` }
  } catch (err) {
    return { ok: false, status: null, error: String((err as Error).message ?? err).slice(0, 200) }
  }
}

async function deliver(hook: WebhookConfig, event: string, data: unknown, attempt = 0): Promise<boolean> {
  const r = await post(hook, event, data)
  logDelivery(hook.id, event, r.ok, r.status, r.error)
  if (r.ok) return true
  // Client errors (wrong address, 404…) won't fix themselves; server/network errors get retried.
  const retry = attempt < RETRY_DELAYS_MS.length && (r.status == null || r.status >= 500 || r.status === 429)
  if (retry) setTimeout(() => void deliver(hook, event, data, attempt + 1), RETRY_DELAYS_MS[attempt]).unref?.()
  else log.warn(`Webhook "${hook.name}" failed for ${event}: ${r.error}`)
  return false
}

function hooksFor(event: WebhookEvent): WebhookConfig[] {
  return getSettings().webhooks.filter((h) => h.enabled && h.url && h.events.includes(event))
}

function send(event: WebhookEvent, build: () => unknown[]): void {
  const hooks = hooksFor(event)
  if (!hooks.length) return
  let items: unknown[]
  try {
    items = build()
  } catch (err) {
    log.warn(`Webhook payload for ${event} failed`, err)
    return
  }
  for (const hook of hooks) for (const data of items) void deliver(hook, event, data)
}

// ---------- Settings actions ----------

export function checkWebhookUrl(raw: string): string {
  const url = raw.trim()
  let u: URL
  try {
    u = new URL(url)
  } catch {
    throw new Error('That is not a web address. Paste the full address, e.g. https://you.app.n8n.cloud/webhook/…')
  }
  if (!/^https?:$/.test(u.protocol)) throw new Error('The address must start with https:// (or http:// for a server on your own network).')
  return url
}

export function newWebhook(): WebhookConfig {
  return {
    id: crypto.randomUUID(),
    name: 'n8n',
    url: '',
    events: ['lead.new', 'lead.status_changed'],
    enabled: true,
    secret: crypto.randomBytes(24).toString('base64url')
  }
}

export async function testWebhook(hook: WebhookConfig): Promise<{ ok: boolean; message: string }> {
  const url = checkWebhookUrl(hook.url)
  const sample = getDb().prepare('SELECT id FROM businesses ORDER BY id DESC LIMIT 1').pluck().get() as number | undefined
  const lead = sample ? leadsById([sample]).get(sample) : undefined
  const r = await post({ ...hook, url }, 'test', { message: 'Test from NextLead — if you can read this, the connection works.', lead: lead ? leadPayload(lead) : null })
  logDelivery(hook.id, 'test', r.ok, r.status, r.error)
  if (r.ok) return { ok: true, message: `Delivered (HTTP ${r.status}). Your workflow received a sample lead.` }
  if (r.status === 404) return { ok: false, message: 'The address answered 404 — not found. In n8n, use the Production URL and make sure the workflow is active (or use the Test URL while "Listen for test event" is on).' }
  return { ok: false, message: `Not delivered: ${r.error}` }
}

/** Send all current leads once (e.g. to fill a new CRM). Paced so the receiver isn't flooded. */
export async function sendAllLeads(hookId: string): Promise<{ sent: number; failed: number }> {
  const hook = getSettings().webhooks.find((h) => h.id === hookId)
  if (!hook) throw new Error('That webhook no longer exists.')
  checkWebhookUrl(hook.url)
  const ids = getDb().prepare('SELECT id FROM businesses ORDER BY id').pluck().all() as number[]
  let sent = 0
  let failed = 0
  for (let i = 0; i < ids.length; i += 50) {
    const map = leadsById(ids.slice(i, i + 50))
    for (const l of map.values()) {
      const r = await post(hook, 'lead.new', { reason: 'send all leads', lead: leadPayload(l) })
      if (r.ok) sent++
      else failed++
      if (failed >= 5 && sent === 0) {
        logDelivery(hook.id, 'lead.new (send all)', false, r.status, r.error)
        throw new Error(`Stopped: the address keeps refusing (${r.error}).`)
      }
      await new Promise((res) => setTimeout(res, 150))
    }
  }
  logDelivery(hook.id, `lead.new (send all: ${sent} sent)`, failed === 0, null, failed ? `${failed} failed` : null)
  return { sent, failed }
}

export function listDeliveries(): WebhookDelivery[] {
  return (getDb().prepare('SELECT * FROM webhook_deliveries ORDER BY id DESC LIMIT 50').all() as any[]).map((r) => ({
    id: r.id,
    hookId: r.hook_id,
    event: r.event,
    at: r.at,
    ok: !!r.ok,
    status: r.status,
    error: r.error
  }))
}

export function saveWebhooks(hooks: WebhookConfig[]): WebhookConfig[] {
  const clean = hooks.slice(0, 10).map((h) => ({
    ...h,
    name: (h.name || 'Webhook').trim().slice(0, 60),
    url: h.url.trim() ? checkWebhookUrl(h.url) : '',
    events: h.events.filter((e) => ['lead.new', 'lead.status_changed', 'call.logged', 'lead.changed'].includes(e)) as WebhookEvent[],
    secret: h.secret || crypto.randomBytes(24).toString('base64url')
  }))
  return saveSettings({ webhooks: clean }).webhooks
}

// ---------- Listening ----------

export function initWebhooks(): void {
  onEvent('search.finished', ({ newIds, searchId }) =>
    send('lead.new', () => [...leadsById(newIds).values()].map((l) => ({ searchId, lead: leadPayload(l) })))
  )
  onEvent('lead.status_changed', ({ businessId, from, to }) =>
    send('lead.status_changed', () => {
      const l = leadsById([businessId]).get(businessId)
      return l ? [{ from, to, lead: leadPayload(l) }] : []
    })
  )
  onEvent('call.logged', ({ businessId, outcome, note, followUpDate }) =>
    send('call.logged', () => {
      const l = leadsById([businessId]).get(businessId)
      return l ? [{ call: { outcome, note, followUpDate, at: new Date().toISOString() }, lead: leadPayload(l) }] : []
    })
  )
  onEvent('lead.changed', ({ businessId, kind, text, goodForUs }) =>
    send('lead.changed', () => {
      const l = leadsById([businessId]).get(businessId)
      return l ? [{ change: { kind, text, newReasonToCall: goodForUs }, lead: leadPayload(l) }] : []
    })
  )
}
