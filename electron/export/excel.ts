// Excel export (exceljs). Three sheets:
//  - Call List: one row per lead, sorted by score, with tap-to-call / WhatsApp links,
//    a Status dropdown and colour rules (overdue follow-up = red, Interested = green, score ≥ 70 = bold).
//  - Full Details: every collected field.
//  - Summary: what was exported, totals, counts per problem and per status.
// Also plain CSV (the Call List columns), UTF-8 with BOM so Excel shows currency symbols and Malayalam correctly.

import { SIZE_LABEL, SIZE_RANK, type CompanySize } from '@shared/size'
import { QUALITY_LABEL, QUALITY_RANK, chainKey, leadQuality, type BusinessStatus, type LeadQuality } from '@shared/quality'
import { getEstimate } from '../estimate'
import { adsState, type AdCheck } from '../evidence'
import { ADS_STATE_LABELS } from '@shared/insights'
import fs from 'node:fs'
import ExcelJS from 'exceljs'
import { getDb } from '../db'
import { normalisePhone, whatsAppLink } from '../phone'
import type { ExportOptions } from '@shared/export'
import { CLOSED_STATUSES, type Problem } from '@shared/insights'
import { CRM_STATUSES } from '@shared/leads'
import type { SocialLink, WebsiteAudit } from '@shared/website'

export interface ExportLead {
  id: number
  name: string
  category: string | null
  area: string | null
  city: string | null
  address: string | null
  lat: number | null
  lng: number | null
  mapsUrl: string | null
  rating: number | null
  reviewCount: number | null
  hours: Record<string, string[]> | null
  websiteUrl: string | null
  phones: { e164: string; display: string; type: string; source: string }[]
  emails: string[]
  socials: SocialLink[]
  website: WebsiteAudit | null
  /** Running / No ads found / Unknown (R3). */
  ads: string
  /** Low end of the money estimate, formatted (only at high confidence). */
  estimate: string
  websiteAiScore: number | null
  websiteAiSummary: string | null
  instagram: { status: string; data: any; aiScore: number | null; aiSummary: string | null } | null
  score: number
  callable: boolean
  /** High / Good / Low (shared/quality.ts). */
  quality: LeadQuality
  qualityReasons: string[]
  /** Company size (null = not scored yet). */
  size: CompanySize | null
  sizeReasons: string[]
  businessStatus: BusinessStatus | null
  problems: Problem[]
  services: string[]
  pitchCall: string
  pitchWhatsapp: string
  pitchBy: string
  status: string
  followUpDate: string | null
  attempts: number
  tags: string
  notes: string
  lastCall: string | null
  niches: string
  createdAt: string
}

function parse<T>(json: string | null | undefined, fallback: T): T {
  if (!json) return fallback
  try {
    return JSON.parse(json) as T
  } catch {
    return fallback
  }
}

function leadIds(opts: ExportOptions): number[] {
  const db = getDb()
  // Excluded leads ("never pitch") are never exported.
  const allowed = new Set(db.prepare('SELECT id FROM businesses WHERE excluded_reason IS NULL').pluck().all() as number[])
  if (opts.scope.kind === 'ids') return opts.scope.ids.filter((id) => allowed.has(id))
  if (opts.scope.kind === 'search') {
    return (db.prepare('SELECT business_id FROM search_results WHERE search_id = ?').pluck().all(opts.scope.searchId) as number[]).filter((id) => allowed.has(id))
  }
  return [...allowed]
}

function adCheck(businessId: number, source: string): AdCheck | null {
  const r = getDb().prepare('SELECT status, active_ads, url, checked_at FROM ad_checks WHERE business_id = ? AND source = ?').get(businessId, source) as any
  return r ? { status: r.status, activeAds: r.active_ads, url: r.url, checkedAt: r.checked_at } : null
}

