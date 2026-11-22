// "Voice note" button: record after a call, get the text in the note box.

import { useEffect, useRef, useState } from 'react'
import { Loader2, Mic, Square, X } from 'lucide-react'
import type { AppSettings } from '@shared/settings'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { startRecording, transcribe, type Recording } from '@/lib/voice'
import { useToast } from '@/components/Toast'
import { Button } from '@/components/ui'

type State = { kind: 'idle' } | { kind: 'recording'; started: number } | { kind: 'working'; text: string }

const MAX_SECONDS = 300

export function VoiceNoteButton({ onText, onAudio, className, hotkey }: { onText: (text: string) => void; onAudio?: (blob: Blob) => void; className?: string; hotkey?: string }) {
  const toast = useToast()
  const [state, setState] = useState<State>({ kind: 'idle' })
  const [level, setLevel] = useState(0)
  const [now, setNow] = useState(Date.now())
  const rec = useRef<Recording | null>(null)
  const voice = useRef<AppSettings['voice'] | null>(null)

  useEffect(() => {
    void api.settings.get().then((s) => (voice.current = s.voice))
    return api.settings.onChange((s) => (voice.current = s.voice))
  }, [])

  useEffect(() => {
    if (state.kind !== 'recording') return
    const t = setInterval(() => {
      setNow(Date.now())
      setLevel(rec.current?.level() ?? 0)
      if (Date.now() - state.started > MAX_SECONDS * 1000) void stop()
    }, 120)
    return () => clearInterval(t)
  }, [state])

  async function start() {
    try {
      rec.current = await startRecording()
      setState({ kind: 'recording', started: Date.now() })
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }

  async function stop() {
    const r = rec.current
    if (!r) return
    rec.current = null
    setState({ kind: 'working', text: 'Turning speech into text…' })
    try {
      const blob = await r.stop()
      onAudio?.(blob)
      const v = voice.current ?? { engine: 'offline', model: 'base', language: 'auto' }
      const text = await transcribe(blob, v, (loaded, total) =>
        setState({ kind: 'working', text: total ? `Downloading the speech model (first time only)… ${Math.round((loaded / total) * 100)}%` : 'Preparing the speech model…' })
      )
      if (text) onText(text)
      else toast('No speech was heard. Try again a little closer to the microphone.', 'error')
    } catch (err) {
      toast((err as Error).message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''), 'error')
    } finally {
      setState({ kind: 'idle' })
    }
  }

  function cancel() {
    rec.current?.cancel()
    rec.current = null
    setState({ kind: 'idle' })
  }

  // Keyboard: press the hotkey once to start, again to stop.
  useEffect(() => {
    if (!hotkey) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.key !== hotkey || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      e.preventDefault()
      if (state.kind === 'idle') void start()
      else if (state.kind === 'recording') void stop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [hotkey, state])

  if (state.kind === 'recording') {
    const secs = Math.floor((now - state.started) / 1000)
    return (
      <span className={cn('inline-flex items-center gap-2', className)}>
        <Button size="sm" className="bg-danger text-white hover:opacity-90" onClick={() => void stop()}>
          <Square className="h-3 w-3 fill-current" /> Stop · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
        </Button>
        <span className="flex h-4 w-16 items-center overflow-hidden rounded-full bg-muted" title="Microphone level">
          <span className="h-full rounded-full bg-danger transition-[width] duration-100" style={{ width: `${Math.max(6, level * 100)}%` }} />
        </span>
        <button type="button" className="cursor-pointer text-muted-foreground hover:text-foreground" title="Cancel" onClick={cancel}>
          <X className="h-4 w-4" />
        </button>
      </span>
    )
  }
  if (state.kind === 'working') {
    return (
      <span className={cn('inline-flex items-center gap-2 text-xs text-muted-foreground', className)}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" /> {state.text}
      </span>
    )
  }
  return (
    <Button size="sm" variant="outline" className={className} onClick={() => void start()} title={hotkey ? `Voice note (press ${hotkey})` : 'Voice note'}>
      <Mic className="h-3.5 w-3.5" /> Voice note{hotkey ? <kbd className="ml-1 text-muted-foreground">{hotkey}</kbd> : null}
    </Button>
  )
}
