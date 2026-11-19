// Competitor comparison: how a lead compares with similar businesses nearby (from your own data).

export interface CompetitorFacts {
  id: number
  name: string
  area: string | null
  distanceKm: number
  rating: number | null
  reviewCount: number | null
  hasWebsite: boolean
  mobileFriendly: boolean | null
  runningAds: boolean | null
  instagramActive: boolean | null
  instagramFollowers: number | null
  /** 0–100: how strong their online presence looks. */
  strength: number
}

export interface CompetitorComparison {
  lead: Omit<CompetitorFacts, 'distanceKm'>
  /** The strongest similar business nearby (doing better than the lead), if any. */
  best: CompetitorFacts | null
  /** Others nearby, strongest first (up to 5). */
  others: CompetitorFacts[]
  area: {
    count: number
    radiusKm: number
    label: string
    avgRating: number | null
    avgReviews: number | null
    withWebsite: number
    runningAds: number
    instagramActive: number
  }
  /** Plain-English things the best competitor has that the lead lacks. */
  gaps: string[]
  pitchNamed: string | null
  pitchAnonymous: string | null
}
