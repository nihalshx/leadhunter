import { useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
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
import { api } from '@/lib/api'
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

  useEffect(() => {
    api.leads.get(Number(id)).then(setLead)
  }, [id])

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
      <Link to="/leads" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All leads
      </Link>

      {/* Header */}
      <Card className="mb-6">
        <CardBody className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight">{lead.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {lead.category && <span>{lead.category}</span>}
              {lead.rating != null && (
                <span className="inline-flex items-center gap-1">
                  <Star className="h-3.5 w-3.5 fill-warning text-warning" /> {lead.rating.toFixed(1)} ({lead.reviewCount ?? 0} reviews)
                </span>
              )}
              <Badge tone="primary">{lead.status}</Badge>
              {lead.searches.some((s) => s.alreadyInList) && <Badge>Found in {lead.searches.length} searches</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {primary?.e164 && (
              <>
                <a href={`tel:${primary.e164}`}>
                  <Button>
                    <Phone className="h-4 w-4" /> Call
                  </Button>
                </a>
                {primary.type === 'mobile' && (
                  <a href={`https://wa.me/${primary.e164.replace('+', '')}`} target="_blank" rel="noreferrer">
                    <Button className="bg-success">
                      <MessageCircle className="h-4 w-4" /> WhatsApp
                    </Button>
                  </a>
                )}
                <Button variant="outline" onClick={() => copy(primary.display)}>
                  <Copy className="h-4 w-4" /> Copy number
                </Button>
              </>
            )}
            {lead.mapsUrl && (
              <a href={lead.mapsUrl} target="_blank" rel="noreferrer">
                <Button variant="outline">
                  <MapPin className="h-4 w-4" /> Google Maps
                </Button>
              </a>
            )}
          </div>
        </CardBody>
      </Card>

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
                <a href={lead.websiteUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 break-all text-primary hover:underline">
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

        <WebsitePanel lead={lead} auditing={auditing} onRecheck={recheck} />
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

        <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          <div>
            <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Basics</h4>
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
            <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Marketing</h4>
            <Row label="Running ads">
              <Check2 ok={a.reachable ? a.runningAds : null} good="Yes (pixel / ads tag found)" bad="No ads tracking found" />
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
          <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">SEO basics</h4>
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
      <h4 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Broken links</h4>
      {audit.brokenLinks.map((b) => (
        <div key={b.url} className="flex justify-between gap-4 border-b py-1.5 text-xs last:border-0">
          <span className="truncate">{b.url}</span>
          <span className="shrink-0 text-danger">{b.status ?? b.error ?? 'error'}</span>
        </div>
      ))}
    </div>
  )
}
