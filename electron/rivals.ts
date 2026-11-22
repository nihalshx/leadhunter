// Pinned rivals and "lost to a rival" alerts (Feature 5).
// Each hot lead keeps its top 3 nearby rivals for 30 days, so comparisons stay stable. Rivals are
// re-read from their Maps place page now and then (shared rivals once), and two snapshots
// ~30 days apart are compared with thresholds. Each alert is stored once (dedupe key) and goes
// out in the morning digest, never more than one Telegram message a day.

import { getDb } from './db'
import { log } from './logger'
import { compareCompetitors } from './competitors'
import { emitEvent } from './events'
import { takeSnapshot } from './snapshots'
import { activeSequenceLeads } from './sequences'
import { readPlacePage, BlockedError } from './scrapers/maps'
import { enqueue, localDay, nudgeTasks, registerTask, SourceCheckError } from './tasks/queue'
import { changeKey, rivalChanges, type SnapLite } from '@shared/rivals'

export const REPICK_DAYS = 30
const MAX_KM = 10

export function pinnedRivals(leadId: number): number[] {
  return getDb().prepare('SELECT rival_id FROM lead_rivals WHERE business_id = ? ORDER BY rank').pluck().all(leadId) as number[]
}

/** Keep the lead's top 3 rivals; pick again after 30 days, or when one was excluded or deleted. */
export function pickRivals(leadId: number, force = false): number[] {
  const db = getDb()
  const rows = db
    .prepare(
      `SELECT lr.rival_id, lr.picked_at, b.id IS NOT NULL AS ok, b.excluded_reason FROM lead_rivals lr LEFT JOIN businesses b ON b.id = lr.rival_id
       WHERE lr.business_id = ? ORDER BY lr.rank`
    )
    .all(leadId) as { rival_id: number; picked_at: string; ok: number; excluded_reason: string | null }[]
  const fresh = rows.length > 0 && rows.every((r) => r.ok && !r.excluded_reason && Date.now() - new Date(r.picked_at.replace(' ', 'T') + 'Z').getTime() < REPICK_DAYS * 86400_000)
  if (fresh && !force) return rows.map((r) => r.rival_id)
  const c = compareCompetitors(leadId)
  const me = db.prepare('SELECT category FROM businesses WHERE id = ?').pluck().get(leadId) as string | null
  const excluded = new Set(db.prepare('SELECT id FROM businesses WHERE excluded_reason IS NOT NULL').pluck().all() as number[])
  const cats = new Map((db.prepare('SELECT id, category FROM businesses').all() as { id: number; category: string | null }[]).map((r) => [r.id, r.category]))
  const picks = (c ? [c.best, ...c.others] : [])
    .filter((x): x is NonNullable<typeof x> => !!x)
    .filter((x) => x.distanceKm <= MAX_KM && !excluded.has(x.id) && (!me || (cats.get(x.id) ?? '').toLowerCase() === me.toLowerCase()))
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 3)
    .map((x) => x.id)
  db.transaction(() => {
    db.prepare('DELETE FROM lead_rivals WHERE business_id = ?').run(leadId)
    picks.forEach((id, i) => db.prepare('INSERT INTO lead_rivals (business_id, rival_id, rank) VALUES (?, ?, ?)').run(leadId, id, i + 1))
  })()
  return picks
}

// ---------- Snapshots near "now" and "about 30 days ago" ----------

function snap(r: Record<string, unknown> | undefined): SnapLite | null {
  if (!r) return null
  const b = (v: unknown) => (v == null ? null : !!v)
  return {
    at: String(r.taken_at).replace(' ', 'T') + 'Z',
    rating: (r.rating as number | null) ?? null,
    reviewCount: (r.review_count as number | null) ?? null,
    hasWebsite: b(r.has_website),
    runningAds: b(r.running_ads),
    adlibActiveAds: (r.adlib_active_ads as number | null) ?? null,
    igActive: b(r.ig_active)
  }
}
function pair(id: number): [SnapLite | null, SnapLite | null] {
  const db = getDb()
  const latest = db.prepare('SELECT * FROM business_snapshots WHERE business_id = ? ORDER BY taken_at DESC, id DESC LIMIT 1').get(id) as Record<string, unknown> | undefined
  const before =
    (db
      .prepare("SELECT * FROM business_snapshots WHERE business_id = ? AND taken_at <= datetime('now', '-25 days') ORDER BY taken_at DESC, id DESC LIMIT 1")
      .get(id) as Record<string, unknown> | undefined) ??
    (db.prepare('SELECT * FROM business_snapshots WHERE business_id = ? ORDER BY taken_at, id LIMIT 1').get(id) as Record<string, unknown> | undefined)
  if (!latest || !before || latest.id === before.id) return [snap(before), null]
  return [snap(before), snap(latest)]
}

