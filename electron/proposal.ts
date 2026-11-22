// Proposal PDF: a branded one- or two-page A4 proposal for a lead — what we found, what we
// suggest, prices — made from your agency profile. Drawn as HTML in a hidden window and printed
// to PDF by Electron itself, so nothing extra is installed and nothing leaves the laptop.

import { todayLocal, updateCrm } from './db/crm'
import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, shell } from 'electron'
import font400 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-400-normal.woff2?inline'
import font600 from '@fontsource/plus-jakarta-sans/files/plus-jakarta-sans-latin-600-normal.woff2?inline'
import { getDb } from './db'
import { getInsights } from './db/crm'
import { getSettings } from './settings'
import { compareCompetitors } from './competitors'
import { log } from './logger'
import { formatMoney, parsePrice } from '@shared/money'
import { type ProposalDraft, type ProposalInput, type ProposalItem, type ProposalRecord } from '@shared/deals'

const money = (n: number) => formatMoney(n, getSettings().agency.currency)

/** One-line descriptions for the usual services (matched loosely by name). */
const DESCRIPTIONS: [RegExp, string][] = [
  [/web|site|landing/i, 'A fast, mobile-friendly website with clear calls to action, WhatsApp and call buttons, and a booking or enquiry form.'],
  [/seo|google business|search/i, 'Get found on Google: Google Business Profile, page titles and descriptions, local keywords and reviews.'],
  [/social|poster|instagram|content/i, 'Regular, on-brand posts and reels for Instagram and Facebook, designed and scheduled for you.'],
  [/ads|meta|google ads|ppc|marketing/i, 'Targeted Meta and Google ads that bring enquiries from people nearby, with monthly reporting.'],
  [/whatsapp|automation|chat|crm/i, 'WhatsApp auto-replies, appointment reminders and follow-ups, so no enquiry is missed.']
]
const describe = (name: string) => DESCRIPTIONS.find(([re]) => re.test(name))?.[1] ?? ''

/** Which of your services matches one of NextLead's service groups. */
function matches(agencyService: string, group: string): boolean {
  const a = agencyService.toLowerCase()
  const g = group.toLowerCase()
  if (a === g) return true
  const key = DESCRIPTIONS.findIndex(([re]) => re.test(a))
  return key >= 0 && key === DESCRIPTIONS.findIndex(([re]) => re.test(g))
}

interface Biz {
  id: number
  name: string
  category: string | null
  area: string | null
  city: string | null
}
function business(id: number): Biz {
  const b = getDb().prepare('SELECT id, name, category, area, city FROM businesses WHERE id = ?').get(id) as Biz | undefined
  if (!b) throw new Error('This lead no longer exists.')
  return b
}

const HEALTH = /dent|clinic|hospital|doctor|physio|skin|derma|ayur|homeo|eye|ent|ortho|pediatric|medical|health|diagnos|lab/i

export function proposalDraft(businessId: number): ProposalDraft {
  const b = business(businessId)
  const s = getSettings()
  const insights = getInsights(businessId)
  const suggested = insights?.services ?? []
  const items = s.agency.services
    .filter((x) => x.name.trim())
    .map((x) => {
      const { price, monthly } = parsePrice(x.startingPrice)
      return {
        name: x.name.trim(),
        description: describe(x.name),
        price,
        monthly,
        selected: suggested.some((g) => matches(x.name, g))
      }
    })
  if (!items.some((i) => i.selected) && items.length) items[0].selected = true
  const who = HEALTH.test(`${b.category ?? ''} ${b.name}`) ? 'patients' : 'customers'
  const place = b.area || b.city
  // Client-facing: drop our internal scores ("(AI score 3/10)").
  const findings = (insights?.problems ?? [])
    .map((p) => p.text.replace(/\s*\((AI )?score[^)]*\)/i, '').trim())
    .filter(Boolean)
    .slice(0, 8)
  const intro =
    `Thank you for your time. We looked at how ${b.name} shows up online today` +
    `${place ? ` for people in ${place}` : ''}. Below is what we found and a simple plan to help more ${who} find you, trust you and contact you.`
  return {
    businessId,
    businessName: b.name,
    intro,
    findings,
    items,
    validDays: 15,
    canCompare: !!compareCompetitors(businessId)?.best
  }
}

