// Rule-based Opportunity Score (0–100), problems found, services to pitch, and
// template-based call / WhatsApp openers. Always available — no AI needed.

import type { AppSettings, ScoringWeights } from '@shared/settings'
import type { Confidence, Evidence, EvidenceSource, LeadInsights, Problem, Service } from '@shared/insights'
import { adsState, confidenceFor, pitchable, pixelButNoAds, type AdCheck, type ConfidenceFacts } from './evidence'
import { SERVICES } from '@shared/insights'
import type { WebsiteAudit } from '@shared/website'

export interface LeadFacts {
  name: string
  category: string | null
  area: string | null
  city: string | null
  rating: number | null
  reviewCount: number | null
  websiteUrl: string | null
  hasPhone: boolean
  website: WebsiteAudit | null
  /** AI design score 1–10 (phase 6), if any. */
  websiteAiScore: number | null
  hasInstagram: boolean
  /** Whether we have looked for social links (website checked, or there is no website). */
  socialsChecked: boolean
  instagramLastPost: string | null
  instagramInactive: boolean | null
  posterAiScore: number | null
  /** Complaint themes from recent Google reviews that the agency can fix (phone, booking…). */
  reviewComplaints: string[]
  // ---- Evidence & confidence (Feature 2). Optional: missing = not known. ----
  websiteFailTimes?: string[]
  instagramChecked?: boolean
  instagramExternalUrl?: string | null
  instagramDatesClear?: boolean
  instagramCheckedAt?: string | null
  adLibrary?: AdCheck | null
  adsTransparency?: AdCheck | null
  /** When Maps data (rating, reviews, website link) was last read. */
  mapsCheckedAt?: string | null
  reviewsCheckedAt?: string | null
  /** Radar: opened recently (Feature 7a). */
  recentlyOpened?: boolean
  /** Template / stock photo and repetitive feed (Feature 8). */
  imageFlags?: { kind: 'templateImage' | 'repetitiveFeed'; status: 'possible' | 'confirmed'; file: string | null; others: number; sim: number | null; distance: number | null }[]
  /** Optional estimate line for the call opener (high confidence, low end only). */
  estimateLine?: string | null
}

export function confidenceFacts(f: LeadFacts): ConfidenceFacts {
  return {
    websiteUrl: f.websiteUrl,
    website: f.website,
    websiteFailTimes: f.websiteFailTimes ?? (f.website && !f.website.reachable ? [f.website.auditedAt] : []),
    hasInstagram: f.hasInstagram,
    instagramChecked: f.instagramChecked ?? f.instagramInactive != null,
    instagramExternalUrl: f.instagramExternalUrl ?? null,
    instagramLastPost: f.instagramLastPost,
    instagramDatesClear: f.instagramDatesClear ?? !!f.instagramLastPost,
    adLibrary: f.adLibrary ?? null,
    adsTransparency: f.adsTransparency ?? null
  }
}

interface Rule {
  key: keyof ScoringWeights | 'websiteDown' | 'outdated' | 'pixelNoAds'
  applies: (f: LeadFacts) => boolean
  text: (f: LeadFacts) => string
  /** How the problem is said on a call, after "I noticed that…". */
  spoken: (f: LeadFacts) => string
  services: Service[]
  /** Weight key in settings (problems without one add 0 points). */
  weight?: keyof ScoringWeights
  source?: EvidenceSource
  /** Proof for the problem. */
  evidence?: (f: LeadFacts) => Evidence[]
  /** When the fact was checked. */
  checkedAt?: (f: LeadFacts) => string | null | undefined
  /** Overrides the confidence table (e.g. image matches wait for the owner's Confirm). */
  confidence?: (f: LeadFacts) => Confidence
}

const siteUrl = (f: LeadFacts) => f.website?.finalUrl ?? f.website?.inputUrl ?? f.websiteUrl ?? undefined
const webChecked = (f: LeadFacts) => f.website?.auditedAt
const webSource = { source: 'website_audit' as const, checkedAt: webChecked }

const site = (f: LeadFacts) => (f.website && f.website.hasWebsite && f.website.reachable ? f.website : null)
const thisYear = () => new Date().getFullYear()

