// AI providers NextLead can use. The provider list, key formats and default model names
// follow n8n's open-source Nod (Apache-2.0, https://github.com/n8n-io/nod — see
// THIRD_PARTY_NOTICES.md), trimmed to providers that work with a plain API key.
//
// Three ways of talking to them:
//  - 'gemini'    Google's own SDK (free tier, the default)
//  - 'anthropic' Anthropic Messages API
//  - 'openai'    the OpenAI-style /chat/completions API, which almost every other provider
//                (and local Ollama / LM Studio) also speaks

import type { SecretKey } from './settings'

export type AiProviderId =
  | 'local'
  | 'google'
  | 'openai'
  | 'anthropic'
  | 'openrouter'
  | 'groq'
  | 'deepseek'
  | 'mistral'
  | 'xai'
  | 'together'
  | 'ollama'
  | 'compatible'

export interface AiProviderInfo {
  id: AiProviderId
  name: string
  api: 'gemini' | 'anthropic' | 'openai' | 'local'
  /** Where its key is stored (none for local Ollama). */
  secret: SecretKey | null
  baseUrl: string
  /** A sensible starting model (light / cheap); "Test" lists all models the key can use. */
  defaultModel: string
  /** Can read images (needed for website-design and Instagram-poster reviews). */
  vision: boolean
  /** Short plain-English cost note shown in Settings. */
  cost: string
  free: boolean
  keyUrl: string | null
  keyHint: string
}

export const AI_PROVIDERS: AiProviderInfo[] = [
  {
    id: 'local',
    name: 'NextLead offline AI',
    api: 'local',
    secret: null,
    baseUrl: '',
    defaultModel: '',
    vision: false,
    cost: 'Free & private — runs on this laptop after a one-time download (2–5 GB). No key, no limits.',
    free: true,
    keyUrl: null,
    keyHint: 'No key needed'
  },
  {
    id: 'google',
    name: 'Google Gemini',
    api: 'gemini',
    secret: 'geminiApiKey',
    baseUrl: '',
    defaultModel: 'gemini-flash-lite-latest',
    vision: true,
    cost: 'Free tier — no card needed',
    free: true,
    keyUrl: 'https://aistudio.google.com/apikey',
    keyHint: 'Starts with AIza…'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    api: 'openai',
    secret: 'openrouterApiKey',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-6-luna',
    vision: true,
    cost: 'One key for hundreds of models; some are free (names end in :free)',
    free: true,
    keyUrl: 'https://openrouter.ai/keys',
    keyHint: 'Starts with sk-or-…'
  },
  {
    id: 'groq',
    name: 'Groq',
    api: 'openai',
    secret: 'groqApiKey',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'qwen/qwen3.8-27b',
    vision: false,
    cost: 'Free tier with daily limits; very fast',
    free: true,
    keyUrl: 'https://console.groq.com/keys',
    keyHint: 'Starts with gsk_…'
  },
  {
    id: 'ollama',
    name: 'Ollama (on this computer)',
    api: 'openai',
    secret: null,
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'gemma3',
    vision: true,
    cost: 'Free and private — runs on your laptop (needs a strong computer)',
    free: true,
    keyUrl: 'https://ollama.com/download',
    keyHint: 'No key needed'
  },
  {
    id: 'openai',
    name: 'OpenAI (ChatGPT)',
    api: 'openai',
    secret: 'openaiApiKey',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-6-luna',
    vision: true,
    cost: 'Paid per use (prepaid credits)',
    free: false,
    keyUrl: 'https://platform.openai.com/api-keys',
    keyHint: 'Starts with sk-…'
  },
  {
    id: 'anthropic',
    name: 'Anthropic Claude',
    api: 'anthropic',
    secret: 'anthropicApiKey',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-haiku-5-5',
    vision: true,
    cost: 'Paid per use (prepaid credits)',
    free: false,
    keyUrl: 'https://console.anthropic.com/settings/keys',
    keyHint: 'Starts with sk-ant-…'
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    api: 'openai',
    secret: 'deepseekApiKey',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-flash',
    vision: false,
    cost: 'Paid per use, very cheap',
    free: false,
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyHint: 'Starts with sk-…'
  },
  {
    id: 'mistral',
    name: 'Mistral',
    api: 'openai',
    secret: 'mistralApiKey',
    baseUrl: 'https://api.mistral.ai/v1',
    defaultModel: 'mistral-small-latest',
    vision: true,
    cost: 'Free experiment plan, paid for more',
    free: true,
    keyUrl: 'https://console.mistral.ai/api-keys',
    keyHint: ''
  },
  {
    id: 'xai',
    name: 'xAI Grok',
    api: 'openai',
    secret: 'xaiApiKey',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-4.7',
    vision: true,
    cost: 'Paid per use',
    free: false,
    keyUrl: 'https://console.x.ai',
    keyHint: 'Starts with xai-…'
  },
  {
    id: 'together',
    name: 'Together AI',
    api: 'openai',
    secret: 'togetherApiKey',
    baseUrl: 'https://api.together.xyz/v1',
    defaultModel: 'moonshotai/Kimi-K3',
    vision: false,
    cost: 'Paid per use, open models',
    free: false,
    keyUrl: 'https://api.together.ai/settings/api-keys',
    keyHint: ''
  },
  {
    id: 'compatible',
    name: 'Other (OpenAI-compatible)',
    api: 'openai',
    secret: 'compatibleApiKey',
    baseUrl: '',
    defaultModel: '',
    vision: true,
    cost: 'Any service with an OpenAI-style API: LM Studio, Fireworks, Cerebras, Azure, your own server…',
    free: false,
    keyUrl: null,
    keyHint: 'Leave empty if the service needs no key'
  }
]

export function providerInfo(id: string | undefined): AiProviderInfo {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0]
}

// Key format check (adapted from Nod's src/shared/model-keys.ts, Apache-2.0).
const KEY_FORMATS: { prefix: string; providers: AiProviderId[]; name: string }[] = [
  { prefix: 'sk-ant-', providers: ['anthropic'], name: 'Anthropic Claude' },
  { prefix: 'sk-or-', providers: ['openrouter'], name: 'OpenRouter' },
  { prefix: 'sk-proj-', providers: ['openai'], name: 'OpenAI' },
  { prefix: 'AIza', providers: ['google'], name: 'Google Gemini' },
  { prefix: 'gsk_', providers: ['groq'], name: 'Groq' },
  { prefix: 'xai-', providers: ['xai'], name: 'xAI Grok' }
]

/** A plain-English problem with a pasted key, or undefined when it looks fine. */
export function aiKeyError(provider: AiProviderId, key: string): string | undefined {
  if (provider === 'compatible' || provider === 'ollama') return
  const value = key.trim()
  if (value.length < 8 || value.length > 32000) return 'Paste the complete API key from your provider.'
  if (/[\s\x00-\x1f\x7f-\x9f]/.test(value)) return 'API keys cannot contain spaces or line breaks. Paste the key again.'
  const format = KEY_FORMATS.find(({ prefix }) => value.startsWith(prefix))
  if (format && value.length < format.prefix.length + 8) return 'Paste the complete API key from your provider.'
  if (format && !format.providers.includes(provider)) {
    return `This looks like a key for ${format.name}. Choose ${format.name} above, or paste a key for ${providerInfo(provider).name}.`
  }
}
