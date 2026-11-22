// Free scan report (Feature 4): one page the owner attaches in WhatsApp, SMS or email.
// PDF (A4) and a phone-sized PNG (1080 px wide), made in a hidden window with JavaScript off,
// sandboxed, with a strict CSP. Nothing is sent automatically.

import { leadAdsState } from '../radar'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import qrcode from 'qrcode-generator'
import jakarta400 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff2?inline'
import jakarta700 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-700-normal.woff2?inline'
import mal400 from '@fontsource/noto-sans-malayalam/files/noto-sans-malayalam-malayalam-400-normal.woff2?inline'
import mal700 from '@fontsource/noto-sans-malayalam/files/noto-sans-malayalam-malayalam-700-normal.woff2?inline'
import dev400 from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff2?inline'
import dev700 from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff2?inline'
import tam400 from '@fontsource/noto-sans-tamil/files/noto-sans-tamil-tamil-400-normal.woff2?inline'
import tam700 from '@fontsource/noto-sans-tamil/files/noto-sans-tamil-tamil-700-normal.woff2?inline'
import ara400 from '@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-400-normal.woff2?inline'
import ara700 from '@fontsource/noto-sans-arabic/files/noto-sans-arabic-arabic-700-normal.woff2?inline'
import { getDb } from '../db'
import { getInsights } from '../db/crm'
import { getSettings } from '../settings'
import { log } from '../logger'
import { mediaPath } from '../media'
import { compareCompetitors } from '../competitors'
import { getEstimate } from '../estimate'
import { isExcluded } from '../exclusions'
import { logoPreview } from '../proposal'
import { renderScanHtml, scanLangFrom, type ScanData, type ScanLang } from './scanHtml'
import type { Service } from '@shared/insights'

const FIX: Record<Service, string> = {
  Website: 'A fast, mobile-friendly website with a clear “Book / Call / WhatsApp” button',
  SEO: 'Show up higher on Google for searches nearby',
  'Social media management / poster design': 'Regular, professional Instagram posts',
  'Meta / Google Ads': 'Small, targeted ads to bring in new customers',
  'WhatsApp / automation': 'Quick WhatsApp replies and booking, even after hours'
}

const reportsDir = () => path.join(app.getPath('documents'), 'NextLead scan reports')
const safeName = (t: string) => t.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Lead'