const esc = (t: string) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function logoDataUrl(): string | null {
  const f = getSettings().agency.logoFile
  if (!/^agency-logo\.(png|jpe?g|svg|webp)$/.test(f)) return null
  const file = path.join(app.getPath('userData'), f)
  try {
    const ext = path.extname(file).slice(1).toLowerCase()
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png'
    return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`
  } catch {
    return null
  }
}

function proposalHtml(b: Biz, input: ProposalInput, items: ProposalItem[], date: Date): string {
  const a = getSettings().agency
  const logo = logoDataUrl()
  const agency = a.agencyName.trim() || 'Our agency'
  const oneTime = items.filter((i) => !i.monthly).reduce((s, i) => s + i.price, 0)
  const monthly = items.filter((i) => i.monthly).reduce((s, i) => s + i.price, 0)
  const fmtDate = (d: Date) =>
    d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    })
  const valid = new Date(date.getTime() + input.validDays * 86400000)
  const contact = [a.phone, a.email, a.website].map((x) => x.trim()).filter(Boolean)
  const price = (i: ProposalItem) => (i.price ? `${money(i.price)}${i.monthly ? '<span>/month</span>' : ''}` : '<span>On request</span>')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: 'PJS'; src: url(${font400}) format('woff2'); font-weight: 400; }
  @font-face { font-family: 'PJS'; src: url(${font600}) format('woff2'); font-weight: 600 800; }
  @page { size: A4; margin: 13mm 16mm 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'PJS', 'Segoe UI', system-ui, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.5; -webkit-print-color-adjust: exact; }
  .page { padding: 0; }
  header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 5mm; border-bottom: 1.5px solid #111; }
  header img { display: block; height: 12mm; width: auto; max-width: 60mm; object-fit: contain; object-position: left center; }
  .agency { font-size: 15pt; font-weight: 800; letter-spacing: -0.01em; }
  .contact { text-align: right; font-size: 8.5pt; color: #555; line-height: 1.6; }
  .eyebrow { margin-top: 8mm; font-size: 8pt; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #777; }
  h1 { font-size: 22pt; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; margin-top: 2mm; }
  .meta { margin-top: 3mm; color: #555; font-size: 9pt; }
  .intro { margin-top: 5mm; font-size: 11pt; color: #222; }
  h2 { margin-top: 7mm; margin-bottom: 2.5mm; font-size: 8.5pt; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; color: #777; }
  ul.find { list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 1.5mm 6mm; }
  ul.find li { padding-left: 5mm; position: relative; }
  ul.find li::before { content: ''; position: absolute; left: 0; top: 2.2mm; width: 2mm; height: 2mm; border-radius: 50%; background: #111; }
  table { width: 100%; border-collapse: collapse; }
  table.cmp td, table.cmp th { padding: 1.6mm 2mm 1.6mm 0; font-size: 9.5pt; text-align: left; }
  table.cmp th { font-size: 8pt; color: #777; font-weight: 600; border-bottom: 1px solid #ddd; }
  td { padding: 2.6mm 0; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
  td.name { font-weight: 600; font-size: 11pt; }
  td.name p { font-weight: 400; font-size: 8.5pt; color: #555; margin-top: .6mm; max-width: 125mm; line-height: 1.4; }
  td.price { text-align: right; font-weight: 600; white-space: nowrap; font-size: 11pt; }
  td.price span { font-weight: 400; color: #666; font-size: 9pt; }
  .totals { margin-top: 4mm; display: flex; justify-content: flex-end; gap: 5mm; break-inside: avoid; }
  .box { border: 1px solid #e0e0e0; border-radius: 3mm; padding: 3mm 5mm; min-width: 48mm; }
  .box.dark { background: #111; color: #fff; border-color: #111; }
  .box small { display: block; font-size: 8pt; letter-spacing: .1em; text-transform: uppercase; opacity: .7; }
  .box b { font-size: 16pt; font-weight: 800; }
  .next { margin-top: 2mm; break-inside: avoid; }
  .next ol { padding-left: 5mm; }
  .next li { margin: 1mm 0; }
  footer { margin-top: 7mm; padding-top: 4mm; border-top: 1px solid #e5e5e5; font-size: 8.5pt; color: #666; display: flex; justify-content: space-between; break-inside: avoid; }
  </style></head><body><div class="page">
  <header>
    <div>${logo ? `<img src="${logo}" alt="">` : `<div class="agency">${esc(agency)}</div>`}</div>
    <div class="contact">${logo ? `<b style="color:#111">${esc(agency)}</b><br>` : ''}${contact.map(esc).join('<br>')}</div>
  </header>
  <div class="eyebrow">Proposal</div>
  <h1>Growing ${esc(b.name)} online</h1>
  <div class="meta">Prepared ${fmtDate(date)}${a.ownerName.trim() ? ` by ${esc(a.ownerName.trim())}` : ''} · Valid until ${fmtDate(valid)}</div>
  <p class="intro">${esc(input.intro)}</p>
  ${input.findings.length ? `<h2>What we found</h2><ul class="find">${input.findings.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : ''}
  ${compareHtml(b.id, input.compare)}
  <h2>What we suggest</h2>
  <table>${items.map((i) => `<tr><td class="name">${esc(i.name)}${i.description ? `<p>${esc(i.description)}</p>` : ''}</td><td class="price">${price(i)}</td></tr>`).join('')}</table>
  <div class="totals">
    ${oneTime ? `<div class="box"><small>One-time</small><b>${money(oneTime)}</b></div>` : ''}
    ${monthly ? `<div class="box ${oneTime ? '' : 'dark'}"><small>Monthly</small><b>${money(monthly)}</b></div>` : ''}
    ${oneTime && monthly ? `<div class="box dark"><small>First month</small><b>${money(oneTime + monthly)}</b></div>` : ''}
  </div>
  <div class="next"><h2>Next steps</h2><ol>
    <li>Reply to this proposal or call us to confirm the services you want.</li>
    <li>We share a short plan and timeline, and start work after the first payment.</li>
    <li>You get a simple update from us every month.</li>
  </ol></div>
  <footer><span>${esc(agency)}${contact.length ? ' · ' + contact.map(esc).join(' · ') : ''}</span><span>Prices exclude GST unless stated.</span></footer>
  </div></body></html>`
}

/** "How you compare": the lead vs the strongest similar business nearby (not named) vs the area average. */
function compareHtml(businessId: number, wanted?: boolean): string {
  if (!wanted) return ''
  const c = compareCompetitors(businessId)
  if (!c?.best) return ''
  const yes = (v: boolean | null) => (v == null ? '—' : v ? 'Yes' : 'No')
  const pct = (n: number) => `${n}%`
  const rows: [string, string, string, string][] = [
    ['Google rating', c.lead.rating?.toFixed(1) ?? '—', c.best.rating?.toFixed(1) ?? '—', c.area.avgRating?.toFixed(1) ?? '—'],
    ['Google reviews', c.lead.reviewCount?.toString() ?? '—', c.best.reviewCount?.toString() ?? '—', c.area.avgReviews?.toString() ?? '—'],
    ['Website', yes(c.lead.hasWebsite), yes(c.best.hasWebsite), pct(c.area.withWebsite)],
    ['Running online ads', yes(c.lead.runningAds), yes(c.best.runningAds), pct(c.area.runningAds)],
    ['Active on Instagram', yes(c.lead.instagramActive), yes(c.best.instagramActive), pct(c.area.instagramActive)]
  ]
  return `<h2>How you compare</h2>
  <table class="cmp"><tr><th></th><th>You</th><th>Strongest nearby</th><th>Average (${c.area.count} ${esc(c.area.label)})</th></tr>
  ${rows.map((r) => `<tr><td>${r[0]}</td><td><b>${esc(r[1])}</b></td><td>${esc(r[2])}</td><td>${esc(r[3])}</td></tr>`).join('')}</table>`
}

const proposalsDir = () => path.join(app.getPath('documents'), 'NextLead proposals')
const safeName = (t: string) =>
  t
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'Lead'

export async function createProposal(input: ProposalInput): Promise<ProposalRecord> {
  const b = business(input.businessId)
  const items = (input.items ?? [])
    .map((i) => ({
      name: String(i.name ?? '')
        .trim()
        .slice(0, 80),
      description: String(i.description ?? '').slice(0, 300),
      price: Math.max(0, Math.round(Number(i.price) || 0)),
      monthly: !!i.monthly
    }))
    .filter((i) => i.name)
    .slice(0, 12)
  if (!items.length) throw new Error('Pick at least one service for the proposal.')
  const clean: ProposalInput = {
    businessId: b.id,
    intro: String(input.intro ?? '').slice(0, 1500),
    findings: (input.findings ?? [])
      .map((f) => String(f).slice(0, 160))
      .filter(Boolean)
      .slice(0, 10),
    items,
    validDays: Math.max(1, Math.min(90, Math.round(Number(input.validDays) || 15))),
    compare: !!input.compare
  }
  const now = new Date()
  const html = proposalHtml(b, clean, items, now)
  const win = new BrowserWindow({
    show: false,
    width: 794,
    height: 1123,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      javascript: false
    }
  })
  let pdf: Buffer
  try {
    await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)').catch(() => true)
    pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      margins: { top: 0, bottom: 0, left: 0, right: 0 }
    })
  } finally {
    win.destroy()
  }
  const dir = proposalsDir()
  fs.mkdirSync(dir, { recursive: true })
  const stamp = now.toISOString().slice(0, 10)
  let file = path.join(dir, `Proposal - ${safeName(b.name)} - ${stamp}.pdf`)
  for (let n = 2; fs.existsSync(file); n++) file = path.join(dir, `Proposal - ${safeName(b.name)} - ${stamp} (${n}).pdf`)
  fs.writeFileSync(file, pdf)
  const oneTime = items.filter((i) => !i.monthly).reduce((s, i) => s + i.price, 0)
  const monthly = items.filter((i) => i.monthly).reduce((s, i) => s + i.price, 0)
  const id = getDb()
    .prepare('INSERT INTO proposals (business_id, file_path, items_json, one_time, monthly) VALUES (?, ?, ?, ?, ?)')
    .run(b.id, file, JSON.stringify(items), oneTime, monthly).lastInsertRowid as number
  log.info(`Proposal saved for business ${b.id}: ${file}`)
  // Part C: making the proposal moves the lead to "Proposal sent" (unless already decided).
  const st = (getDb().prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(b.id) as string | undefined) ?? 'New'
  if (!['Proposal sent', 'Won', 'Lost'].includes(st)) updateCrm(b.id, { status: 'Proposal sent', followUpDate: todayLocal(getSettings().crm.proposalStaleDays) })
  return listProposals(b.id).find((p) => p.id === id)!
}

interface PRow {
  id: number
  business_id: number
  file_path: string
  one_time: number
  monthly: number
  created_at: string
}
export function listProposals(businessId: number): ProposalRecord[] {
  return (getDb().prepare('SELECT * FROM proposals WHERE business_id = ? ORDER BY id DESC').all(businessId) as PRow[]).map((r) => ({
    id: r.id,
    businessId: r.business_id,
    filePath: r.file_path,
    fileName: path.basename(r.file_path),
    oneTime: r.one_time,
    monthly: r.monthly,
    createdAt: r.created_at,
    exists: fs.existsSync(r.file_path)
  }))
}

function recordedPath(id: number): string {
  const p = getDb().prepare('SELECT file_path FROM proposals WHERE id = ?').pluck().get(id) as string | undefined
  if (!p || !fs.existsSync(p)) throw new Error('That proposal file was moved or deleted.')
  return p
}
export async function openProposal(id: number): Promise<void> {
  const err = await shell.openPath(recordedPath(id))
  if (err) throw new Error(err)
}
export function showProposal(id: number): void {
  shell.showItemInFolder(recordedPath(id))
}
export function deleteProposal(id: number): void {
  getDb().prepare('DELETE FROM proposals WHERE id = ?').run(id)
}

/** Copy a chosen logo into the app's data folder; returns the stored name. */
export function importLogo(src: string): string {
  const ext = path.extname(src).toLowerCase()
  if (!['.png', '.jpg', '.jpeg', '.svg', '.webp'].includes(ext)) throw new Error('Pick a PNG, JPG, SVG or WebP image.')
  if (fs.statSync(src).size > 3 * 1024 * 1024) throw new Error('That image is over 3 MB. Pick a smaller logo.')
  const name = `agency-logo${ext}`
  for (const old of fs.readdirSync(app.getPath('userData')).filter((f) => f.startsWith('agency-logo.')))
    fs.rmSync(path.join(app.getPath('userData'), old), { force: true })
  fs.copyFileSync(src, path.join(app.getPath('userData'), name))
  return name
}
export function logoPreview(): string | null {
  return logoDataUrl()
}
