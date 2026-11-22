// Shared builders for test data. Made-up businesses only.
import type { LeadFacts } from '../electron/scoring'
import type { TrackingFlags, WebsiteAudit } from '@shared/website'

export const noTracking = (over: Partial<TrackingFlags> = {}): TrackingFlags => ({
  metaPixel: false,
  googleAds: false,
  googleAnalytics: false,
  googleTagManager: false,
  bingAds: false,
  linkedinInsight: false,
  tiktokPixel: false,
  ...over
})

export const audit = (over: Partial<WebsiteAudit> = {}): WebsiteAudit => ({
  hasWebsite: true,
  inputUrl: 'https://example-clinic.test',
  finalUrl: 'https://example-clinic.test/',
  reachable: true,
  statusCode: 200,
  redirected: false,
  https: true,
  httpsValid: true,
  responseMs: 900,
  error: null,
  blocked: false,
  viewport: true,
  title: 'Example Clinic',
  metaDescription: 'Dental care in Kochi',
  h1: 'Welcome',
  tracking: noTracking(),
  runningAds: false,
  cms: 'WordPress',
  contactForm: true,
  whatsappButton: true,
  clickToCall: true,
  copyrightYear: 2026,
  emails: [],
  socials: [],
  phonesFound: [],
  linksChecked: 10,
  brokenLinks: [],
  pagesFetched: ['https://example-clinic.test/'],
  renderUsed: false,
  pageSpeedScore: null,
  desktopShot: null,
  mobileShot: null,
  auditedAt: '2026-11-20T10:00:00.000Z',
  ...over
})

export const facts = (over: Partial<LeadFacts> = {}): LeadFacts => ({
  name: 'Example Dental Care',
  category: 'Dentist',
  area: 'Kakkanad',
  city: 'Kochi',
  rating: 4.5,
  reviewCount: 120,
  websiteUrl: 'https://example-clinic.test',
  hasPhone: true,
  website: audit(),
  websiteAiScore: null,
  hasInstagram: true,
  socialsChecked: true,
  instagramLastPost: '2026-11-10',
  instagramInactive: false,
  posterAiScore: null,
  reviewComplaints: [],
  ...over
})