function mediaDataUrl(rel: string | null | undefined): string | null {
  if (!rel || rel.includes('..')) return null
  try {
    const file = mediaPath(rel)
    const st = fs.statSync(file)
    if (st.size > 1.5 * 1024 * 1024) return null
    const ext = path.extname(file).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`
  } catch {
    return null
  }
}

/** Three-state ads (R3): yes / no only when checked; a missing pixel alone is "—". */
function adsYesNo(id: number): boolean | null {
  const s = leadAdsState(id)
  return s === 'running' ? true : s === 'none_found' ? false : null
}

function qrSvg(text: string): string {
  const q = qrcode(0, 'M')
  q.addData(text)
  q.make()
  const n = q.getModuleCount()
  const pad = 4
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + pad} ${r + pad}h1v1h-1z`
  const t = n + pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" shape-rendering="crispEdges"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#111"/></svg>`
}

const FONTS = [
  { family: 'Plus Jakarta Sans', url: jakarta400, weight: 400 },
  { family: 'Plus Jakarta Sans', url: jakarta700, weight: 700 },
  { family: 'Noto Sans Malayalam', url: mal400, weight: 400 },
  { family: 'Noto Sans Malayalam', url: mal700, weight: 700 },
  { family: 'Noto Sans Devanagari', url: dev400, weight: 400 },
  { family: 'Noto Sans Devanagari', url: dev700, weight: 700 },
  { family: 'Noto Sans Tamil', url: tam400, weight: 400 },
  { family: 'Noto Sans Tamil', url: tam700, weight: 700 },
  { family: 'Noto Sans Arabic', url: ara400, weight: 400 },
  { family: 'Noto Sans Arabic', url: ara700, weight: 700 }
]

/** Everything the report shows, for one lead. Excluded leads get no report. */
export function buildScanData(businessId: number, lang?: ScanLang): ScanData {
  if (isExcluded(businessId)) throw new Error('This lead is on your never-pitch list, so no scan report is made.')
  const db = getDb()
  const b = db.prepare('SELECT id, name, category, area, city FROM businesses WHERE id = ?').get(businessId) as
    | { id: number; name: string; category: string | null; area: string | null; city: string | null }
    | undefined
  if (!b) throw new Error('Lead not found')
  const s = getSettings()
  const a = s.agency
  const ins = getInsights(businessId)
  const staleDays = s.evidence?.staleDays ?? 30
  const fresh = (iso?: string) => !iso || Date.now() - new Date(iso).getTime() <= staleDays * 86400_000
  const problems = (ins?.problems ?? [])
    .filter((p) => p.confidence !== 'low' && fresh(p.checkedAt))
    .slice(0, 5)
    .map((p) => {
      const pic = p.evidence?.find((e) => e.file)
      const words = p.evidence?.find((e) => !e.file && (e.metric || e.text))
      return {
        text: p.text,
        confidence: (p.confidence === 'medium' ? 'medium' : 'high') as 'high' | 'medium',
        image: mediaDataUrl(pic?.file),
        proof: words ? (words.metric ? `${words.metric.name}: ${words.metric.value}` : words.text ?? null) : null
      }
    })
  const est = getEstimate(businessId)
  const comp = compareCompetitors(businessId)
  const competitors = comp
    ? [
        { name: b.name, rating: comp.lead.rating, reviews: comp.lead.reviewCount, website: comp.lead.hasWebsite, ads: adsYesNo(businessId), instagram: comp.lead.instagramActive, isLead: true },
        ...[comp.best, ...comp.others]
          .filter((x): x is NonNullable<typeof x> => !!x)
          .slice(0, 3)
          .map((c) => ({ name: c.name, rating: c.rating, reviews: c.reviewCount, website: c.hasWebsite, ads: adsYesNo(c.id), instagram: c.instagramActive }))
      ]
    : []
  const phoneDigits = a.phone.replace(/[^0-9]/g, '')
  const qrTarget = phoneDigits.length >= 8 ? `https://wa.me/${phoneDigits}` : a.website.trim() ? (a.website.startsWith('http') ? a.website : `https://${a.website}`) : null
  return {
    lang: lang ?? scanLangFrom(a.pitchLanguage),
    date: new Date().toISOString(),
    agency: { name: a.agencyName || 'Our agency', owner: a.ownerName, phone: a.phone, email: a.email, website: a.website, logo: logoPreview() },
    business: { name: b.name, category: b.category, area: b.area || b.city },
    score: ins?.score ?? 0,
    problems,
    estimate: est.comparison ? { comparison: est.comparison, atLeast: est.money ? est.lowText : null } : null,
    competitors: competitors.length > 1 ? competitors : [],
    fixFirst: (ins?.services ?? []).map((x) => FIX[x]).filter(Boolean),
    qrSvg: qrTarget ? qrSvg(qrTarget) : null,
    qrLabel: qrTarget?.startsWith('https://wa.me/') ? 'Scan to WhatsApp us' : qrTarget,
    fonts: FONTS
  }
}

/** The data that changes the report (not the date or fonts), for caching. */
function hashOf(d: ScanData): string {
  const { date: _d, fonts: _f, ...rest } = d
  return crypto.createHash('sha256').update(JSON.stringify(rest)).digest('hex').slice(0, 32)
}

export interface ScanReportRecord {
  id: number
  businessId: number
  pdfFile: string | null
  pngFile: string | null
  lang: string
  createdAt: string
  sentAt: string | null
  exists: boolean
}

function toRecord(r: any): ScanReportRecord {
  return {
    id: r.id,
    businessId: r.business_id,
    pdfFile: r.pdf_file,
    pngFile: r.png_file,
    lang: r.lang,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    exists: !!r.pdf_file && fs.existsSync(r.pdf_file) && !!r.png_file && fs.existsSync(r.png_file)
  }
}

export function latestScanReport(businessId: number): ScanReportRecord | null {
  const r = getDb().prepare('SELECT * FROM scan_reports WHERE business_id = ? ORDER BY id DESC LIMIT 1').get(businessId)
  return r ? toRecord(r) : null
}

async function render(html: string, pdfFile: string, pngFile: string): Promise<void> {
  const win = new BrowserWindow({
    show: false,
    width: 1080,
    height: 1400,
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false, partition: 'scan-report' }
  })
  try {
    // Nothing from the page may reach the network.
    win.webContents.session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_d, cb) => cb({ cancel: true }))
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    const pdf = await win.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } })
    fs.writeFileSync(pdfFile, pdf)
    // Phone image: laid out 540 px wide (readable on a phone without zooming), drawn at 2× = 1080 px.
    win.webContents.setZoomFactor(2)
    await new Promise((r) => setTimeout(r, 300))
    const dbg = win.webContents.debugger
    if (!dbg.isAttached()) dbg.attach('1.3')
    const m = (await dbg.sendCommand('Page.getLayoutMetrics')) as { cssContentSize?: { height: number }; contentSize?: { height: number } }
    const cssH = m.cssContentSize?.height ?? m.contentSize?.height ?? 1400
    const h = Math.min(8000, Math.ceil(cssH * 2))
    win.setContentSize(1080, h)
    await new Promise((r) => setTimeout(r, 300))
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1080, height: h })
    fs.writeFileSync(pngFile, img.toPNG())
  } finally {
    win.destroy()
  }
}

