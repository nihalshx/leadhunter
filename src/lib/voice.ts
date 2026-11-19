// Voice notes: record with the microphone, then turn speech into text — offline (Whisper in a
// worker) or with Gemini, as chosen in Settings → Voice notes.

import type { AppSettings } from '@shared/settings'
import { api } from '@/lib/api'

export interface Recording {
  stop(): Promise<Blob>
  cancel(): void
  /** 0–1 loudness, for the little level meter. */
  level(): number
}

export async function startRecording(): Promise<Recording> {
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false })
  } catch {
    throw new Error('NextLead could not use the microphone. Check that one is connected and allowed (Windows: Settings → Privacy → Microphone; Mac: System Settings → Privacy & Security → Microphone).')
  }
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
  const rec = new MediaRecorder(stream, { mimeType: mime })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const ctx = new AudioContext()
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 512
  ctx.createMediaStreamSource(stream).connect(analyser)
  const buf = new Uint8Array(analyser.fftSize)
  rec.start(250)
  const close = () => {
    stream.getTracks().forEach((t) => t.stop())
    void ctx.close()
  }
  return {
    level() {
      analyser.getByteTimeDomainData(buf)
      let peak = 0
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
      return Math.min(1, peak / 64)
    },
    cancel() {
      rec.onstop = null
      if (rec.state !== 'inactive') rec.stop()
      close()
    },
    stop() {
      return new Promise<Blob>((resolve) => {
        rec.onstop = () => {
          close()
          resolve(new Blob(chunks, { type: 'audio/webm' }))
        }
        rec.stop()
      })
    }
  }
}

/** Decode any recording to 16 kHz mono samples (what Whisper expects). */
async function toPcm16k(blob: Blob): Promise<Float32Array> {
  const ctx = new AudioContext({ sampleRate: 16000 })
  try {
    const audio = await ctx.decodeAudioData(await blob.arrayBuffer())
    if (audio.numberOfChannels === 1) return audio.getChannelData(0)
    const a = audio.getChannelData(0)
    const b = audio.getChannelData(1)
    const out = new Float32Array(a.length)
    for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) / 2
    return out
  } finally {
    void ctx.close()
  }
}

// ---------- Offline (Whisper in a worker) ----------

let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>()
let onProgress: ((loaded: number, total: number) => void) | null = null

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./voiceWorker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const m = e.data
    if (m.type === 'progress') return onProgress?.(m.loaded, m.total)
    const w = waiting.get(m.id)
    if (!w) return
    waiting.delete(m.id)
    if (m.type === 'error') w.reject(new Error(m.error))
    else w.resolve(m.result)
  }
  worker.onerror = (e) => {
    for (const w of waiting.values()) w.reject(new Error(e.message || 'Speech engine error'))
    waiting.clear()
    worker = null
  }
  return worker
}

function askWorker<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    getWorker().postMessage({ ...msg, id }, transfer)
  })
}

/** Download / load the offline speech model ahead of time (Settings → Voice notes). */
export function prepareOfflineModel(model: AppSettings['voice']['model'], progress?: (loaded: number, total: number) => void): Promise<void> {
  onProgress = progress ?? null
  return askWorker<void>({ type: 'load', model })
}

export async function transcribe(blob: Blob, voice: AppSettings['voice'], progress?: (loaded: number, total: number) => void): Promise<string> {
  if (voice.engine === 'gemini') {
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let bin = ''
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return api.ai.transcribe(btoa(bin), 'audio/webm')
  }
  onProgress = progress ?? null
  const pcm = await toPcm16k(blob)
  if (pcm.length < 16000 * 0.4) throw new Error('The recording was too short. Hold the button and speak, then press Stop.')
  return askWorker<string>({ type: 'transcribe', model: voice.model, language: voice.language, audio: pcm }, [pcm.buffer])
}

export async function clearOfflineModels(): Promise<void> {
  worker?.terminate()
  worker = null
  for (const name of await caches.keys()) if (/transformers/i.test(name)) await caches.delete(name)
}

/**
 * A whole meeting, offline. Decoded once, then transcribed in 4-minute pieces so the screen can
 * show progress (and very long meetings don't need one huge request to the speech engine).
 */
export async function transcribeLong(
  blob: Blob,
  voice: AppSettings['voice'],
  onStep: (done: number, total: number) => void,
  onModel?: (loaded: number, total: number) => void
): Promise<string> {
  onProgress = onModel ?? null
  const pcm = await toPcm16k(blob)
  if (pcm.length < 16000) throw new Error('The recording is too short to transcribe.')
  if (pcm.length > 16000 * 60 * 150) throw new Error('This meeting is longer than 2½ hours. Use Gemini for it (Settings → Voice notes).')
  const piece = 16000 * 60 * 4
  const total = Math.ceil(pcm.length / piece)
  const parts: string[] = []
  onStep(0, total)
  for (let i = 0; i < total; i++) {
    const seg = pcm.slice(i * piece, Math.min(pcm.length, (i + 1) * piece))
    const text = await askWorker<string>({ type: 'transcribe', model: voice.model, language: voice.language, audio: seg }, [seg.buffer])
    if (text.trim()) parts.push(text.trim())
    onStep(i + 1, total)
  }
  return parts.join('\n')
}
