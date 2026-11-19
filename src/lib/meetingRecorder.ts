// Records a client meeting: your microphone plus, where the computer allows it, the call's sound
// (Zoom / Meet / WhatsApp Desktop on Windows and macOS 14.2+). Lives outside any screen, so the
// recording keeps going while you move around NextLead. Audio goes to the main process every few
// seconds and is saved to disk at once.

import { useSyncExternalStore } from 'react'
import type { MeetingView } from '@shared/meetings'
import { api } from '@/lib/api'
import { transcribeLong } from '@/lib/voice'

export interface RecorderState {
  phase: 'idle' | 'starting' | 'recording' | 'stopping'
  meeting: MeetingView | null
  startedAt: number
  systemAudio: boolean
  error: string | null
  /** Meetings being turned into text right now (id → what is happening). */
  processing: Record<number, { step: string; progress: number | null }>
  /** The "Record a meeting" box, when open. */
  dialog: { businessId: number | null; businessName: string | null; title: string } | null
}

let state: RecorderState = { phase: 'idle', meeting: null, startedAt: 0, systemAudio: false, error: null, processing: {}, dialog: null }
const listeners = new Set<() => void>()
function set(patch: Partial<RecorderState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))

export function useRecorder(): RecorderState {
  return useSyncExternalStore(subscribe, () => state)
}

/** Tell screens that a meeting changed (finished, transcribed, summarised…). */
const changeListeners = new Set<(m: MeetingView) => void>()
export function onMeetingChanged(cb: (m: MeetingView) => void): () => void {
  changeListeners.add(cb)
  return () => changeListeners.delete(cb)
}
const changed = (m: MeetingView) => changeListeners.forEach((cb) => cb(m))

/** Open the "Record a meeting" box (from a lead, Home's calendar or the Meetings screen). */
export function askToRecord(d: { businessId?: number | null; businessName?: string | null; title?: string } = {}): void {
  set({ dialog: { businessId: d.businessId ?? null, businessName: d.businessName ?? null, title: d.title ?? '' } })
}
export function closeRecordDialog(): void {
  set({ dialog: null })
}

// ---------- Recording ----------

let session: {
  mic: MediaStream
  sys: MediaStream | null
  ctx: AudioContext
  rec: MediaRecorder
  micLevel: AnalyserNode
  sysLevel: AnalyserNode | null
  saving: Promise<void>
} | null = null

function level(a: AnalyserNode | null | undefined): number {
  if (!a) return 0
  const buf = new Uint8Array(a.fftSize)
  a.getByteTimeDomainData(buf)
  let peak = 0
  for (const v of buf) peak = Math.max(peak, Math.abs(v - 128))
  return Math.min(1, peak / 64)
}

export function levels(): { mic: number; system: number } {
  return { mic: level(session?.micLevel), system: level(session?.sysLevel) }
}

/** The call's sound. Returns null where the computer can't share it (then the mic hears the speakers). */
async function systemAudio(): Promise<MediaStream | null> {
  try {
    const s = await Promise.race([
      navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }),
      new Promise<null>((r) => setTimeout(() => r(null), 8000))
    ])
    if (!s) return null
    s.getVideoTracks().forEach((t) => t.stop())
    if (!s.getAudioTracks().length) return null
    return new MediaStream(s.getAudioTracks())
  } catch {
    return null
  }
}

