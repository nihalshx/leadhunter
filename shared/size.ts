// Company size (Big / Mid-size / Small): a guess at how big a business is, from free public
// signals only. Big companies give bigger projects (full websites, ads management, automation),
// so the owner can aim his calls at them. Pure functions, shared by the main process and screens.

export type CompanySize = 'large' | 'medium' | 'small'

export const SIZE_LABEL: Record<CompanySize, string> = { large: 'Big company', medium: 'Mid-size', small: 'Small' }
export const SIZE_SHORT: Record<CompanySize, string> = { large: 'Big', medium: 'Mid', small: 'Small' }
/** Sort rank: big first. */
export const SIZE_RANK: Record<CompanySize, number> = { large: 0, medium: 1, small: 2 }

export interface SizeFacts {
  name: string
  category: string | null
  reviewCount: number | null
  /** How many businesses in your list share this name (branches of one brand). */
  sameNameCount?: number
  /** Website shows a page for branches / locations / centres. */
  branchesPage?: boolean
  /** Website shows a careers / jobs page: the company is hiring. */
  careersPage?: boolean
  /** Number of different pages the homepage links to. */
  internalPages?: number | null
  hasLinkedIn?: boolean
  /** Pays for ads now (pixel / ads tag on the website, or ads found in the ad libraries). */
  runningAds?: boolean
  instagramFollowers?: number | null
}

export interface SizeResult {
  size: CompanySize
  points: number
  /** Plain-English reasons, strongest first. */
  reasons: string[]
}

/** Business types that usually have big budgets (checked against category and name). */
export const BIG_TICKET_TYPES: [RegExp, string][] = [
  [/\bhospitals?\b|multi[- ]?speciality|super[- ]?speciality|medical college/, 'Hospital'],
  [/\buniversity\b|\bcollege\b|(international|public|cbse|icse|senior secondary|higher secondary) school/, 'College / big school'],
  [/\bhotels?\b|\bresorts?\b|convention cent(re|er)|banquet hall/, 'Hotel / resort'],
  [/\bbuilders?\b|real estate developer|property developer|\bdevelopers\b|constructions?\b/, 'Builder / developer'],
  [/manufactur|\bfactory\b|\bindustries\b|exporters?\b|\bmills?\b|pharmaceutical/, 'Manufacturer'],
  [/car dealer|\bauto(mobile)? dealer|\bshowroom\b|\bmotors\b/, 'Dealership / showroom'],
  [/shopping mall|\bmall\b|hypermarket|supermarket chain|department store/, 'Mall / big retail'],
  [/jewell?ers?\b|jewell?ery\b/, 'Jeweller'],
  [/logistics|shipping company|freight/, 'Logistics'],
  [/software company|it company|it services|technology park|\btechnologies\b/, 'IT company']
]

const REGISTERED = /\b(pvt\.?\s*ltd\.?|private\s+limited|\(p\)\s*ltd\.?|limited|ltd\.?|llp|inc\.?|corporation)(?=\W|$)/i
const GROUP = /\bgroup\b|\bgroup of\b|\binstitutions\b/i

export function bigTicketType(name: string, category: string | null): string | null {
  const text = `${category ?? ''} ${name}`.toLowerCase()
  for (const [re, label] of BIG_TICKET_TYPES) if (re.test(text)) return label
  return null
}

export function companySize(f: SizeFacts): SizeResult {
  const reasons: string[] = []
  let points = 0

  const reviews = f.reviewCount ?? 0
  if (reviews >= 1000) {
    points += 3
    reasons.push(`Very well known: ${reviews.toLocaleString('en-IN')} Google reviews`)
  } else if (reviews >= 300) {
    points += 2
    reasons.push(`Busy: ${reviews} Google reviews`)
  } else if (reviews >= 100) {
    points += 1
    reasons.push(`${reviews} Google reviews`)
  }

  const branches = f.sameNameCount ?? 1
  if (branches >= 3) {
    points += 2
    reasons.push(`${branches} branches in your list`)
  } else if (branches === 2) {
    points += 1
    reasons.push('2 branches in your list')
  }
  if (f.branchesPage) {
    points += 1
    reasons.push('Website lists branches or locations')
  }

  const type = bigTicketType(f.name, f.category)
  if (type) {
    points += 1
    reasons.push(`Big-budget business type: ${type}`)
  }
  if (REGISTERED.test(f.name)) {
    points += 1
    reasons.push('Registered company (Pvt Ltd / Ltd in the name)')
  } else if (GROUP.test(f.name)) {
    points += 1
    reasons.push('A group of businesses')
  }

  if (f.careersPage) {
    points += 1
    reasons.push('Hiring: website has a careers page')
  }
  if (f.hasLinkedIn) {
    points += 1
    reasons.push('Has a LinkedIn company page')
  }
  if (f.runningAds) {
    points += 1
    reasons.push('Already pays for ads: has a marketing budget')
  }
  if ((f.internalPages ?? 0) >= 40) {
    points += 1
    reasons.push(`Large website (${f.internalPages} pages linked)`)
  }
  if ((f.instagramFollowers ?? 0) >= 10000) {
    points += 1
    reasons.push(`${Math.round((f.instagramFollowers ?? 0) / 1000)}k Instagram followers`)
  }

  const size: CompanySize = points >= 6 ? 'large' : points >= 3 ? 'medium' : 'small'
  return { size, points, reasons }
}

/** Signals read from a page's links (used by the website audit). */
export const CAREERS_LINK = /\b(careers?|jobs?|vacanc(y|ies)|join[- ]?(our[- ]?)?team|work[- ]with[- ]us|we['’]?re[- ]hiring|current[- ]openings)\b/
export const BRANCHES_LINK =
  /\b(branches|our[- ]?branch(es)?|locations|our[- ]?locations|our[- ]?cent(re|er)s|our[- ]?clinics|our[- ]?hospitals|our[- ]?stores|our[- ]?showrooms|store[- ]?locator|find[- ]?(a|our)[- ]?(store|branch|clinic|cent(re|er)|showroom|hospital)|our[- ]?offices|network[- ]of[- ]hospitals)\b/

/** Ideas for "Type of business" when hunting big companies. */
export const BIG_COMPANY_NICHES = [
  'Hospitals',
  'Multi-speciality hospitals',
  'Engineering colleges',
  'International schools',
  'Hotels and resorts',
  'Builders and developers',
  'Real estate developers',
  'Car showrooms',
  'Jewellers',
  'Manufacturers',
  'Exporters',
  'Furniture showrooms',
  'Supermarkets',
  'Logistics companies',
  'IT companies'
]

/** Search defaults for big companies: well-known places with a phone. */
export const BIG_COMPANY_FILTERS = { hasPhoneOnly: true, minReviews: 50 }
