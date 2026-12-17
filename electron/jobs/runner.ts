// The job queue. One search = one job, run one at a time through its stages:
// geocode → maps_search → place_details → (website, Instagram, AI, scoring: later phases) → done.
// Progress is saved in the database after every step, so a job can be paused,
// cancelled, or resumed after the app is closed or crashes.

import { DEFAULT_COUNTRY } from '@shared/money'
import { BrowserWindow } from 'electron'
import { emitEvent } from '../events'
import { scheduledRunFinished } from '../schedules'
import { jobAlert } from '../desktop'
import { autoSyncSheets } from '../sheets'
import { EMPTY_COUNTS, type JobAttention, type JobCounts, type JobLogLine, type JobStage, type JobView, type NewSearchInput, type SearchFilters } from '@shared/jobs'
import {
  countSearchResults,
  getJobView,
  getSearchRecord,
  insertJobLog,
  insertSearch,
  markInterruptedJobs,
  nextQueuedSearch,
  updateSearch
} from '../db/searches'
import {
  applyPlaceDetails,
  detailsCounts,
  getBusinessForFilter,
  markDetailsDone,
  pendingDetails,
  savePlace,
  unlinkFromSearch
} from '../db/leads'
import { holdAwake, releaseAwake } from '../tasks/awake'
import { autoDecide } from '../review'
import { takeSnapshot } from '../snapshots'
import { PRIORITY, runWithPriority } from '../tasks/lock'
import { recordCheck } from '../tasks/health'
import { BlockedError, LayoutError, planTiles, readPlacePage, searchArea, type MapsPlace, type Tile } from '../scrapers/maps'
import { geocode } from '../scrapers/geocode'
import { randomBetween, showWindow, sleep } from '../scrapers/browser'
import { revealForAttention } from '../liveBrowser'
import { getSettings } from '../settings'
import { getDb } from '../db'
import { CLOSED_STATUSES } from '@shared/insights'
import { markWebsiteDone, pendingWebsiteAudits, saveWebsiteAudit, websiteCounts } from '../db/audits'
import { auditWebsite, noWebsiteAudit } from '../scrapers/website'
import { markScoringDone, pendingScoring, scoreBusiness } from '../db/crm'
import { aiReviewLead, markAiPending } from '../ai/review'
import { aiEnabled, hasKey } from '../ai/client'
import { isExhausted } from '../ai/limiter'
import {
  auditInstagramProfile,
  capReached,
  instagramLoggedIn,
  InstagramChallengeError,
  InstagramLoginNeededError,
  InstagramNotFoundError,
  usernameFromUrl
} from '../scrapers/instagram'
import { instagramLinkFor, lastInstagramCheck, markInstagramDone, saveInstagram } from '../db/instagram'
import { log } from '../logger'

class PauseSignal extends Error {}
class CancelSignal extends Error {}
class AttentionPause extends Error {
  constructor(public attention: JobAttention) {
    super(attention.message)
  }
}

interface Running {
  id: number
  pause: boolean
  cancel: boolean
}

let running: Running | null = null
const MAX_LAYOUT_MISSES = 3

// ---------------- Events to the UI ----------------

function broadcast(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && win.webContents.getURL().match(/^(file|http):/)) win.webContents.send(channel, payload)
  }
}

function emit(id: number): void {
  const view = getJobView(id)
  if (view) broadcast('jobs:update', view)
}

function jobLog(id: number, message: string, level: JobLogLine['level'] = 'info'): void {
  const line = insertJobLog(id, level, message)
  log[level](`[job ${id}] ${message}`)
  broadcast('jobs:log', line)
}

// ---------------- Public API ----------------

export function isJobRunning(): boolean {
  return running != null
}

export function initJobs(): void {
  for (const id of markInterruptedJobs()) jobLog(id, 'The app was closed while this search was running. Press Resume to continue.', 'warn')
}

