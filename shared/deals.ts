// Deals won (what was sold, for how much) and proposals sent.

export interface Deal {
  businessId: number
  services: string[]
  /** Rupees. */
  oneTime: number
  /** Rupees per month (retainer). */
  monthly: number
  /** How many months the retainer runs; null = ongoing. */
  months: number | null
  /** YYYY-MM-DD */
  startDate: string
  notes: string
}

export interface RevenueSummary {
  /** One-time deals started this month + retainers running this month. */
  thisMonth: number
  /** Retainers running now (monthly recurring revenue). */
  mrr: number
  /** Everything earned so far: one-time + retainer months up to now. */
  allTime: number
  wonCount: number
  /** Last 6 months, oldest first. */
  months: {
    month: string
    label: string
    oneTime: number
    recurring: number
  }[]
  /** Which business types and areas convert best (with at least a few leads). */
  best: {
    kind: 'type' | 'area'
    name: string
    leads: number
    won: number
    rate: number
    revenue: number
  }[]
}

export interface ProposalItem {
  name: string
  description: string
  /** Rupees. */
  price: number
  monthly: boolean
}

export interface ProposalDraft {
  businessId: number
  businessName: string
  /** Opening paragraph (editable). */
  intro: string
  /** What we found (problems in plain words). */
  findings: string[]
  /** Suggested services (pre-selected) and the rest of your services. */
  items: (ProposalItem & { selected: boolean })[]
  validDays: number
  /** A similar nearby business is doing better: the proposal can show an anonymous comparison. */
  canCompare: boolean
}

export interface ProposalInput {
  businessId: number
  intro: string
  findings: string[]
  items: ProposalItem[]
  validDays: number
  /** Add "How you compare" (anonymous: best nearby and area average). */
  compare?: boolean
}

export interface ProposalRecord {
  id: number
  businessId: number
  filePath: string
  fileName: string
  oneTime: number
  monthly: number
  createdAt: string
  exists: boolean
}

/** "₹15,000", "15000/month", "₹8,000 per month", "8k pm" → { price, monthly }. */
export function parsePrice(text: string): { price: number; monthly: boolean } {
  const t = String(text ?? '')
    .toLowerCase()
    .replace(/,/g, '')
  const monthly = /(\/\s*m(onth|o)?\b|per\s*month|\bpm\b|monthly|a month|\/mth)/.test(t)
  const m = t.match(/(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/)
  if (!m) return { price: 0, monthly }
  let n = parseFloat(m[1])
  if (m[2] === 'k') n *= 1000
  else if (m[2] && /^l/.test(m[2])) n *= 100000
  return { price: Math.round(n), monthly }
}

export const formatINR = (n: number) => '₹' + Math.round(n || 0).toLocaleString('en-IN')
