import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  CalendarPlus,
  ArrowLeft,
  Sparkles,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  RefreshCw,
  Star,
  X as XIcon
} from 'lucide-react'
import type { LeadDetail } from '@shared/leads'
import { SOCIAL_LABELS, type WebsiteAudit } from '@shared/website'
import { CALL_OUTCOMES, LOSS_REASONS, OPEN_STATUSES, REASON_STATUSES, type CallOutcome } from '@shared/insights'
import { CallbackPicker, FollowUpQuick, NoteDateHint, QualityBadge, ScoreBadge, SizeBadge, StatusSelect, formatDate, isOverdue, statusTone } from '@/components/Crm'
import { Field, Input, Select, Textarea } from '@/components/ui'
import { activityChanged } from '@/lib/activity'
import { emitMascot } from '@/lib/mascotBus'
import { api } from '@/lib/api'
import { VoiceNoteButton } from '@/components/VoiceNote'
import type { LeadChange } from '@shared/schedules'
import { googleCalendarLink } from '@shared/calendar'
import { LeadMeetingsPanel } from '@/components/MeetingRecording'
import { DealPanel, ProposalsPanel } from '@/components/Deals'
import { LeadSequencePanel } from '@/components/Sequences'
import { CompetitorsPanel } from '@/components/Competitors'
import { ReviewsPanel } from '@/components/Reviews'
import { ProblemList } from '@/components/ProblemList'
import { EstimatePanel } from '@/components/Estimate'
import { ImageMatchesPanel } from '@/components/ImageMatches'
import { ScanReportPanel } from '@/components/ScanReport'
import { LeadChatPanel } from '@/components/LeadChat'
import { ScanToCall } from '@/components/QrCode'
import { askToRecord, onMeetingChanged } from '@/lib/meetingRecorder'
import { useAiMode } from '@/lib/aiMode'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'

const media = (rel: string | null, stamp: string) => (rel ? `lh-media://${rel}?v=${encodeURIComponent(stamp)}` : null)

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b py-2 text-sm last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

function Check2({ ok, good, bad }: { ok: boolean | null; good: string; bad: string }) {
  if (ok == null) return <span className="text-muted-foreground">—</span>
  return ok ? (
    <span className="inline-flex items-center gap-1 text-success">
      <Check className="h-3.5 w-3.5" /> {good}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-danger">
      <XIcon className="h-3.5 w-3.5" /> {bad}
    </span>
  )
}