const RULES: Rule[] = [
  {
    key: 'noWebsite',
    weight: 'noWebsite',
    source: 'maps', checkedAt: (f) => f.mapsCheckedAt, evidence: (f) => [{ type: 'text', text: 'Google Maps lists no website' }, ...(f.instagramExternalUrl ? [{ type: 'url' as const, url: f.instagramExternalUrl, text: 'Link on their Instagram' }] : [])],
    applies: (f) => !f.websiteUrl,
    text: () => 'No website',
    spoken: () => "you don't have a website yet",
    services: ['Website', 'SEO']
  },
  {
    key: 'websiteDown',
    weight: 'noWebsite',
    ...webSource, evidence: (f) => [{ type: 'url', url: siteUrl(f) }, { type: 'text', text: (f.website?.error || `HTTP ${f.website?.statusCode ?? 'no answer'}`).slice(0, 200) }, ...(f.websiteFailTimes ?? []).slice(-2).map((d) => ({ type: 'date' as const, date: d, text: 'Did not open' }))],
    applies: (f) => !!f.websiteUrl && !!f.website && !f.website.reachable,
    text: (f) => `Website not working${f.website?.error ? ` (${f.website.error})` : ''}`,
    spoken: () => "the website listed on your Google profile isn't opening",
    services: ['Website']
  },
  {
    key: 'notHttps',
    weight: 'notHttps',
    ...webSource, evidence: (f) => [{ type: 'url', url: siteUrl(f) }],
    applies: (f) => !!site(f) && !(site(f)!.https && site(f)!.httpsValid !== false),
    text: () => 'Website is not secure (no HTTPS)',
    spoken: () => 'your website shows a "not secure" warning in browsers',
    services: ['Website']
  },
  {
    key: 'notMobileFriendly',
    weight: 'notMobileFriendly',
    ...webSource, evidence: (f) => [...(f.website?.evidence?.mobileTop ? [{ type: 'screenshot_crop' as const, file: f.website.evidence.mobileTop, text: 'Top of the page on a phone' }] : f.website?.mobileShot ? [{ type: 'screenshot_crop' as const, file: f.website.mobileShot }] : []), { type: 'text', text: [!f.website?.viewport && 'No mobile viewport tag', f.website?.mobileOverflow && 'Page is wider than a phone screen'].filter(Boolean).join(' · ') }],
    applies: (f) => !!site(f) && (!site(f)!.viewport || site(f)!.mobileOverflow === true),
    text: () => 'Website is not mobile-friendly',
    spoken: () => 'your website is hard to use on a phone',
    services: ['Website']
  },
  {
    key: 'slowSite',
    weight: 'slowSite',
    ...webSource, evidence: (f) => [{ type: 'metric', metric: { name: 'Response time (ms)', value: f.website?.responseMs ?? 0 } }],
    applies: (f) => (site(f)?.responseMs ?? 0) > 3000,
    text: (f) => `Slow website (${((site(f)!.responseMs ?? 0) / 1000).toFixed(1)} s to respond)`,
    spoken: () => 'your website takes a while to load',
    services: ['Website']
  },
  {
    key: 'missingSeoBasics',
    weight: 'missingSeoBasics',
    ...webSource, evidence: (f) => [{ type: 'text', text: `Title: ${f.website?.title ? `“${f.website.title.slice(0, 80)}”` : 'missing'} · Description: ${f.website?.metaDescription ? 'present' : 'missing'}` }],
    applies: (f) => !!site(f) && (!site(f)!.title || !site(f)!.metaDescription),
    text: (f) => `Missing ${[!site(f)!.title && 'page title', !site(f)!.metaDescription && 'meta description'].filter(Boolean).join(' and ')} (SEO)`,
    spoken: () => "your website is missing a few basics Google uses to show you in search",
    services: ['SEO']
  },
  {
    key: 'brokenLinks',
    weight: 'brokenLinks',
    ...webSource, evidence: (f) => (f.website?.brokenLinks ?? []).slice(0, 3).map((b) => ({ type: 'url' as const, url: b.url, text: b.status ? `Error ${b.status}` : b.error ?? 'No answer' })),
    applies: (f) => (site(f)?.brokenLinks.length ?? 0) > 0,
    text: (f) => `${site(f)!.brokenLinks.length} broken link${site(f)!.brokenLinks.length > 1 ? 's' : ''} on the website`,
    spoken: () => 'a few links on your website lead to error pages',
    services: ['Website']
  },
  {
    // R3: only when an ad check found nothing ("Unknown" is never a problem and scores 0).
    key: 'notRunningAds',
    weight: 'notRunningAds',
    source: 'adlibrary',
    checkedAt: (f) => f.adLibrary?.checkedAt ?? f.adsTransparency?.checkedAt,
    applies: (f) => adsState(confidenceFacts(f)) === 'none_found' && !pixelButNoAds(confidenceFacts(f)),
    text: () => 'No active ads found (Meta Ad Library / Google Ads Transparency)',
    spoken: () => "I couldn't find any active Facebook, Instagram or Google ads for your business",
    services: ['Meta / Google Ads'],
    evidence: (f) =>
      [f.adLibrary && { type: 'url' as const, url: f.adLibrary.url ?? undefined, text: `Meta Ad Library: ${f.adLibrary.activeAds ?? '?'} active ads` }, f.adsTransparency && { type: 'url' as const, url: f.adsTransparency.url ?? undefined, text: `Google Ads Transparency: ${f.adsTransparency.activeAds ?? '?'} ads` }].filter(
        (x): x is NonNullable<typeof x> => !!x
      )
  },
  {
    key: 'pixelNoAds',
    weight: 'notRunningAds',
    source: 'adlibrary',
    checkedAt: (f) => f.adLibrary?.checkedAt,
    applies: (f) => pixelButNoAds(confidenceFacts(f)),
    text: () => 'Has the Meta Pixel installed but no active ads right now',
    spoken: () => "you have the Facebook ads pixel on your website but no ads running right now",
    services: ['Meta / Google Ads'],
    evidence: (f) => [{ type: 'text', text: 'Meta Pixel (fbq) found on the website' }, ...(f.adLibrary?.url ? [{ type: 'url' as const, url: f.adLibrary.url, text: 'Meta Ad Library: 0 active ads' }] : [])]
  },
  {
    key: 'noContactOrWhatsApp',
    weight: 'noContactOrWhatsApp',
    ...webSource, evidence: (f) => [{ type: 'url', url: siteUrl(f), text: 'No form, no WhatsApp link found' }],
    applies: (f) => !!site(f) && !site(f)!.contactForm && !site(f)!.whatsappButton,
    text: () => 'No contact form or WhatsApp button on the website',
    spoken: () => "there's no quick way for visitors to message you from your website",
    services: ['WhatsApp / automation', 'Website']
  },
  {
    key: 'poorWebsiteDesign',
    weight: 'poorWebsiteDesign',
    applies: (f) => f.websiteAiScore != null && f.websiteAiScore <= 4,
    text: (f) => `Website design looks outdated (AI score ${f.websiteAiScore}/10)`,
    spoken: () => 'your website design looks a bit dated compared to others nearby',
    services: ['Website']
  },
  {
    key: 'weakWebsiteDesign',
    weight: 'weakWebsiteDesign',
    applies: (f) => f.websiteAiScore != null && f.websiteAiScore >= 5 && f.websiteAiScore <= 6,
    text: (f) => `Website design could be better (AI score ${f.websiteAiScore}/10)`,
    spoken: () => 'your website could look more modern',
    services: ['Website']
  },
  {
    key: 'outdated',
    ...webSource, evidence: (f) => [{ type: 'text', text: f.website?.copyrightText || `© ${f.website?.copyrightYear}` }],
    applies: (f) => !!site(f)?.copyrightYear && site(f)!.copyrightYear! < thisYear() - 2,
    text: (f) => `Website looks old (copyright ${site(f)!.copyrightYear})`,
    spoken: () => "your website doesn't seem to have been updated for a while",
    services: ['Website']
  },
  {
    key: 'noInstagram',
    weight: 'noInstagram',
    ...webSource, evidence: () => [{ type: 'text', text: 'No Instagram link on Google Maps or the website' }],
    applies: (f) => f.socialsChecked && !f.hasInstagram,
    text: () => 'No Instagram found',
    spoken: () => "I couldn't find your business on Instagram",
    services: ['Social media management / poster design']
  },
  {
    key: 'instagramInactive',
    weight: 'instagramInactive',
    source: 'instagram_audit', checkedAt: (f) => f.instagramCheckedAt, evidence: (f) => (f.instagramLastPost ? [{ type: 'date', date: f.instagramLastPost, text: 'Last post' }] : []),
    applies: (f) => f.hasInstagram && f.instagramInactive === true,
    text: (f) => `Instagram not active${f.instagramLastPost ? ` since ${new Date(f.instagramLastPost).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}` : ' for 90+ days'}`,
    spoken: () => "your Instagram hasn't had new posts for a while",
    services: ['Social media management / poster design']
  },
  {
    key: 'poorPosters',
    weight: 'poorPosters',
    applies: (f) => f.posterAiScore != null && f.posterAiScore <= 4,
    text: (f) => `Instagram posters look low quality (AI score ${f.posterAiScore}/10)`,
    spoken: () => 'your Instagram posts could look much more professional',
    services: ['Social media management / poster design']
  },
  {
    key: 'weakPosters',
    weight: 'weakPosters',
    applies: (f) => f.posterAiScore != null && f.posterAiScore >= 5 && f.posterAiScore <= 6,
    text: (f) => `Instagram posters could be better (AI score ${f.posterAiScore}/10)`,
    spoken: () => 'your Instagram posts could be more eye-catching',
    services: ['Social media management / poster design']
  },
  {
    key: 'lowReputation',
    weight: 'lowReputation',
    source: 'maps', checkedAt: (f) => f.mapsCheckedAt, evidence: (f) => [{ type: 'metric', metric: { name: 'Google rating', value: f.rating ?? '' } }, ...(f.reviewCount != null ? [{ type: 'metric' as const, metric: { name: 'Google reviews', value: f.reviewCount } }] : [])],
    // Google hides review counts from signed-out visitors: an unknown count is not "few reviews".
    applies: (f) => f.rating != null && (f.rating < 4 || (f.reviewCount != null && f.reviewCount < 20)),
    text: (f) => ((f.rating ?? 5) < 4 ? `Google rating only ${f.rating?.toFixed(1)}` : `Only ${f.reviewCount ?? 0} Google reviews`),
    spoken: (f) => ((f.rating ?? 5) < 4 ? 'your Google rating could be stronger' : 'you have only a few Google reviews so far'),
    services: ['Meta / Google Ads', 'SEO']
  },
  {
    key: 'recentlyOpened',
    weight: 'recentlyOpened',
    source: 'maps',
    applies: (f) => !!f.recentlyOpened,
    text: () => 'Recently opened — new businesses need a website, Google profile and social media all at once',
    spoken: () => 'you have recently opened, which is usually when a good website and social media help the most',
    services: ['Website', 'Social media management / poster design', 'Meta / Google Ads']
  },
  {
    key: 'templateImage',
    weight: 'templateImage',
    source: 'image_match',
    applies: (f) => !!f.imageFlags?.some((x) => x.kind === 'templateImage'),
    // R9: "Possible template (please confirm)" is never pitched; confirmed → high when the images are the same.
    confidence: (f) => {
      const x = f.imageFlags!.find((y) => y.kind === 'templateImage')!
      return x.status !== 'confirmed' ? 'low' : (x.distance ?? 99) <= 5 ? 'high' : 'medium'
    },
    text: (f) => {
      const x = f.imageFlags!.find((y) => y.kind === 'templateImage')!
      return x.status === 'confirmed'
        ? `Uses a stock photo / template also used by ${x.others} other businesses`
        : `Possible template (please confirm): an image also used by ${x.others} other businesses`
    },
    spoken: () => 'some of your images are the same stock photos other businesses nearby use',
    services: ['Social media management / poster design', 'Website'],
    evidence: (f) => {
      const x = f.imageFlags!.find((y) => y.kind === 'templateImage')!
      return [{ type: 'image_match' as const, file: x.file ?? undefined, text: `${x.sim ?? '?'}% similar · also used by ${x.others} others` }]
    }
  },
  {
    key: 'repetitiveFeed',
    weight: 'repetitiveFeed',
    source: 'image_match',
    applies: (f) => !!f.imageFlags?.some((x) => x.kind === 'repetitiveFeed'),
    text: () => 'Instagram feed: many recent posts look nearly the same',
    spoken: () => 'your recent Instagram posts look very similar to each other',
    services: ['Social media management / poster design'],
    evidence: (f) => {
      const x = f.imageFlags!.find((y) => y.kind === 'repetitiveFeed')!
      return x.file ? [{ type: 'image_match' as const, file: x.file, text: '4 or more of the last 9 posts are near-identical' }] : []
    }
  },
  {
    key: 'reviewComplaints',
    weight: 'reviewComplaints',
    source: 'reviews', checkedAt: (f) => f.reviewsCheckedAt,
    applies: (f) => f.reviewComplaints.length > 0,
    text: (f) => `Reviews mention: ${f.reviewComplaints.map((t) => t.toLowerCase()).join(', ')}`,
    spoken: (f) => `a few of your recent Google reviews mention ${f.reviewComplaints[0].toLowerCase().replace(/^hard to/, 'it being hard to')}`,
    services: ['WhatsApp / automation', 'Website']
  }
]

