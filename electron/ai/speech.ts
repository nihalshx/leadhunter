// Optional ElevenLabs voice for agent replies (D5). Only used when the owner adds an ElevenLabs key
// and picks it in Settings; the free default is the computer's own voices (in the window).
import { net } from 'electron'
import { getSecret, getSettings } from '../settings'
import { log } from '../logger'

export async function elevenLabsSpeak(text: string): Promise<string | null> {
  const s = getSettings().agent
  // Needs the owner's own voice ID (from their ElevenLabs Voices page); otherwise the computer voice is used.
  if (s.speakReplies !== 'elevenlabs' || !text.trim() || !s.elevenVoiceId.trim()) return null
  const key = await getSecret('elevenlabsApiKey')
  if (!key) return null
  try {
    const res = await net.fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(s.elevenVoiceId.trim())}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' })
    })
    if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}`)
    return `data:audio/mpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
  } catch (err) {
    log.warn('ElevenLabs voice failed; using the computer voice', err)
    return null
  }
}