export function createJob(input: NewSearchInput, opts: { scheduleId?: number } = {}): JobView {
  const clean: NewSearchInput = {
    ...input,
    niche: input.niche.trim(),
    locationText: input.locationText.trim(),
    maxResults: Math.min(500, Math.max(1, Math.round(input.maxResults || 20)))
  }
  if (!clean.niche) throw new Error('Please type what kind of business to look for.')
  if (clean.kind !== 'recheck' && !clean.locationText && !Number.isFinite(clean.lat)) throw new Error('Please choose a location.')
  const id = insertSearch(clean, opts.scheduleId ?? null)
  updateSearch(id, { counts: { ...EMPTY_COUNTS } })
  jobLog(
    id,
    clean.kind === 'recheck'
      ? `Re-check: looking at your leads again for changes (websites${clean.stages.instagram ? ', Instagram' : ''})`
      : `New search: “${clean.niche}” in ${clean.resolvedName || clean.locationText} (up to ${clean.maxResults} results)`
  )
  emit(id)
  kick()
  return getJobView(id)!
}

export function pauseJob(id: number): void {
  if (running?.id === id) {
    running.pause = true
    jobLog(id, 'Pausing… (finishing the current step)')
  } else {
    const rec = getSearchRecord(id)
    if (rec?.status === 'queued') {
      updateSearch(id, { status: 'paused' })
      emit(id)
    }
  }
}

export function resumeJob(id: number): void {
  const rec = getSearchRecord(id)
  if (!rec || !['paused', 'error'].includes(rec.status)) return
  updateSearch(id, { status: 'queued', attention: null, error: null })
  jobLog(id, 'Resumed')
  showWindow('persist:maps', false)
  emit(id)
  kick()
}

export function cancelJob(id: number): void {
  if (running?.id === id) {
    running.cancel = true
    jobLog(id, 'Cancelling…')
  } else {
    const rec = getSearchRecord(id)
    if (rec && !['done', 'cancelled'].includes(rec.status)) {
      updateSearch(id, { status: 'cancelled', attention: null })
      jobLog(id, 'Cancelled. Businesses found so far are kept in your Leads.')
      emit(id)
    }
  }
}

// ---------------- Runner ----------------

function kick(): void {
  if (running) return
  const id = nextQueuedSearch()
  if (id == null) return
  void runWithPriority(PRIORITY.search, () => run(id))
}

function checkpoint(job: Running): void {
  if (job.cancel) throw new CancelSignal()
  if (job.pause) throw new PauseSignal()
}

/** Wait, but stay responsive to Pause / Cancel. */
async function wait(job: Running, ms: number): Promise<void> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    checkpoint(job)
    await sleep(Math.min(250, end - Date.now()))
  }
}

// ---------------- Re-check: fill the job with existing leads ----------------

/** A re-check job looks at existing leads again: longest-unchecked first, up to maxLeads. */
function prepareRecheck(job: Running): void {
  const db = getDb()
  const already = db.prepare('SELECT COUNT(*) FROM search_results WHERE search_id = ?').pluck().get(job.id) as number
  if (already) return // resumed after a pause or crash
  const rec = getSearchRecord(job.id)!
  const t = rec.input.recheck
  const max = Math.min(1000, Math.max(1, t?.maxLeads ?? 100))
  const closed = CLOSED_STATUSES.map(() => '?').join(',')
  const ids = (
    t?.scope === 'search' && t.searchId
      ? db
          .prepare(
            `SELECT sr.business_id FROM search_results sr LEFT JOIN website_audits wa ON wa.business_id = sr.business_id
             WHERE sr.search_id = ? ORDER BY wa.audited_at IS NOT NULL, wa.audited_at LIMIT ?`
          )
          .pluck()
          .all(t.searchId, max)
      : db
          .prepare(
            `SELECT b.id FROM businesses b LEFT JOIN crm c ON c.business_id = b.id LEFT JOIN website_audits wa ON wa.business_id = b.id
             WHERE COALESCE(c.status, 'New') NOT IN (${closed}) ORDER BY wa.audited_at IS NOT NULL, wa.audited_at LIMIT ?`
          )
          .pluck()
          .all(...CLOSED_STATUSES, max)
  ) as number[]
  const add = db.prepare('INSERT OR IGNORE INTO search_results (search_id, business_id, already_in_list, details_done) VALUES (?, ?, 1, 1)')
  db.transaction(() => {
    for (const id of ids) add.run(job.id, id)
  })()
  const c = counts(job)
  c.found = ids.length
  c.kept = ids.length
  c.details = ids.length
  c.detailsTotal = ids.length
  saveCounts(job, c)
  jobLog(job.id, ids.length ? `Re-checking ${ids.length} lead${ids.length === 1 ? '' : 's'} (longest-unchecked first)…` : 'No leads to re-check.')
}

