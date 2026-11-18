// Website audit results, shared by the main process and the UI.

export type SocialPlatform = 'instagram' | 'facebook' | 'linkedin' | 'x' | 'youtube' | 'tiktok' | 'whatsapp'

export interface SocialLink {
  platform: SocialPlatform
  url: string
  handle: string | null
}

export interface TrackingFlags {
  metaPixel: boolean
  googleAds: boolean
  googleAnalytics: boolean
  googleTagManager: boolean
  bingAds: boolean
  linkedinInsight: boolean
  tiktokPixel: boolean
}

export interface BrokenLink {
  url: string
  status: number | null
  error?: string
}

export interface WebsiteAudit {
  hasWebsite: boolean
  inputUrl: string | null
  finalUrl: string | null
  reachable: boolean
  statusCode: number | null
  redirected: boolean
  https: boolean
  httpsValid: boolean | null
  responseMs: number | null
  error: string | null
  /** The site showed a bot check / block page we did not get past. */
  blocked: boolean

  viewport: boolean
  title: string | null
  metaDescription: string | null
  h1: string | null

  tracking: TrackingFlags
  /** Meta Pixel or Google Ads tag found. */
  runningAds: boolean
  cms: string

  contactForm: boolean
  whatsappButton: boolean
  clickToCall: boolean
  copyrightYear: number | null

  emails: string[]
  socials: SocialLink[]
  phonesFound: string[]

  linksChecked: number
  brokenLinks: BrokenLink[]
  pagesFetched: string[]
  renderUsed: boolean

  pageSpeedScore: number | null

  /** Paths relative to the media folder (shown via the lh-media:// protocol). */
  desktopShot: string | null
  mobileShot: string | null
  auditedAt: string
}

export const SOCIAL_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  x: 'X (Twitter)',
  youtube: 'YouTube',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp'
}