export function loadLeads(opts: ExportOptions): ExportLead[] {
  const db = getDb()
  const ids = leadIds(opts)
  const one = db.prepare(
    `SELECT b.*, c.status, c.follow_up_date, c.attempts, c.tags, c.notes,
       li.opportunity_score, li.company_size, li.size_reasons_json, li.callable, li.problems_json, li.services_json, li.pitch_call, li.pitch_whatsapp, li.generated_by,
       wa.data_json AS wa_json, wa.ai_score AS wa_ai, wa.ai_summary AS wa_summary,
       ia.status AS ig_status, ia.data_json AS ig_json, ia.ai_score AS ig_ai, ia.ai_summary AS ig_summary,
       (SELECT MAX(at) FROM call_logs WHERE business_id = b.id) AS last_call,
       (SELECT GROUP_CONCAT(DISTINCT s.niche) FROM search_results sr JOIN searches s ON s.id = sr.search_id WHERE sr.business_id = b.id) AS niches
     FROM businesses b
     LEFT JOIN crm c ON c.business_id = b.id
     LEFT JOIN lead_insights li ON li.business_id = b.id
     LEFT JOIN website_audits wa ON wa.business_id = b.id
     LEFT JOIN instagram_audits ia ON ia.business_id = b.id
     WHERE b.id = ?`
  )
  const phones = db.prepare('SELECT e164, raw, type, source FROM phones WHERE business_id = ? AND e164 IS NOT NULL ORDER BY is_primary DESC, id')
  const emails = db.prepare('SELECT email FROM emails WHERE business_id = ? ORDER BY id').pluck()
  const socials = db.prepare('SELECT platform, url, handle FROM socials WHERE business_id = ?')

  const sameName = new Map<string, number>()
  for (const n of db.prepare('SELECT name FROM businesses').pluck().all() as string[]) {
    const k = chainKey(n)
    if (k) sameName.set(k, (sameName.get(k) ?? 0) + 1)
  }
  const out: ExportLead[] = []
  for (const id of ids) {
    const r = one.get(id) as any
    if (!r) continue
    const leadPhones = (phones.all(id) as any[]).map((p) => {
      const n = normalisePhone(p.e164)
      return { e164: p.e164, display: n?.display ?? p.raw, type: p.type === 'unknown' && n ? n.type : p.type, source: p.source }
    })
    const q = leadQuality({
      score: r.opportunity_score ?? null,
      callable: r.callable == null ? leadPhones.length > 0 : !!r.callable,
      phoneType: leadPhones[0]?.type ?? null,
      rating: r.rating,
      reviewCount: r.review_count,
      businessStatus: r.business_status ?? null,
      excluded: !!r.excluded_reason,
      sameNameCount: sameName.get(chainKey(r.name)) ?? 1,
      size: r.company_size ?? null
    })
    const lead: ExportLead = {
      quality: q.grade,
      qualityReasons: q.reasons,
      size: r.company_size ?? null,
      sizeReasons: parse<string[]>(r.size_reasons_json, []),
      businessStatus: r.business_status ?? null,
      id: r.id,
      name: r.name,
      category: r.category,
      area: r.area,
      city: r.city,
      address: r.address,
      lat: r.lat,
      lng: r.lng,
      mapsUrl: r.maps_url,
      rating: r.rating,
      reviewCount: r.review_count,
      hours: parse(r.hours_json, null),
      websiteUrl: r.website_url,
      phones: leadPhones,
      emails: emails.all(id) as string[],
      socials: socials.all(id) as SocialLink[],
      website: parse<WebsiteAudit | null>(r.wa_json, null),
      estimate: (() => {
        const v = getEstimate(r.id)
        return v.money && v.lowText ? `at least ${v.lowText}/month (estimate)` : ''
      })(),
      ads: ADS_STATE_LABELS[
        adsState({
          website: (() => {
            const w = parse<WebsiteAudit | null>(r.wa_json, null)
            return w?.reachable ? w : null
          })(),
          adLibrary: adCheck(r.id, 'adlibrary'),
          adsTransparency: adCheck(r.id, 'adstransparency')
        })
      ],
      websiteAiScore: r.wa_ai,
      websiteAiSummary: r.wa_summary,
      instagram: r.ig_status ? { status: r.ig_status, data: parse(r.ig_json, {}), aiScore: r.ig_ai, aiSummary: r.ig_summary } : null,
      score: r.opportunity_score ?? 0,
      callable: !!r.callable,
      problems: parse<Problem[]>(r.problems_json, []),
      services: parse<string[]>(r.services_json, []),
      pitchCall: r.pitch_call ?? '',
      pitchWhatsapp: r.pitch_whatsapp ?? '',
      pitchBy: r.generated_by ?? 'rules',
      status: r.status ?? 'New',
      followUpDate: r.follow_up_date,
      attempts: r.attempts ?? 0,
      tags: r.tags ?? '',
      notes: r.notes ?? '',
      lastCall: r.last_call,
      niches: r.niches ?? '',
      createdAt: r.created_at
    }
    if (opts.onlyCallable && !lead.phones.length) continue
    if (opts.skipClosed && CLOSED_STATUSES.includes(lead.status)) continue
    if (lead.score < (opts.minScore || 0)) continue
    if (opts.highQualityOnly && lead.quality !== 'high') continue
    if (opts.bigCompaniesOnly && lead.size !== 'large' && lead.size !== 'medium') continue
    out.push(lead)
  }
  // Best leads first: quality, then score (big companies first when only those are exported).
  const sizeRank = (l: ExportLead) => (opts.bigCompaniesOnly ? SIZE_RANK[l.size ?? 'small'] : 0)
  return out.sort(
    (a, b) => sizeRank(a) - sizeRank(b) || QUALITY_RANK[a.quality] - QUALITY_RANK[b.quality] || b.score - a.score || a.name.localeCompare(b.name)
  )
}

