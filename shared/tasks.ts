// Background work (task queue) as the UI sees it.
import type { TaskSource } from './settings'

export interface SourceStatus {
  source: TaskSource
  label: string
  usedToday: number
  cap: number
  /** Paused until this ISO time after failures or a "verify it's you" check. */
  pausedUntil: string | null
  reason: string | null
  lastError: string | null
}

export interface BackgroundState {
  paused: boolean
  pauseDuringSearch: boolean
  hotRefresh: boolean
  activeFrom: number
  activeTo: number
  queued: number
  running: number
  failed: number
  doneToday: number
  byKind: { kind: string; label: string; queued: number; failed: number }[]
  lastError: { kind: string; message: string; at: string } | null
  sources: SourceStatus[]
  /** Hidden browsers in use right now. */
  browsers: { partition: string; busy: boolean; holder: string | null; waiting: number }[]
  /** Version of the Google Maps / Instagram selectors in use (raised by signed remote fixes). */
  selectorsVersion: number
  selfTest: { at: string; ok: boolean; selectorsVersion: number; results: { name: string; ok: boolean; detail: string }[] } | null
}

/** Plain names for task kinds (added as features register them). */
export const TASK_KIND_LABELS: Record<string, string> = {
  rival_refresh: 'Refresh rival ratings',
  review_count: 'Read review counts',
  area_refresh: 'Refresh ratings in an area (list only)',
  ad_check: 'Meta Ad Library',
  domain_age: 'Website age',
  recheck_lead: 'Re-check a lead',
  selftest: 'Daily self-test',
  scan_report: 'Make scan report',
  ads_transparency_check: 'Google Ads Transparency',
  ct_poll: 'New websites (certificate logs)',
  domain_audit: 'Check a new website',
  image_hash: 'Compare Instagram images',
  image_hash_web: 'Compare website images'
}
