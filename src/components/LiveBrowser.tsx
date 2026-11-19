// The live browser panel on the Jobs screen: NextLead's own hidden browser shown inside the app.
// Watch it work, or take control to handle a Google/Instagram check yourself, then continue.

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ExternalLink, Hand, Loader2, MousePointerClick, Play, RotateCw } from 'lucide-react'
import type { JobView } from '@shared/jobs'
import { LIVE_BROWSER_LABELS, type LiveBrowserFrame, type LiveBrowserWhich } from '@shared/liveBrowser'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Badge, Button } from '@/components/ui'

function browserFor(job: JobView): LiveBrowserWhich {
  if (job.attention?.kind === 'instagram' || job.stage === 'instagram_audit') return 'instagram'
  if (job.stage === 'website_audit') return 'web'
  return 'maps'
}

const MOD = (e: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) =>
  (e.altKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.metaKey ? 4 : 0) | (e.shiftKey ? 8 : 0)

export function LiveBrowserPanel({ job }: { job: JobView }) {
  const [which, setWhich] = useState<LiveBrowserWhich>(() => browserFor(job))
  const [available, setAvailable] = useState<LiveBrowserWhich[]>([])
  const [frame, setFrame] = useState<LiveBrowserFrame | null>(null)
  const [state, setState] = useState<'starting' | 'live' | 'none'>('starting')
  const [control, setControl] = useState(false)
  const imgRef = useRef<HTMLImageElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<LiveBrowserFrame | null>(null)
  const lastMove = useRef(0)

  // Follow the job to the browser it is using (Maps → websites → Instagram), unless you have control.
  useEffect(() => {
    if (!control) setWhich(browserFor(job))
  }, [job.stage, job.attention?.kind])

  useEffect(() => {
    let alive = true
    setState('starting')
    setFrame(null)
    frameRef.current = null
    const off = api.liveBrowser.onFrame((f) => {
      if (f.which !== which) return
      frameRef.current = f
      setFrame(f)
      setState('live')
    })
    const start = async () => {
      setAvailable(await api.liveBrowser.available())
      const r = await api.liveBrowser.start(which)
      if (alive && !r.ok) setState('none')
    }
    void start()
    // The browser may only open once the job reaches that stage: try again now and then.
    const t = setInterval(() => {
      if (!frameRef.current) void start()
    }, 4000)
    return () => {
      alive = false
      clearInterval(t)
      off()
      void api.liveBrowser.stop()
    }
  }, [which])

  // Hand control back if the panel closes.
  useEffect(() => () => void api.liveBrowser.control(false), [])

  // Scrolling must be able to cancel the page scroll, so it needs a non-passive listener.
  useEffect(() => {
    const el = imgRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!control) return
      e.preventDefault()
      const p = toPage(e)
      if (p) void api.liveBrowser.input({ kind: 'wheel', ...p, deltaX: e.deltaX, deltaY: e.deltaY })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [control, frame !== null])

  function toPage(e: { clientX: number; clientY: number }) {
    const img = imgRef.current
    const f = frameRef.current
    if (!img || !f?.width) return null
    const r = img.getBoundingClientRect()
    return { x: Math.round(((e.clientX - r.left) / r.width) * f.width), y: Math.round(((e.clientY - r.top) / r.height) * f.height) }
  }

  async function takeControl() {
    // Pause the search so it doesn't move the page while you use it.
    if (job.status === 'running' || job.status === 'queued') await api.jobs.pause(job.id)
    await api.liveBrowser.control(true)
    setControl(true)
    boxRef.current?.focus()
  }

  async function done() {
    await api.liveBrowser.control(false)
    setControl(false)
    if (job.status === 'paused' || job.status === 'error') await api.jobs.resume(job.id)
  }

  const mouse = (type: 'mousePressed' | 'mouseReleased' | 'mouseMoved') => (e: React.MouseEvent) => {
    if (!control) return
    e.preventDefault()
    if (type === 'mouseMoved') {
      const now = Date.now()
      if (now - lastMove.current < 50) return
      lastMove.current = now
    } else boxRef.current?.focus()
    const p = toPage(e)
    if (p) void api.liveBrowser.input({ kind: 'mouse', type, ...p, buttons: e.buttons, clickCount: e.detail || 1 })
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!control) return
    const mods = MOD(e)
    // Let the paste event bring in text from your clipboard.
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') return
    e.preventDefault()
    if (e.key.length === 1 && !(mods & 0b0111)) void api.liveBrowser.input({ kind: 'text', text: e.key })
    else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) void api.liveBrowser.input({ kind: 'key', key: e.key, code: e.code, modifiers: mods })
  }

  const needsYou = job.status === 'paused' && job.attention && job.attention.kind !== 'interrupted'

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
        <div className="flex rounded-lg bg-muted p-0.5">
          {(['maps', 'web', 'instagram'] as LiveBrowserWhich[])
            .filter((w) => w === which || available.includes(w))
            .map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWhich(w)}
                className={cn('rounded-md px-2.5 py-1 text-xs font-medium', w === which ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {LIVE_BROWSER_LABELS[w]}
              </button>
            ))}
        </div>
        {control && (
          <>
            <Button size="sm" variant="ghost" title="Back" onClick={() => void api.liveBrowser.input({ kind: 'nav', action: 'back' })}>
              <ArrowLeft className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant="ghost" title="Reload" onClick={() => void api.liveBrowser.input({ kind: 'nav', action: 'reload' })}>
              <RotateCw className="h-3.5 w-3.5" />
            </Button>
          </>
        )}
        <div className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1 font-mono text-xs text-muted-foreground" title={frame?.url}>
          {frame?.url && frame.url !== 'about:blank' ? frame.url : '—'}
        </div>
        {control ? (
          <Badge tone="warning" title={job.status === 'paused' ? 'The search is paused while you use the browser' : 'The search pauses after its current step'}>
            <Hand className="h-3 w-3" /> You have control{job.status === 'paused' ? '' : ' — pausing…'}
          </Badge>
        ) : (
          <Badge>Watching</Badge>
        )}
        {control || needsYou ? (
          <Button size="sm" onClick={done}>
            <Play className="h-3.5 w-3.5" /> I'm done — continue
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={takeControl} disabled={state !== 'live'}>
            <MousePointerClick className="h-3.5 w-3.5" /> Take control
          </Button>
        )}
        <Button size="sm" variant="ghost" title="Open as a separate window" onClick={() => void api.liveBrowser.openWindow(which)}>
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>
      {needsYou && !control && (
        <div className="flex flex-wrap items-center gap-3 border-b bg-warning/10 px-3 py-2 text-sm">
          <span className="flex-1">Google or Instagram wants a check that NextLead won't do for you. Click <b>Take control</b>, finish it in the picture below, then <b>I'm done — continue</b>.</span>
          <Button size="sm" variant="outline" onClick={takeControl}>
            <MousePointerClick className="h-3.5 w-3.5" /> Take control
          </Button>
        </div>
      )}
      <div
        ref={boxRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPaste={(e) => {
          if (!control) return
          e.preventDefault()
          const text = e.clipboardData.getData('text')
          if (text) void api.liveBrowser.input({ kind: 'text', text })
        }}
        className={cn('relative bg-muted/40 outline-none', control && 'ring-2 ring-inset ring-warning')}
      >
        {frame ? (
          <img
            ref={imgRef}
            alt="Live browser"
            draggable={false}
            src={`data:image/jpeg;base64,${frame.data}`}
            onMouseDown={mouse('mousePressed')}
            onMouseUp={mouse('mouseReleased')}
            onMouseMove={mouse('mouseMoved')}
            onContextMenu={(e) => control && e.preventDefault()}
            className={cn('mx-auto block max-h-[70vh] w-auto max-w-full select-none', control ? 'cursor-pointer' : 'cursor-default')}
          />
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
            {state === 'none' ? (
              <>The {LIVE_BROWSER_LABELS[which]} browser isn't open yet. It appears here when the search reaches that step.</>
            ) : (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> Connecting to the browser…
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