export function LeadDetailPage() {
  const { id } = useParams()
  const toast = useToast()
  const [lead, setLead] = useState<LeadDetail | null | undefined>(undefined)
  const [auditing, setAuditing] = useState(false)

  // Bumped when a meeting summary is applied, so the sales panel shows the new notes.
  const [crmVersion, setCrmVersion] = useState(0)

  useEffect(() => {
    api.leads.get(Number(id)).then(setLead)
  }, [id])

  useEffect(
    () =>
      onMeetingChanged((m) => {
        if (m.businessId !== Number(id) || !m.applied) return
        void api.leads.get(Number(id)).then((l) => (setLead(l), setCrmVersion((v) => v + 1)))
      }),
    [id]
  )

  async function recheck() {
    if (!lead) return
    setAuditing(true)
    try {
      setLead(await api.leads.auditWebsite(lead.id))
      toast('Website checked')
    } catch {
      toast('Could not check the website', 'error')
    } finally {
      setAuditing(false)
    }
  }

  if (lead === undefined) return null
  if (lead === null)
    return (
      <p className="text-sm text-muted-foreground">
        This lead no longer exists. <Link to="/leads" className="text-primary">Back to leads</Link>
      </p>
    )

  const primary = lead.phones[0]
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text)
    toast('Copied')
  }

  return (
    <>
      <Link to="/leads" className="mb-5 inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All leads
      </Link>

      {/* Header */}
      <div className="mb-7 flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-start gap-4">
          <ScoreBadge score={lead.insights?.score} className="mt-1 h-10 min-w-16 rounded-lg px-2.5 text-lg" />
          <div className="min-w-0">
            <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em]">{lead.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-muted-foreground">
              {lead.category && <span>{lead.category}</span>}
              {(lead.area || lead.city) && <span>{[lead.area, lead.city].filter(Boolean).join(', ')}</span>}
              {lead.rating != null && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-warning text-warning" /> <span className="font-medium text-foreground tabular-nums">{lead.rating.toFixed(1)}</span>
                  {lead.reviewCount != null ? (
                    `(${lead.reviewCount} reviews)`
                  ) : (
                    <Link to="/settings?tab=Google%20reviews" className="text-xs text-link hover:underline" title="Signed out, Google shows only the rating. Sign in with a spare Google account to see review counts.">
                      (rating only, sign in to Google for review data)
                    </Link>
                  )}
                </span>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <QualityBadge quality={lead.quality} reasons={lead.qualityReasons} className="ring-1 ring-border ring-inset" />
              <SizeBadge size={lead.size} reasons={lead.sizeReasons} />
              <Badge tone={statusTone(lead.status)}>{lead.status}</Badge>
              {lead.businessStatus === 'permanently_closed' && <Badge tone="danger">Permanently closed</Badge>}
              {lead.businessStatus === 'temporarily_closed' && <Badge tone="warning">Temporarily closed</Badge>}
              {lead.searches.some((s) => s.alreadyInList) && <Badge>Found in {lead.searches.length} searches</Badge>}
              {lead.insights && !lead.insights.callable && <Badge tone="danger">Not callable</Badge>}
              {lead.radarKind && <Badge tone="primary">{lead.radarKind === 'recently_opened' ? 'Recently opened' : lead.radarKind === 'new_domain' ? 'New website' : lead.radarKind}</Badge>}
              <MentionedIn leadId={lead.id} />
              <ExcludeControl lead={lead} onChange={() => void api.leads.get(lead.id).then(setLead)} />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {primary?.e164 && (
            <>
              <a href={`tel:${primary.e164}`}>
                <Button>
                  <Phone className="h-4 w-4" /> Call {primary.display}
                </Button>
              </a>
              {primary.type === 'mobile' && (
                <a
                  href={`https://wa.me/${primary.e164.replace('+', '')}${lead.insights?.pitchWhatsapp ? `?text=${encodeURIComponent(lead.insights.pitchWhatsapp)}` : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Opens WhatsApp with your opening message filled in (you still press Send)"
                >
                  <Button variant="outline" className="text-success">
                    <MessageCircle className="h-4 w-4" /> WhatsApp
                  </Button>
                </a>
              )}
              <Button variant="outline" size="icon" title="Copy number" aria-label="Copy number" onClick={() => copy(primary.display)}>
                <Copy className="h-4 w-4" />
              </Button>
              <ScanToCall e164={primary.e164} display={primary.display} mobile={primary.type === 'mobile'} whatsappText={lead.insights?.pitchWhatsapp} />
            </>
          )}
          {lead.mapsUrl && (
            <a href={lead.mapsUrl} target="_blank" rel="noreferrer">
              <Button variant="outline" size="icon" title="Open in Google Maps" aria-label="Open in Google Maps">
                <MapPin className="h-4 w-4" />
              </Button>
            </a>
          )}
        </div>
      </div>

      {lead.qualityReasons.length > 0 && (
        <div className="mb-6 flex flex-wrap items-start gap-x-6 gap-y-2 rounded-xl border bg-card px-5 py-3.5 text-[13px]">
          <span className="font-semibold">Why {lead.quality === 'high' ? 'this is a high-quality lead' : lead.quality === 'good' ? 'this is a good lead' : 'this lead is low quality'}</span>
          {lead.qualityReasons.map((r) => (
            <span key={r} className="text-muted-foreground">
              {r}
            </span>
          ))}
        </div>
      )}

      {(lead.size === 'large' || lead.size === 'medium') && lead.sizeReasons.length > 0 && (
        <div className="mb-6 rounded-xl border bg-card px-5 py-3.5 text-[13px]">
          <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
            <span className="font-semibold">Why this looks like a {lead.size === 'large' ? 'big company' : 'mid-size company'}</span>
            {lead.sizeReasons.map((r) => (
              <span key={r} className="text-muted-foreground">
                {r}
              </span>
            ))}
          </div>
          <p className="mt-2 text-muted-foreground">
            Bigger project: ask for the owner or the marketing head, and offer a full package (website, ads, social media and automation) instead of one small job.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[360px_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Contact" />
            <CardBody className="space-y-3 text-sm">
              {lead.phones.length === 0 && <Badge tone="danger">No phone number — not callable</Badge>}
              {lead.phones.map((p) => (
                <div key={p.display} className="flex items-center justify-between gap-2">
                  <a href={p.e164 ? `tel:${p.e164}` : undefined} className="inline-flex items-center gap-2 hover:text-primary">
                    <Phone className="h-4 w-4 text-muted-foreground" /> {p.display}
                  </a>
                  <span className="text-xs text-muted-foreground">
                    {p.type === 'mobile' ? 'Mobile' : p.type === 'landline' ? 'Landline' : 'Unknown'} · from {p.source === 'website' ? 'website' : 'Maps'}
                  </span>
                </div>
              ))}
              {lead.emails.map((e) => (
                <div key={e.email} className="flex items-center justify-between gap-2">
                  <a href={`mailto:${e.email}`} className="inline-flex min-w-0 items-center gap-2 truncate hover:text-primary">
                    <Mail className="h-4 w-4 shrink-0 text-muted-foreground" /> <span className="truncate">{e.email}</span>
                  </a>
                  <button type="button" className="cursor-pointer text-muted-foreground hover:text-foreground" title="Copy" onClick={() => copy(e.email)}>
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {lead.websiteUrl ? (
                <a href={lead.websiteUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 break-all text-link hover:underline">
                  <Globe className="h-4 w-4 shrink-0" /> {lead.websiteUrl}
                </a>
              ) : (
                <Badge tone="warning">No website</Badge>
              )}
              {lead.address && (
                <div className="flex gap-2 text-muted-foreground">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0" /> {lead.address}
                </div>
              )}
            </CardBody>
          </Card>

          <LeadChangesPanel leadId={lead.id} />
          <CrmPanel key={crmVersion} lead={lead} onChange={setLead} />
          <DealPanel lead={lead} onChange={setLead} />
          <LeadSequencePanel leadId={lead.id} status={lead.status} />
          <LeadChatPanel lead={lead} onChange={setLead} />
          <CallLogPanel lead={lead} onChange={setLead} />

          <Card>
            <CardHeader title="Social media" />
            <CardBody className="space-y-2 text-sm">
              {lead.socials.length === 0 && <p className="text-muted-foreground">No social links found{lead.website ? ' on the website' : ' yet'}.</p>}
              {lead.socials.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-2 hover:text-primary">
                  <span>{SOCIAL_LABELS[s.platform]}</span>
                  <span className="inline-flex items-center gap-1 truncate text-muted-foreground">
                    {s.handle} <ExternalLink className="h-3 w-3" />
                  </span>
                </a>
              ))}
            </CardBody>
          </Card>

          {lead.hours && (
            <Card>
              <CardHeader title="Opening hours" />
              <CardBody className="text-sm">
                {Object.entries(lead.hours).map(([day, spans]) => (
                  <div key={day} className="flex justify-between gap-4 py-0.5">
                    <span className="text-muted-foreground">{day}</span>
                    <span>{spans.join(', ') || 'Closed'}</span>
                  </div>
                ))}
              </CardBody>
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-6">
          <OpportunityPanel lead={lead} onChange={setLead} />
          <EstimatePanel leadId={lead.id} version={lead.insights?.score ?? 0} />
          <ImageMatchesPanel leadId={lead.id} onChange={() => void api.leads.get(lead.id).then(setLead)} />
          <ScanReportPanel leadId={lead.id} excluded={!!lead.excludedReason} hasPhone={lead.phones.some((p) => p.e164)} hasEmail={lead.emails.length > 0} />
          <ProposalsPanel lead={lead} />
          <CompetitorsPanel leadId={lead.id} />
          <ReviewsPanel leadId={lead.id} hasMaps={!!lead.mapsUrl} onRescored={() => void api.leads.get(lead.id).then(setLead)} />
          <LeadMeetingsPanel leadId={lead.id} leadName={lead.name} askToRecord={() => askToRecord({ businessId: lead.id, businessName: lead.name })} />
          <WebsitePanel lead={lead} auditing={auditing} onRecheck={recheck} />
          <InstagramPanel lead={lead} onChange={setLead} />
        </div>
      </div>
    </>
  )
}

function WebsitePanel({ lead, auditing, onRecheck }: { lead: LeadDetail; auditing: boolean; onRecheck: () => void }) {
  const a = lead.website
  const action = (
    <Button size="sm" variant="outline" onClick={onRecheck} disabled={auditing}>
      {auditing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      {auditing ? 'Checking… (about 30 s)' : a ? 'Check again' : 'Check website now'}
    </Button>
  )

  if (!lead.websiteUrl) {
    return (
      <Card className="h-fit">
        <CardHeader title="Website" />
        <CardBody>
          <div className="rounded-lg bg-warning/10 p-4 text-sm">
            <b>No website.</b> This business has no website on Google Maps — the biggest opportunity to offer a new website.
          </div>
        </CardBody>
      </Card>
    )
  }

  if (!a) {
    return (
      <Card className="h-fit">
        <CardHeader title="Website" description="Not checked yet." action={action} />
      </Card>
    )
  }

  return (
    <Card className="h-fit">
      <CardHeader
        title="Website audit"
        description={`Checked ${new Date(a.auditedAt).toLocaleString()}${a.renderUsed ? ' · read after loading in the browser' : ''}`}
        action={action}
      />
      <CardBody className="space-y-6">
        {!a.reachable && (
          <div className="rounded-lg bg-danger/10 p-4 text-sm">
            <b>Website not working.</b> {a.error ?? 'It did not answer.'}
          </div>
        )}
        {a.blocked && (
          <div className="rounded-lg bg-warning/10 p-4 text-sm">The site showed a bot check, so some details may be missing.</div>
        )}
        {(a.desktopShot || a.mobileShot) && (
          <div className="flex flex-wrap items-start gap-4">
            {a.desktopShot && (
              <figure className="min-w-0 flex-1">
                <img src={media(a.desktopShot, a.auditedAt)!} alt="Desktop screenshot" className="w-full rounded-lg border" />
                <figcaption className="mt-1 text-xs text-muted-foreground">Desktop</figcaption>
              </figure>
            )}
            {a.mobileShot && (
              <figure className="w-40 shrink-0">
                <img src={media(a.mobileShot, a.auditedAt)!} alt="Mobile screenshot" className="w-full rounded-lg border" />
                <figcaption className="mt-1 text-xs text-muted-foreground">Mobile</figcaption>
              </figure>
            )}
          </div>
        )}

        {lead.websiteAi && (
          <div className="rounded-lg border bg-accent/40 p-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              <span className="text-sm font-semibold">AI design review: {lead.websiteAi.score}/10</span>
            </div>
            <p className="mt-1 text-sm">{lead.websiteAi.summary}</p>
            {lead.websiteAi.issues.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                {lead.websiteAi.issues.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          <div>
            <h4 className="mb-1 text-[13px] font-semibold text-foreground">Basics</h4>
            <Row label="Status">{a.statusCode ?? '—'}</Row>
            <Row label="Secure (HTTPS)">
              <Check2 ok={a.reachable ? a.https && a.httpsValid !== false : null} good="Yes" bad="No" />
            </Row>
            <Row label="Speed">
              {a.responseMs == null ? '—' : (
                <span className={cn(a.responseMs > 3000 ? 'text-danger' : a.responseMs > 1500 ? 'text-warning' : 'text-success')}>
                  <Clock className="mr-1 inline h-3.5 w-3.5" />
                  {(a.responseMs / 1000).toFixed(1)} s
                </span>
              )}
            </Row>
            {a.pageSpeedScore != null && <Row label="PageSpeed (mobile)">{a.pageSpeedScore}/100</Row>}
            <Row label="Mobile-friendly">
              <Check2 ok={a.reachable ? a.viewport : null} good="Yes" bad="No viewport tag" />
            </Row>
            <Row label="Built with">{a.cms}</Row>
            <Row label="Copyright year">
              {a.copyrightYear == null ? '—' : (
                <span className={cn(a.copyrightYear < new Date().getFullYear() - 1 && 'text-warning')}>{a.copyrightYear}</span>
              )}
            </Row>
            <Row label="Broken links">
              {a.linksChecked === 0 ? '—' : a.brokenLinks.length ? (
                <span className="text-danger">{a.brokenLinks.length} of {a.linksChecked} checked</span>
              ) : (
                <span className="text-success">None of {a.linksChecked} checked</span>
              )}
            </Row>
          </div>
          <div>
            <h4 className="mb-1 text-[13px] font-semibold text-foreground">Marketing</h4>
            <Row label="Running ads">
              <Check2 ok={a.reachable ? a.runningAds : null} good="Ad tag on the website (Meta Pixel / Google Ads)" bad="No ad tag on the website (this alone does not prove they run no ads)" />
            </Row>
            <Row label="Meta Pixel">{a.tracking.metaPixel ? 'Yes' : 'No'}</Row>
            <Row label="Google Ads tag">{a.tracking.googleAds ? 'Yes' : 'No'}</Row>
            <Row label="Google Analytics / Tag Manager">{a.tracking.googleAnalytics || a.tracking.googleTagManager ? 'Yes' : 'No'}</Row>
            {(a.tracking.bingAds || a.tracking.linkedinInsight || a.tracking.tiktokPixel) && (
              <Row label="Other">
                {[a.tracking.bingAds && 'Bing', a.tracking.linkedinInsight && 'LinkedIn', a.tracking.tiktokPixel && 'TikTok'].filter(Boolean).join(', ')}
              </Row>
            )}
            <Row label="Contact form">
              <Check2 ok={a.reachable ? a.contactForm : null} good="Yes" bad="No" />
            </Row>
            <Row label="WhatsApp button">
              <Check2 ok={a.reachable ? a.whatsappButton : null} good="Yes" bad="No" />
            </Row>
            <Row label="Click-to-call">
              <Check2 ok={a.reachable ? a.clickToCall : null} good="Yes" bad="No" />
            </Row>
          </div>
        </div>

        <div>
          <h4 className="mb-1 text-[13px] font-semibold text-foreground">SEO basics</h4>
          <Row label="Page title">{a.title ?? <span className="text-danger">Missing</span>}</Row>
          <Row label="Meta description">
            {a.metaDescription ? <span className="line-clamp-2 max-w-md">{a.metaDescription}</span> : <span className="text-danger">Missing</span>}
          </Row>
          <Row label="Main heading (H1)">{a.h1 ? <span className="line-clamp-1 max-w-md">{a.h1}</span> : <span className="text-danger">Missing</span>}</Row>
        </div>

        {a.brokenLinks.length > 0 && <BrokenLinks audit={a} />}
      </CardBody>
    </Card>
  )
}

function BrokenLinks({ audit }: { audit: WebsiteAudit }) {
  return (
    <div>
      <h4 className="mb-1 text-[13px] font-semibold text-foreground">Broken links</h4>
      {audit.brokenLinks.map((b) => (
        <div key={b.url} className="flex justify-between gap-4 border-b py-1.5 text-xs last:border-0">
          <span className="truncate">{b.url}</span>
          <span className="shrink-0 text-danger">{b.status ?? b.error ?? 'error'}</span>
        </div>
      ))}
    </div>
  )
}

function OpportunityPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const toast = useToast()
  const ins = lead.insights
  const [aiBusy, setAiBusy] = useState(false)
  const aiMode = useAiMode()
  const hasKey = aiMode.active
  const [staleDays, setStaleDays] = useState(30)
  useEffect(() => void api.settings.get().then((st) => setStaleDays(st.evidence?.staleDays ?? 30)), [])
  const onRecheck = lead.websiteUrl
    ? () => {
        toast('Checking the website again…')
        void api.leads.auditWebsite(lead.id).then(onChange)
      }
    : undefined
  if (!ins) return null
  const writeWithAi = async () => {
    setAiBusy(true)
    try {
      const res = await api.ai.reviewLead(lead.id)
      onChange(res.lead)
      const msg: Record<string, string> = {
        done: 'AI review and pitch done',
        partial: 'Partly done — see the activity log',
        pending: 'AI could not finish; marked as pending',
        quota: "Today's free AI limit is used up — try again tomorrow",
        badkey: 'The AI service rejected the API key — check Settings',
        off: 'AI mode is off'
      }
      toast(msg[res.outcome] ?? 'Done', res.outcome === 'done' ? 'success' : 'error')
    } catch {
      toast('AI request failed', 'error')
    } finally {
      setAiBusy(false)
    }
  }
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text)
    toast('Copied')
  }
  return (
    <Card>
      <CardHeader
        title={`Opportunity score ${ins.score}/100`}
        description={
          ins.generatedBy === 'ai'
            ? 'Pitch written by AI'
            : lead.aiPending
              ? 'Template pitch — AI pending (run it when the quota allows)'
              : hasKey
                ? 'Template pitch'
                : !aiMode.enabled
                  ? 'Template pitch (AI mode is off)'
                  : 'Template pitch (connect an AI model in Settings for AI pitches)'
        }
        action={
          hasKey ? (
            <Button size="sm" variant="outline" onClick={writeWithAi} disabled={aiBusy}>
              {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              {aiBusy ? 'AI is working…' : ins.generatedBy === 'ai' ? 'Rewrite with AI' : 'Write with AI'}
            </Button>
          ) : undefined
        }
      />
      <CardBody className="space-y-5">
        <div>
          <h4 className="mb-2 text-[13px] font-semibold text-foreground">Problems found</h4>
          <ProblemList problems={ins.problems} staleDays={staleDays} onRecheck={onRecheck} />
          <button
            type="button"
            className="mt-2 text-xs text-link hover:underline"
            title="Looks in the Meta Ad Library and Google Ads Transparency (in the background, a minute or two)"
            onClick={() => void api.radar.checkAds(lead.id).then((n) => toast(n ? 'Checking ads in the background — the problems update when done' : 'Already queued'))}
          >
            Check ads now
          </button>
        </div>
        {ins.services.length > 0 && (
          <div>
            <h4 className="mb-2 text-[13px] font-semibold text-foreground">Services to pitch</h4>
            <div className="flex flex-wrap gap-2">
              {ins.services.map((s) => (
                <Badge key={s} tone="primary">
                  {s}
                </Badge>
              ))}
            </div>
          </div>
        )}
        {[
          ['Call opener', ins.pitchCall],
          ['WhatsApp message', ins.pitchWhatsapp]
        ].map(([label, text]) => (
          <div key={label}>
            <div className="mb-1.5 flex items-center justify-between">
              <h4 className="text-[13px] font-semibold text-foreground">{label}</h4>
              <Button size="sm" variant="ghost" onClick={() => copy(text)}>
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
            <p className="rounded-lg bg-muted p-3 text-sm leading-relaxed">{text}</p>
          </div>
        ))}
      </CardBody>
    </Card>
  )
}

function CrmPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const toast = useToast()
  const [notes, setNotes] = useState(lead.notes)
  const [tags, setTags] = useState(lead.tags)
  useEffect(() => {
    setNotes(lead.notes)
    setTags(lead.tags)
  }, [lead.id, lead.notes, lead.tags])

  const save = async (patch: Parameters<typeof api.crm.update>[1], message = 'Saved') => {
    try {
      onChange(await api.crm.update(lead.id, patch))
      toast(message)
      if (patch.status === 'Won') emitMascot({ type: 'celebrate' })
      if (patch.status === 'Won' && !lead.excludedReason && window.confirm(`${lead.name} is now a client. Mark as client so NextLead never pitches them again (calls, sequences, alerts, exports)? You can undo this.`)) {
        await api.exclusions.excludeLead(lead.id, 'client', 'Client')
        onChange(await api.leads.get(lead.id))
        toast('Marked as client (never pitch)')
      }
      if (patch.status === 'Won') {
        const answer = window.prompt(`Quick one, to make estimates honest: about how many customers does ${lead.name} get per month? (Leave empty to skip — ask them later.)`, '')
        const n = Number(String(answer ?? '').replace(/[^0-9.]/g, ''))
        if (n > 0) {
          const r = await api.estimate.calibrate(lead.id, n)
          toast(r.saved ? `Thanks — ${r.answers} client answer${r.answers === 1 ? '' : 's'} for “${r.niche}” so far` : 'Saved nothing: reviews for this lead have not been read yet')
        }
      }
    } catch {
      toast('Could not save', 'error')
    }
  }

  return (
    <Card>
      <CardHeader title="Sales status" description={`${lead.attempts} call attempt${lead.attempts === 1 ? '' : 's'}`} />
      <CardBody className="space-y-4">
        <Field label="Status">
          <StatusSelect value={lead.status} onChange={(v) => save({ status: v }, `Status: ${v}`)} className="w-full" />
        </Field>
        <CrmExtras lead={lead} save={save} />
        <Field label={<span className={cn(isOverdue(lead.followUpDate) && 'text-danger')}>Follow-up date{isOverdue(lead.followUpDate) ? ' (overdue)' : ''}</span>}>
          <div className="flex gap-2">
            <Input type="date" value={lead.followUpDate ?? ''} onChange={(e) => save({ followUpDate: e.target.value || null, followUpTime: lead.followUpTime }, 'Follow-up saved')} />
            <Input
              type="time"
              className="w-32"
              value={lead.followUpTime ?? ''}
              disabled={!lead.followUpDate}
              title="Callback time (a reminder pops up a few minutes before)"
              onChange={(e) => save({ followUpDate: lead.followUpDate, followUpTime: e.target.value || null }, e.target.value ? `Callback at ${e.target.value}` : 'Time cleared')}
            />
          </div>
          <FollowUpQuick onPick={(v) => save({ followUpDate: v }, v ? `Follow-up: ${formatDate(v)}` : 'Follow-up cleared')} />
          {lead.followUpDate && (
            <a
              className="inline-flex items-center gap-1 text-xs text-link hover:underline"
              target="_blank"
              rel="noreferrer"
              href={googleCalendarLink({
                title: `${lead.status === 'Meeting set' ? 'Meeting' : 'Call'}: ${lead.name}`,
                date: lead.followUpDate,
                time: lead.followUpTime ?? undefined,
                location: lead.address ?? undefined,
                details: [lead.phones[0] && `Phone: ${lead.phones[0].display}`, lead.notes && `Notes: ${lead.notes.slice(0, 500)}`, 'From NextLead']
                  .filter(Boolean)
                  .join('\n')
              })}
            >
              <CalendarPlus className="h-3.5 w-3.5" /> Add to Google Calendar
            </a>
          )}
        </Field>
        <Field label="Tags" hint="Comma separated, e.g. hot, owner-is-doctor">
          <Input value={tags} onChange={(e) => setTags(e.target.value)} onBlur={() => tags !== lead.tags && save({ tags })} />
        </Field>
        <Field label="Notes" hint="Saved when you click outside the box.">
          <Textarea value={notes} rows={4} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== lead.notes && save({ notes }, 'Notes saved')} />
        </Field>
      </CardBody>
    </Card>
  )
}

/** What changed since this lead was last checked (from re-check schedules). Marked seen when shown. */
function LeadChangesPanel({ leadId }: { leadId: number }) {
  const [changes, setChanges] = useState<LeadChange[]>([])
  useEffect(() => {
    void api.changes.list({ businessId: leadId, limit: 10 }).then((list) => {
      setChanges(list)
      const unseen = list.filter((c) => !c.seen).map((c) => c.id)
      if (unseen.length) void api.changes.markSeen(unseen)
    })
  }, [leadId])
  if (!changes.length) return null
  return (
    <Card>
      <CardHeader title="What changed" description="Since this lead was last checked." />
      <CardBody className="space-y-2 pt-2">
        {changes.map((c) => (
          <div key={c.id} className="flex items-start gap-2 text-sm">
            <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', c.goodForUs ? 'bg-danger' : 'bg-muted-foreground/40')} />
            <div>
              <div className={cn(!c.seen && 'font-medium')}>{c.text}</div>
              <div className="text-xs text-muted-foreground">{new Date(c.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
            </div>
          </div>
        ))}
      </CardBody>
    </Card>
  )
}

function CallLogPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const toast = useToast()
  const [outcome, setOutcome] = useState<CallOutcome>('No answer')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [when, setWhen] = useState<{ date: string; time: string | null } | null>(null)

  async function log() {
    setBusy(true)
    try {
      onChange(await api.crm.logCall(lead.id, when ? { outcome, note, followUpDate: when.date, followUpTime: when.time } : { outcome, note }))
      setWhen(null)
      emitMascot({ type: 'nod' })
      activityChanged()
      setNote('')
      toast(`Call logged: ${outcome}`)
    } catch {
      toast('Could not log the call', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Call log" />
      <CardBody className="space-y-4">
        <div className="space-y-2 rounded-lg border p-3">
          {lead.suggestUnreachable && lead.status !== 'Unreachable' && (
            <div className="rounded-md bg-warning/10 p-2 text-xs">
              Many tries with no answer recently.{' '}
              <button
                type="button"
                className="font-medium text-link hover:underline"
                onClick={async () => {
                  onChange(await api.crm.update(lead.id, { status: 'Unreachable' }))
                  toast('Moved to Unreachable — it comes back later for one more try')
                }}
              >
                Move to Unreachable
              </button>
            </div>
          )}
          <div className="text-xs font-medium">Log a call</div>
          <Select value={outcome} onChange={(e) => setOutcome(e.target.value as CallOutcome)}>
            {CALL_OUTCOMES.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
          <Textarea rows={2} placeholder="What happened? e.g. “call back next Thursday 4 pm”" value={note} onChange={(e) => setNote(e.target.value)} />
          <VoiceNoteButton onText={(t) => setNote((n) => (n.trim() ? `${n.trim()} ${t}` : t))} />
          {!when && <NoteDateHint note={note} />}
          <CallbackPicker value={when} onChange={setWhen} />
          <Button className="w-full" onClick={log} disabled={busy}>
            <Phone className="h-4 w-4" /> Save call
          </Button>
          <p className="text-xs text-muted-foreground">Sets the status too. A date in the note sets the follow-up; otherwise “No answer” → tomorrow, “Call back” → in 2 days.</p>
        </div>
        {lead.calls.length === 0 && <p className="text-sm text-muted-foreground">No calls yet.</p>}
        <ol className="relative space-y-3 border-l pl-4">
          {lead.calls.map((c) => (
            <li key={c.id} className="relative">
              <span className="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-card bg-primary" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{c.outcome}</span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  {new Date(c.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                  <button
                    type="button"
                    title="Delete this entry"
                    className="cursor-pointer hover:text-danger"
                    onClick={async () => onChange(await api.crm.deleteCall(c.id, lead.id))}
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </span>
              </div>
              {c.note && <p className="mt-0.5 text-sm text-muted-foreground">{c.note}</p>}
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  )
}

function InstagramPanel({ lead, onChange }: { lead: LeadDetail; onChange: (l: LeadDetail | null) => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const ig = lead.instagram
  const check = async () => {
    setBusy(true)
    try {
      const res = await api.instagram.auditLead(lead.id)
      onChange(res.lead)
      toast(res.message, res.message === 'Instagram checked' ? 'success' : 'error')
    } finally {
      setBusy(false)
    }
  }
  if (!ig) {
    return (
      <Card className="h-fit">
        <CardHeader title="Instagram" />
        <CardBody>
          <div className="rounded-lg bg-warning/10 p-4 text-sm">
            <b>No Instagram found</b>{lead.website ? ' on their website.' : '.'} A chance to offer social media management and poster design.
          </div>
        </CardBody>
      </Card>
    )
  }
  const p = ig.profile
  const action = (
    <Button size="sm" variant="outline" onClick={check} disabled={busy}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
      {busy ? 'Checking…' : p ? 'Check again' : 'Check Instagram now'}
    </Button>
  )
  const statusText: Record<string, string> = {
    no_login: 'Not checked — log in to Instagram in Settings → Instagram.',
    cap: "Not checked yet — today's Instagram limit was reached.",
    not_found: 'This Instagram profile does not exist (link on their website is broken).',
    error: ig.message ?? 'Could not read this profile.',
    private: 'Private account — posts are hidden.'
  }
  return (
    <Card className="h-fit">
      <CardHeader
        title={
          <a href={ig.url ?? '#'} target="_blank" rel="noreferrer" className="hover:text-link hover:underline">
            Instagram{p ? ` @${p.username}` : ''}
          </a>
        }
        description={p ? `Checked ${new Date(p.checkedAt).toLocaleString()}` : undefined}
        action={action}
      />
      <CardBody className="space-y-5">
        {!p || ig.status !== 'checked' ? (
          <div className="rounded-lg bg-muted p-4 text-sm">{statusText[ig.status] ?? 'Not checked yet.'}</div>
        ) : null}
        {p && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Followers', p.followers?.toLocaleString() ?? '—'],
                ['Posts', p.posts?.toLocaleString() ?? '—'],
                ['Last 30 days', p.postsLast30 ?? '—'],
                ['Last post', p.lastPostAt ? new Date(p.lastPostAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—']
              ].map(([label, value]) => (
                <div key={String(label)} className="rounded-lg bg-muted px-3 py-2">
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="text-base font-semibold tabular-nums">{value}</div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {p.inactive && <Badge tone="danger">Inactive (no post in 90 days)</Badge>}
              {p.lowActivity && !p.inactive && <Badge tone="warning">Low activity (under 4 posts a month)</Badge>}
              {p.lowFollowers && <Badge tone="warning">Low followers</Badge>}
              {p.inactive === false && !p.lowActivity && <Badge tone="success">Active</Badge>}
              {p.category && <Badge>{p.category}</Badge>}
            </div>
            {p.bio && <p className="text-sm whitespace-pre-line text-muted-foreground">{p.bio}</p>}
            {ig.ai && (
              <div className="rounded-lg border bg-accent/40 p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <span className="text-sm font-semibold">AI poster review: {ig.ai.score}/10</span>
                </div>
                <p className="mt-1 text-sm">{ig.ai.summary}</p>
                {ig.ai.issues.length > 0 && (
                  <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                    {ig.ai.issues.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {p.images.length > 0 && (
              <div>
                <h4 className="mb-2 text-[13px] font-semibold text-foreground">Latest posts</h4>
                <div className="grid max-w-md grid-cols-3 gap-1">
                  {p.images.map((img) => (
                    <img key={img} src={media(img, p.checkedAt)!} alt="" className="aspect-square w-full rounded object-cover" />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </CardBody>
    </Card>
  )
}

/** Never-pitch: badge with the reason + Undo, or an Exclude menu. */
function ExcludeControl({ lead, onChange }: { lead: LeadDetail; onChange: () => void }) {
  const toast = useToast()
  if (lead.excludedReason)
    return (
      <span className="inline-flex items-center gap-1.5">
        <Badge tone="danger" title="Never pitched: hidden from calls, sequences, alerts and exports">
          Never pitch · {lead.excludedReason}
        </Badge>
        <button
          type="button"
          className="text-xs text-link hover:underline"
          onClick={async () => {
            await api.exclusions.unexcludeLead(lead.id)
            toast('Back in your leads (notes kept)')
            onChange()
          }}
        >
          Undo
        </button>
      </span>
    )
  const primary = lead.phones.find((p) => p.e164)
  return (
    <select
      className="h-6 w-28 cursor-pointer rounded-md border bg-card px-1.5 text-xs text-muted-foreground hover:border-input"
      value=""
      title="Never pitch this lead (clients, chains, do-not-call). Nothing is deleted."
      onChange={async (e) => {
        const by = e.target.value as 'business' | 'client' | 'phone' | 'domain'
        if (!by) return
        await api.exclusions.excludeLead(lead.id, by, by === 'client' ? 'Client' : null)
        toast('Added to the never-pitch list')
        onChange()
      }}
    >
      <option value="">Exclude…</option>
      <option value="business">Never pitch this lead</option>
      <option value="client">Mark as client</option>
      {primary && <option value="phone">Block this phone number ({primary.display})</option>}
      {lead.websiteUrl && <option value="domain">Block this website (and its subdomains)</option>}
    </select>
  )
}

/** Part C: one-tap reason, Not now date, next step, qualification. */
function CrmExtras({ lead, save }: { lead: LeadDetail; save: (patch: Parameters<typeof api.crm.update>[1], message?: string) => Promise<void> }) {
  const [inSequence, setInSequence] = useState(false)
  const [requireNext, setRequireNext] = useState(true)
  const [other, setOther] = useState('')
  useEffect(() => {
    void api.sequences.run(lead.id).then((r) => setInSequence(r?.status === 'active'))
    void api.settings.get().then((s) => setRequireNext(s.crm.requireNextStep))
  }, [lead.id, lead.status])
  const ymd = (days: number) => {
    const d = new Date()
    d.setDate(d.getDate() + days)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const needsReason = REASON_STATUSES.includes(lead.status) && !lead.lostReason
  const noNext = OPEN_STATUSES.includes(lead.status) && !lead.followUpDate && !inSequence
  return (
    <div className="space-y-3">
      {needsReason && (
        <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm">
          <div className="mb-2 font-medium">Why? (one tap)</div>
          <div className="flex flex-wrap gap-1.5">
            {LOSS_REASONS.filter((r) => r !== 'Other').map((r) => (
              <Button key={r} size="sm" variant="outline" onClick={() => void save({ lostReason: r }, 'Reason saved')}>
                {r}
              </Button>
            ))}
          </div>
          <div className="mt-2 flex gap-1.5">
            <Input placeholder="Other reason…" value={other} onChange={(e) => setOther(e.target.value)} />
            <Button size="sm" variant="outline" disabled={!other.trim()} onClick={() => void save({ lostReason: 'Other', lostNote: other.trim() }, 'Reason saved')}>
              Save
            </Button>
          </div>
        </div>
      )}
      {lead.lostReason && REASON_STATUSES.includes(lead.status) && (
        <p className="text-xs text-muted-foreground">
          Reason: {lead.lostReason}
          {lead.lostNote ? ` — ${lead.lostNote}` : ''}
        </p>
      )}
      {lead.status === 'Not now' && (
        <div className="text-sm">
          <div className="mb-1 text-xs text-muted-foreground">Comes back on {lead.followUpDate ? formatDate(lead.followUpDate) : '—'} as “Re-engage” (after a fresh check). Change:</div>
          <div className="flex flex-wrap gap-1.5">
            {([['1 month', 30], ['3 months', 91], ['6 months', 182]] as const).map(([l, d]) => (
              <Button key={l} size="sm" variant="outline" onClick={() => void save({ followUpDate: ymd(d) }, `Back on ${formatDate(ymd(d))}`)}>
                {l}
              </Button>
            ))}
          </div>
        </div>
      )}
      {noNext && (
        <div className={cn('rounded-lg p-3 text-sm', requireNext ? 'border border-danger/40 bg-danger/5' : 'bg-muted/60')}>
          <div className="mb-2 font-medium">{requireNext ? 'Next step needed' : 'Suggestion: set a next step'} — when do you call again?</div>
          <div className="flex flex-wrap gap-1.5">
            {([['Tomorrow', 1], ['3 days', 3], ['1 week', 7]] as const).map(([l, d]) => (
              <Button key={l} size="sm" variant="outline" onClick={() => void save({ followUpDate: ymd(d) }, `Follow-up: ${formatDate(ymd(d))}`)}>
                {l}
              </Button>
            ))}
            <span className="self-center text-xs text-muted-foreground">or pick a date below, or start a sequence</span>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Decision maker">
          <Input defaultValue={lead.decisionMaker ?? ''} placeholder="Name, role" onBlur={(e) => e.target.value !== (lead.decisionMaker ?? '') && void save({ decisionMaker: e.target.value || null })} />
        </Field>
        <Field label="Budget">
          <Input defaultValue={lead.budget ?? ''} placeholder="e.g. 20–40k" onBlur={(e) => e.target.value !== (lead.budget ?? '') && void save({ budget: e.target.value || null })} />
        </Field>
      </div>
    </div>
  )
}

/** D3: "Mentioned in: Monday plan". */
function MentionedIn({ leadId }: { leadId: number }) {
  const [notes, setNotes] = useState<{ id: number; title: string }[]>([])
  useEffect(() => void api.notes.mentioning(leadId).then(setNotes), [leadId])
  if (!notes.length) return null
  return (
    <span className="text-xs text-muted-foreground">
      Mentioned in:{' '}
      {notes.map((n, i) => (
        <span key={n.id}>
          {i > 0 && ', '}
          <Link to={`/notes?id=${n.id}`} className="text-link hover:underline">
            {n.title}
          </Link>
        </span>
      ))}
    </span>
  )
}