async function run(id: number): Promise<void> {
  const job: Running = { id, pause: false, cancel: false }
  running = job
  holdAwake('search')
  updateSearch(id, { status: 'running', attention: null, error: null })
  emit(id)
  try {
    if (getSearchRecord(id)!.input.kind === 'recheck') {
      prepareRecheck(job)
    } else {
      await stageGeocode(job)
      await stageMapsSearch(job)
      await stagePlaceDetails(job)
    }
    await stageWebsiteAudit(job)
    await stageInstagram(job)
    await stageAiReview(job)
    stageScoring(job)
    // Website, Instagram, AI and scoring stages arrive in later phases.
    updateSearch(id, { stage: 'done', status: 'done' })
    const c = getSearchRecord(id)!.counts
    jobLog(id, `Finished: ${c.kept} businesses saved${c.duplicates ? ` (${c.duplicates} were already in your list)` : ''}.`)
    void autoSyncSheets('search finished')
    {
      const rec = getSearchRecord(id)!
      const newIds =
        rec.input.kind === 'recheck'
          ? []
          : (getDb().prepare('SELECT business_id FROM search_results WHERE search_id = ? AND already_in_list = 0').pluck().all(id) as number[])
      const scheduled = !!getDb().prepare('SELECT schedule_id FROM searches WHERE id = ?').pluck().get(id)
      emitEvent('search.finished', { searchId: id, newIds, scheduled })
    }
    if (!scheduledRunFinished(id)) {
      const rec = getSearchRecord(id)!
      jobAlert('done', 'Search finished', `${rec.input.niche} — ${rec.input.locationText}: ${c.kept} businesses saved.`)
    }
  } catch (err) {
    if (err instanceof PauseSignal) {
      updateSearch(id, { status: 'paused' })
      jobLog(id, 'Paused')
    } else if (err instanceof CancelSignal) {
      updateSearch(id, { status: 'cancelled' })
      jobLog(id, 'Cancelled. Businesses found so far are kept in your Leads.')
    } else if (err instanceof AttentionPause) {
      updateSearch(id, { status: 'paused', attention: err.attention })
      jobLog(id, err.attention.message, 'warn')
      jobAlert('attention', 'NextLead needs you', err.attention.message)
    } else {
      const message = err instanceof Error ? err.message : String(err)
      log.error(`Job ${id} failed`, err)
      updateSearch(id, { status: 'error', error: message })
      jobLog(id, `Stopped because of an error: ${message}`, 'error')
    }
  } finally {
    running = null
    releaseAwake('search')
    emit(id)
    setTimeout(kick, 500)
  }
}

function setStage(job: Running, stage: JobStage): void {
  updateSearch(job.id, { stage })
  emit(job.id)
}

function counts(job: Running): JobCounts {
  return getSearchRecord(job.id)!.counts
}

function saveCounts(job: Running, c: JobCounts): void {
  updateSearch(job.id, { counts: c })
  emit(job.id)
}

