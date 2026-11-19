// Telegram alerts and webhooks (send leads to n8n, Make, Zapier or your own server).

export type WebhookEvent = 'lead.new' | 'lead.status_changed' | 'call.logged' | 'lead.changed'

export const WEBHOOK_EVENTS: { id: WebhookEvent; label: string; hint: string }[] = [
  { id: 'lead.new', label: 'New lead', hint: 'A search found a business that was not in your list (sent when the search finishes, with score and pitch).' },
  { id: 'lead.status_changed', label: 'Status changed', hint: 'You changed a lead’s status, e.g. to Interested or Meeting set.' },
  { id: 'call.logged', label: 'Call logged', hint: 'You logged a call (outcome and note).' },
  { id: 'lead.changed', label: 'Lead changed', hint: 'A re-check found a new reason to call (website down, stopped ads, Instagram quiet…).' }
]

export interface WebhookConfig {
  id: string
  name: string
  url: string
  events: WebhookEvent[]
  enabled: boolean
  /** Used to sign each delivery (header X-NextLead-Signature: sha256=<hex HMAC of the body>). */
  secret: string
}

export interface WebhookDelivery {
  id: number
  hookId: string
  event: string
  at: string
  ok: boolean
  status: number | null
  error: string | null
}

export interface TelegramStatus {
  /** A bot key is saved. */
  hasToken: boolean
  botUsername: string | null
  /** Paired with your Telegram account. */
  paired: boolean
  chatName: string | null
  /** While waiting for you to press Start in the bot's chat. */
  pairing: { code: string; link: string; expiresAt: string } | null
  lastError: string | null
}
