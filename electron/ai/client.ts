// AI client for every supported provider (Settings → AI models): JSON-mode calls with
// validation, rate limiting and quota handling. Google Gemini (free tier) is the default.
// Every AI feature has a template/rules fallback, so the app works without any AI.

import { formatMoney } from '@shared/money'
import fs from 'node:fs'
import { net } from 'electron'
import { GoogleGenAI, ApiError } from '@google/genai'
import type { ZodType } from 'zod'
import { getSecret, getSettings } from '../settings'
import { log } from '../logger'
import { acquire, DailyLimitError, markDailyQuotaExhausted } from './limiter'
import { providerInfo, type AiProviderInfo } from '@shared/aiProviders'
import { BudgetError, checkBudget, recordUsage } from './usage'
import { isDownloaded, localGenerate, localStatus } from './local'
import { notifyAlways } from '../desktop'

export class AiKeyError extends Error {}
export class AiError extends Error {}
export class AiOffError extends Error {}
export { DailyLimitError }

/** Only for automated tests: point a provider at a local fake server. */
const TEST_GEMINI_URL = process.env.LH_GEMINI_BASE_URL
const TEST_ANTHROPIC_URL = process.env.LH_ANTHROPIC_BASE_URL

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } }

export function imagePart(file: string): Part | null {
  try {
    return { inlineData: { mimeType: 'image/jpeg', data: fs.readFileSync(file).toString('base64') } }
  } catch {
    return null
  }
}

// ---------- Which provider ----------

export type AiPurpose = 'text' | 'vision'

/** Pitches and other text use the main provider; picture reviews can use another one. */
export function providerFor(purpose: AiPurpose = 'text'): { p: AiProviderInfo; model: string } {
  const ai = getSettings().ai
  if (purpose === 'vision' && ai.visionProvider && ai.visionProvider !== 'same') {
    const p = providerInfo(ai.visionProvider)
    return { p, model: ai.visionModel.trim() || p.defaultModel }
  }
  const p = providerInfo(ai.provider)
  return { p, model: ai.model.trim() || p.defaultModel }
}

export function currentProvider(): AiProviderInfo {
  return providerFor('text').p
}

function baseUrl(p: AiProviderInfo): string {
  const s = getSettings().ai
  if (p.id === 'ollama') return (s.ollamaUrl || p.baseUrl).replace(/\/+$/, '')
  if (p.id === 'compatible') return s.customUrl.trim().replace(/\/+$/, '')
  if (p.id === 'anthropic' && TEST_ANTHROPIC_URL) return TEST_ANTHROPIC_URL
  return p.baseUrl
}

async function providerKey(p: AiProviderInfo): Promise<string | null> {
  return p.secret ? await getSecret(p.secret) : null
}

/** Ready to use: a key saved (or no key needed for a local / custom server with an address). */
export async function hasKey(purpose: AiPurpose = 'text'): Promise<boolean> {
  const { p, model } = providerFor(purpose)
  if (p.id === 'local') return isDownloaded(model)
  if (p.id === 'ollama') return true
  if (p.id === 'compatible') return !!getSettings().ai.customUrl.trim()
  return !!(await providerKey(p))
}

/** AI mode switched on in the app (Settings / sidebar). */
export function aiEnabled(): boolean {
  return getSettings().ai.enabled !== false
}

/** AI will actually be used: mode on and a provider ready. */
export async function aiActive(): Promise<boolean> {
  return aiEnabled() && (await hasKey())
}

/** The model for picture reviews can read images and is ready (website screenshots, Instagram grids). */
export async function visionReady(): Promise<boolean> {
  return providerFor('vision').p.vision && (await hasKey('vision'))
}

// ---------- Errors ----------