/** Turn Google blocks and layout changes into a paused job that asks the owner for help. */
function asAttention(err: unknown): never {
  if (err instanceof BlockedError) {
    recordCheck('maps', err.message)
    revealForAttention('persist:maps')
    throw new AttentionPause({
      kind: 'captcha',
      message: `${err.message} The Google Maps window is now open: please complete the check there, then press Resume.`
    })
  }
  if (err instanceof LayoutError) {
    revealForAttention('persist:maps')
    throw new AttentionPause({ kind: 'layout', message: err.message })
  }
  throw err
}

/** The search's country (from the map lookup), else the default region in Settings. */
function searchCountry(id: number): string {
  const c = getDb().prepare('SELECT country FROM searches WHERE id = ?').pluck().get(id) as string | null
  return (c || getSettings().scraping.defaultRegion || DEFAULT_COUNTRY).toUpperCase()
}

// ---------------- Stage: geocode ----------------

async function stageGeocode(job: Running): Promise<void> {
  const rec = getSearchRecord(job.id)!
  if (Number.isFinite(rec.input.lat) && Number.isFinite(rec.input.lng) && rec.input.bbox?.length === 4) return
  setStage(job, 'geocode')
  jobLog(job.id, `Looking up “${rec.input.locationText}” on OpenStreetMap…`)
  const results = await geocode(rec.input.locationText)
  if (!results.length) throw new Error(`Could not find the location “${rec.input.locationText}”. Try adding the city name.`)
  const best = results[0]
  const input = { ...rec.input, lat: best.lat, lng: best.lng, bbox: best.bbox, resolvedName: best.displayName }
  updateSearch(job.id, { progress: { ...rec.progress } })
  getDb()
    .prepare('UPDATE searches SET lat = ?, lng = ?, bbox_json = ?, resolved_name = ?, options_json = ?, country = COALESCE(?, country) WHERE id = ?')
    .run(best.lat, best.lng, JSON.stringify(best.bbox), best.displayName, JSON.stringify(input), best.country ?? null, job.id)
  jobLog(job.id, `Location: ${best.displayName}`)
}

// ---------------- Stage: Google Maps search ----------------

export function passesFilters(
  p: { name: string; category: string | null; website: string | null; rating: number | null; reviewCount: number | null; hasPhone: boolean; closed?: string | null },
  f: SearchFilters,
  complete: boolean
): { ok: boolean; reason?: string } {
  // Closed businesses are never worth a call.
  if (p.closed === 'permanently_closed') return { ok: false, reason: 'permanently closed' }
  if (p.closed === 'temporarily_closed') return { ok: false, reason: 'temporarily closed' }
  const words = f.excludeKeywords
    .split(',')
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean)
  const hay = `${p.name} ${p.category ?? ''}`.toLowerCase()
  const word = words.find((w) => hay.includes(w))
  if (word) return { ok: false, reason: `contains “${word}”` }
  if (!complete) return { ok: true } // the rest is checked after its details load
  if (f.onlyNoWebsite && p.website) return { ok: false, reason: 'has a website' }
  if (f.hasPhoneOnly && !p.hasPhone) return { ok: false, reason: 'no phone number' }
  if (f.ratingBelow != null && p.rating != null && p.rating >= f.ratingBelow) return { ok: false, reason: `rating ${p.rating}` }
  if (f.reviewsBelow != null && (p.reviewCount ?? 0) >= f.reviewsBelow) return { ok: false, reason: `${p.reviewCount} reviews` }
  if (f.minReviews != null && (p.reviewCount ?? 0) < f.minReviews) return { ok: false, reason: `only ${p.reviewCount ?? 0} reviews` }
  return { ok: true }
}

