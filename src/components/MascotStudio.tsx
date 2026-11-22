// Settings → Appearance → My mascot. Users make their own mascots: pick or upload or AI-draw a
// shape, name it, set colours, depth, mood, pose, size, where it shows and how it plays.
// Several can be saved; one is active. Everything saves on its own.
import { useEffect, useRef, useState } from 'react'
import type { AvatarState } from 'open-bot-avatar'
import { Copy, Download, Plus, Sparkles, Trash2, Upload } from 'lucide-react'
import { DEFAULT_MASCOT, DEFAULT_MASCOTS, MASCOT_SHAPES, cleanMascot, definitionFromPoints, type MascotConfig, type MascotSettings } from '@shared/mascot'
import { api } from '@/lib/api'
import { emitMascot } from '@/lib/mascotBus'
import { Mascot } from '@/components/Mascot'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Input, Switch } from '@/components/ui'
import { cn } from '@/lib/utils'

const SWATCHES = ['theme', '#2563eb', '#16a34a', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#0ea5e9', '#14b8a6', '#78716c']
const TRY: { state: AvatarState; label: string }[] = [
  { state: 'idle', label: 'Idle' },
  { state: 'thinking', label: 'Thinking' },
  { state: 'working', label: 'Working' },
  { state: 'waiting', label: 'Waiting for you' },
  { state: 'blocked', label: 'Stuck' },
  { state: 'done', label: 'Done' }
]
const newId = () => Math.random().toString(36).slice(2, 10)

/** Turn an uploaded SVG into outline points (every path / shape, with its transforms). */
function svgToRings(text: string): { x: number; y: number }[][] {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
  const svg = doc.querySelector('svg')
  if (!svg) return []
  svg.querySelectorAll('script, foreignObject').forEach((n) => n.remove())
  const holder = document.createElement('div')
  holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:400px;height:400px;visibility:hidden'
  const live = document.importNode(svg, true) as SVGSVGElement
  holder.appendChild(live)
  document.body.appendChild(holder)
  try {
    const rings: { x: number; y: number }[][] = []
    live.querySelectorAll<SVGGeometryElement>('path, polygon, rect, circle, ellipse').forEach((el) => {
      if (typeof el.getTotalLength !== 'function') return
      const len = el.getTotalLength()
      if (!len) return
      const m = el.getCTM()
      // A path can hold several outlines; split where the pen jumps.
      const n = Math.min(400, Math.max(40, Math.round(len / 2)))
      let ring: { x: number; y: number }[] = []
      let last: DOMPoint | null = null
      for (let i = 0; i <= n; i++) {
        let p = el.getPointAtLength((len * i) / n)
        if (m) p = p.matrixTransform(m)
        if (last && Math.hypot(p.x - last.x, p.y - last.y) > (len / n) * 4) {
          if (ring.length >= 3) rings.push(ring)
          ring = []
        }
        ring.push({ x: p.x, y: p.y })
        last = p
      }
      if (ring.length >= 3) rings.push(ring)
    })
    return rings
  } finally {
    holder.remove()
  }
}

export function MascotStudio() {
  const toast = useToast()
  const [ms, setMs] = useState<MascotSettings | null>(null)
  const [editId, setEditId] = useState<string | null>(null)
  const [tryState, setTryState] = useState<AvatarState>('idle')
  const [aiText, setAiText] = useState('')
  const [drawing, setDrawing] = useState(false)
  const saveTimer = useRef<number | null>(null)

  useEffect(() => {
    void api.settings.get().then((s) => {
      const list = (s.mascot?.list ?? []).map(cleanMascot).filter((m): m is MascotConfig => !!m)
      const v = { ...DEFAULT_MASCOTS, ...s.mascot, list: list.length ? list : [DEFAULT_MASCOT] }
      setMs(v)
      setEditId(v.activeId)
    })
  }, [])

  const commit = (next: MascotSettings, now = false) => {
    setMs(next)
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    const go = () => void api.settings.save({ mascot: next } as never)
    if (now) go()
    else saveTimer.current = window.setTimeout(go, 350)
  }
  if (!ms) return null
  const m = ms.list.find((x) => x.id === editId) ?? ms.list[0]
  const edit = (patch: Partial<MascotConfig>) => commit({ ...ms, list: ms.list.map((x) => (x.id === m.id ? { ...x, ...patch } : x)) })

  const add = (from?: MascotConfig) => {
    const fresh: MascotConfig = from
      ? { ...structuredClone(from), id: newId(), name: `${from.name} 2`.slice(0, 24) }
      : { ...structuredClone(DEFAULT_MASCOT), id: newId(), name: 'New buddy', shapeId: MASCOT_SHAPES[Math.floor(Math.random() * MASCOT_SHAPES.length)].id }
    commit({ ...ms, list: [...ms.list, fresh] }, true)
    setEditId(fresh.id)
  }
  const remove = () => {
    if (ms.list.length === 1) return toast('Keep at least one mascot (switch it off instead)', 'error')
    if (!window.confirm(`Delete ${m.name}?`)) return
    const list = ms.list.filter((x) => x.id !== m.id)
    commit({ ...ms, list, activeId: ms.activeId === m.id ? list[0].id : ms.activeId }, true)
    setEditId(list[0].id)
  }
  const upload = async (file: File) => {
    const rings = svgToRings(await file.text())
    const def = definitionFromPoints(file.name.replace(/\.svg$/i, ''), rings)
    if ('error' in def) return toast(`That SVG did not work: ${def.error}`, 'error')
    edit({ shapeId: 'custom', custom: def })
    toast('Shape uploaded — move the eyes with the sliders below')
  }
  const draw = async () => {
    setDrawing(true)
    setTryState('thinking')
    try {
      const r = await api.mascot.draw(aiText)
      if (r.ok) {
        edit({ shapeId: 'custom', custom: r.definition })
        toast('Drawn! Not quite right? Try again or move the eyes.')
      } else toast(r.error, 'error')
    } finally {
      setDrawing(false)
      setTryState('idle')
    }
  }
  const exportOne = () => {
    const blob = new Blob([JSON.stringify(m, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${m.name.replace(/[^\w-]+/g, '_') || 'mascot'}.nextlead-mascot.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const importOne = async (file: File) => {
    try {
      const c = cleanMascot(JSON.parse(await file.text()))
      if (!c) throw new Error('bad file')
      const fresh = { ...c, id: newId() }
      commit({ ...ms, list: [...ms.list, fresh] }, true)
      setEditId(fresh.id)
      toast(`${fresh.name} imported`)
    } catch {
      toast('That is not a NextLead mascot file', 'error')
    }
  }

  const slider = (label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-current" />
    </label>
  )
  const colorRow = (label: string, value: string, auto: string, autoLabel: string, onChange: (v: string) => void, swatches: string[]) => (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      {swatches.map((c) => (
        <button
          key={c}
          type="button"
          title={c === auto ? autoLabel : c}
          onClick={() => onChange(c)}
          className={cn('h-7 w-7 rounded-full border-2', value === c ? 'border-foreground' : 'border-transparent')}
          style={{ background: c === auto ? 'linear-gradient(135deg,#111 50%,#f5f5f5 50%)' : c }}
        />
      ))}
      <input type="color" value={value.startsWith('#') ? value : '#888888'} onChange={(e) => onChange(e.target.value)} className="h-7 w-10 cursor-pointer rounded border" title="Any colour" />
    </div>
  )

  return (
    <Card>
      <CardHeader title="My mascot" description="Your own animated buddy for the Agent. Poke it, drag it, name it — saved on its own." />
      <CardBody className="space-y-5">
        <Switch checked={ms.enabled} onChange={(v) => commit({ ...ms, enabled: v }, true)} label="Show my mascot (off = a plain Agent button)" />

        {/* All mascots */}
        <div className="flex flex-wrap gap-2">
          {ms.list.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => setEditId(x.id)}
              className={cn('flex w-24 flex-col items-center gap-1 rounded-xl border p-2 text-xs', x.id === m.id ? 'border-foreground bg-muted' : 'hover:bg-muted')}
            >
              <Mascot config={x} size={44} still />
              <span className="w-full truncate text-center font-medium">{x.name}</span>
              {x.id === ms.activeId && <span className="text-[10px] text-muted-foreground">in use</span>}
            </button>
          ))}
          <button type="button" onClick={() => add()} className="flex w-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed p-2 text-xs text-muted-foreground hover:bg-muted">
            <Plus className="h-5 w-5" /> New
          </button>
        </div>

        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          {/* Live preview */}
          <div className="space-y-3">
            <div className="flex h-64 items-center justify-center rounded-xl border bg-muted/40">
              <Mascot config={m} size={180} state={tryState} reactive dragToTurn />
            </div>
            <p className="text-center text-xs text-muted-foreground">Poke it (3 quick pokes = spin). Drag to turn it.</p>
            <div className="flex flex-wrap justify-center gap-1">
              {TRY.map((t) => (
                <Button key={t.state} size="sm" variant={tryState === t.state ? 'primary' : 'outline'} onClick={() => setTryState(t.state)}>
                  {t.label}
                </Button>
              ))}
              <Button size="sm" variant="outline" onClick={() => emitMascot({ type: 'nod' })}>Nod</Button>
              <Button size="sm" variant="outline" onClick={() => emitMascot({ type: 'celebrate' })}>Celebrate</Button>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" variant={ms.activeId === m.id ? 'outline' : 'primary'} disabled={ms.activeId === m.id} onClick={() => commit({ ...ms, activeId: m.id }, true)}>
                {ms.activeId === m.id ? 'In use' : 'Use this one'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => add(m)} title="Duplicate"><Copy className="h-4 w-4" /></Button>
              <Button size="sm" variant="outline" onClick={exportOne} title="Save to a file (share with your team)"><Download className="h-4 w-4" /></Button>
              <label className="inline-flex cursor-pointer items-center rounded-lg border px-2 py-1 text-sm hover:bg-muted" title="Load a mascot file">
                <Upload className="h-4 w-4" />
                <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => e.target.files?.[0] && void importOne(e.target.files[0])} />
              </label>
              <Button size="sm" variant="outline" onClick={remove} title="Delete"><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>

          {/* Details */}
          <div className="space-y-4">
            <label className="flex items-center gap-3 text-sm">
              <span className="w-28 shrink-0 text-muted-foreground">Name</span>
              <Input value={m.name} maxLength={24} onChange={(e) => edit({ name: e.target.value })} onBlur={() => !m.name.trim() && edit({ name: 'Nexi' })} />
            </label>

            <div className="space-y-2">
              <div className="text-sm text-muted-foreground">Shape</div>
              <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
                {MASCOT_SHAPES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.name}
                    onClick={() => edit({ shapeId: s.id })}
                    className={cn('flex items-center justify-center rounded-lg border p-1', m.shapeId === s.id ? 'border-foreground bg-muted' : 'hover:bg-muted')}
                  >
                    <Mascot config={{ ...m, shapeId: s.id, custom: null }} size={36} still />
                  </button>
                ))}
                {m.custom && (
                  <button type="button" title={m.custom.name} onClick={() => edit({ shapeId: 'custom' })} className={cn('flex items-center justify-center rounded-lg border p-1', m.shapeId === 'custom' ? 'border-foreground bg-muted' : 'hover:bg-muted')}>
                    <Mascot config={{ ...m, shapeId: 'custom' }} size={36} still />
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border px-3 py-1.5 text-sm hover:bg-muted">
                  <Upload className="h-4 w-4" /> Upload an SVG outline
                  <input type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                </label>
                <Input className="min-w-48 flex-1" placeholder="Or describe it: “a smiling tooth with a crown”" value={aiText} onChange={(e) => setAiText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void draw()} />
                <Button variant="outline" onClick={() => void draw()} disabled={drawing}>
                  <Sparkles className="h-4 w-4" /> {drawing ? 'Drawing…' : 'Draw with AI'}
                </Button>
              </div>
              {m.shapeId === 'custom' && m.custom && (
                <div className="space-y-1 rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground">Eyes on your shape</div>
                  {slider('Left / right', m.custom.eyes.x, 10, 90, 1, (v) => edit({ custom: { ...m.custom!, eyes: { ...m.custom!.eyes, x: v } } }))}
                  {slider('Up / down', m.custom.eyes.y, 10, 90, 1, (v) => edit({ custom: { ...m.custom!, eyes: { ...m.custom!.eyes, y: v } } }))}
                  {slider('Apart', m.custom.eyes.spacing, 6, 34, 1, (v) => edit({ custom: { ...m.custom!, eyes: { ...m.custom!.eyes, spacing: v } } }))}
                  {slider('Eye size', m.custom.eyes.scale, 0.5, 2, 0.05, (v) => edit({ custom: { ...m.custom!, eyes: { ...m.custom!.eyes, scale: v } } }))}
                </div>
              )}
            </div>

            {colorRow('Body colour', m.color, 'theme', 'Brand: black in light mode, white in dark mode', (v) => edit({ color: v }), SWATCHES)}
            {colorRow('Eye colour', m.eyeColor, 'auto', 'Automatic (light on dark bodies)', (v) => edit({ eyeColor: v }), ['auto', '#ffffff', '#111111', '#2563eb', '#16a34a', '#ef4444'])}
            {slider('Thickness', m.depth, 0, 14, 1, (v) => edit({ depth: v }))}
            {slider('Turn', m.yaw, -1.2, 1.2, 0.05, (v) => edit({ yaw: v }))}
            {slider('Tilt', m.pitch, -0.6, 0.6, 0.05, (v) => edit({ pitch: v }))}
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="w-28 shrink-0 text-muted-foreground">Mood</span>
              {(['neutral', 'happy'] as const).map((x) => (
                <Button key={x} size="sm" variant={m.mood === x ? 'primary' : 'outline'} onClick={() => edit({ mood: x })}>{x === 'neutral' ? 'Calm' : 'Happy'}</Button>
              ))}
              <span className="ml-4 text-muted-foreground">Size</span>
              {(['sm', 'md', 'lg'] as const).map((x) => (
                <Button key={x} size="sm" variant={m.size === x ? 'primary' : 'outline'} onClick={() => edit({ size: x })}>{{ sm: 'Small', md: 'Medium', lg: 'Large' }[x]}</Button>
              ))}
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-sm font-medium">Where it shows</div>
                <Switch checked={m.show.agent} onChange={(v) => edit({ show: { ...m.show, agent: v } })} label="Floating buddy + the Agent" />
                <Switch checked={m.show.jobs} onChange={(v) => edit({ show: { ...m.show, jobs: v } })} label="On the Jobs page (works while searches run)" />
                <Switch checked={m.show.greeting} onChange={(v) => edit({ show: { ...m.show, greeting: v } })} label="Says hello when NextLead opens" />
              </div>
              <div className="space-y-2 rounded-lg border p-3">
                <div className="text-sm font-medium">How it plays</div>
                <Switch checked={m.play.poke} onChange={(v) => edit({ play: { ...m.play, poke: v } })} label="Bounces when poked" />
                <Switch checked={m.play.drag} onChange={(v) => edit({ play: { ...m.play, drag: v } })} label="Drag to turn / move it" />
                <Switch checked={m.play.idleLife} onChange={(v) => edit({ play: { ...m.play, idleLife: v } })} label="Looks around, dozes off when you are away" />
                <Switch checked={m.play.reactions} onChange={(v) => edit({ play: { ...m.play, reactions: v } })} label="Nods at logged calls, celebrates Won leads" />
                <Switch checked={m.followPointer} onChange={(v) => edit({ followPointer: v })} label="Eyes follow the mouse" />
                <Switch checked={m.calm} onChange={(v) => edit({ calm: v })} label="Calm (no movement)" />
              </div>
            </div>
          </div>
        </div>
      </CardBody>
    </Card>
  )
}