// ---------------- Helpers ----------------

function ymdToDate(ymd: string | null): Date | null {
  if (!ymd) return null
  const [y, m, d] = ymd.split('-').map(Number)
  // Excel dates have no time zone; use UTC midnight so the day never shifts.
  return new Date(Date.UTC(y, m - 1, d))
}

export const yesNo = (v: boolean | null | undefined) => (v == null ? '' : v ? 'Yes' : 'No')
export const typeLabel = (t: string) => (t === 'mobile' ? 'Mobile' : t === 'landline' ? 'Landline' : 'Unknown')

function websiteStatus(l: ExportLead): string {
  if (!l.websiteUrl) return 'No website'
  if (!l.website) return 'Not checked'
  return l.website.reachable ? 'Working' : 'Not working'
}

function instagramStatus(l: ExportLead): string {
  if (!l.socials.some((s) => s.platform === 'instagram')) return l.website || !l.websiteUrl ? 'No Instagram' : 'Not checked'
  if (!l.instagram || l.instagram.status !== 'checked') return 'Not checked (no login)'
  return l.instagram.data?.inactive ? 'Inactive' : 'Active'
}

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111111' } }
const HEADER_FONT: Partial<ExcelJS.Font> = { bold: true, color: { argb: 'FFFFFFFF' } }

function styleHeader(ws: ExcelJS.Worksheet): void {
  const row = ws.getRow(1)
  row.font = HEADER_FONT
  row.fill = HEADER_FILL
  row.alignment = { vertical: 'middle', wrapText: true }
  row.height = 30
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } }
}

