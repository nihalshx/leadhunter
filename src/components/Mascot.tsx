// The user's mascot, alive: open-bot-avatar draws it (states, moods, blinking, following the mouse);
// this component adds the play on top — poke it (it bounces; three quick pokes and it spins), drag
// it to turn it round, it looks around and dozes off when you are away and wakes with a hop, nods
// when a call is logged, celebrates a Won lead, and bobs while it talks.
import { useEffect, useRef, useState } from 'react'
import { mountAvatar, type MountedAvatar } from 'open-bot-avatar/dom'
import type { AvatarMood, AvatarState } from 'open-bot-avatar'
import { mascotColors, shapeOf, type MascotConfig } from '@shared/mascot'
import { onMascot } from '@/lib/mascotBus'
import { cn } from '@/lib/utils'

const isDark = () => document.documentElement.classList.contains('dark')

export interface MascotProps {
  config: MascotConfig
  /** Pixel size (square). */
  size: number
  state?: AvatarState
  mood?: AvatarMood
  /** Listen to app events (nod, celebrate, talk). */
  reactive?: boolean
  /** Drag rotates it (off for the floating one, where drag moves it). */
  dragToTurn?: boolean
  /** Draw once, no animation (lists). */
  still?: boolean
  onClick?: () => void
  className?: string
  title?: string
}

