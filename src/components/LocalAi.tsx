// Settings → AI models → NextLead offline AI: your computer, the suggested model, downloads.

import { useEffect, useState, type ReactNode } from 'react'
import { Check, Cpu, Download, HardDrive, Loader2, MemoryStick, Pause, Trash2 } from 'lucide-react'
import type { LocalAiStatus } from '@shared/localAi'
import type { AppSettings } from '@shared/settings'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'

export function LocalAiCard({ s, onSaved, children }: { s: AppSettings; onSaved: (r: AppSettings) => void; children?: ReactNode }) {
  const toast = useToast()
  const [st, setSt] = useState<LocalAiStatus | null>(null)
  useEffect(() => {
    void api.localAi.status().then(setSt)
    return api.localAi.onStatus(setSt)
  }, [])

  async function use(id: string) {
    try {
      onSaved(await api.settings.save({ ai: { provider: 'local', model: id } }))
      toast('Offline AI model chosen')
    } catch {
      toast('Could not save', 'error')
    }
  }

  if (!st) {
    return (
      <Card>
        <CardBody className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Checking this computer…
        </CardBody>
      </Card>
    )
  }
  const hw = st.hardware
  const chosen = s.ai.model

  return (
    <Card>
      <CardHeader
        title="NextLead offline AI"
        description="Runs an open AI model inside NextLead: free, private (nothing leaves this laptop), no key and no daily limit. Writes pitches; picture reviews need a picture-capable provider below. On a laptop without a graphics card a pitch takes about 10–40 seconds — fine during a search."
      />
      <CardBody className="space-y-5">
        {hw && (
          <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-muted px-4 py-3 text-sm">
            <span className="flex items-center gap-1.5">
              <MemoryStick className="h-4 w-4 text-muted-foreground" /> {Math.round(hw.totalRamGB)} GB memory
            </span>
            <span className="flex items-center gap-1.5">
              <HardDrive className="h-4 w-4 text-muted-foreground" /> {Math.round(hw.freeDiskGB)} GB free disk
            </span>
            <span className="flex items-center gap-1.5">
              <Cpu className="h-4 w-4 text-muted-foreground" />
              {hw.gpu ? `Graphics: ${hw.gpuNames[0] ?? hw.gpu} (${hw.gpu})` : `No usable graphics card — uses the processor (${hw.cpuCores} cores)`}
            </span>
          </div>
        )}
        {st.error && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm">{st.error}</div>}
        <div className="space-y-2">
          {st.models.map((m) => {
            const pct = m.downloading || (!m.downloaded && m.downloadedBytes > 0) ? Math.min(100, Math.round((m.downloadedBytes / (m.sizeGB * 1e9)) * 100)) : null
            const inUse = s.ai.provider === 'local' && chosen === m.id
            return (
              <div key={m.id} className={cn('rounded-lg border p-3', inUse && 'border-primary bg-accent')}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-xs text-muted-foreground">{m.sizeGB} GB download</span>
                  {m.recommended && <Badge tone="success">Suggested for this computer</Badge>}
                  {inUse && (
                    <Badge tone="primary">
                      <Check className="h-3 w-3" /> In use
                    </Badge>
                  )}
                  <span className="ml-auto flex flex-wrap items-center gap-2">
                    {m.downloaded ? (
                      <>
                        {!inUse && (
                          <Button size="sm" onClick={() => use(m.id)}>
                            Use this model
                          </Button>
                        )}
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Delete the downloaded model"
                          onClick={async () => {
                            if (confirm(`Delete ${m.name} (${m.sizeGB} GB) from this computer? You can download it again later.`)) await api.localAi.remove(m.id)
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </>
                    ) : m.downloading ? (
                      <Button size="sm" variant="outline" onClick={() => api.localAi.cancel(m.id)}>
                        <Pause className="h-3.5 w-3.5" /> Pause
                      </Button>
                    ) : (
                      <Button size="sm" variant={m.recommended ? 'primary' : 'outline'} disabled={!!m.warning && !m.recommended} onClick={() => api.localAi.download(m.id)}>
                        <Download className="h-3.5 w-3.5" /> {m.downloadedBytes > 0 ? 'Resume download' : 'Download'}
                      </Button>
                    )}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{m.note}</p>
                {m.warning && !m.downloaded && <p className="mt-1 text-xs text-warning">{m.warning}</p>}
                {pct != null && (
                  <div className="mt-2">
                    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {m.downloading ? 'Downloading' : 'Paused'} — {(m.downloadedBytes / 1e9).toFixed(2)} of {m.sizeGB} GB ({pct}%)
                      {m.downloading && pct >= 100 ? ' · checking the file…' : ''}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <p className="text-xs text-muted-foreground">
          Downloaded once from Hugging Face and checked (SHA-256) so a damaged file is never used. A paused or interrupted download resumes where it stopped.
          Models: Gemma 4 (Google) and Qwen3 (Alibaba), both Apache-2.0.
        </p>
        {children}
      </CardBody>
    </Card>
  )
}
