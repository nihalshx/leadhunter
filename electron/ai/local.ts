// NextLead offline AI: downloads an open model once (checked with SHA-256, resumable) and runs
// it in a background process (llmWorker.ts). The model is unloaded after 10 idle minutes to give
// the laptop its memory back.

import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, net, utilityProcess, type UtilityProcess } from 'electron'
import { getSettings } from '../settings'
import { log } from '../logger'
import { LOCAL_MODELS, recommendModel, type LocalAiStatus, type LocalHardware, type LocalModel } from '@shared/localAi'

const IDLE_UNLOAD_MS = 10 * 60_000
const CONTEXT = 8192

function modelsDir(): string {
  const dir = path.join(app.getPath('userData'), 'models')
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

export function modelInfo(id: string): LocalModel | undefined {
  return LOCAL_MODELS.find((m) => m.id === id)
}

const filePath = (m: LocalModel) => path.join(modelsDir(), m.file)
const partPath = (m: LocalModel) => filePath(m) + '.part'

export function isDownloaded(id: string): boolean {
  const m = modelInfo(id)
  return !!m && fs.existsSync(filePath(m))
}

// ---------- Background process ----------

let worker: UtilityProcess | null = null
let nextId = 1
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
let idleTimer: NodeJS.Timeout | null = null
let chain: Promise<unknown> = Promise.resolve()

/** Set after the engine crashed while loading with the graphics card: use the processor from then on. */
let cpuOnly = false

function startWorker(): UtilityProcess {
  if (worker) return worker
  const w = utilityProcess.fork(path.join(__dirname, 'llm-worker.js'), [], {
    serviceName: 'NextLead offline AI',
    stdio: 'pipe',
    ...(cpuOnly ? { env: { ...process.env, NEXTLEAD_LLM_GPU: 'off' } } : {})
  })
  // The engine's own messages go to NextLead's log (useful when a model won't load).
  const toLog = (buf: Buffer) => {
    for (const line of buf.toString().split('\n')) if (line.trim() && !/prebuilt binary .* not compatible/i.test(line)) log.info(`[offline AI] ${line.trim().slice(0, 300)}`)
  }
  w.stdout?.on('data', toLog)
  w.stderr?.on('data', toLog)
  w.on('message', (msg: { id: number; ok: boolean; result?: unknown; error?: string }) => {
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    if (msg.ok) p.resolve(msg.result)
    else p.reject(new Error(msg.error))
  })
  w.on('exit', (code) => {
    if (code) log.warn(`Offline AI process stopped (code ${code})`)
    for (const p of pending.values()) {
      p.reject(
        new Error(
          'The offline AI stopped while starting. Usually this means not enough free memory — close other programs or choose a smaller model. ' +
            'A few server/workstation processors (Intel Xeon with AMX) are not supported; on those, use Google Gemini (free) or Ollama instead.'
        )
      )
    }
    pending.clear()
    worker = null
  })
  worker = w
  return w
}

function ask<T>(msg: Record<string, unknown>, timeoutMs = 10 * 60_000): Promise<T> {
  const w = startWorker()
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      pending.delete(id)
      reject(new Error('The offline AI took too long to answer.'))
    }, timeoutMs)
    pending.set(id, {
      resolve: (v) => (clearTimeout(t), resolve(v)),
      reject: (e) => (clearTimeout(t), reject(e))
    })
    w.postMessage({ ...msg, id })
  })
}

function scheduleIdleUnload(): void {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    if (worker) {
      log.info('Offline AI idle for 10 minutes: freeing its memory')
      worker.kill()
      worker = null
    }
  }, IDLE_UNLOAD_MS)
  idleTimer.unref?.()
}

/** One request at a time: the model uses most of the laptop's power. */
export function localGenerate(modelId: string, prompt: string, system: string, schema: object | null, maxTokens = 700): Promise<{ text: string; inputTokens: number; outputTokens: number; ms: number }> {
  const run = async () => {
    const m = modelInfo(modelId)
    if (!m || !isDownloaded(modelId)) throw new Error('The offline AI model is not downloaded yet. Download it in Settings → AI models.')
    if (idleTimer) clearTimeout(idleTimer)
    try {
      const loadMsg = { type: 'load', path: filePath(m), contextSize: CONTEXT }
      let loaded: { gpu: string | false; gpuLayers: number; contextSize: number }
      try {
        loaded = await ask(loadMsg, 5 * 60_000)
      } catch (err) {
        // A graphics driver can crash the engine (as Yogurt found): try once more on the processor only.
        if (cpuOnly || worker) throw err
        cpuOnly = true
        log.warn('Offline AI crashed while loading; trying again on the processor only')
        loaded = await ask(loadMsg, 5 * 60_000)
      }
      return await ask<{ text: string; inputTokens: number; outputTokens: number; ms: number }>({ type: 'generate', prompt, system, schema, maxTokens }).then((r) => {
        log.info(`Offline AI (${m.name}, ${loaded.gpu || 'processor'}): ${r.outputTokens} tokens in ${(r.ms / 1000).toFixed(1)} s`)
        return r
      })
    } finally {
      scheduleIdleUnload()
    }
  }
  const p = chain.then(run, run)
  chain = p.catch(() => undefined)
  return p
}

// ---------- The computer ----------

let gpuCache: { gpu: string | false; gpuNames: string[] } | null = null