export async function startMeetingRecording(input: { businessId: number | null; title: string }): Promise<void> {
  if (state.phase !== 'idle') throw new Error('A meeting is already being recorded.')
  set({ phase: 'starting', error: null })
  let mic: MediaStream
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
  } catch {
    set({ phase: 'idle' })
    throw new Error('NextLead could not use the microphone. Check that one is connected and allowed (Windows: Settings → Privacy → Microphone; Mac: System Settings → Privacy & Security → Microphone).')
  }
  const sys = await systemAudio()
  const ctx = new AudioContext()
  const dest = ctx.createMediaStreamDestination()
  const analyser = () => Object.assign(ctx.createAnalyser(), { fftSize: 512 })
  const micLevel = analyser()
  const micSrc = ctx.createMediaStreamSource(mic)
  micSrc.connect(micLevel)
  micSrc.connect(dest)
  let sysLevel: AnalyserNode | null = null
  if (sys) {
    sysLevel = analyser()
    const s = ctx.createMediaStreamSource(sys)
    s.connect(sysLevel)
    s.connect(dest)
  }
  let meeting: MeetingView
  try {
    meeting = await api.meetings.start({ businessId: input.businessId, title: input.title, sources: sys ? 'mic+system' : 'mic' })
  } catch (err) {
    mic.getTracks().forEach((t) => t.stop())
    sys?.getTracks().forEach((t) => t.stop())
    void ctx.close()
    set({ phase: 'idle' })
    throw err
  }
  const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm'
  // 32 kbit/s speech: about 15 MB an hour, small enough for Gemini.
  const rec = new MediaRecorder(dest.stream, { mimeType: mime, audioBitsPerSecond: 32_000 })
  session = { mic, sys, ctx, rec, micLevel, sysLevel, saving: Promise.resolve() }
  rec.ondataavailable = (e) => {
    if (!e.data.size || !session) return
    const blob = e.data
    // Save pieces in order, one after another.
    session.saving = session.saving.then(async () => {
      try {
        await api.meetings.append(meeting.id, new Uint8Array(await blob.arrayBuffer()))
      } catch (err) {
        set({ error: (err as Error).message })
      }
    })
  }
  rec.start(5000)
  set({ phase: 'recording', meeting, startedAt: Date.now(), systemAudio: !!sys })
  changed(meeting)
}

export async function stopMeetingRecording(): Promise<MeetingView | null> {
  const s = session
  const m = state.meeting
  if (!s || !m || state.phase !== 'recording') return null
  set({ phase: 'stopping' })
  await new Promise<void>((resolve) => {
    s.rec.onstop = () => resolve()
    s.rec.stop()
  })
  await s.saving
  s.mic.getTracks().forEach((t) => t.stop())
  s.sys?.getTracks().forEach((t) => t.stop())
  void s.ctx.close()
  session = null
  const done = await api.meetings.finish(m.id, (Date.now() - state.startedAt) / 1000)
  set({ phase: 'idle', meeting: null, startedAt: 0, systemAudio: false })
  changed(done)
  window.dispatchEvent(new Event('nextlead:activity'))
  if (done.status === 'recorded') void processMeeting(done.id)
  return done
}

// ---------- Transcript and summary ----------

function setProcessing(id: number, v: { step: string; progress: number | null } | null) {
  const next = { ...state.processing }
  if (v) next[id] = v
  else delete next[id]
  set({ processing: next })
}

/** Turn a recorded meeting into a transcript and summary (engine from Settings → Voice notes). */
export async function processMeeting(id: number): Promise<void> {
  if (state.processing[id]) return
  const settings = await api.settings.get()
  try {
    if (settings.voice.engine === 'gemini') {
      setProcessing(id, { step: 'Transcribing with Gemini…', progress: null })
      changed(await api.meetings.transcribeGemini(id))
      return
    }
    const m = await api.meetings.get(id)
    if (!m.audioUrl) throw new Error('The recording file was deleted.')
    changed(await api.meetings.setStatus(id, 'transcribing'))
    setProcessing(id, { step: 'Opening the recording…', progress: null })
    const blob = await (await fetch(m.audioUrl)).blob()
    const text = await transcribeLong(
      blob,
      settings.voice,
      (done, total) => setProcessing(id, { step: `Transcribing on this laptop — part ${Math.min(done + 1, total)} of ${total}`, progress: done / total }),
      (loaded, total) => total && setProcessing(id, { step: 'Downloading the speech model (once)…', progress: loaded / total })
    )
    setProcessing(id, { step: 'Writing the summary…', progress: null })
    changed(await api.meetings.saveTranscript(id, text))
  } catch (err) {
    changed(await api.meetings.setStatus(id, 'recorded', (err as Error).message))
  } finally {
    setProcessing(id, null)
  }
}

export async function summariseAgain(id: number): Promise<void> {
  setProcessing(id, { step: 'Writing the summary…', progress: null })
  try {
    changed(await api.meetings.summarise(id))
  } finally {
    setProcessing(id, null)
  }
}

export { changed as meetingChanged }
