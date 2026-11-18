// Gemini (free tier) client: JSON-mode calls with validation, rate limiting and quota handling.
// Every AI feature has a template/rules fallback, so the app works without a key.

import fs from 'node:fs'
import { net } from 'electron'
import { GoogleGenAI, ApiError } from '@google/genai'
import type { ZodType } from 'zod'
import { getSecret, getSettings } from '../settings'
import { log } from '../logger'
import { acquire, DailyLimitError, markDailyQuotaExhausted } from './limiter'

export class AiKeyError extends Error {}
export class AiError extends Error {}
export class AiOffError extends Error {}
export { DailyLimitError }

/** Only for automated tests: point the client at a local fake server. */
const TEST_BASE_URL = process.env.LH_GEMINI_BASE_URL

function client(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      // Electron's network stack: follows the computer's proxy settings.
      fetch: ((input: any, init?: any) => net.fetch(input, init)) as any,
      timeout: 90_000,
      retryOptions: { attempts: 1 },
      ...(TEST_BASE_URL ? { baseUrl: TEST_BASE_URL } : {})
    }
  })
}

export async function hasKey(): Promise<boolean> {
  return !!(await getSecret('geminiApiKey'))
}

/** AI mode switched on in the app (Settings / sidebar). */
export function aiEnabled(): boolean {
  return getSettings().ai.enabled !== false
}

/** AI will actually be used: mode on and a key saved. */
export async function aiActive(): Promise<boolean> {
  return aiEnabled() && (await hasKey())
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } }

export function imagePart(file: string): Part | null {
  try {
    return { inlineData: { mimeType: 'image/jpeg', data: fs.readFileSync(file).toString('base64') } }
  } catch {
    return null
  }
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** Classify a Gemini error. */
function classify(err: unknown): 'daily' | 'minute' | 'key' | 'other' {
  const status = err instanceof ApiError ? err.status : (err as any)?.status
  const text = errorText(err)
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(text)) {
    return /PerDay|per day|daily/i.test(text) ? 'daily' : 'minute'
  }
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(text)) return 'key'
  if (status === 400 && /API key/i.test(text)) return 'key'
  return 'other'
}

/** Seconds Google asks us to wait, from "retryDelay": "37s" in the error. */
function retryDelaySec(err: unknown): number {
  const m = errorText(err).match(/retryDelay"?\s*:\s*"?(\d+)s/)
  return m ? Math.min(120, Number(m[1]) + 2) : 45
}

export interface JsonCall<T> {
  label: string
  parts: Part[]
  schema: ZodType<T>
  jsonSchema: object
  shouldStop?: () => boolean
  onWait?: (message: string) => void
}

/**
 * One JSON-mode Gemini request, checked against `schema`.
 * Bad JSON → asked once more, then gives up (AiError). Per-minute 429 → waits and retries (up to 3 times).
 * Daily quota → DailyLimitError. Bad key → AiKeyError.
 */
export async function callJson<T>(call: JsonCall<T>): Promise<T> {
  if (!aiEnabled()) throw new AiOffError('AI mode is off')
  const key = await getSecret('geminiApiKey')
  if (!key) throw new AiKeyError('No Gemini key set')
  const { model } = getSettings().ai
  const ai = client(key)
  let badJson = 0
  let rateLimited = 0
  for (;;) {
    await acquire(call.shouldStop)
    let text: string | undefined
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: call.parts }],
        config: { responseMimeType: 'application/json', responseJsonSchema: call.jsonSchema, temperature: 0.4 }
      })
      text = res.text
    } catch (err) {
      const kind = classify(err)
      if (kind === 'daily') {
        markDailyQuotaExhausted()
        log.warn(`AI daily quota reached (${call.label})`)
        throw new DailyLimitError()
      }
      if (kind === 'key') throw new AiKeyError('Gemini rejected the API key. Check it in Settings → API keys.')
      if (kind === 'minute' && rateLimited < 3) {
        rateLimited++
        const wait = retryDelaySec(err)
        call.onWait?.(`AI is busy (per-minute limit) — waiting ${wait} s…`)
        await new Promise((r) => setTimeout(r, wait * 1000))
        continue
      }
      if (kind === 'minute') {
        throw new AiError('Gemini kept saying "too many requests". Lower the requests per minute in Settings.')
      }
      throw new AiError(`Gemini error: ${errorText(err).slice(0, 300)}`)
    }
    try {
      const cleaned = (text ?? '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
      return call.schema.parse(JSON.parse(cleaned))
    } catch (err) {
      badJson++
      log.warn(`AI returned unusable JSON for ${call.label} (try ${badJson}): ${String(text).slice(0, 200)}`)
      if (badJson >= 2) throw new AiError('The AI answer could not be read (bad JSON) — using the template instead.')
    }
  }
}

/** Settings → "Test key": a tiny request, plus the list of usable Flash models. */
export async function testKey(): Promise<{ ok: boolean; message: string; models: string[] }> {
  const key = await getSecret('geminiApiKey')
  if (!key) return { ok: false, message: 'No key saved yet.', models: [] }
  const ai = client(key)
  const { model } = getSettings().ai
  let models: string[] = []
  try {
    const pager = await ai.models.list({ config: { pageSize: 100 } })
    for await (const m of pager) {
      const name = (m.name ?? '').replace(/^models\//, '')
      if (/gemini/i.test(name) && /flash/i.test(name) && (m.supportedActions ?? ['generateContent']).includes('generateContent')) models.push(name)
    }
    models = [...new Set(models)].sort()
  } catch (err) {
    const kind = classify(err)
    if (kind === 'key') return { ok: false, message: 'Google says this key is not valid. Copy it again from aistudio.google.com.', models: [] }
    log.warn('Listing Gemini models failed', err)
  }
  try {
    await acquire()
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts: [{ text: 'Reply with this JSON only: {"ok": true}' }] }],
      config: { responseMimeType: 'application/json', temperature: 0 }
    })
    const ok = /"ok"\s*:\s*true/.test(res.text ?? '')
    return { ok, message: ok ? `The key works with ${model}.` : `The key works, but ${model} gave an unexpected answer.`, models }
  } catch (err) {
    const kind = classify(err)
    if (kind === 'key') return { ok: false, message: 'Google says this key is not valid. Copy it again from aistudio.google.com.', models }
    if (kind === 'daily') {
      markDailyQuotaExhausted()
      return { ok: true, message: "The key is valid, but today's free AI quota is used up. It resets at midnight US Pacific time (about 12:30–1:30 pm in India).", models }
    }
    if (kind === 'minute') return { ok: true, message: 'The key is valid (Google says: too many requests right now — try again in a minute).', models }
    const msg = errorText(err)
    if (/not found|is not supported|404/i.test(msg)) {
      return { ok: false, message: `The key works, but the model "${model}" was not found. Pick one from the list below.`, models }
    }
    return { ok: false, message: `Could not reach Gemini: ${msg.slice(0, 200)}`, models }
  }
}
