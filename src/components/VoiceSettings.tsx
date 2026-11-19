// Settings → Voice notes.

import { useState } from 'react'
import { Download, Loader2, Trash2 } from 'lucide-react'
import type { AppSettings } from '@shared/settings'
import { clearOfflineModels, prepareOfflineModel } from '@/lib/voice'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { VoiceNoteButton } from '@/components/VoiceNote'
import { Button, Card, CardBody, CardHeader, Field, Select } from '@/components/ui'

type Updater = <S extends keyof AppSettings>(section: S, value: Partial<AppSettings[S]> | AppSettings[S]) => void

const LANGS: [AppSettings['voice']['language'], string][] = [
  ['auto', 'Detect automatically'],
  ['english', 'English'],
  ['malayalam', 'Malayalam'],
  ['hindi', 'Hindi'],
  ['tamil', 'Tamil'],
  ['telugu', 'Telugu'],
  ['kannada', 'Kannada']
]

export function VoiceSettingsTab({ s, update, dirty }: { s: AppSettings; update: Updater; dirty: boolean }) {
  const toast = useToast()
  const v = s.voice
  const [prep, setPrep] = useState<string | null>(null)
  const [heard, setHeard] = useState('')

  async function download() {
    setPrep('Starting…')
    try {
      await prepareOfflineModel(v.model, (loaded, total) => setPrep(total ? `${Math.round((loaded / total) * 100)}% of ${Math.round(total / 1e6)} MB` : 'Preparing…'))
      toast('Speech model ready — voice notes now work offline')
    } catch (err) {
      toast(`Download failed: ${(err as Error).message}`, 'error')
    } finally {
      setPrep(null)
    }
  }

  return (
    <Card>
      <CardHeader
        title="Voice notes"
        description="After a call, press Voice note (or V in the Call Tracker), speak, press Stop — the words go into the call note, and a date like “call back next Thursday” sets the follow-up."
      />
      <CardBody className="space-y-5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {(
            [
              ['offline', 'Offline (free, private)', 'Whisper runs on this laptop. One-time download; works without internet; nothing leaves the computer. Best in English; fair in Hindi; weaker in Malayalam and Tamil.'],
              ['gemini', 'Google Gemini (free key)', 'Better for Malayalam, Tamil and mixed languages. Sends the recording to Google; uses your Gemini key and its free daily quota.']
            ] as const
          ).map(([id, label, hint]) => (
            <button
              key={id}
              type="button"
              onClick={() => update('voice', { engine: id })}
              className={cn('cursor-pointer rounded-lg border p-3 text-left', v.engine === id ? 'border-primary bg-accent' : 'hover:bg-muted')}
            >
              <div className="text-sm font-semibold">{label}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Language you speak in notes">
            <Select value={v.language} onChange={(e) => update('voice', { language: e.target.value as AppSettings['voice']['language'] })}>
              {LANGS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          {v.engine === 'offline' && (
            <Field label="Offline speech model" hint="Small is more accurate but slower and bigger.">
              <Select value={v.model} onChange={(e) => update('voice', { model: e.target.value as AppSettings['voice']['model'] })}>
                <option value="base">Whisper Base — fast (~80 MB download)</option>
                <option value="small">Whisper Small — more accurate (~250 MB)</option>
              </Select>
            </Field>
          )}
        </div>
        {v.engine === 'offline' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={!!prep || dirty} onClick={download} title={dirty ? 'Save changes first' : undefined}>
              {prep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {prep ? `Downloading… ${prep}` : 'Download the speech model now'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={async () => {
                await clearOfflineModels()
                toast('Downloaded speech models removed')
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove downloaded speech models
            </Button>
            <span className="text-xs text-muted-foreground">Otherwise it downloads the first time you record.</span>
          </div>
        )}
        <div className="space-y-2 rounded-lg border p-3">
          <div className="text-sm font-medium">Try it</div>
          {dirty ? (
            <p className="text-xs text-muted-foreground">Click Save changes at the top first.</p>
          ) : (
            <VoiceNoteButton onText={setHeard} />
          )}
          {heard && <p className="rounded-md bg-muted p-2 text-sm">“{heard}”</p>}
        </div>
      </CardBody>
    </Card>
  )
}