async function stageMapsSearch(job: Running): Promise<void> {
  const rec = getSearchRecord(job.id)!
  const { input } = rec
  if (rec.progress.mapsDone) return
  setStage(job, 'maps_search')
  const settings = getSettings()
  const region = searchCountry(job.id)

  let tiles: Tile[] = rec.progress.tiles
  if (!tiles?.length) {
    tiles = planTiles(input.bbox, { lat: input.lat, lng: input.lng }, input.area === 'wide')
    updateSearch(job.id, { progress: { ...rec.progress, tiles, tilesDone: 0 } })
  }
  let tilesDone: number = getSearchRecord(job.id)!.progress.tilesDone ?? 0
  const c = { ...counts(job), tilesTotal: tiles.length, tilesDone }
  saveCounts(job, c)
  if (tiles.length > 1) jobLog(job.id, `Wide search: the area is split into ${tiles.length} parts`)

  const onPlaces = (places: MapsPlace[]): number => {
    for (const p of places) {
      const kept = countSearchResults(job.id)
      if (kept >= input.maxResults) break
      const filter = passesFilters({ ...p, hasPhone: !!p.phone }, input.filters, p.complete)
      if (!filter.ok) {
        c.found++
        c.skipped++
        if (p.closed) jobLog(job.id, `${p.name} skipped (${filter.reason} on Google Maps)`)
        continue
      }
      const res = savePlace(job.id, p, region)
      // After a resume the same places come back; only count each once.
      if (res.linked) {
        c.found++
        if (res.alreadyInList) {
          c.duplicates++
          jobLog(job.id, `${p.name} — already in your list (kept its status and notes)`)
        }
      }
    }
    c.kept = countSearchResults(job.id)
    saveCounts(job, c)
    return c.kept
  }

  try {
    while (tilesDone < tiles.length) {
      checkpoint(job)
      if (countSearchResults(job.id) >= input.maxResults) break
      const tile = tiles[tilesDone]
      jobLog(job.id, tiles.length > 1 ? `Searching part ${tilesDone + 1} of ${tiles.length}…` : 'Searching Google Maps…')
      const result = await searchArea(input.niche, tile, {
        want: input.maxResults,
        onPlaces,
        checkpoint: () => checkpoint(job),
        log: (m) => jobLog(job.id, m)
      })
      jobLog(job.id, `Google Maps returned ${result.seen} places for this area (${describeEnd(result.end)})`)

      // Normal search hit Google's ~120 limit but we still want more: switch to a grid.
      if (input.area === 'normal' && tiles.length === 1 && result.seen >= 100 && countSearchResults(job.id) < input.maxResults) {
        const extra = planTiles(input.bbox, { lat: input.lat, lng: input.lng }, true)
        tiles = [...tiles, ...extra]
        jobLog(job.id, `Google stops at about 120 results, so the area is now split into ${extra.length} smaller parts`)
      }
      tilesDone++
      c.tilesDone = tilesDone
      c.tilesTotal = tiles.length
      updateSearch(job.id, { progress: { ...getSearchRecord(job.id)!.progress, tiles, tilesDone } })
      saveCounts(job, c)
      if (tilesDone < tiles.length && countSearchResults(job.id) < input.maxResults) {
        await wait(job, randomBetween(settings.scraping.minDelaySec, settings.scraping.maxDelaySec))
      }
    }
  } catch (err) {
    asAttention(err)
  }
  updateSearch(job.id, { progress: { ...getSearchRecord(job.id)!.progress, mapsDone: true } })
  jobLog(job.id, `Saved ${countSearchResults(job.id)} businesses from Google Maps`)
}

function describeEnd(end: string): string {
  return (
    {
      enough: 'reached your maximum',
      'end-of-list': 'end of the list',
      'no-growth': 'no more results',
      timeout: 'time limit for one area',
      'single-place': 'only one match'
    }[end] ?? end
  )
}

// ---------------- Stage: place details ----------------

