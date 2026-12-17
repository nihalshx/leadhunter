import type { RecheckTarget } from './schedules'
// Types for searches ("jobs"), their progress, and geocoding results.

export type JobStatus = 'queued' | 'running' | 'paused' | 'cancelled' | 'done' | 'error'

export type JobStage =
  | 'geocode'
  | 'maps_search'
  | 'place_details'
  | 'website_audit'
  | 'instagram_audit'
  | 'ai_review'
  | 'scoring'
  | 'done'

export const STAGES: { id: JobStage; label: string }[] = [
  { id: 'geocode', label: 'Find location' },
  { id: 'maps_search', label: 'Google Maps search' },
  { id: 'place_details', label: 'Place details' },
  { id: 'website_audit', label: 'Website audit' },
  { id: 'instagram_audit', label: 'Instagram audit' },
  { id: 'ai_review', label: 'AI review' },
  { id: 'scoring', label: 'Scoring' }
]

/** [south, north, west, east] in degrees. */
export type BBox = [number, number, number, number]

export interface GeocodeResult {
  displayName: string
  lat: number
  lng: number
  bbox: BBox
  kind: string
  /** ISO country code (e.g. IN, AE), when the map service knows it. */
  country?: string
}

export interface SearchFilters {
  onlyNoWebsite: boolean
  ratingBelow: number | null
  reviewsBelow: number | null
  excludeKeywords: string
  hasPhoneOnly: boolean
  /** Skip places with fewer Google reviews than this (ghost / inactive listings). Missing = any. */
  minReviews?: number | null
}

export const DEFAULT_FILTERS: SearchFilters = {
  onlyNoWebsite: false,
  ratingBelow: null,
  reviewsBelow: null,
  excludeKeywords: '',
  hasPhoneOnly: false,
  minReviews: null
}

/** "Best leads only" on New Search: a phone to call and a few reviews (a real, active business). */
export const BEST_LEADS_FILTERS: Pick<SearchFilters, 'hasPhoneOnly' | 'minReviews'> = { hasPhoneOnly: true, minReviews: 3 }

export type SearchArea = 'normal' | 'wide'

export interface NewSearchInput {
  niche: string
  locationText: string
  resolvedName: string
  lat: number
  lng: number
  bbox: BBox
  maxResults: number
  area: SearchArea
  stages: { website: boolean; instagram: boolean; ai: boolean }
  filters: SearchFilters
  /** ISO country of the area (from the map lookup); phone numbers and money follow it. */
  country?: string
  /** 'recheck' = look at existing leads again (no Google Maps search). */
  kind?: 'search' | 'recheck'
  recheck?: RecheckTarget
}

export interface JobCounts {
  /** Places Google returned (before filters and duplicates). */
  found: number
  /** Places saved to this search. */
  kept: number
  /** Places skipped by your filters. */
  skipped: number
  /** Places that were already in your list from an earlier search. */
  duplicates: number
  details: number
  detailsTotal: number
  websites: number
  websitesTotal: number
  instagram: number
  instagramTotal: number
  ai: number
  aiTotal: number
  /** Leads left for AI because the quota ran out / no key / error. */
  aiPending: number
  tilesDone: number
  tilesTotal: number
}

export const EMPTY_COUNTS: JobCounts = {
  found: 0,
  kept: 0,
  skipped: 0,
  duplicates: 0,
  details: 0,
  detailsTotal: 0,
  websites: 0,
  websitesTotal: 0,
  instagram: 0,
  instagramTotal: 0,
  ai: 0,
  aiTotal: 0,
  aiPending: 0,
  tilesDone: 0,
  tilesTotal: 0
}

export type AttentionKind = 'captcha' | 'layout' | 'interrupted' | 'network' | 'instagram'

export interface JobAttention {
  kind: AttentionKind
  message: string
}

export interface JobView {
  id: number
  kind: 'search' | 'recheck'
  /** Started by a schedule. */
  scheduleId: number | null
  niche: string
  locationText: string
  resolvedName: string | null
  maxResults: number
  area: SearchArea
  status: JobStatus
  stage: JobStage | null
  counts: JobCounts
  attention: JobAttention | null
  error: string | null
  createdAt: string
  updatedAt: string
}

export interface JobLogLine {
  id: number
  searchId: number
  at: string
  level: 'info' | 'warn' | 'error'
  message: string
}