/** Make (or reuse, if nothing changed) the PDF and PNG for a lead. */
export async function makeScanReport(businessId: number, lang?: ScanLang): Promise<ScanReportRecord> {
  const data = buildScanData(businessId, lang)
  const hash = hashOf(data)
  const db = getDb()
  const same = db.prepare('SELECT * FROM scan_reports WHERE business_id = ? AND data_hash = ? AND lang = ? ORDER BY id DESC LIMIT 1').get(businessId, hash, data.lang)
  if (same && toRecord(same).exists) return toRecord(same)
  const dir = reportsDir()
  fs.mkdirSync(dir, { recursive: true })
  const stamp = new Date().toISOString().slice(0, 10)
  const base = path.join(dir, `Scan - ${safeName(data.business.name)} - ${stamp}${data.lang === 'en' ? '' : ` (${data.lang})`}`)
  const pdfFile = `${base}.pdf`
  const pngFile = `${base}.png`
  await render(renderScanHtml(data), pdfFile, pngFile)
  const id = db
    .prepare('INSERT INTO scan_reports (business_id, data_hash, pdf_file, png_file, lang) VALUES (?, ?, ?, ?, ?)')
    .run(businessId, hash, pdfFile, pngFile, data.lang).lastInsertRowid as number
  log.info(`Scan report made for business ${businessId} (${data.lang})`)
  return toRecord(db.prepare('SELECT * FROM scan_reports WHERE id = ?').get(id))
}

/** "Send scan report": open the chat with a message ready and show the file to attach. Never sends by itself. */
export async function sendScanReport(businessId: number, channel: 'whatsapp' | 'sms' | 'email'): Promise<ScanReportRecord> {
  const rec = latestScanReport(businessId) ?? (await makeScanReport(businessId))
  if (!rec.exists) throw new Error('The report file was moved or deleted. Make it again.')
  const db = getDb()
  const b = db.prepare('SELECT name FROM businesses WHERE id = ?').get(businessId) as { name: string }
  const phone = db.prepare('SELECT e164, type FROM phones WHERE business_id = ? AND e164 IS NOT NULL ORDER BY is_primary DESC, id LIMIT 1').get(businessId) as
    | { e164: string; type: string }
    | undefined
  const email = db.prepare('SELECT email FROM emails WHERE business_id = ? ORDER BY id LIMIT 1').pluck().get(businessId) as string | undefined
  const a = getSettings().agency
  const msg = `Hi! ${a.ownerName ? `This is ${a.ownerName}${a.agencyName ? ` from ${a.agencyName}` : ''}. ` : ''}I did a free online check for ${b.name} — a one-page summary of what's working and a few easy wins. Sharing it here. Happy to walk you through it!`
  let url: string | null = null
  if (channel === 'whatsapp' && phone) url = `https://wa.me/${phone.e164.replace(/^\+/, '')}?text=${encodeURIComponent(msg)}`
  if (channel === 'sms' && phone) url = `sms:${phone.e164}?body=${encodeURIComponent(msg)}`
  if (channel === 'email' && email) url = `mailto:${email}?subject=${encodeURIComponent(`Free online check for ${b.name}`)}&body=${encodeURIComponent(msg)}`
  if (!url) throw new Error(channel === 'email' ? 'No email address for this lead.' : 'No phone number for this lead.')
  shell.showItemInFolder(rec.pngFile ?? rec.pdfFile!)
  await shell.openExternal(url)
  db.prepare("UPDATE scan_reports SET sent_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(rec.id)
  db.prepare("INSERT INTO call_logs (business_id, at, outcome, note) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now'), 'Scan report sent', ?)").run(
    businessId,
    `Opened ${channel === 'whatsapp' ? 'WhatsApp' : channel === 'sms' ? 'SMS' : 'email'} with the scan report to attach`
  )
  return latestScanReport(businessId)!
}

export function openScanReport(id: number, which: 'pdf' | 'png'): Promise<string> {
  const r = getDb().prepare('SELECT pdf_file, png_file FROM scan_reports WHERE id = ?').get(id) as { pdf_file: string; png_file: string } | undefined
  const f = which === 'pdf' ? r?.pdf_file : r?.png_file
  if (!f || !fs.existsSync(f)) throw new Error('That report file was moved or deleted.')
  return shell.openPath(f)
}