/** Compare the lead with its pinned rivals and store new alerts (each once). Returns how many are new. */
export function checkRivalChanges(leadId: number): number {
  const db = getDb()
  const lead = db
    .prepare('SELECT b.name, b.excluded_reason, c.status FROM businesses b LEFT JOIN crm c ON c.business_id = b.id WHERE b.id = ?')
    .get(leadId) as { name: string; excluded_reason: string | null; status: string | null } | undefined
  if (!lead || lead.excluded_reason || lead.status === 'Won' || lead.status === 'Lost') return 0
  const [la, lb] = pair(leadId)
  const month = localDay().slice(0, 7)
  const add = db.prepare(
    'INSERT OR IGNORE INTO lead_changes (business_id, kind, text, good_for_us, dedupe_key, rival_id, opener) VALUES (?, ?, ?, 1, ?, ?, ?)'
  )
  let n = 0
  const rivals = pinnedRivals(leadId)
  const seenOwn = new Set<string>()
  for (const rid of rivals.length ? rivals : [null]) {
    const rname = rid != null ? ((db.prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(rid) as string | undefined) ?? 'A rival') : ''
    const [ra, rb] = rid != null ? pair(rid) : [null, null]
    for (const c of rivalChanges({ lead: lead.name, rival: rname }, la, lb, ra, rb)) {
      const rivalPart = c.kind === 'own_rating_drop' ? null : rid
      if (c.kind === 'own_rating_drop' && seenOwn.has(c.kind)) continue
      seenOwn.add(c.kind)
      const res = add.run(leadId, c.kind, c.text, changeKey(c.kind, leadId, rivalPart, month), rivalPart, c.opener)
      if (res.changes) {
        n++
        emitEvent('lead.changed', { businessId: leadId, kind: c.kind, text: c.text, goodForUs: true })
      }
    }
  }
  return n
}

// ---------- Refreshing (R1: hot leads only, shared rivals once) ----------

/** Weekly for Call back / Interested / in a sequence; monthly for the other hot leads. */
export function planRivalRefresh(hot: number[]): number {
  const db = getDb()
  const weekly = new Set([
    ...(db.prepare("SELECT business_id FROM crm WHERE status IN ('Call back', 'Interested')").pluck().all() as number[]),
    ...activeSequenceLeads()
  ])
  const now = new Date()
  const week = `${now.getFullYear()}-w${Math.floor((now.getTime() / 86400_000 + 4) / 7)}`
  const month = localDay().slice(0, 7)
  let n = 0
  for (const leadId of hot) {
    const period = weekly.has(leadId) ? week : month
    for (const id of [leadId, ...pickRivals(leadId)]) {
      if (enqueue('rival_refresh', { businessId: id, dedupeKey: `rival_refresh:${id}:${period}` }) != null) n++
    }
  }
  if (n) nudgeTasks()
  return n
}

export function registerRivalTasks(): void {
  registerTask('rival_refresh', {
    source: 'maps',
    run: async (t) => {
      const id = t.businessId
      if (id == null) return
      const db = getDb()
      const url = db.prepare('SELECT maps_url FROM businesses WHERE id = ?').pluck().get(id) as string | null
      if (!url) return
      let d
      try {
        d = await readPlacePage(url)
      } catch (err) {
        if (err instanceof BlockedError) throw new SourceCheckError(err.message)
        throw err
      }
      if (!d || !d.name) throw new Error('The place page could not be read')
      db.prepare("UPDATE businesses SET rating = COALESCE(?, rating), review_count = COALESCE(?, review_count), updated_at = datetime('now') WHERE id = ?").run(
        d.rating ?? null,
        d.reviewCount ?? null,
        id
      )
      takeSnapshot(id, 'rival_refresh')
      // Re-check every lead this business is the lead or a rival of.
      const leads = new Set([id, ...(db.prepare('SELECT business_id FROM lead_rivals WHERE rival_id = ?').pluck().all(id) as number[])])
      let fresh = 0
      for (const l of leads) fresh += checkRivalChanges(l)
      if (fresh) log.info(`Rival refresh of business ${id}: ${fresh} new alert(s)`)
    }
  })
}
