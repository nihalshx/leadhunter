// First-run guide (a short setup wizard on a fresh install) and the Getting started checklist
// on Home. Everything here can also be done later in Settings.

import { formatMoney } from '@shared/money'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BookOpen, Check, CheckCircle2, Circle, ExternalLink, Loader2, Rocket, Sparkles, X } from 'lucide-react'
import type { OnboardingStatus } from '@shared/onboarding'
import type { AppSettings } from '@shared/settings'
import { providerInfo } from '@shared/aiProviders'
import { DEFAULT_MASCOT, MASCOT_SHAPES, activeMascot, cleanMascot, type MascotConfig } from '@shared/mascot'
import { Mascot } from '@/components/Mascot'

const BUDDY_COLOURS = ['theme', '#2563eb', '#16a34a', '#f59e0b', '#ef4444', '#a855f7', '#ec4899', '#14b8a6']
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Logo } from '@/components/Logo'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from '@/components/ui'

// ---------- Home checklist ----------

export function GettingStartedCard() {
  const [st, setSt] = useState<OnboardingStatus | null>(null)
  const [hidden, setHidden] = useState(true)
  const [showAll, setShowAll] = useState(false)
  useEffect(() => {
    const load = () => {
      void api.onboarding.status().then(setSt)
      void api.settings.get().then((s) => setHidden(s.onboarding.checklistHidden))
    }
    load()
    window.addEventListener('focus', load)
    window.addEventListener('nextlead:activity', load)
    return () => {
      window.removeEventListener('focus', load)
      window.removeEventListener('nextlead:activity', load)
    }
  }, [])
  if (!st || hidden) return null
  const required = st.items.filter((i) => !i.optional)
  if (required.every((i) => i.done) && st.items.filter((i) => i.optional && !i.done).length === 0) return null
  const hide = async () => {
    await api.settings.save({ onboarding: { checklistHidden: true } })
    setHidden(true)
  }
  const pct = Math.round((st.done / st.total) * 100)
  const todo = st.items.filter((i) => !i.done)
  const shown = showAll ? st.items : todo.slice(0, 4)
  return (
    <Card className="mb-6">
      <CardHeader
        icon={<Rocket />}
        title="Getting started"
        description={`${st.done} of ${st.total} done`}
        action={
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" onClick={openGuide} title="Walk through the setup guide again">
              <BookOpen className="h-3.5 w-3.5" /> Open guide
            </Button>
            <Button size="sm" variant="ghost" onClick={hide} title="Hide this checklist">
              <X className="h-3.5 w-3.5" /> Hide
            </Button>
          </div>
        }
      />
      <CardBody className="pt-4">
        <div className="mb-3 h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        <div className="grid gap-x-6 gap-y-0.5 md:grid-cols-2">
          {shown.map((i) => (
            <Link key={i.key} to={i.to} className={cn('flex items-start gap-2.5 rounded-lg px-2 py-2 hover:bg-muted/60', i.done && 'opacity-60')}>
              {i.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="min-w-0">
                <span className={cn('text-sm font-medium', i.done && 'line-through')}>{i.label}</span>
                {i.optional && !i.done && <span className="ml-1.5 text-xs text-muted-foreground">optional</span>}
                {!i.done && <span className="block text-xs text-muted-foreground">{i.hint}</span>}
              </span>
            </Link>
          ))}
        </div>
        {st.items.length > todo.slice(0, 4).length && (
          <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-2 cursor-pointer px-2 text-[13px] font-medium text-muted-foreground hover:text-foreground">
            {showAll ? 'Show only the next steps' : `Show all ${st.total} steps`}
          </button>
        )}
      </CardBody>
    </Card>
  )
}

// ---------- First-run guide ----------

const STEPS = ['Welcome', 'Prices', 'AI', 'Logins', 'Your buddy', 'First search'] as const

/** Open the setup guide again (Home checklist, Settings → About). */
export const openGuide = () => window.dispatchEvent(new Event('nextlead:open-guide'))

/** Shown once on a fresh install (no searches yet). Installs that already have data skip it. */
export function FirstRunGuide() {
  const [s, setS] = useState<AppSettings | null>(null)
  const [show, setShow] = useState(false)
  useEffect(() => {
    void (async () => {
      const settings = await api.settings.get()
      if (settings.onboarding.done) return
      const st = await api.onboarding.status()
      if (st.leads > 0 || st.items.find((i) => i.key === 'search')?.done) {
        // Already in use: no wizard, the Home checklist is enough.
        await api.settings.save({ onboarding: { done: true } })
        return
      }
      setS(settings)
      setShow(true)
    })()
    const again = () => void api.settings.get().then((x) => (setS(x), setShow(true)))
    window.addEventListener('nextlead:open-guide', again)
    return () => window.removeEventListener('nextlead:open-guide', again)
  }, [])
  if (!show || !s) return null
  return <Wizard initial={s} onClose={() => setShow(false)} />
}

function Wizard({ initial, onClose }: { initial: AppSettings; onClose: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [a, setA] = useState(initial.agency)
  const [ai, setAi] = useState<'google' | 'local' | 'none'>(initial.ai.provider === 'local' ? 'local' : 'google')
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [logins, setLogins] = useState({ instagram: false, google: false })
  const [niche, setNiche] = useState('')
  const [buddy, setBuddy] = useState<MascotConfig>(() => cleanMascot(activeMascot(initial.mascot) ?? DEFAULT_MASCOT) ?? DEFAULT_MASCOT)
  const [place, setPlace] = useState('')
  useEffect(() => {
    void api.instagram.status().then((x) => setLogins((l) => ({ ...l, instagram: x.loggedIn })))
    void api.reviews.status().then((x) => setLogins((l) => ({ ...l, google: x.loggedIn })))
  }, [])

  async function finish(goSearch: boolean) {
    await api.settings.save({ onboarding: { done: true } })
    onClose()
    if (goSearch && niche.trim()) navigate(`/search?niche=${encodeURIComponent(niche.trim())}&location=${encodeURIComponent(place.trim())}`)
    else navigate('/')
  }

  async function next() {
    setBusy(true)
    try {
      if (step === 0 || step === 1) await api.settings.save({ agency: { agencyName: a.agencyName, ownerName: a.ownerName, phone: a.phone, email: a.email, services: a.services } })
      if (step === 2) {
        if (ai === 'google') {
          if (key.trim()) await api.secrets.set('geminiApiKey', key.trim())
          await api.settings.save({ ai: { enabled: true, provider: 'google', model: providerInfo('google').defaultModel } })
        } else if (ai === 'local') await api.settings.save({ ai: { enabled: true, provider: 'local' } })
        else await api.settings.save({ ai: { enabled: false } })
      }
      if (step === 4) {
        const m = { ...buddy, name: buddy.name.trim() || DEFAULT_MASCOT.name }
        const list = initial.mascot.list.some((x) => x.id === m.id) ? initial.mascot.list.map((x) => (x.id === m.id ? m : x)) : [m, ...initial.mascot.list]
        await api.settings.save({ mascot: { enabled: true, activeId: m.id, list } } as never)
      }
      setStep((x) => x + 1)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }

  const setService = (i: number, startingPrice: string) => setA({ ...a, services: a.services.map((x, j) => (j === i ? { ...x, startingPrice } : x)) })
  const canNext = step !== 0 || (a.agencyName.trim() && a.ownerName.trim())

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <Card className="flex max-h-[94vh] w-full max-w-xl flex-col">
        <div className="flex items-center justify-between border-b px-6 py-4">
          <Logo className="h-6 w-auto" />
          <div className="flex items-center gap-1.5" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((x, i) => (
              <span key={x} title={x} className={cn('h-1.5 rounded-full transition-all', i === step ? 'w-6 bg-foreground' : i < step ? 'w-3 bg-foreground/50' : 'w-3 bg-muted')} />
            ))}
          </div>
          <button type="button" onClick={() => finish(false)} className="text-xs text-muted-foreground hover:text-foreground">
            Skip setup
          </button>
        </div>
        <CardBody className="space-y-5 overflow-y-auto px-6 py-6">
          {step === 0 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Welcome to NextLead 👋</h2>
                <p className="mt-1 text-sm text-muted-foreground">Two minutes of setup. Your name and agency go into call openers, WhatsApp messages and proposals. Everything stays on this laptop.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Your name">
                  <Input autoFocus value={a.ownerName} placeholder="e.g. Rahul" onChange={(e) => setA({ ...a, ownerName: e.target.value })} />
                </Field>
                <Field label="Agency name">
                  <Input value={a.agencyName} placeholder="e.g. Codifykit" onChange={(e) => setA({ ...a, agencyName: e.target.value })} />
                </Field>
                <Field label="Phone (for proposals)">
                  <Input value={a.phone} placeholder="+91 98xxx xxxxx" onChange={(e) => setA({ ...a, phone: e.target.value })} />
                </Field>
                <Field label="Email (for proposals)">
                  <Input value={a.email} onChange={(e) => setA({ ...a, email: e.target.value })} />
                </Field>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Your services and prices</h2>
                <p className="mt-1 text-sm text-muted-foreground">Starting prices fill in your proposals. Leave empty to show “on request”. Write monthly ones like “{formatMoney(8000, a.currency)}/month”.</p>
              </div>
              <div className="space-y-2">
                {a.services.map((x, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{x.name}</span>
                    <Input className="w-44" value={x.startingPrice} placeholder={`e.g. ${formatMoney(15000, a.currency)}`} onChange={(e) => setService(i, e.target.value)} />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">You can rename services or add more later in Settings → Agency profile.</p>
            </>
          )}
          {step === 2 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">AI help (optional, free)</h2>
                <p className="mt-1 text-sm text-muted-foreground">AI writes better openers and reviews websites and Instagram posters. Without it, NextLead uses templates — everything still works.</p>
              </div>
              <div className="space-y-2">
                {(
                  [
                    ['google', 'Google Gemini', 'Free key from Google AI Studio. Best quality; also reviews screenshots.'],
                    ['local', 'NextLead offline AI', 'Free and private, runs on this laptop after a one-time 2–5 GB download (Settings → AI models).'],
                    ['none', 'Not now', 'Use templates. You can turn AI on any time.']
                  ] as const
                ).map(([id, name, text]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setAi(id)}
                    className={cn('flex w-full items-start gap-3 rounded-xl border p-3.5 text-left', ai === id ? 'border-foreground ring-1 ring-foreground' : 'hover:bg-muted/50')}
                  >
                    {ai === id ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                    <span>
                      <span className="text-sm font-semibold">{name}</span>
                      <span className="block text-xs text-muted-foreground">{text}</span>
                    </span>
                  </button>
                ))}
              </div>
              {ai === 'google' && (
                <Field
                  label="Gemini API key"
                  hint={
                    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-link hover:underline">
                      Get a free key at aistudio.google.com <ExternalLink className="h-3 w-3" />
                    </a>
                  }
                >
                  <Input type="password" value={key} placeholder="Paste your key (saved encrypted on this laptop)" onChange={(e) => setKey(e.target.value)} />
                </Field>
              )}
            </>
          )}
          {step === 3 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Logins (optional)</h2>
                <p className="mt-1 text-sm text-muted-foreground">Use spare accounts, not your main ones. NextLead never types passwords or solves checks — you sign in yourself, once.</p>
              </div>
              {(
                [
                  ['instagram', 'Instagram', 'To check how active a lead’s Instagram is.', () => api.instagram.login()],
                  ['google', 'Google (for reviews)', 'Google shows reviews only when signed in.', () => api.reviews.login()]
                ] as const
              ).map(([k, name, why, login]) => (
                <div key={k} className="flex items-center gap-3 rounded-xl border p-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold">{name}</div>
                    <div className="text-xs text-muted-foreground">{why}</div>
                  </div>
                  {logins[k] ? (
                    <Badge tone="success">
                      <Check className="h-3 w-3" /> Signed in
                    </Badge>
                  ) : (
                    <Button size="sm" variant="outline" onClick={async () => {
                        const r = await login()
                        setLogins((l) => ({ ...l, [k]: r.loggedIn }))
                      }}>
                      Log in
                    </Button>
                  )}
                </div>
              ))}
            </>
          )}
          {step === 4 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Meet your buddy</h2>
                <p className="mt-1 text-sm text-muted-foreground">It lives in the corner: says hello, shows when the agent is thinking, and celebrates when you win a client. Click it to chat. Change everything later in Settings → Appearance.</p>
              </div>
              <div className="flex items-center gap-5">
                <div className="flex h-32 w-32 shrink-0 items-center justify-center rounded-xl border bg-muted/40">
                  <Mascot config={buddy} size={96} reactive dragToTurn />
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                  <Field label="Its name">
                    <Input value={buddy.name} maxLength={24} placeholder="e.g. Kuttan" onChange={(e) => setBuddy({ ...buddy, name: e.target.value })} />
                  </Field>
                  <div className="flex flex-wrap gap-1.5">
                    {BUDDY_COLOURS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        title={c === 'theme' ? 'Black / white (follows the theme)' : c}
                        onClick={() => setBuddy({ ...buddy, color: c })}
                        className={cn('h-6 w-6 rounded-full border-2', buddy.color === c ? 'border-foreground' : 'border-transparent')}
                        style={{ background: c === 'theme' ? 'linear-gradient(135deg,#111 50%,#f5f5f5 50%)' : c }}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {MASCOT_SHAPES.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    title={x.name}
                    onClick={() => setBuddy({ ...buddy, shapeId: x.id, custom: null })}
                    className={cn('flex items-center justify-center rounded-lg border p-1', buddy.shapeId === x.id ? 'border-foreground bg-muted' : 'hover:bg-muted')}
                  >
                    <Mascot config={{ ...buddy, shapeId: x.id, custom: null }} size={30} still />
                  </button>
                ))}
              </div>
            </>
          )}
          {step === 5 && (
            <>
              <div>
                <h2 className="text-xl font-bold tracking-tight">Your first search</h2>
                <p className="mt-1 text-sm text-muted-foreground">Which businesses, where? NextLead finds them on Google Maps, checks their website and Instagram, and scores each one.</p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Type of business">
                  <Input autoFocus value={niche} placeholder="e.g. Dental clinics" onChange={(e) => setNiche(e.target.value)} />
                </Field>
                <Field label="Area">
                  <Input value={place} placeholder="e.g. Kakkanad, Kochi" onChange={(e) => setPlace(e.target.value)} />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">Start with about 20 results. Daily automatic backups are on (Settings → Data).</p>
            </>
          )}
        </CardBody>
        <div className="flex items-center justify-between border-t px-6 py-4">
          <Button variant="ghost" onClick={() => setStep((x) => Math.max(0, x - 1))} disabled={step === 0}>
            <ArrowLeft className="h-4 w-4" /> Back
          </Button>
          {step < STEPS.length - 1 ? (
            <Button onClick={next} disabled={busy || !canNext}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} {step === 3 ? 'Next' : step === 4 ? 'Keep this buddy' : 'Save and continue'} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button onClick={() => finish(true)}>
              <Sparkles className="h-4 w-4" /> {niche.trim() ? 'Set up the search' : 'Finish'}
            </Button>
          )}
        </div>
      </Card>
    </div>
  )
}