function colLetter(n: number): string {
  let s = ''
  while (n > 0) {
    const m = (n - 1) % 26
    s = String.fromCharCode(65 + m) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

// ---------------- Call List ----------------

const CALL_COLUMNS: { header: string; key: string; width: number }[] = [
  { header: 'Score', key: 'score', width: 8 },
  { header: 'Quality', key: 'quality', width: 9 },
  { header: 'Business', key: 'name', width: 34 },
  { header: 'Category', key: 'category', width: 18 },
  { header: 'Area', key: 'area', width: 18 },
  { header: 'Phone', key: 'phone', width: 18 },
  { header: 'Phone type', key: 'phoneType', width: 11 },
  { header: 'Call', key: 'call', width: 9 },
  { header: 'WhatsApp', key: 'whatsapp', width: 11 },
  { header: 'Problems', key: 'problems', width: 44 },
  { header: 'Services to pitch', key: 'services', width: 32 },
  { header: 'Opening line', key: 'opening', width: 60 },
  { header: 'Status', key: 'status', width: 15 },
  { header: 'Follow-up date', key: 'followUp', width: 14 },
  { header: 'Attempts', key: 'attempts', width: 9 },
  { header: 'Notes', key: 'notes', width: 40 }
]

export function callListValues(l: ExportLead) {
  const p = l.phones[0]
  return {
    score: l.score,
    quality: QUALITY_LABEL[l.quality],
    name: l.name,
    category: l.category ?? '',
    area: l.area ?? l.city ?? '',
    phone: p ? p.display : 'No phone',
    phoneType: p ? typeLabel(p.type) : '',
    problems: l.problems.map((x) => x.text).join('; '),
    services: l.services.join(', '),
    opening: l.pitchCall,
    status: l.status,
    followUp: ymdToDate(l.followUpDate),
    attempts: l.attempts,
    notes: l.notes
  }
}

function addCallList(wb: ExcelJS.Workbook, leads: ExportLead[]): void {
  const ws = wb.addWorksheet('Call List')
  ws.columns = CALL_COLUMNS
  const col = (key: string) => CALL_COLUMNS.findIndex((c) => c.key === key) + 1
  for (const l of leads) {
    const row = ws.addRow(callListValues(l))
    const p = l.phones[0]
    if (p) {
      row.getCell('call').value = { text: 'Call', hyperlink: `tel:${p.e164}` }
      row.getCell('call').font = { color: { argb: 'FF2563EB' }, underline: true }
      if (p.type === 'mobile') {
        row.getCell('whatsapp').value = { text: 'WhatsApp', hyperlink: whatsAppLink(p.e164, l.pitchWhatsapp || undefined) }
        row.getCell('whatsapp').font = { color: { argb: 'FF059669' }, underline: true }
      }
    }
    // One line per lead keeps the call list easy to scan; the full text is in the cell.
    row.alignment = { vertical: 'middle', wrapText: false }
    row.height = 20
    row.getCell('followUp').numFmt = 'dd-mmm-yyyy'
    row.getCell('score').alignment = { vertical: 'middle', horizontal: 'center' }
  }
  styleHeader(ws)

  const last = Math.max(2, leads.length + 1)
  // Status dropdown — also on 200 empty rows below, so new rows typed in later get it too.
  const statusCol = colLetter(col('status'))
  const statusList = `"${CRM_STATUSES.join(',')}"`
  for (let r = 2; r <= last + 200; r++) {
    ws.getCell(`${statusCol}${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [statusList],
      showErrorMessage: true,
      errorTitle: 'Status',
      error: `Pick one of: ${CRM_STATUSES.join(', ')}`
    }
    ws.getCell(`${colLetter(col('followUp'))}${r}`).numFmt = 'dd-mmm-yyyy'
  }

  // Colour rules (they update by themselves as you edit status / dates in Excel or Sheets).
  const range = `A2:${colLetter(CALL_COLUMNS.length)}${last + 200}`
  const fu = `$${colLetter(col('followUp'))}2`
  const st = `$${statusCol}2`
  const sc = `$${colLetter(col('score'))}2`
  ws.addConditionalFormatting({
    ref: range,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: [`AND(ISNUMBER(${fu}),${fu}<=TODAY())`],
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFECACA' } }, font: { color: { argb: 'FF991B1B' } } }
      },
      {
        type: 'expression',
        priority: 2,
        formulae: [`${st}="Interested"`],
        style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFBBF7D0' } } }
      },
      {
        type: 'expression',
        priority: 3,
        formulae: [`AND(ISNUMBER(${sc}),${sc}>=70)`],
        style: { font: { bold: true } }
      }
    ]
  })
}

// ---------------- Full Details ----------------

export interface DetailColumn {
  header: string
  width: number
  get: (l: ExportLead) => unknown
  link?: boolean
}

/** Every collected field, one column each (Excel "Full Details" sheet and Google Sheets). */
export function fullDetailColumns(): DetailColumn[] {
  const social = (l: ExportLead, platform: string) =>
    l.socials
      .filter((s) => s.platform === platform)
      .map((s) => s.url)
      .join('\n')
  return [
    { header: 'Score', width: 8, get: (l) => l.score },
    { header: 'Quality', width: 9, get: (l) => QUALITY_LABEL[l.quality] },
    { header: 'Why this quality', width: 50, get: (l) => l.qualityReasons.join('; ') },
    { header: 'Company size', width: 13, get: (l) => (l.size ? SIZE_LABEL[l.size] : '') },
    { header: 'Why this size', width: 50, get: (l) => l.sizeReasons.join('; ') },
    { header: 'Google Maps status', width: 16, get: (l) => (l.businessStatus === 'permanently_closed' ? 'Permanently closed' : l.businessStatus === 'temporarily_closed' ? 'Temporarily closed' : '') },
    { header: 'Business', width: 34, get: (l) => l.name },
    { header: 'Category', width: 18, get: (l) => l.category },
    { header: 'Searches (niche)', width: 18, get: (l) => l.niches },
    { header: 'Area', width: 16, get: (l) => l.area },
    { header: 'City', width: 14, get: (l) => l.city },
    { header: 'Address', width: 40, get: (l) => l.address },
    { header: 'Latitude', width: 11, get: (l) => l.lat },
    { header: 'Longitude', width: 11, get: (l) => l.lng },
    { header: 'Google Maps link', width: 16, get: (l) => l.mapsUrl, link: true },
    { header: 'Rating', width: 8, get: (l) => l.rating },
    { header: 'Reviews', width: 9, get: (l) => l.reviewCount },
    { header: 'Opening hours', width: 34, get: (l) => (l.hours ? Object.entries(l.hours).map(([d, s]) => `${d}: ${s.join(', ') || 'Closed'}`).join('\n') : '') },
    { header: 'Phones', width: 22, get: (l) => l.phones.map((p) => p.display).join('\n') },
    { header: 'Phone types', width: 22, get: (l) => l.phones.map((p) => `${typeLabel(p.type)} (${p.source})`).join('\n') },
    { header: 'Callable', width: 9, get: (l) => yesNo(l.callable) },
    { header: 'Emails', width: 30, get: (l) => l.emails.join('\n') },
    { header: 'Website', width: 30, get: (l) => l.websiteUrl, link: true },
    { header: 'Website status', width: 13, get: (l) => websiteStatus(l) },
    { header: 'Final URL', width: 30, get: (l) => l.website?.finalUrl },
    { header: 'HTTP status', width: 9, get: (l) => l.website?.statusCode },
    { header: 'HTTPS', width: 8, get: (l) => (l.website?.reachable ? yesNo(l.website.https && l.website.httpsValid !== false) : '') },
    { header: 'Response time (ms)', width: 11, get: (l) => l.website?.responseMs },
    { header: 'Mobile-friendly', width: 10, get: (l) => (l.website?.reachable ? yesNo(l.website.viewport) : '') },
    { header: 'Page title', width: 30, get: (l) => l.website?.title },
    { header: 'Meta description', width: 30, get: (l) => l.website?.metaDescription },
    { header: 'H1', width: 24, get: (l) => l.website?.h1 },
    { header: 'Ads', width: 12, get: (l) => l.ads },
    { header: 'Est. monthly gap', width: 18, get: (l) => l.estimate },
    { header: 'Meta Pixel', width: 9, get: (l) => (l.website?.reachable ? yesNo(l.website.tracking.metaPixel) : '') },
    { header: 'Google Ads tag', width: 9, get: (l) => (l.website?.reachable ? yesNo(l.website.tracking.googleAds) : '') },
    { header: 'Analytics / GTM', width: 9, get: (l) => (l.website?.reachable ? yesNo(l.website.tracking.googleAnalytics || l.website.tracking.googleTagManager) : '') },
    { header: 'Other pixels', width: 14, get: (l) => (l.website ? [l.website.tracking.bingAds && 'Bing', l.website.tracking.linkedinInsight && 'LinkedIn', l.website.tracking.tiktokPixel && 'TikTok'].filter(Boolean).join(', ') : '') },
    { header: 'Built with', width: 16, get: (l) => l.website?.cms },
    { header: 'Contact form', width: 9, get: (l) => (l.website?.reachable ? yesNo(l.website.contactForm) : '') },
    { header: 'WhatsApp button', width: 10, get: (l) => (l.website?.reachable ? yesNo(l.website.whatsappButton) : '') },
    { header: 'Click-to-call', width: 9, get: (l) => (l.website?.reachable ? yesNo(l.website.clickToCall) : '') },
    { header: 'Copyright year', width: 10, get: (l) => l.website?.copyrightYear },
    { header: 'Broken links', width: 10, get: (l) => (l.website?.linksChecked ? `${l.website.brokenLinks.length} of ${l.website.linksChecked}` : '') },
    { header: 'PageSpeed (mobile)', width: 10, get: (l) => l.website?.pageSpeedScore },
    { header: 'AI design score', width: 10, get: (l) => l.websiteAiScore },
    { header: 'AI website summary', width: 36, get: (l) => l.websiteAiSummary },
    { header: 'Website checked', width: 14, get: (l) => (l.website?.auditedAt ? new Date(l.website.auditedAt) : null) },
    { header: 'Instagram', width: 30, get: (l) => social(l, 'instagram') },
    { header: 'Instagram status', width: 16, get: (l) => instagramStatus(l) },
    { header: 'Followers', width: 10, get: (l) => l.instagram?.data?.followers },
    { header: 'Posts', width: 8, get: (l) => l.instagram?.data?.posts },
    { header: 'Last post', width: 12, get: (l) => l.instagram?.data?.lastPostAt },
    { header: 'Posts last 30 days', width: 9, get: (l) => l.instagram?.data?.postsLast30 },
    { header: 'AI poster score', width: 10, get: (l) => l.instagram?.aiScore },
    { header: 'AI Instagram summary', width: 36, get: (l) => l.instagram?.aiSummary },
    { header: 'Facebook', width: 30, get: (l) => social(l, 'facebook') },
    { header: 'LinkedIn', width: 30, get: (l) => social(l, 'linkedin') },
    { header: 'X (Twitter)', width: 30, get: (l) => social(l, 'x') },
    { header: 'YouTube', width: 30, get: (l) => social(l, 'youtube') },
    { header: 'TikTok', width: 30, get: (l) => social(l, 'tiktok') },
    { header: 'WhatsApp (website)', width: 24, get: (l) => social(l, 'whatsapp') },
    { header: 'Problems', width: 44, get: (l) => l.problems.map((p) => `${p.text} (+${p.points})`).join('\n') },
    { header: 'Services to pitch', width: 30, get: (l) => l.services.join(', ') },
    { header: 'Call opener', width: 60, get: (l) => l.pitchCall },
    { header: 'WhatsApp message', width: 50, get: (l) => l.pitchWhatsapp },
    { header: 'Pitch written by', width: 10, get: (l) => (l.pitchBy === 'ai' ? 'AI' : 'Template') },
    { header: 'Status', width: 14, get: (l) => l.status },
    { header: 'Follow-up date', width: 13, get: (l) => ymdToDate(l.followUpDate) },
    { header: 'Attempts', width: 9, get: (l) => l.attempts },
    { header: 'Last call', width: 14, get: (l) => (l.lastCall ? new Date(l.lastCall) : null) },
    { header: 'Tags', width: 16, get: (l) => l.tags },
    { header: 'Notes', width: 40, get: (l) => l.notes },
    { header: 'Added on', width: 14, get: (l) => (l.createdAt ? new Date(l.createdAt.replace(' ', 'T') + 'Z') : null) }
  ]
}

function addFullDetails(wb: ExcelJS.Workbook, leads: ExportLead[]): void {
  const ws = wb.addWorksheet('Full Details')
  const columns = fullDetailColumns()
  ws.columns = columns.map((c) => ({ header: c.header, width: c.width }))
  for (const l of leads) {
    const row = ws.addRow(columns.map((c) => c.get(l) ?? ''))
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      if (c.link && typeof cell.value === 'string' && /^https?:/.test(cell.value)) {
        cell.value = { text: c.header === 'Google Maps link' ? 'Open map' : cell.value, hyperlink: cell.value }
        cell.font = { color: { argb: 'FF2563EB' }, underline: true }
      }
      if (cell.value instanceof Date) cell.numFmt = c.header.includes('Follow-up') ? 'dd-mmm-yyyy' : 'dd-mmm-yyyy hh:mm'
    })
    row.alignment = { vertical: 'top', wrapText: true }
  }
  styleHeader(ws)
}

// ---------------- Summary ----------------

function addSummary(wb: ExcelJS.Workbook, leads: ExportLead[], opts: ExportOptions, scopeLabel: string): void {
  const ws = wb.addWorksheet('Summary')
  ws.columns = [{ width: 44 }, { width: 18 }]
  const title = (text: string) => {
    const r = ws.addRow([text])
    r.font = { bold: true, size: 13 }
    r.height = 22
  }
  const pair = (a: string, b: unknown) => ws.addRow([a, b])

  title('NextLead export')
  pair('Exported on', new Date()).getCell(2).numFmt = 'dd-mmm-yyyy hh:mm'
  pair('Leads', scopeLabel)
  if (opts.scope.kind === 'search') {
    const s = getDb().prepare('SELECT niche, location_text, resolved_name, max_results, created_at FROM searches WHERE id = ?').get(opts.scope.searchId) as any
    if (s) {
      pair('Search: business type', s.niche)
      pair('Search: location', s.resolved_name || s.location_text)
      pair('Search: maximum results', s.max_results)
      pair('Search: run on', s.created_at)
    }
  }
  const filters = [opts.highQualityOnly && 'high quality only', opts.bigCompaniesOnly && 'big and mid-size companies only', opts.onlyCallable && 'only callable', opts.skipClosed && 'without Won / Lost / Not interested', opts.minScore > 0 && `score ≥ ${opts.minScore}`].filter(Boolean)
  pair('Filters', filters.length ? filters.join(', ') : 'none')
  ws.addRow([])

  title('Totals')
  pair('Leads exported', leads.length)
  pair('Callable (has a phone)', leads.filter((l) => l.phones.length).length)
  pair('Mobile numbers (WhatsApp)', leads.filter((l) => l.phones[0]?.type === 'mobile').length)
  pair('With an email', leads.filter((l) => l.emails.length).length)
  pair('No website', leads.filter((l) => !l.websiteUrl).length)
  pair('Average opportunity score', leads.length ? Math.round(leads.reduce((s, l) => s + l.score, 0) / leads.length) : 0)
  pair('Score 70 or more', leads.filter((l) => l.score >= 70).length)
  pair('High quality leads', leads.filter((l) => l.quality === 'high').length)
  pair('Big companies', leads.filter((l) => l.size === 'large').length)
  pair('Mid-size companies', leads.filter((l) => l.size === 'medium').length)
  ws.addRow([])

  title('Problems found')
  const problems = new Map<string, number>()
  for (const l of leads) {
    for (const p of l.problems) {
      // Group variants like "Only 12 Google reviews" under one label.
      const label = p.key === 'lowReputation' ? 'Low rating or few Google reviews' : p.key === 'websiteDown' ? 'Website not working' : p.key === 'slowSite' ? 'Slow website' : p.key === 'brokenLinks' ? 'Broken links' : p.key === 'missingSeoBasics' ? 'Missing SEO basics' : p.key === 'outdated' ? 'Website looks old' : p.text
      problems.set(label, (problems.get(label) ?? 0) + 1)
    }
  }
  for (const [label, n] of [...problems].sort((a, b) => b[1] - a[1])) pair(label, n)
  if (!problems.size) pair('None', 0)
  ws.addRow([])

  title('By status')
  for (const status of CRM_STATUSES) pair(status, leads.filter((l) => l.status === status).length)

  ws.getColumn(2).alignment = { horizontal: 'left' }
}

// ---------------- Main ----------------

export async function writeExport(filePath: string, opts: ExportOptions, scopeLabel: string): Promise<number> {
  const leads = loadLeads(opts)
  if (opts.format === 'csv') {
    const rows = [CALL_COLUMNS.map((c) => c.header).concat('Email', 'Website')]
    for (const l of leads) {
      const v = callListValues(l)
      const p = l.phones[0]
      rows.push([
        v.score, v.name, v.category, v.area, v.phone, v.phoneType,
        p ? `tel:${p.e164}` : '', p?.type === 'mobile' ? whatsAppLink(p.e164, l.pitchWhatsapp || undefined) : '',
        v.problems, v.services, v.opening, v.status, l.followUpDate ?? '', v.attempts, v.notes,
        l.emails.join(' '), l.websiteUrl ?? ''
      ].map(String))
    }
    const csv = rows.map((r) => r.map((x) => (/[",\n\r]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x)).join(',')).join('\r\n')
    fs.writeFileSync(filePath, '﻿' + csv, 'utf8')
    return leads.length
  }
  const wb = new ExcelJS.Workbook()
  wb.creator = 'NextLead'
  wb.created = new Date()
  addCallList(wb, leads)
  addFullDetails(wb, leads)
  addSummary(wb, leads, opts, scopeLabel)
  await wb.xlsx.writeFile(filePath)
  return leads.length
}

/** NextLead_<niche>_<location>_<date>.xlsx */
export function defaultFileName(opts: ExportOptions): { name: string; label: string } {
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40)
  const d = new Date()
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  let middle = 'All-leads'
  let label = 'All leads'
  if (opts.scope.kind === 'search') {
    const s = getDb().prepare('SELECT niche, location_text FROM searches WHERE id = ?').get(opts.scope.searchId) as any
    if (s) {
      middle = `${clean(s.niche)}_${clean(s.location_text)}`
      label = `${s.niche} — ${s.location_text}`
    }
  } else if (opts.scope.kind === 'ids') {
    middle = clean(opts.scope.label) || 'Selected'
    label = opts.scope.label
  }
  return { name: `NextLead_${middle}_${date}.${opts.format}`, label }
}