export function computeInsights(f: LeadFacts, settings: AppSettings): LeadInsights {
  const w = settings.scoring
  const problems: Problem[] = []
  const spokenList: string[] = []
  const cf = confidenceFacts(f)
  for (const rule of RULES) {
    if (!rule.applies(f)) continue
    const confidence = rule.confidence?.(f) ?? confidenceFor(rule.key, cf) ?? 'high'
    // Unsure problems are shown but never pitched and add no points.
    const points = rule.weight && confidence !== 'low' ? Math.max(0, Number(w[rule.weight]) || 0) : 0
    const evidence = (rule.evidence?.(f) ?? []).filter((e) => e.text || e.url || e.file || e.date || e.metric)
    const checkedAt = rule.checkedAt?.(f) ?? undefined
    problems.push({
      key: rule.key,
      text: rule.text(f),
      points,
      services: rule.services,
      confidence,
      ...(evidence.length ? { evidence } : {}),
      ...(checkedAt ? { checkedAt } : {}),
      ...(rule.source ? { source: rule.source } : {})
    })
    spokenList.push(rule.spoken(f))
  }
  // Biggest problems first.
  const order = problems.map((p, i) => ({ p, s: spokenList[i] })).sort((a, b) => b.p.points - a.p.points)
  const score = Math.min(100, order.reduce((sum, x) => sum + x.p.points, 0))
  // Pitches (rules and AI) only use problems that are sure enough and not out of date.
  const staleDays = settings.evidence?.staleDays ?? 30
  const sayable = order.filter((x) => pitchable(x.p, staleDays))
  const services: Service[] = SERVICES.filter((s) => sayable.some((x) => x.p.services.includes(s)))
  const { pitchCall, pitchWhatsapp } = rulesPitch(f, sayable.map((x) => x.s), services, settings)
  return {
    score,
    callable: f.hasPhone,
    problems: order.map((x) => x.p),
    services,
    pitchCall,
    pitchWhatsapp,
    generatedBy: 'rules'
  }
}