class HttpError extends Error {
  constructor(
    public status: number,
    public body: string,
    public retryAfter: number | null
  ) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`)
  }
}

function errorText(err: unknown): string {
  if (err instanceof HttpError) return err.body
  return err instanceof Error ? err.message : String(err)
}

type ErrorKind = 'daily' | 'minute' | 'key' | 'other'

function classify(err: unknown): ErrorKind {
  const status = err instanceof HttpError ? err.status : err instanceof ApiError ? err.status : (err as any)?.status
  const text = errorText(err)
  if (status === 402 || /insufficient_quota|credit balance|out of credits|billing/i.test(text)) return 'daily'
  if (status === 429 || /RESOURCE_EXHAUSTED|rate.?limit/i.test(text)) {
    return /PerDay|per day|daily|tokens per day|requests per day/i.test(text) ? 'daily' : 'minute'
  }
  if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|PERMISSION_DENIED|invalid.{0,10}api.?key|authentication/i.test(text)) return 'key'
  if (status === 400 && /API key/i.test(text)) return 'key'
  return 'other'
}

function retryDelaySec(err: unknown): number {
  if (err instanceof HttpError && err.retryAfter) return Math.min(120, err.retryAfter + 1)
  const m = errorText(err).match(/retryDelay"?\s*:\s*"?(\d+)s/)
  return m ? Math.min(120, Number(m[1]) + 2) : 45
}

// ---------- Talking to each kind of API ----------

interface Request {
  model: string
  parts: Part[]
  jsonSchema?: object
  temperature: number
}

const JSON_ONLY = 'Reply with one JSON object only — no markdown, no explanation.'

function withSchemaText(parts: Part[], schema?: object): Part[] {
  if (!schema) return parts
  return [...parts, { text: `${JSON_ONLY} It must match this JSON Schema:\n${JSON.stringify(schema)}` }]
}

async function httpJson(url: string, init: RequestInit, timeoutMs = 90_000): Promise<any> {
  let res: Response
  try {
    res = await net.fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (err) {
    throw new AiError(`Could not reach the AI service (${(err as Error).message}). Check the internet connection or the server address.`)
  }
  const text = await res.text()
  if (!res.ok) {
    const ra = Number(res.headers.get('retry-after'))
    throw new HttpError(res.status, text, Number.isFinite(ra) && ra > 0 ? ra : null)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new AiError(`The AI service sent an unexpected answer: ${text.slice(0, 120)}`)
  }
}

function geminiClient(apiKey: string, timeout = 90_000): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      // Electron's network stack: follows the computer's proxy settings.
      fetch: ((input: any, init?: any) => net.fetch(input, init)) as any,
      timeout,
      retryOptions: { attempts: 1 },
      ...(TEST_GEMINI_URL ? { baseUrl: TEST_GEMINI_URL } : {})
    }
  })
}

interface Generated {
  text: string
  inputTokens: number
  outputTokens: number
}

async function generate(p: AiProviderInfo, key: string | null, req: Request): Promise<Generated> {
  if (p.api === 'local') {
    const text = req.parts.map((x) => ('text' in x ? x.text : '')).filter(Boolean).join('\n\n')
    const r = await localGenerate(req.model, text, JSON_ONLY, req.jsonSchema ?? null)
    return { text: r.text, inputTokens: r.inputTokens, outputTokens: r.outputTokens }
  }
  if (p.api === 'gemini') {
    const res = await geminiClient(key ?? '').models.generateContent({
      model: req.model,
      contents: [{ role: 'user', parts: req.parts }],
      config: { responseMimeType: 'application/json', ...(req.jsonSchema ? { responseJsonSchema: req.jsonSchema } : {}), temperature: req.temperature }
    })
    const u = res.usageMetadata
    return { text: res.text ?? '', inputTokens: u?.promptTokenCount ?? 0, outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0) }
  }

  if (p.api === 'anthropic') {
    const content = withSchemaText(req.parts, req.jsonSchema).map((part) =>
      'text' in part
        ? { type: 'text', text: part.text }
        : { type: 'image', source: { type: 'base64', media_type: part.inlineData.mimeType, data: part.inlineData.data } }
    )
    const data = await httpJson(`${baseUrl(p)}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key ?? '', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: req.model, max_tokens: 2000, temperature: req.temperature, system: JSON_ONLY, messages: [{ role: 'user', content }] })
    })
    return {
      text: (data?.content ?? []).filter((c: any) => c?.type === 'text').map((c: any) => c.text).join(''),
      inputTokens: data?.usage?.input_tokens ?? 0,
      outputTokens: data?.usage?.output_tokens ?? 0
    }
  }

  // OpenAI-style /chat/completions (OpenAI, OpenRouter, Groq, DeepSeek, Mistral, xAI, Together, Ollama, …)
  const content = withSchemaText(req.parts, req.jsonSchema).map((part) =>
    'text' in part
      ? { type: 'text', text: part.text }
      : { type: 'image_url', image_url: { url: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}` } }
  )
  const textOnly = content.every((c) => c.type === 'text')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (key) headers.authorization = `Bearer ${key}`
  if (p.id === 'openrouter') {
    headers['HTTP-Referer'] = 'https://nextlead-sand.vercel.app'
    headers['X-Title'] = 'NextLead'
  }
  const body: Record<string, unknown> = {
    model: req.model,
    temperature: req.temperature,
    messages: [
      { role: 'system', content: JSON_ONLY },
      // Plain text where possible: some servers only accept a string for text-only messages.
      { role: 'user', content: textOnly ? content.map((c) => (c as { text: string }).text).join('\n\n') : content }
    ],
    response_format: { type: 'json_object' }
  }
  const url = `${baseUrl(p)}/chat/completions`
  let data: any
  try {
    data = await httpJson(url, { method: 'POST', headers, body: JSON.stringify(body) })
  } catch (err) {
    // Some OpenAI-compatible servers don't know JSON mode: ask again without it.
    if (err instanceof HttpError && err.status === 400 && /response_format|json_object/i.test(err.body)) {
      delete body.response_format
      data = await httpJson(url, { method: 'POST', headers, body: JSON.stringify(body) })
    } else throw err
  }
  const msg = data?.choices?.[0]?.message?.content
  return {
    text: typeof msg === 'string' ? msg : Array.isArray(msg) ? msg.map((m: any) => m?.text ?? '').join('') : '',
    inputTokens: data?.usage?.prompt_tokens ?? 0,
    outputTokens: data?.usage?.completion_tokens ?? 0
  }
}

async function listModels(p: AiProviderInfo, key: string | null): Promise<string[]> {
  if (p.api === 'local') return (await localStatus()).models.filter((m) => m.downloaded).map((m) => m.id)
  if (p.api === 'gemini') {
    const out: string[] = []
    const pager = await geminiClient(key ?? '').models.list({ config: { pageSize: 100 } })
    for await (const m of pager) {
      const name = (m.name ?? '').replace(/^models\//, '')
      if (/gemini/i.test(name) && (m.supportedActions ?? ['generateContent']).includes('generateContent')) out.push(name)
    }
    return [...new Set(out)].sort()
  }
  const headers: Record<string, string> =
    p.api === 'anthropic' ? { 'x-api-key': key ?? '', 'anthropic-version': '2023-06-01' } : key ? { authorization: `Bearer ${key}` } : {}
  const data = await httpJson(`${baseUrl(p)}/models`, { headers }, 30_000)
  const ids: string[] = (data?.data ?? data?.models ?? []).map((m: any) => m?.id ?? m?.name).filter((x: unknown) => typeof x === 'string')
  return [...new Set(ids)].sort().slice(0, 400)
}

// ---------- Budget ----------

let budgetToldMonth = ''
function budgetReachedOnce(err: BudgetError): void {
  if (!(err instanceof BudgetError)) return
  const month = new Date().toISOString().slice(0, 7)
  if (budgetToldMonth === month) return
  budgetToldMonth = month
  log.warn(err.message)
  notifyAlways('AI budget reached', `This month's AI budget (${formatMoney(err.budgetInr, getSettings().agency.currency)}) is used up. New leads get template pitches until next month, or raise the budget in Settings.`, '/settings?tab=AI%20usage%20%26%20budget')
}

// ---------- Voice notes with Gemini ----------

/** Turn a recorded voice note into text with Google Gemini (uses the Gemini key; free tier). */
export async function transcribeWithGemini(base64: string, mimeType: string, language: string): Promise<string> {
  const p = providerInfo('google')
  const key = await getSecret('geminiApiKey')
  if (!key) throw new AiKeyError('Save a free Gemini key in Settings → AI models to use Gemini for voice notes, or switch voice notes to Offline.')
  const ai = getSettings().ai
  const model = ai.provider === 'google' && ai.model.trim() ? ai.model.trim() : p.defaultModel
  await acquire()
  const lang = language === 'auto' ? 'the language it is spoken in' : language[0].toUpperCase() + language.slice(1)
  try {
    const g = await generate(p, key, {
      model,
      temperature: 0,
      jsonSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      parts: [
        { text: `This is a short voice note a salesperson recorded after a phone call. Transcribe it exactly, in ${lang}. Do not add anything. Reply with JSON: {"text": "..."}` },
        { inlineData: { mimeType, data: base64 } }
      ]
    })
    recordUsage({ provider: 'google', model, purpose: 'text', label: 'Voice note', inputTokens: g.inputTokens, outputTokens: g.outputTokens, ok: true })
    const cleaned = g.text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
    return String(JSON.parse(cleaned).text ?? '').trim()
  } catch (err) {
    recordUsage({ provider: 'google', model, purpose: 'text', label: 'Voice note', ok: false, error: errorText(err) })
    if (err instanceof AiError || err instanceof AiKeyError) throw err
    const kind = classify(err)
    if (kind === 'key') throw new AiKeyError('Gemini rejected the API key. Check it in Settings → AI models.')
    if (kind === 'daily' || kind === 'minute') throw new AiError('Gemini is busy or today’s free quota is used up. Try again later, or switch voice notes to Offline.')
    throw new AiError(`Gemini could not transcribe the note: ${errorText(err).slice(0, 160)}`)
  }
}

/**
 * A whole meeting recording → transcript with "Me:" / "Client:" turns, using the free Gemini key.
 * Small files go in the request; bigger ones (about an hour or more) are uploaded to Gemini's
 * file store first and deleted again right after.
 */
export async function transcribeMeetingWithGemini(file: string, mimeType: string, language: string): Promise<string> {
  const p = providerInfo('google')
  const key = await getSecret('geminiApiKey')
  if (!key) throw new AiKeyError('Save a free Gemini key in Settings → AI models to transcribe meetings with Gemini, or switch Voice notes to Offline.')
  const ai = getSettings().ai
  const model = ai.provider === 'google' && ai.model.trim() ? ai.model.trim() : p.defaultModel
  const client = geminiClient(key, 15 * 60_000)
  const lang = language === 'auto' ? 'the language it is spoken in' : language[0].toUpperCase() + language.slice(1)
  const prompt = `This is a recording of a business meeting between the owner of a digital-marketing agency ("Me") and a client. Write the full transcript in ${lang}. Start every new speaker turn on a new line with "Me:" or "Client:" (use "Client 2:" and so on if more people speak). Write only what was said; do not summarise, explain or add anything.`
  await acquire()
  let uploaded: string | null = null
  try {
    const size = fs.statSync(file).size
    let media: any
    if (size <= 14 * 1024 * 1024) {
      media = { inlineData: { mimeType, data: fs.readFileSync(file).toString('base64') } }
    } else {
      const f = await client.files.upload({ file, config: { mimeType } })
      uploaded = f.name ?? null
      let state = f.state
      for (let i = 0; i < 90 && state === 'PROCESSING' && f.name; i++) {
        await new Promise((r) => setTimeout(r, 2000))
        state = (await client.files.get({ name: f.name })).state
      }
      if (state === 'FAILED') throw new AiError('Gemini could not read the recording file.')
      media = { fileData: { fileUri: f.uri, mimeType } }
    }
    const res = await client.models.generateContent({ model, contents: [{ role: 'user', parts: [{ text: prompt }, media] }], config: { temperature: 0 } })
    const u = res.usageMetadata
    recordUsage({ provider: 'google', model, purpose: 'text', label: 'Meeting transcript', inputTokens: u?.promptTokenCount ?? 0, outputTokens: (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0), ok: true })
    return (res.text ?? '').trim()
  } catch (err) {
    recordUsage({ provider: 'google', model, purpose: 'text', label: 'Meeting transcript', ok: false, error: errorText(err) })
    if (err instanceof AiError || err instanceof AiKeyError) throw err
    const kind = classify(err)
    if (kind === 'key') throw new AiKeyError('Gemini rejected the API key. Check it in Settings → AI models.')
    if (kind === 'daily' || kind === 'minute') throw new AiError('Gemini is busy or today’s free quota is used up. Try again later, or switch Voice notes to Offline.')
    throw new AiError(`Gemini could not transcribe the meeting: ${errorText(err).slice(0, 160)}`)
  } finally {
    if (uploaded) await client.files.delete({ name: uploaded }).catch(() => undefined)
  }
}

// ---------- Public API ----------

export interface JsonCall<T> {
  label: string
  /** 'vision' = a picture review (can use its own provider/model). */
  purpose?: AiPurpose
  parts: Part[]
  schema: ZodType<T>
  jsonSchema: object
  shouldStop?: () => boolean
  onWait?: (message: string) => void
}

/**
 * One JSON-mode request to the chosen provider, checked against `schema`.
 * Bad JSON → asked once more, then gives up (AiError). Per-minute limit → waits and retries
 * (up to 3 times). Daily quota / no credits → DailyLimitError. Bad key → AiKeyError.
 */
export async function callJson<T>(call: JsonCall<T>): Promise<T> {
  if (!aiEnabled()) throw new AiOffError('AI mode is off')
  const purpose = call.purpose ?? 'text'
  const { p, model } = providerFor(purpose)
  const key = await providerKey(p)
  if (!(await hasKey(purpose))) throw new AiKeyError(`No ${p.name} key set`)
  if (!model) throw new AiKeyError(`Choose a model for ${p.name} in Settings → AI models.`)
  try {
    checkBudget(p.id, model)
  } catch (err) {
    budgetReachedOnce(err as BudgetError)
    throw err
  }
  let badJson = 0
  let rateLimited = 0
  for (;;) {
    // The offline AI has no quota: no per-minute or per-day counting.
    if (p.id !== 'local') await acquire(call.shouldStop)
    else if (call.shouldStop?.()) throw new Error('stopped')
    let text: string
    try {
      const g = await generate(p, key, { model, parts: call.parts, jsonSchema: call.jsonSchema, temperature: 0.4 })
      text = g.text
      recordUsage({ provider: p.id, model, purpose, label: call.label, inputTokens: g.inputTokens, outputTokens: g.outputTokens, ok: true })
    } catch (err) {
      recordUsage({ provider: p.id, model, purpose, label: call.label, ok: false, error: errorText(err) })
      if (err instanceof AiError) throw err
      const kind = classify(err)
      if (kind === 'daily') {
        markDailyQuotaExhausted()
        log.warn(`AI daily quota / credits used up (${p.name}, ${call.label})`)
        throw new DailyLimitError()
      }
      if (kind === 'key') throw new AiKeyError(`${p.name} rejected the API key. Check it in Settings → AI models.`)
      if (kind === 'minute' && rateLimited < 3) {
        rateLimited++
        const wait = retryDelaySec(err)
        call.onWait?.(`AI is busy (per-minute limit) — waiting ${wait} s…`)
        await new Promise((r) => setTimeout(r, wait * 1000))
        continue
      }
      if (kind === 'minute') throw new AiError(`${p.name} kept saying "too many requests". Lower the requests per minute in Settings.`)
      throw new AiError(`${p.name} error: ${errorText(err).slice(0, 300)}`)
    }
    try {
      const cleaned = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')
      return call.schema.parse(JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned))
    } catch {
      badJson++
      log.warn(`AI returned unusable JSON for ${call.label} (try ${badJson}): ${String(text).slice(0, 200)}`)
      if (badJson >= 2) throw new AiError('The AI answer could not be read (bad JSON) — using the template instead.')
    }
  }
}

