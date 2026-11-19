// Offline speech-to-text for voice notes: OpenAI's Whisper (open model) run by Hugging Face's
// transformers.js in a Web Worker, so the screen never freezes. The speech engine files are
// bundled in the app (not loaded from a CDN); the model is downloaded once from Hugging Face and
// kept in the app's cache.

import { env, pipeline } from '@huggingface/transformers'
import ortMjs from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs?url'
import ortWasm from '../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm?url'

env.allowLocalModels = false
env.useBrowserCache = true
const onnx = env.backends.onnx as any
onnx.wasm.wasmPaths = { mjs: new URL(ortMjs, self.location.href).href, wasm: new URL(ortWasm, self.location.href).href }
onnx.wasm.numThreads = 1

const MODELS: Record<string, string> = {
  base: 'onnx-community/whisper-base',
  small: 'onnx-community/whisper-small'
}

let current: { id: string; asr: any } | null = null

async function load(id: string): Promise<any> {
  if (current?.id === id) return current.asr
  const files = new Map<string, { loaded: number; total: number }>()
  const asr = await pipeline('automatic-speech-recognition', MODELS[id] ?? MODELS.base, {
    dtype: { encoder_model: 'fp32', decoder_model_merged: 'q8' } as any,
    device: 'wasm',
    progress_callback: (p: any) => {
      if (p.status === 'progress' && p.file) {
        files.set(p.file, { loaded: p.loaded ?? 0, total: p.total ?? 0 })
        let loaded = 0
        let total = 0
        for (const f of files.values()) (loaded += f.loaded), (total += f.total)
        self.postMessage({ type: 'progress', loaded, total })
      }
    }
  })
  current = { id, asr }
  return asr
}

self.onmessage = async (e: MessageEvent) => {
  const { id, type, model, audio, language } = e.data
  try {
    if (type === 'load') {
      await load(model)
      self.postMessage({ id, type: 'done', result: null })
    } else if (type === 'transcribe') {
      const asr = await load(model)
      const out = await asr(audio as Float32Array, {
        language: language && language !== 'auto' ? language : undefined,
        task: 'transcribe',
        chunk_length_s: 30,
        stride_length_s: 5
      })
      self.postMessage({ id, type: 'done', result: String(Array.isArray(out) ? out.map((o: any) => o.text).join(' ') : out.text).trim() })
    }
  } catch (err) {
    self.postMessage({ id, type: 'error', error: String((err as Error)?.message ?? err) })
  }
}
