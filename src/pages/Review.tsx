// Review: one new lead at a time. A = approve (goes to "New leads to call"), S = skip, X = never
// pitch, Enter = open, U = undo (last 20). Decisions train the learning score (Settings → Scoring).
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Ban, Check, ClipboardCheck, ExternalLink, SkipForward, Undo2 } from 'lucide-react'
import type { ReviewQueue } from '@shared/api'
import type { LeadDetail } from '@shared/leads'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { QualityBadge, ScoreBadge } from '@/components/Crm'
import { ProblemList } from '@/components/ProblemList'
import { EstimatePanel } from '@/components/Estimate'
import { CompetitorsPanel } from '@/components/Competitors'
import { Badge, Button, Card, CardBody, EmptyState, PageHeader } from '@/components/ui'

type D = 'approve' | 'skip' | 'exclude'
const media = (rel: string | null | undefined) => (rel ? `lh-media://${rel}` : null)

export function ReviewPage() {
  const toast = useToast()
  const nav = useNavigate()
  const [q, setQ] = useState<ReviewQueue | null>(null)
  const [lead, setLead] = useState<LeadDetail | null>(null)
  const undo = useRef<{ id: number; name: string; d: D }[]>([])
  const busy = useRef(false)
  const card = q?.cards[0] ?? null

  useEffect(() => void api.review.queue().then(setQ), [])
  useEffect(() => {
    setLead(null)
    if (card) void api.leads.get(card.id).then(setLead)
  }, [card?.id])

  const act = useCallback(
    async (d: D) => {
      if (!card || busy.current) return
      busy.current = true
      try {
        setQ(await api.review.decide(card.id, d))
        undo.current = [{ id: card.id, name: card.name, d }, ...undo.current].slice(0, 20)
        toast(`${card.name}: ${d === 'approve' ? 'approved — in New leads to call' : d === 'skip' ? 'skipped' : 'never pitch'} (U to undo)`)
      } finally {
        busy.current = false
      }
    },
    [card, toast]
  )
  const back = useCallback(async () => {
    const last = undo.current.shift()
    if (!last) return toast('Nothing to undo')
    setQ(await api.review.undo(last.id))
    toast(`Undone: ${last.name}`)
  }, [toast])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'a') void act('approve')
      else if (k === 's') void act('skip')
      else if (k === 'x') void act('exclude')
      else if (k === 'u') void back()
      else if (e.key === 'Enter' && card) nav(`/leads/${card.id}`)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [act, back, card, nav])

  const header = (
    <PageHeader
      title="Review"
      description="Decide quickly which new leads are worth calling. A = approve · S = skip · X = never pitch · Enter = open · U = undo"
      actions={q ? <Badge>{q.total} to review</Badge> : undefined}
    />
  )
  if (!q) return header
  if (!card)
    return (
      <>
        {header}
        <EmptyState icon={<ClipboardCheck className="h-5 w-5" />} title="All reviewed">
          New leads from your searches appear here. Leads with a high score or without a phone number are handled automatically (Settings → Scoring).
          {undo.current.length > 0 && (
            <div className="mt-3">
              <Button size="sm" variant="outline" onClick={() => void back()}>
                <Undo2 className="h-3.5 w-3.5" /> Undo last (U)
              </Button>
            </div>
          )}
        </EmptyState>
      </>
    )
  const w = lead?.website
  return (
    <>
      {header}
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card>
            <CardBody className="space-y-4">
              <div className="flex items-start gap-3">
                <ScoreBadge score={card.score} className="h-10 min-w-16 rounded-lg px-2.5 text-lg" />
                <div className="min-w-0 flex-1">
                  <Link to={`/leads/${card.id}`} className="text-xl font-semibold hover:underline">
                    {card.name} <ExternalLink className="inline h-4 w-4 text-muted-foreground" />
                  </Link>
                  <div className="text-sm text-muted-foreground">{[card.category, card.area].filter(Boolean).join(', ')}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {lead && <QualityBadge quality={lead.quality} reasons={lead.qualityReasons} className="ring-1 ring-border ring-inset" />}
                    {lead && lead.qualityReasons.length > 0 && <span className="text-xs text-muted-foreground">{lead.qualityReasons.slice(0, 3).join(', ')}</span>}
                    {card.radar && <Badge tone="primary">{card.radar === 'recently_opened' ? 'Recently opened' : card.radar}</Badge>}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void act('approve')}>
                  <Check className="h-4 w-4" /> Approve (A)
                </Button>
                <Button variant="outline" onClick={() => void act('skip')}>
                  <SkipForward className="h-4 w-4" /> Skip (S)
                </Button>
                <Button variant="outline" onClick={() => void act('exclude')}>
                  <Ban className="h-4 w-4" /> Never pitch (X)
                </Button>
                <Button variant="ghost" onClick={() => void back()} disabled={!undo.current.length}>
                  <Undo2 className="h-4 w-4" /> Undo (U)
                </Button>
              </div>
              {lead?.insights && (
                <>
                  <ProblemList problems={lead.insights.problems} staleDays={30} />
                  {lead.insights.pitchCall && <p className="rounded-lg bg-muted/60 p-3 text-sm italic">“{lead.insights.pitchCall}”</p>}
                </>
              )}
              {w && (w.desktopShot || w.mobileShot) && (
                <div className="flex flex-wrap items-start gap-3">
                  {w.desktopShot && <img src={media(w.desktopShot)!} alt="Desktop" className="max-h-64 rounded-lg border" />}
                  {w.mobileShot && <img src={media(w.mobileShot)!} alt="Phone" className="max-h-64 rounded-lg border" />}
                </div>
              )}
              {!lead?.websiteUrl && lead && <p className="text-sm text-muted-foreground">No website.</p>}
            </CardBody>
          </Card>
        </div>
        <div className="space-y-4">
          <EstimatePanel leadId={card.id} />
          <CompetitorsPanel leadId={card.id} />
        </div>
      </div>
    </>
  )
}
