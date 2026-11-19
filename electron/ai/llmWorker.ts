// Runs the offline AI model in its own background process (Electron utility process), the way
// Frigade's Yogurt does: if the model runs out of memory or crashes, NextLead itself keeps going.
// Messages from the main process: info, load, generate, unload.

type Msg =
  | { type: 'info'; id: number }
  | { type: 'load'; id: number; path: string; contextSize: number }
  | { type: 'generate'; id: number; prompt: string; system: string; schema: object | null; maxTokens: number }
  | { type: 'unload'; id: number }

const port = (process as any).parentPort as { on(e: 'message', cb: (e: { data: Msg }) => void): void; postMessage(m: unknown): void }

let llama: any = null
let model: any = null
let context: any = null
let loadedPath = ''
let lib: any = null

async function nl(): Promise<any> {
  lib ??= await import('node-llama-cpp')
  return lib
}

async function getL(): Promise<any> {
  if (llama) return llama
  const { getLlama } = await nl()
  try {
    // NEXTLEAD_LLM_GPU=off: the graphics card crashed the engine before; use the processor only.
    llama = await getLlama(process.env.NEXTLEAD_LLM_GPU === 'off' ? { gpu: false } : undefined)
  } catch {
    llama = await getLlama({ gpu: false })
  }
  return llama
}

async function unload(): Promise<void> {
  try {
    await context?.dispose()
    await model?.dispose()
  } catch {
    /* ignore */
  }
  context = null
  model = null
  loadedPath = ''
}

async function load(path: string, contextSize: number): Promise<{ gpu: string | false; gpuLayers: number; contextSize: number }> {
  if (loadedPath === path && model && context) return { gpu: model.gpuLayers ? llama.gpu : false, gpuLayers: model.gpuLayers, contextSize: context.contextSize }
  await unload()
  const l = await getL()
  // Try the graphics card first; if memory is short, fall back to fewer layers, then the processor only.
  const attempts: Array<Record<string, unknown>> = [{}, { gpuLayers: 0 }]
  let lastErr: unknown
  for (const extra of attempts) {
    try {
      model = await l.loadModel({ modelPath: path, ...extra })
      context = await model.createContext({ contextSize: { min: 2048, max: contextSize } })
      loadedPath = path
      return { gpu: model.gpuLayers ? l.gpu : false, gpuLayers: model.gpuLayers, contextSize: context.contextSize }
    } catch (err) {
      lastErr = err
      await unload()
    }
  }
  throw lastErr
}

async function generate(prompt: string, system: string, schema: object | null, maxTokens: number): Promise<{ text: string; inputTokens: number; outputTokens: number; ms: number }> {
  if (!model || !context) throw new Error('No model loaded')
  const { LlamaChatSession } = await nl()
  const started = Date.now()
  const sequence = context.getSequence()
  try {
    const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: system })
    // A JSON grammar makes the model answer in exactly the shape NextLead needs.
    const grammar = schema ? await llama.createGrammarForJsonSchema(schema as any) : undefined
    const text: string = await session.prompt(prompt, {
      grammar,
      maxTokens,
      temperature: 0.4,
      // Models that "think" first (Qwen3): skip it — slower, and not needed for short messages.
      budgets: { thoughtTokens: 0 }
    })
    return {
      text,
      inputTokens: model.tokenize(system + prompt).length,
      outputTokens: model.tokenize(text).length,
      ms: Date.now() - started
    }
  } finally {
    sequence.dispose()
  }
}

port.on('message', async ({ data }) => {
  try {
    if (data.type === 'info') {
      const l = await getL()
      let vram = { total: 0 }
      try {
        vram = await l.getVramState()
      } catch {
        /* none */
      }
      const names = l.gpu ? await l.getGpuDeviceNames().catch(() => []) : []
      port.postMessage({ id: data.id, ok: true, result: { gpu: l.gpu, gpuNames: names, vramGB: vram.total / 1e9 } })
    } else if (data.type === 'load') {
      port.postMessage({ id: data.id, ok: true, result: await load(data.path, data.contextSize) })
    } else if (data.type === 'generate') {
      port.postMessage({ id: data.id, ok: true, result: await generate(data.prompt, data.system, data.schema, data.maxTokens) })
    } else if (data.type === 'unload') {
      await unload()
      port.postMessage({ id: data.id, ok: true, result: null })
    }
  } catch (err) {
    port.postMessage({ id: data.id, ok: false, error: String((err as Error)?.message ?? err) })
  }
})