async function stagePlaceDetails(job: Running): Promise<void> {
  setStage(job, 'place_details')
  const rec = getSearchRecord(job.id)!
  const settings = getSettings()
  const region = searchCountry(job.id)
  const pending = pendingDetails(job.id)
  const c = counts(job)
  const dc = detailsCounts(job.id)
  c.details = dc.done
  c.detailsTotal = dc.total
  saveCounts(job, c)
  if (!pending.length) {
    jobLog(job.id, 'All place details came with the search results — no extra pages needed')
    return
  }
  jobLog(job.id, `Opening ${pending.length} place pages for their details…`)
  let misses = 0
  try {
    for (const item of pending) {
      checkpoint(job)
      const details = await readPlacePage(item.mapsUrl)
      if (!details || (!details.name && !details.address)) {
        misses++
        jobLog(job.id, `Could not read details for ${item.name}`, 'warn')
        if (misses >= MAX_LAYOUT_MISSES) {
          throw new LayoutError(
            'Several place pages could not be read in a row. Google Maps layout may have changed — selectors need updating.'
          )
        }
        markDetailsDone(job.id, item.businessId)
      } else {
        misses = 0
        applyPlaceDetails(job.id, item.businessId, details, region)
        const b = getBusinessForFilter(item.businessId)
        const filter = passesFilters(b, rec.input.filters, true)
        if (!filter.ok) {
          unlinkFromSearch(job.id, item.businessId)
          c.skipped++
          jobLog(job.id, `${b.name} skipped by your filters (${filter.reason})`)
        }
      }
      const now = detailsCounts(job.id)
      c.details = now.done
      c.detailsTotal = now.total
      c.kept = countSearchResults(job.id)
      saveCounts(job, c)
      await wait(job, randomBetween(settings.scraping.minDelaySec, settings.scraping.maxDelaySec))
    }
  } catch (err) {
    asAttention(err)
  }
}

// ---------------- Stage: website audit ----------------

/** A website checked this recently (e.g. in an earlier search) is not checked again. */
const REAUDIT_AFTER_DAYS = 7

async function stageWebsiteAudit(job: Running): Promise<void> {
  const rec = getSearchRecord(job.id)!
  if (rec.input.stages?.website === false) return
  setStage(job, 'website_audit')
  const region = searchCountry(job.id)
  const pending = pendingWebsiteAudits(job.id)
  const recheck = rec.input.kind === 'recheck'
  const keepAiReview = recheck && !rec.input.stages.ai
  const c = counts(job)
  const refresh = () => {
    const wc = websiteCounts(job.id)
    c.websites = wc.done
    c.websitesTotal = wc.total
    saveCounts(job, c)
  }
  refresh()
  if (!pending.length) return
  const withSite = pending.filter((p) => p.websiteUrl).length
  const noSite = pending.length - withSite
  jobLog(job.id, `Checking ${withSite} website${withSite === 1 ? '' : 's'}${noSite ? ` (${noSite} ${noSite === 1 ? 'business has' : 'businesses have'} no website)` : ''}…`)
  let offlineInARow = 0
  for (const item of pending) {
    checkpoint(job)
    if (!item.websiteUrl) {
      saveWebsiteAudit(item.businessId, noWebsiteAudit(), region)
    } else if (!recheck && item.auditedAt && Date.now() - new Date(item.auditedAt.replace(' ', 'T') + 'Z').getTime() < REAUDIT_AFTER_DAYS * 86_400_000) {
      jobLog(job.id, `${item.name}: website was checked recently, keeping that result`)
    } else {
      jobLog(job.id, `Checking website of ${item.name}…`)
      const audit = await auditWebsite(item.websiteUrl, item.businessId, (m) => jobLog(job.id, m))
      // No internet at all: pause instead of marking every site as broken.
      if (/INTERNET_DISCONNECTED|NETWORK_CHANGED|ERR_PROXY_CONNECTION_FAILED/i.test(audit.error ?? '')) {
        if (++offlineInARow >= 2) {
          throw new AttentionPause({ kind: 'network', message: 'Your internet connection seems to be down. Reconnect, then press Resume.' })
        }
        continue
      }
      offlineInARow = 0
      saveWebsiteAudit(item.businessId, audit, region, { keepAiReview })
    }
    markWebsiteDone(job.id, item.businessId)
    refresh()
  }
}

// ---------------- Stage: scoring ----------------