export function Mascot({ config, size, state = 'idle', mood, reactive = false, dragToTurn = false, still = false, onClick, className, title }: MascotProps) {
  const host = useRef<HTMLDivElement>(null)
  const av = useRef<MountedAvatar | null>(null)
  const [dark, setDark] = useState(isDark)
  const [fx, setFx] = useState<'' | 'poke' | 'talk' | 'doze' | 'hop'>('')
  const [moodNow, setMoodNow] = useState<AvatarMood | null>(null)
  const [stateNow, setStateNow] = useState<AvatarState | null>(null)
  const view = useRef({ yaw: config.yaw, pitch: config.pitch })
  const pokes = useRef<number[]>([])
  const anim = useRef<number | null>(null)
  const dozing = useRef(false)

  // Follow light / dark mode.
  useEffect(() => {
    const mo = new MutationObserver(() => setDark(isDark()))
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => mo.disconnect()
  }, [])

  // Mount once per shape; everything else is an update.
  const def = shapeOf(config)
  useEffect(() => {
    if (!host.current) return
    const c = mascotColors(config, dark)
    av.current = mountAvatar(host.current, {
      definition: def,
      ...c,
      depth: config.depth,
      state,
      mood: mood ?? config.mood,
      followPointer: config.followPointer && !still,
      view: { yaw: config.yaw, pitch: config.pitch },
      reducedMotion: config.calm ? true : 'system',
      still,
      label: config.name
    })
    return () => {
      av.current?.destroy()
      av.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def.body.path, def.eyes.x, def.eyes.y, def.eyes.spacing, def.eyes.scale, still])

  useEffect(() => {
    view.current = { yaw: config.yaw, pitch: config.pitch }
    av.current?.update({
      ...mascotColors(config, dark),
      depth: config.depth,
      state: stateNow ?? state,
      mood: moodNow ?? mood ?? config.mood,
      followPointer: config.followPointer && !still && !dozing.current,
      view: view.current,
      reducedMotion: config.calm ? true : 'system',
      label: config.name
    })
  }, [config, dark, state, mood, moodNow, stateNow, still])

  /** Animate the view (spin, nod) and return to rest. */
  const animateView = (ms: number, f: (t: number) => { yaw: number; pitch: number }) => {
    if (config.calm) return
    if (anim.current) cancelAnimationFrame(anim.current)
    const t0 = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / ms)
      av.current?.update({ view: f(t), holdGaze: t < 1 })
      if (t < 1) anim.current = requestAnimationFrame(tick)
      else av.current?.update({ view: view.current, holdGaze: false })
    }
    anim.current = requestAnimationFrame(tick)
  }
  const flash = (kind: 'poke' | 'hop', ms: number, happy = true) => {
    setFx(kind)
    if (happy) setMoodNow('happy')
    window.setTimeout(() => {
      setFx((f) => (f === kind ? '' : f))
      setMoodNow(null)
    }, ms)
  }
  const spin = () => animateView(900, (t) => ({ yaw: view.current.yaw + Math.PI * 2 * (1 - Math.pow(1 - t, 3)), pitch: view.current.pitch }))
  const nod = () => animateView(700, (t) => ({ yaw: view.current.yaw, pitch: view.current.pitch + Math.sin(t * Math.PI * 2) * 0.35 }))

  // App events.
  useEffect(() => {
    if (!reactive) return
    return onMascot((e) => {
      if (e.type === 'nod' && config.play.reactions) nod()
      if (e.type === 'celebrate' && config.play.reactions) {
        setStateNow('done')
        setMoodNow('happy')
        window.setTimeout(() => (setStateNow(null), setMoodNow(null)), 4500)
      }
      if (e.type === 'talk') setFx(e.on ? 'talk' : '')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reactive, config.play.reactions, config.calm])

  // Away: look around after 45 s, doze off after 4 min; wake up with a hop.
  useEffect(() => {
    if (!config.play.idleLife || still || config.calm) return
    let last = Date.now()
    let lookTimer = 0
    const wake = () => {
      last = Date.now()
      if (dozing.current) {
        dozing.current = false
        setFx('')
        av.current?.update({ lookAt: null, followPointer: config.followPointer, state: stateNow ?? state })
        flash('hop', 1400)
      }
    }
    const tick = window.setInterval(() => {
      const idle = Date.now() - last
      if (idle > 240_000 && !dozing.current) {
        dozing.current = true
        setFx('doze')
        av.current?.update({ lookAt: { x: 0, y: 0.9 }, followPointer: false })
      } else if (idle > 45_000 && !dozing.current && Date.now() - lookTimer > 3000) {
        lookTimer = Date.now()
        av.current?.update({ lookAt: { x: Math.random() * 2 - 1, y: Math.random() * 1.2 - 0.6 } })
      } else if (idle <= 45_000) av.current?.update({ lookAt: null })
    }, 1000)
    const events = ['pointermove', 'keydown', 'pointerdown', 'wheel']
    events.forEach((ev) => window.addEventListener(ev, wake, { passive: true }))
    return () => {
      window.clearInterval(tick)
      events.forEach((ev) => window.removeEventListener(ev, wake))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.play.idleLife, config.calm, config.followPointer, still])

  // Poke and drag-to-turn.
  const drag = useRef<{ x: number; y: number; moved: boolean; yaw: number; pitch: number } | null>(null)
  const onPointerDown = (e: React.PointerEvent) => {
    if (still) return
    drag.current = { x: e.clientX, y: e.clientY, moved: false, yaw: view.current.yaw, pitch: view.current.pitch }
    if (dragToTurn && config.play.drag) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || !dragToTurn || !config.play.drag) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 4) return
    d.moved = true
    av.current?.update({ view: { yaw: d.yaw + dx * 0.012, pitch: Math.max(-0.8, Math.min(0.8, d.pitch + dy * 0.008)) }, holdGaze: true })
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.moved) {
      // Ease back to its resting pose.
      const from = { ...d }
      animateView(450, (t) => ({ yaw: from.yaw + (view.current.yaw - from.yaw) * t, pitch: from.pitch + (view.current.pitch - from.pitch) * t }))
      return
    }
    if (config.play.poke) {
      const now = Date.now()
      pokes.current = [...pokes.current.filter((p) => now - p < 1200), now]
      if (pokes.current.length >= 3) {
        pokes.current = []
        spin()
        flash('hop', 1100)
      } else flash('poke', 600)
    }
    onClick?.()
  }

  return (
    <div
      className={cn('mascot select-none', fx && `mascot-${fx}`, (onClick || config.play.poke) && !still && 'cursor-pointer', className)}
      style={{ width: size, height: size }}
      title={title ?? config.name}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (drag.current = null)}
    >
      <div ref={host} style={{ width: '100%', height: '100%' }} />
    </div>
  )
}
