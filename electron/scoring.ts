// Rule-based Opportunity Score (0–100), problems found, services to pitch, and
// template-based call / WhatsApp openers. Always available — no AI needed.

import type { AppSettings, ScoringWeights } from '@shared/settings'
import type { LeadInsights, Problem, Service } from '@shared/insights'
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
}

interface Rule {
  key: keyof ScoringWeights | 'websiteDown' | 'outdated'
  applies: (f: LeadFacts) => boolean
  text: (f: LeadFacts) => string
  /** How the problem is said on a call, after "I noticed that…". */
  spoken: (f: LeadFacts) => string
  services: Service[]
  /** Weight key in settings (problems without one add 0 points). */
  weight?: keyof ScoringWeights
}

const site = (f: LeadFacts) => (f.website && f.website.hasWebsite && f.website.reachable ? f.website : null)
const thisYear = () => new Date().getFullYear()

const RULES: Rule[] = [
  {
    key: 'noWebsite',
    weight: 'noWebsite',
    applies: (f) => !f.websiteUrl,
    text: () => 'No website',
    spoken: () => "you don't have a website yet",
    services: ['Website', 'SEO']
  },
  {
    key: 'websiteDown',
    weight: 'noWebsite',
    applies: (f) => !!f.websiteUrl && !!f.website && !f.website.reachable,
    text: (f) => `Website not working${f.website?.error ? ` (${f.website.error})` : ''}`,
    spoken: () => "the website listed on your Google profile isn't opening",
    services: ['Website']
  },
  {
    key: 'notHttps',
    weight: 'notHttps',
    applies: (f) => !!site(f) && !(site(f)!.https && site(f)!.httpsValid !== false),
    text: () => 'Website is not secure (no HTTPS)',
    spoken: () => 'your website shows a "not secure" warning in browsers',
    services: ['Website']
  },
  {
    key: 'notMobileFriendly',
    weight: 'notMobileFriendly',
    applies: (f) => !!site(f) && !site(f)!.viewport,
    text: () => 'Website is not mobile-friendly',
    spoken: () => 'your website is hard to use on a phone',
    services: ['Website']
  },
  {
    key: 'slowSite',
    weight: 'slowSite',
    applies: (f) => (site(f)?.responseMs ?? 0) > 3000,
    text: (f) => `Slow website (${((site(f)!.responseMs ?? 0) / 1000).toFixed(1)} s to respond)`,
    spoken: () => 'your website takes a while to load',
    services: ['Website']
  },
  {
    key: 'missingSeoBasics',
    weight: 'missingSeoBasics',
    applies: (f) => !!site(f) && (!site(f)!.title || !site(f)!.metaDescription),
    text: (f) => `Missing ${[!site(f)!.title && 'page title', !site(f)!.metaDescription && 'meta description'].filter(Boolean).join(' and ')} (SEO)`,
    spoken: () => "your website is missing a few basics Google uses to show you in search",
    services: ['SEO']
  },
  {
    key: 'brokenLinks',
    weight: 'brokenLinks',
    applies: (f) => (site(f)?.brokenLinks.length ?? 0) > 0,
    text: (f) => `${site(f)!.brokenLinks.length} broken link${site(f)!.brokenLinks.length > 1 ? 's' : ''} on the website`,
    spoken: () => 'a few links on your website lead to error pages',
    services: ['Website']
  },
  {
    key: 'notRunningAds',
    weight: 'notRunningAds',
    applies: (f) => !!site(f) && !site(f)!.runningAds,
    text: () => 'Not running online ads (no Meta Pixel or Google Ads tag)',
    spoken: () => "you're not running Facebook, Instagram or Google ads yet",
    services: ['Meta / Google Ads']
  },
  {
    key: 'noContactOrWhatsApp',
    weight: 'noContactOrWhatsApp',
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
    applies: (f) => !!site(f)?.copyrightYear && site(f)!.copyrightYear! < thisYear() - 2,
    text: (f) => `Website looks old (copyright ${site(f)!.copyrightYear})`,
    spoken: () => "your website doesn't seem to have been updated for a while",
    services: ['Website']
  },
  {
    key: 'noInstagram',
    weight: 'noInstagram',
    applies: (f) => f.socialsChecked && !f.hasInstagram,
    text: () => 'No Instagram found',
    spoken: () => "I couldn't find your business on Instagram",
    services: ['Social media management / poster design']
  },
  {
    key: 'instagramInactive',
    weight: 'instagramInactive',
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
    // Google hides review counts from signed-out visitors: an unknown count is not "few reviews".
    applies: (f) => f.rating != null && (f.rating < 4 || (f.reviewCount != null && f.reviewCount < 20)),
    text: (f) => ((f.rating ?? 5) < 4 ? `Google rating only ${f.rating?.toFixed(1)}` : `Only ${f.reviewCount ?? 0} Google reviews`),
    spoken: (f) => ((f.rating ?? 5) < 4 ? 'your Google rating could be stronger' : 'you have only a few Google reviews so far'),
    services: ['Meta / Google Ads', 'SEO']
  },
  {
    key: 'reviewComplaints',
    weight: 'reviewComplaints',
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
  for (const rule of RULES) {
    if (!rule.applies(f)) continue
    const points = rule.weight ? Math.max(0, Number(w[rule.weight]) || 0) : 0
    problems.push({ key: rule.key, text: rule.text(f), points, services: rule.services })
    spokenList.push(rule.spoken(f))
  }
  // Biggest problems first.
  const order = problems.map((p, i) => ({ p, s: spokenList[i] })).sort((a, b) => b.p.points - a.p.points)
  const score = Math.min(100, order.reduce((sum, x) => sum + x.p.points, 0))
  const services: Service[] = SERVICES.filter((s) => order.some((x) => x.p.services.includes(s)))
  const { pitchCall, pitchWhatsapp } = rulesPitch(f, order.map((x) => x.s), services, settings)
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
    ? `Hi, am I speaking with ${f.name}? ${intro}. I was looking at ${kind}s${where} online and noticed that ${joinNice(top)}. We help local businesses like yours with ${what}, and I had a couple of simple ideas that could bring you more customers. Would you have 10 minutes this week for a quick chat?`
    : `Hi, am I speaking with ${f.name}? ${intro}. Your online presence already looks good — we help ${kind}s${where} get even more customers through online ads and social media. Would you be open to a quick 10-minute chat this week?`

  const greet = me ? `Hi! This is ${me}${agency ? ` from ${agency}` : ''}.` : agency ? `Hi! This is ${agency}.` : 'Hi!'
  const pitchWhatsapp = top.length
    ? `${greet} I came across ${f.name} on Google and noticed that ${top[0]}. We help businesses${where} with ${what}. Could I share a couple of quick ideas? 🙂`
    : `${greet} I came across ${f.name} on Google — great reviews! We help businesses${where} get more customers with online ads and social media. Could I share a couple of quick ideas? 🙂`
  return { pitchCall, pitchWhatsapp }
}