function stageScoring(job: Running): void {
  setStage(job, 'scoring')
  const ids = pendingScoring(job.id)
  for (const id of ids) {
    scoreBusiness(id)
    takeSnapshot(id, getSearchRecord(job.id)!.input.kind === 'recheck' ? 'recheck' : 'search')
    autoDecide(id)
    markScoringDone(job.id, id)
  }
  if (ids.length) jobLog(job.id, `Scored ${ids.length} businesses as sales opportunities`)
}

// ---------------- Stage: AI review ----------------

async function stageAiReview(job: Running): Promise<void> {
  const rec = getSearchRecord(job.id)!
  if (rec.input.stages?.ai === false) return
  if (!aiEnabled()) {
    jobLog(job.id, 'AI mode is off — using rules and template pitches only.')
    getDb().prepare('UPDATE search_results SET ai_done = 1 WHERE search_id = ?').run(job.id)
    return
  }
  const db = getDb()
  const pending = db.prepare('SELECT business_id FROM search_results WHERE search_id = ? AND ai_done = 0 ORDER BY business_id').pluck().all(job.id) as number[]
  const markDone = (id: number) => db.prepare('UPDATE search_results SET ai_done = 1 WHERE search_id = ? AND business_id = ?').run(job.id, id)
  const c = counts(job)
  const total = db.prepare('SELECT COUNT(*) FROM search_results WHERE search_id = ?').pluck().get(job.id) as number
  if (!pending.length) return

  // No key, or quota already used up today: rules only, everything marked "AI pending".
  const reason = !(await hasKey()) ? null : isExhausted() ? 'quota' : 'ok'
  if (reason !== 'ok') {
    for (const id of pending) {
      scoreBusiness(id)
      if (reason === 'quota') markAiPending(id)
      markDone(id)
    }
    if (reason === 'quota') {
      c.aiPending += pending.length
      saveCounts(job, c)
      jobLog(job.id, "Today's free AI limit is used up, so template pitches are used. Press “Run pending AI reviews” tomorrow.", 'warn')
    }
    return
  }

  setStage(job, 'ai_review')
  c.aiTotal = total
  c.ai = total - pending.length
  saveCounts(job, c)
  jobLog(job.id, `AI is reviewing websites and writing pitches for ${pending.length} leads…`)
  let stopAi: 'quota' | 'badkey' | null = null
  for (const id of pending) {
    checkpoint(job)
    scoreBusiness(id)
    if (stopAi) {
      markAiPending(id)
      c.aiPending++
    } else {
      let outcome
      try {
        outcome = await aiReviewLead(id, { shouldStop: () => job.pause || job.cancel, log: (m) => jobLog(job.id, m) })
      } catch (err) {
        // Paused / cancelled while waiting for the AI rate limit.
        checkpoint(job)
        throw err
      }
      if (outcome === 'off') {
        stopAi = 'badkey'
        jobLog(job.id, 'AI mode was switched off — the remaining leads use template pitches.')
      } else if (outcome === 'quota' || outcome === 'badkey') {
        stopAi = outcome
        c.aiPending++
        jobLog(
          job.id,
          outcome === 'quota'
            ? "Today's free AI limit is reached — the remaining leads use template pitches. Press “Run pending AI reviews” tomorrow."
            : 'The AI service rejected the API key — the remaining leads use template pitches. Check the key in Settings → AI models.',
          'warn'
        )
      } else if (outcome === 'partial' || outcome === 'pending') {
        c.aiPending++
      }
    }
    markDone(id)
    c.ai++
    saveCounts(job, c)
  }
}

// ---------------- Stage: Instagram ----------------

