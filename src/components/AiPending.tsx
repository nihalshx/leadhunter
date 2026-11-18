import { useEffect, useState } from 'react'
import { Loader2, Sparkles, Square } from 'lucide-react'
import type { AiRunState } from '@shared/api'
import { api } from '@/lib/api'
import { Button } from '@/components/ui'
import { useAiMode } from '@/lib/aiMode'

/** "Run pending AI reviews (N)" with live progress. Hidden when nothing is waiting. */
export function AiPendingButton({ always = false }: { always?: boolean }) {
  const [pending, setPending] = useState(0)
  const aiMode = useAiMode()
  const hasKey = aiMode.active
  const [run, setRun] = useState<AiRunState | null>(null)

  const refresh = () =>
    api.ai.usage().then((u) => {
      setPending(u.pending)
    })

  useEffect(() => {
    void refresh()
    api.ai.state().then((s) => s.running && setRun(s))
    const off = api.ai.onProgress((s) => {
      setRun(s)
      if (!s.running) void refresh()
    })
    const offJobs = api.jobs.onUpdate(() => void refresh())
    return () => {
      off()
      offJobs()
    }
  }, [])

  if (!hasKey || (!pending && !run?.running && !always && !run?.message)) return null

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {run?.running ? (
        <>
          <Button size="sm" variant="outline" onClick={() => api.ai.stopPending()}>
            <Square className="h-3.5 w-3.5" /> Stop
          </Button>
          <span className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> AI {run.done}/{run.total} · <span className="max-w-md truncate">{run.message}</span>
          </span>
        </>
      ) : (
        <>
          <Button size="sm" variant="outline" disabled={!pending} onClick={async () => setRun(await api.ai.runPending())}>
            <Sparkles className="h-3.5 w-3.5" /> Run pending AI reviews ({pending})
          </Button>
          {run?.message && <span className="text-muted-foreground">{run.message}</span>}
        </>
      )}
    </div>
  )
}