/** Settings → "Test": a tiny request, plus the list of models this key can use. */
export async function testKey(purpose: AiPurpose = 'text'): Promise<{ ok: boolean; message: string; models: string[] }> {
  const { p, model } = providerFor(purpose)
  const key = await providerKey(p)
  if (!(await hasKey(purpose))) {
    return {
      ok: false,
      message: p.id === 'compatible' ? 'Enter the server address first.' : p.id === 'local' ? 'Download a model first (see the list above).' : 'No key saved yet.',
      models: []
    }
  }
  let models: string[] = []
  try {
    models = await listModels(p, key)
  } catch (err) {
    if (classify(err) === 'key') return { ok: false, message: `${p.name} says this key is not valid. Copy it again from your ${p.name} account.`, models: [] }
    if (p.id === 'ollama') {
      return { ok: false, message: 'Ollama is not running on this computer. Install it from ollama.com, open it, then try again.', models: [] }
    }
    log.warn(`Listing ${p.name} models failed`, err)
  }
  if (!model) return { ok: models.length > 0, message: 'Connected. Now pick a model from the list below.', models }
  try {
    if (p.id !== 'local') await acquire()
    const g = await generate(p, key, { model, parts: [{ text: 'Reply with this JSON only: {"ok": true}' }], temperature: 0 })
    recordUsage({ provider: p.id, model, purpose: 'test', label: 'Test connection', inputTokens: g.inputTokens, outputTokens: g.outputTokens, ok: true })
    const text = g.text
    const ok = /"ok"\s*:\s*true/.test(text)
    if (p.id === 'local') {
      return { ok, message: ok ? `The offline AI works (${model}). The first answer after a pause takes longer while the model loads.` : `The offline AI answered, but not as expected.`, models }
    }
    return { ok, message: ok ? `Connected to ${p.name} with ${model}.` : `Connected, but ${model} gave an unexpected answer.`, models }
  } catch (err) {
    const kind = classify(err)
    if (kind === 'key') return { ok: false, message: `${p.name} says this key is not valid. Copy it again from your ${p.name} account.`, models }
    if (kind === 'daily') {
      markDailyQuotaExhausted()
      return {
        ok: true,
        message:
          p.id === 'google'
            ? "The key is valid, but today's free AI quota is used up. It resets at midnight US Pacific time (about 12:30–1:30 pm in India)."
            : `The key is valid, but ${p.name} says the quota or credits are used up.`,
        models
      }
    }
    if (kind === 'minute') return { ok: true, message: `The key is valid (${p.name} says: too many requests right now — try again in a minute).`, models }
    const msg = errorText(err)
    if (/not found|does not exist|is not supported|404|model_not_found|unknown model/i.test(msg)) {
      return { ok: false, message: `Connected, but the model "${model}" was not found. Pick one from the list below.`, models }
    }
    return { ok: false, message: `Could not use ${p.name}: ${msg.slice(0, 200)}`, models }
  }
}