async function stageInstagram(job: Running): Promise<void> {
  const rec = getSearchRecord(job.id)!
  if (rec.input.stages?.instagram === false) return
  const db = getDb()
  const pending = db.prepare('SELECT business_id FROM search_results WHERE search_id = ? AND instagram_done = 0 ORDER BY business_id').pluck().all(job.id) as number[]
  if (!pending.length) return
  setStage(job, 'instagram_audit')
  const c = counts(job)
  const withLink = pending.filter((id) => instagramLinkFor(id))
  c.instagramTotal = (c.instagram ?? 0) + withLink.length
  saveCounts(job, c)
  const loggedIn = await instagramLoggedIn()
  if (withLink.length) {
    jobLog(
      job.id,
      loggedIn
        ? `Checking ${withLink.length} Instagram profile${withLink.length === 1 ? '' : 's'} (10–25 s apart, to keep your spare account safe)…`
        : `${withLink.length} Instagram link${withLink.length === 1 ? '' : 's'} found. Not checked: log in to Instagram in Settings to audit them.`
    )
  }
  const settings = getSettings()
  let capLogged = false
  let checkedOne = false
  let errorsInARow = 0
  for (const id of pending) {
    checkpoint(job)
    const url = instagramLinkFor(id)
    const username = url ? usernameFromUrl(url) : null
    if (!url || !username) {
      markInstagramDone(job.id, id)
      continue
    }
    const last = lastInstagramCheck(id)
    const recent = rec.input.kind !== 'recheck' && last?.status === 'checked' && Date.now() - new Date(last.auditedAt.replace(' ', 'T') + 'Z').getTime() < REAUDIT_AFTER_DAYS * 86_400_000
    if (recent) {
      jobLog(job.id, `@${username}: checked recently, keeping that result`)
    } else if (!loggedIn) {
      if (last?.status !== 'checked') saveInstagram(id, 'no_login', null, 'Not checked (no Instagram login)')
    } else if (capReached()) {
      if (!capLogged) jobLog(job.id, `Today's Instagram limit (${settings.instagram.dailyCap} profiles) is reached; the rest are left for another day.`, 'warn')
      capLogged = true
      if (last?.status !== 'checked') saveInstagram(id, 'cap', null, "Not checked yet (today's Instagram limit was reached)")
    } else {
      if (checkedOne) await wait(job, randomBetween(settings.instagram.minDelaySec, settings.instagram.maxDelaySec))
      checkedOne = true
      jobLog(job.id, `Opening Instagram @${username}…`)
      try {
        const profile = await auditInstagramProfile(username, id)
        saveInstagram(id, profile.isPrivate && !profile.images.length ? 'private' : 'checked', profile, null, {
          keepAiReview: rec.input.kind === 'recheck' && !rec.input.stages.ai
        })
        errorsInARow = 0
        jobLog(
          job.id,
          `@${username}: ${profile.followers ?? '?'} followers, ${profile.posts ?? '?'} posts` +
            (profile.lastPostAt ? `, last post ${new Date(profile.lastPostAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : '') +
            (profile.inactive ? ' — inactive' : '')
        )
      } catch (err) {
        if (err instanceof InstagramChallengeError || err instanceof InstagramLoginNeededError) {
          revealForAttention('persist:instagram')
          throw new AttentionPause({
            kind: 'instagram',
            message:
              err instanceof InstagramLoginNeededError
                ? 'Instagram logged your spare account out. Log in again in the Instagram window (or Settings → Instagram), then press Resume.'
                : `${err.message} Instagram checks have stopped. Look at the Instagram window and deal with it yourself (the app never answers these), then press Resume — or untick Instagram for now.`
          })
        }
        if (err instanceof InstagramNotFoundError) {
          saveInstagram(id, 'not_found', null, err.message)
          jobLog(job.id, err.message, 'warn')
        } else {
          saveInstagram(id, 'error', null, err instanceof Error ? err.message : String(err))
          jobLog(job.id, `@${username}: ${err instanceof Error ? err.message : err}`, 'warn')
          if (++errorsInARow >= 3) {
            throw new AttentionPause({ kind: 'layout', message: 'Several Instagram profiles could not be read in a row. Instagram may have changed its page — selectors need updating.' })
          }
        }
      }
    }
    markInstagramDone(job.id, id)
    if (url) {
      c.instagram = (c.instagram ?? 0) + 1
      saveCounts(job, c)
    }
  }
}