function joinNice(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

function serviceWords(services: Service[]): string {
  const map: Record<Service, string> = {
    Website: 'websites',
    SEO: 'Google search visibility',
    'Social media management / poster design': 'social media & poster design',
    'Meta / Google Ads': 'online ads',
    'WhatsApp / automation': 'WhatsApp and automation'
  }
  return joinNice(services.slice(0, 3).map((s) => map[s]))
}

/** Friendly, honest template openers (English). AI versions in other languages come in phase 6. */
export function rulesPitch(f: LeadFacts, spoken: string[], services: Service[], settings: AppSettings): { pitchCall: string; pitchWhatsapp: string } {
  const me = settings.agency.ownerName.trim()
  const agency = settings.agency.agencyName.trim()
  const intro = me && agency ? `I'm ${me} from ${agency}` : me ? `I'm ${me}` : agency ? `I'm calling from ${agency}` : "I'm calling from a digital marketing agency"
  const kind = (f.category ?? 'business').toLowerCase()
  const place = f.area || f.city
  const where = place ? ` in ${place}` : ''
  const top = spoken.slice(0, 2)
  const what = services.length ? serviceWords(services) : 'growing online'

  const pitchCall = top.length
    ? `Hi, am I speaking with ${f.name}? ${intro}. I was looking at ${kind}s${where} online and noticed that ${joinNice(top)}.${f.estimateLine ? ` ${f.estimateLine}` : ''} We help local businesses like yours with ${what}, and I had a couple of simple ideas that could bring you more customers. Would you have 10 minutes this week for a quick chat?`
    : `Hi, am I speaking with ${f.name}? ${intro}. Your online presence already looks good — we help ${kind}s${where} get even more customers through online ads and social media. Would you be open to a quick 10-minute chat this week?`

  const greet = me ? `Hi! This is ${me}${agency ? ` from ${agency}` : ''}.` : agency ? `Hi! This is ${agency}.` : 'Hi!'
  const pitchWhatsapp = top.length
    ? `${greet} I came across ${f.name} on Google and noticed that ${top[0]}. We help businesses${where} with ${what}. Could I share a couple of quick ideas? 🙂`
    : `${greet} I came across ${f.name} on Google — great reviews! We help businesses${where} get more customers with online ads and social media. Could I share a couple of quick ideas? 🙂`
  return { pitchCall, pitchWhatsapp }
}
