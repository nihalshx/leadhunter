// Company size end to end: website audit hints → scoring → lead list, lead page, search, Excel export.
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDatabase, getDb, openDatabase } from '../../electron/db'
import { rescoreAll, scoreBusiness } from '../../electron/db/crm'
import { listLeads } from '../../electron/db/leads'
import { getLeadDetail } from '../../electron/db/audits'
import { findLeads } from '../../electron/leadQuery'
import { writeExport } from '../../electron/export/excel'
import { readPage } from '../../electron/scrapers/website'
import { seedV1, tempDir } from '../db'

const dir = tempDir()
let hospitalId = 0

beforeAll(() => {
  openDatabase(dir)
  const db = getDb()
  seedV1(db)
  // A made-up big hospital with a website that has careers and branches pages.
  const html = `<html><body><nav>
    <a href="/about">About us</a><a href="/careers">Careers</a><a href="/our-hospitals">Our hospitals</a>
    ${Array.from({ length: 45 }, (_, i) => `<a href="/departments/d${i}">Department ${i}</a>`).join('')}
  </nav><p>${'Care '.repeat(200)}</p></body></html>`
  const facts = readPage(html, 'https://lakeshore.example/')
  const audit = {
    hasWebsite: true, inputUrl: 'https://lakeshore.example', finalUrl: 'https://lakeshore.example/', reachable: true, statusCode: 200,
    redirected: false, https: true, httpsValid: true, responseMs: 800, error: null, blocked: false, viewport: true, title: 'Lakeshore',
    metaDescription: 'Hospital', h1: 'Lakeshore', tracking: facts.tracking, runningAds: false, cms: facts.cms, contactForm: true,
    whatsappButton: false, clickToCall: true, copyrightYear: 2024, emails: [], socials: [], phonesFound: [], linksChecked: 0, brokenLinks: [],
    pagesFetched: [], renderUsed: false, pageSpeedScore: null, desktopShot: null, mobileShot: null,
    size: { internalPages: facts.internalLinks.length, careersPage: facts.careersLink, branchesPage: facts.branchesLink },
    auditedAt: new Date().toISOString()
  }
  hospitalId = Number(
    db
      .prepare("INSERT INTO businesses (place_id, name, category, area, city, rating, review_count, website_url) VALUES ('big1', 'Lakeshore Hospitals Pvt Ltd', 'Hospital', 'Maradu', 'Kochi', 4.3, 2400, 'https://lakeshore.example')")
      .run().lastInsertRowid
  )
  db.prepare("INSERT INTO phones (business_id, raw, e164, type, is_primary) VALUES (?, '+914842701100', '+914842701100', 'landline', 1)").run(hospitalId)
  db.prepare("INSERT INTO crm (business_id, status) VALUES (?, 'New')").run(hospitalId)
  db.prepare('INSERT INTO website_audits (business_id, data_json) VALUES (?, ?)').run(hospitalId, JSON.stringify(audit))
  db.prepare("INSERT INTO socials (business_id, platform, url) VALUES (?, 'linkedin', 'https://www.linkedin.com/company/lakeshore')").run(hospitalId)
  rescoreAll()
})
afterAll(() => closeDatabase())

describe('company size in the database', () => {
  it('the website hints are read from the page links', () => {
    const row = getDb().prepare('SELECT data_json FROM website_audits WHERE business_id = ?').pluck().get(hospitalId) as string
    expect(JSON.parse(row).size).toMatchObject({ careersPage: true, branchesPage: true })
    expect(JSON.parse(row).size.internalPages).toBeGreaterThanOrEqual(40)
  })

  it('scoring saves the size and reasons', () => {
    const r = getDb().prepare('SELECT company_size, size_points, size_reasons_json FROM lead_insights WHERE business_id = ?').get(hospitalId) as any
    expect(r.company_size).toBe('large')
    expect(r.size_points).toBeGreaterThanOrEqual(6)
    const reasons = JSON.parse(r.size_reasons_json).join(' ')
    expect(reasons).toMatch(/careers page/)
    expect(reasons).toMatch(/branches/)
    expect(reasons).toMatch(/LinkedIn/)
  })

  it('small dental clinics stay Small', () => {
    const sizes = listLeads().filter((l) => l.id !== hospitalId).map((l) => l.size)
    expect(sizes.every((s) => s === 'small')).toBe(true)
  })

  it('the lead list and lead page carry the size, and the big company is High quality', () => {
    const lead = listLeads().find((l) => l.id === hospitalId)!
    expect(lead.size).toBe('large')
    expect(lead.sizeReasons.length).toBeGreaterThan(3)
    expect(lead.quality).toBe('high')
    const detail = getLeadDetail(hospitalId)!
    expect(detail.size).toBe('large')
    expect(detail.qualityReasons[0]).toMatch(/Big company/)
  })

  it('scoring again keeps the size (and works without a website audit)', () => {
    getDb().prepare('DELETE FROM website_audits WHERE business_id = ?').run(hospitalId)
    scoreBusiness(hospitalId)
    const r = getDb().prepare('SELECT company_size FROM lead_insights WHERE business_id = ?').pluck().get(hospitalId)
    expect(r).toBe('large') // reviews, type, Pvt Ltd and LinkedIn are still enough
  })

  it('the Agent search can filter and sort by size', () => {
    const res = findLeads({ bigCompaniesOnly: true, sort: 'size' })
    expect(res.total).toBe(1)
    expect(res.leads[0].companySize).toBe('Big company')
  })

  it('Excel export: size columns, and "big companies only" keeps just the big one', async () => {
    const file = path.join(dir, 'big.xlsx')
    const n = await writeExport(file, { scope: { kind: 'all' }, format: 'xlsx', onlyCallable: false, skipClosed: false, minScore: 0, bigCompaniesOnly: true }, 'Big')
    expect(n).toBe(1)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.readFile(file)
    const full = wb.getWorksheet('Full Details')!
    const headers = (full.getRow(1).values as string[]).filter(Boolean)
    const col = headers.indexOf('Company size') + 1
    expect(col).toBeGreaterThan(0)
    expect(full.getRow(2).getCell(col).value).toBe('Big company')
    expect(String(full.getRow(2).getCell(col + 1).value)).toMatch(/Google reviews/)
    const summary = wb.getWorksheet('Summary')!
    const text = summary.getSheetValues().flat().map(String).join(' ')
    expect(text).toMatch(/Big companies/)
    expect(fs.existsSync(file)).toBe(true)
  })
})
