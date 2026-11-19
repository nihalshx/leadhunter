// "NextLead offline AI": open models that run inside NextLead (node-llama-cpp), downloaded once.
// The list, download addresses and SHA-256 checksums come from Frigade's Yogurt catalog
// (MIT, https://github.com/FrigadeHQ/yogurt — see THIRD_PARTY_NOTICES.md). The models themselves
// are Apache-2.0 (Gemma 4, Qwen3).

export interface LocalModel {
  id: string
  name: string
  file: string
  url: string
  sha256: string
  sizeGB: number
  /** Memory (RAM) the laptop should have for this model. */
  minRamGB: number
  quality: number
  note: string
}

export const LOCAL_MODELS: LocalModel[] = [
  {
    id: 'qwen3-1.7b',
    name: 'Qwen3 1.7B',
    file: 'Qwen3-1.7B-Q8_0.gguf',
    url: 'https://huggingface.co/Qwen/Qwen3-1.7B-GGUF/resolve/main/Qwen3-1.7B-Q8_0.gguf',
    sha256: '061b54daade076b5d3362dac252678d17da8c68f07560be70818cace6590cb1a',
    sizeGB: 1.83,
    minRamGB: 4,
    quality: 3,
    note: 'Smallest. For laptops with less than 8 GB memory. Simple English pitches.'
  },
  {
    id: 'gemma-4-e2b',
    name: 'Gemma 4 E2B',
    file: 'gemma-4-E2B_q4_0-it.gguf',
    url: 'https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf/resolve/675cff42a74c774d6cb76f76d8eacb49b48c9b93/gemma-4-E2B_q4_0-it.gguf',
    sha256: 'fa401b55b07ee70a54c6dae3903c783a6e65064312529ea57175cb5f8dec6634',
    sizeGB: 3.35,
    minRamGB: 8,
    quality: 5,
    note: 'Good for most laptops (8 GB memory). Many languages.'
  },
  {
    id: 'gemma-4-e4b',
    name: 'Gemma 4 E4B',
    file: 'gemma-4-E4B_q4_0-it.gguf',
    url: 'https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf/resolve/4b4a2c1d584be7264f87aac328a1bc739ce81b6c/gemma-4-E4B_q4_0-it.gguf',
    sha256: '676c35070db6dbe52f93e9c864ee0fba4eddea94b9c875d9cb10daff453fbaee',
    sizeGB: 5.15,
    minRamGB: 16,
    quality: 7,
    note: 'Best balance (16 GB memory). Better pitches in Malayalam, Hindi and Tamil.'
  },
  {
    id: 'gemma-4-26b-a4b',
    name: 'Gemma 4 26B',
    file: 'gemma-4-26B_q4_0-it.gguf',
    url: 'https://huggingface.co/google/gemma-4-26B-A4B-it-qat-q4_0-gguf/resolve/d1c082be9cf3c8a514acf63b8761f4b41935842e/gemma-4-26B_q4_0-it.gguf',
    sha256: '3eca3b8f6d7baf218a7dd6bba5fb59a56ee25fe2d567b6f5f589b4f697eca51d',
    sizeGB: 14.44,
    minRamGB: 32,
    quality: 8,
    note: 'Best quality, for powerful computers (32 GB memory or a graphics card).'
  }
]

export interface LocalHardware {
  totalRamGB: number
  freeDiskGB: number
  /** 'metal' | 'vulkan' | 'cuda' | false (the processor only) */
  gpu: string | false
  gpuNames: string[]
  cpuCores: number
}

export interface LocalModelState extends LocalModel {
  downloaded: boolean
  /** Bytes downloaded so far while downloading (or a partial file waiting to resume). */
  downloadedBytes: number
  downloading: boolean
  recommended: boolean
  /** Why it doesn't fit this laptop (too little memory or disk), or null. */
  warning: string | null
}

export interface LocalAiStatus {
  hardware: LocalHardware | null
  models: LocalModelState[]
  /** A download error to show. */
  error: string | null
}

/** The best model this laptop can run comfortably. */
export function recommendModel(hw: Pick<LocalHardware, 'totalRamGB' | 'freeDiskGB'>, models: LocalModel[] = LOCAL_MODELS): LocalModel {
  const usable = models.filter((m) => m.url && m.minRamGB <= hw.totalRamGB + 0.5 && m.sizeGB + 2 <= hw.freeDiskGB)
  return usable.sort((a, b) => b.quality - a.quality)[0] ?? models[0]
}