export async function hardware(): Promise<LocalHardware> {
  let freeDiskGB = 0
  try {
    const st = fs.statfsSync(modelsDir())
    freeDiskGB = (st.bavail * st.bsize) / 1e9
  } catch {
    /* unknown */
  }
  if (!gpuCache) {
    try {
      gpuCache = await ask<{ gpu: string | false; gpuNames: string[] }>({ type: 'info' }, 60_000)
      scheduleIdleUnload()
    } catch {
      gpuCache = { gpu: false, gpuNames: [] }
    }
  }
  return {
    totalRamGB: Math.round((os.totalmem() / 1e9) * 10) / 10,
    freeDiskGB: Math.round(freeDiskGB * 10) / 10,
    gpu: gpuCache.gpu,
    gpuNames: gpuCache.gpuNames,
    cpuCores: os.availableParallelism?.() ?? os.cpus().length
  }
}

// ---------- Downloads ----------

const downloads = new Map<string, { bytes: number; abort: AbortController }>()
let lastError: string | null = null

function emit(): void {
  void localStatus().then((s) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed() && /^(file|http):/.test(w.webContents.getURL())) w.webContents.send('localai:status', s)
    }
  })
}

export async function localStatus(): Promise<LocalAiStatus> {
  let hw: LocalHardware | null = null
  try {
    hw = await hardware()
  } catch {
    hw = null
  }
  const rec = hw ? recommendModel(hw) : null
  return {
    hardware: hw,
    error: lastError,
    models: LOCAL_MODELS.map((m) => {
      const dl = downloads.get(m.id)
      let partial = 0
      try {
        partial = fs.statSync(partPath(m)).size
      } catch {
        /* none */
      }
      const downloaded = isDownloaded(m.id)
      const warning = !hw
        ? null
        : m.minRamGB > hw.totalRamGB + 0.5
          ? `Needs about ${m.minRamGB} GB memory (this computer has ${Math.round(hw.totalRamGB)} GB)`
          : !downloaded && m.sizeGB + 1 > hw.freeDiskGB
            ? `Needs ${m.sizeGB} GB free disk space (${hw.freeDiskGB} GB free)`
            : null
      return { ...m, downloaded, downloading: !!dl, downloadedBytes: dl?.bytes ?? partial, recommended: rec?.id === m.id, warning }
    })
  }
}

async function sha256(file: string): Promise<string> {
  const hash = crypto.createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    fs.createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })
      .on('data', (c) => hash.update(c))
      .on('end', () => resolve())
      .on('error', reject)
  })
  return hash.digest('hex')
}

/** Download a model (resumes a partial file), check its SHA-256, then make it ready. */
export async function downloadModel(id: string): Promise<void> {
  const m = modelInfo(id)
  if (!m?.url) throw new Error('Unknown model.')
  if (isDownloaded(id) || downloads.has(id)) return
  const abort = new AbortController()
  const state = { bytes: 0, abort }
  downloads.set(id, state)
  lastError = null
  emit()
  const part = partPath(m)
  let lastEmit = 0
  try {
    let start = 0
    try {
      start = fs.statSync(part).size
    } catch {
      start = 0
    }
    const res = await net.fetch(m.url, { headers: start ? { Range: `bytes=${start}-` } : {}, signal: abort.signal })
    if (res.status === 416) start = 0 // the partial file is already complete (or wrong): check it below
    else if (!res.ok || !res.body) throw new Error(`The download server answered ${res.status}.`)
    const append = res.status === 206 && start > 0
    if (!append) start = 0
    state.bytes = start
    if (res.status !== 416) {
      const out = fs.createWriteStream(part, { flags: append ? 'a' : 'w' })
      const reader = res.body!.getReader()
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          if (!out.write(value)) await new Promise<void>((r) => out.once('drain', () => r()))
          state.bytes += value.byteLength
          if (Date.now() - lastEmit > 700) {
            lastEmit = Date.now()
            emit()
          }
        }
      } finally {
        await new Promise<void>((r) => out.end(() => r()))
      }
    }
    log.info(`Offline AI model ${m.name} downloaded; checking it…`)
    const sum = await sha256(part)
    if (sum !== m.sha256) {
      fs.rmSync(part, { force: true })
      throw new Error('The downloaded file was damaged (checksum mismatch) and was removed. Please download again.')
    }
    fs.renameSync(part, filePath(m))
    log.info(`Offline AI model ${m.name} ready`)
  } catch (err) {
    if (abort.signal.aborted) log.info(`Download of ${m.name} paused`)
    else {
      lastError = (err as Error).message
      log.warn(`Download of ${m.name} failed`, err)
    }
  } finally {
    downloads.delete(id)
    emit()
  }
}

/** Stop a download; the part already downloaded is kept so it can resume. */
export function cancelDownload(id: string): void {
  downloads.get(id)?.abort.abort()
}

export async function deleteModel(id: string): Promise<void> {
  const m = modelInfo(id)
  if (!m) return
  cancelDownload(id)
  if (worker) {
    worker.kill()
    worker = null
  }
  fs.rmSync(filePath(m), { force: true })
  fs.rmSync(partPath(m), { force: true })
  log.info(`Offline AI model ${m.name} deleted`)
  emit()
}

/** The model chosen in Settings (ai.model while the provider is 'local'). */
export function chosenLocalModel(): LocalModel | undefined {
  const ai = getSettings().ai
  return modelInfo(ai.model)
}

export function stopLocalAi(): void {
  for (const d of downloads.values()) d.abort.abort()
  worker?.kill()
  worker = null
}
