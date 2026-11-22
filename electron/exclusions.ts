// Exclusion list storage. The result for each business is cached in businesses.excluded_reason
// (NULL = may be pitched), so every list can filter with `NOT_EXCLUDED` cheaply. Excluding only
// hides a lead; nothing is deleted, and Undo always brings it back with its notes.

import { getDb } from './db'
import { getSettings } from './settings'
import { normalisePhone } from './phone'
import { matchExclusion, normaliseValue, parseExclusionCsv, type ExclusionKind, type ExclusionRule, type ExclusionTarget } from '@shared/exclusions'

/** Add to WHERE clauses that use the alias `b` for businesses. */
export const NOT_EXCLUDED = 'b.excluded_reason IS NULL'

export function listExclusions(search = ''): ExclusionRule[] {
  const q = `%${search.trim().toLowerCase()}%`
  return getDb()
    .prepare(
      `SELECT id, kind, value, reason, created_at AS createdAt FROM exclusions
       WHERE ? = '%%' OR LOWER(value) LIKE ? OR LOWER(COALESCE(reason, '')) LIKE ? ORDER BY id DESC`
    )
    .all(q, q, q) as ExclusionRule[]
}

function rules(): Pick<ExclusionRule, 'kind' | 'value' | 'reason'>[] {
  return getDb().prepare('SELECT kind, value, reason FROM exclusions ORDER BY id').all() as ExclusionRule[]
}

function target(id: number): ExclusionTarget | null {
  const db = getDb()
  const b = db.prepare('SELECT id, name, place_id AS placeId, website_url AS websiteUrl FROM businesses WHERE id = ?').get(id) as
    | Omit<ExclusionTarget, 'phones'>
    | undefined
  if (!b) return null
  return { ...b, phones: db.prepare('SELECT e164 FROM phones WHERE business_id = ? AND e164 IS NOT NULL').pluck().all(id) as string[] }
}

/** Re-check one business (after it was saved or updated). Returns its reason or null. */
export function recomputeExclusion(id: number, all = rules()): string | null {
  const t = target(id)
  if (!t) return null
  const reason = all.length ? matchExclusion(t, all) : null
  getDb().prepare('UPDATE businesses SET excluded_reason = ? WHERE id = ? AND excluded_reason IS NOT ?').run(reason, id, reason)
  return reason
}

/** Re-check every business, in one transaction (after a rule was added or removed). */
export function recomputeAllExclusions(): number {
  const db = getDb()
  const all = rules()
  let excluded = 0
  db.transaction(() => {
    if (!all.length) {
      db.prepare('UPDATE businesses SET excluded_reason = NULL WHERE excluded_reason IS NOT NULL').run()
      return
    }
    const phones = new Map<number, string[]>()
    for (const r of db.prepare('SELECT business_id, e164 FROM phones WHERE e164 IS NOT NULL').all() as { business_id: number; e164: string }[]) {
      const list = phones.get(r.business_id) ?? []
      list.push(r.e164)
      phones.set(r.business_id, list)
    }
    const upd = db.prepare('UPDATE businesses SET excluded_reason = ? WHERE id = ? AND excluded_reason IS NOT ?')
    for (const b of db.prepare('SELECT id, name, place_id AS placeId, website_url AS websiteUrl FROM businesses').all() as Omit<ExclusionTarget, 'phones'>[]) {
      const reason = matchExclusion({ ...b, phones: phones.get(b.id) ?? [] }, all)
      if (reason) excluded++
      upd.run(reason, b.id, reason)
    }
  })()
  return excluded
}

export function isExcluded(id: number): boolean {
  return getDb().prepare('SELECT excluded_reason IS NOT NULL FROM businesses WHERE id = ?').pluck().get(id) === 1
}

function region(): string {
  return getSettings().scraping.defaultRegion
}

/** Normalise and add one rule. Returns false for an empty / unreadable value or a duplicate. */
function insertRule(kind: ExclusionKind, value: string, reason: string | null): boolean {
  const v = kind === 'phone' ? normalisePhone(value, region())?.e164 ?? null : normaliseValue(kind, value)
  if (!v) return false
  return getDb().prepare('INSERT OR IGNORE INTO exclusions (kind, value, reason) VALUES (?, ?, ?)').run(kind, v, reason?.trim() || null).changes > 0
}

export function addExclusion(kind: ExclusionKind, value: string, reason: string | null = null): { added: boolean; excludedLeads: number } {
  const added = insertRule(kind, value, reason)
  return { added, excludedLeads: recomputeAllExclusions() }
}

export function removeExclusion(id: number): number {
  getDb().prepare('DELETE FROM exclusions WHERE id = ?').run(id)
  return recomputeAllExclusions()
}

/** "Exclude" on a lead: by the lead itself (default), or by its phone / website. */
export function excludeLead(businessId: number, by: 'business' | 'client' | 'phone' | 'domain' = 'business', reason: string | null = null): string | null {
  const t = target(businessId)
  if (!t) return null
  if (by === 'phone' && t.phones[0]) insertRule('phone', t.phones[0], reason)
  else if (by === 'domain' && t.websiteUrl) insertRule('domain', t.websiteUrl, reason)
  else insertRule(by === 'client' ? 'client' : 'business', String(businessId), reason ?? (by === 'client' ? 'Client' : null))
  recomputeAllExclusions()
  return getDb().prepare('SELECT excluded_reason FROM businesses WHERE id = ?').pluck().get(businessId) as string | null
}

/** Undo: remove every rule that matches this lead (its own, its phones, its website, keywords on its name). */
export function unexcludeLead(businessId: number): number {
  const t = target(businessId)
  if (!t) return 0
  const db = getDb()
  const all = db.prepare('SELECT id, kind, value, reason FROM exclusions').all() as ExclusionRule[]
  const hits = all.filter((r) => matchExclusion(t, [r]) != null)
  db.transaction(() => {
    for (const r of hits) db.prepare('DELETE FROM exclusions WHERE id = ?').run(r.id)
  })()
  recomputeAllExclusions()
  return hits.length
}

/** Import a do-not-call / domain list. Duplicates are skipped. */
export function importExclusions(text: string, reason = 'Do-not-call list'): { phones: number; domains: number; skipped: number; excludedLeads: number } {
  const { phones, domains } = parseExclusionCsv(text)
  const db = getDb()
  let p = 0
  let d = 0
  db.transaction(() => {
    for (const x of phones) if (insertRule('phone', x, reason)) p++
    for (const x of domains) if (insertRule('domain', x, reason)) d++
  })()
  return { phones: p, domains: d, skipped: phones.length + domains.length - p - d, excludedLeads: recomputeAllExclusions() }
}

export function exclusionCounts(): { rules: number; excludedLeads: number } {
  const db = getDb()
  return {
    rules: db.prepare('SELECT COUNT(*) FROM exclusions').pluck().get() as number,
    excludedLeads: db.prepare('SELECT COUNT(*) FROM businesses WHERE excluded_reason IS NOT NULL').pluck().get() as number
  }
}
