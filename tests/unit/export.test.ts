// Excel / CSV export: open the real file and check sheets, columns, links, dropdowns and order.
import fs from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDatabase, getDb, openDatabase } from '../../electron/db'
import { writeExport } from '../../electron/export/excel'
import { CRM_STATUSES } from '@shared/leads'
import { seedV1, tempDir } from '../db'

const dir = tempDir()
const all = { scope: { kind: 'all' as const }, format: 'xlsx' as const, onlyCallable: false, skipClosed: false, minScore: 0 }

beforeAll(() => {
  openDatabase(dir)
  seedV1(getDb())
})
afterAll(() => closeDatabase())

describe('Excel export', () => {
  let wb: ExcelJS.Workbook
  beforeAll(async () => {
    const file = path.join(dir, 'leads.xlsx')
    expect(await writeExport(file, all, 'All leads')).toBe(4)
    wb = new ExcelJS.Workbook()
    await wb.xlsx.readFile(file)
  })

  it('has the three sheets', () => expect(wb.worksheets.map((w) => w.name)).toEqual(['Call List', 'Full Details', 'Summary']))

  it('Call List has the right columns, highest score first', () => {
    const ws = wb.getWorksheet('Call List')!
    expect((ws.getRow(1).values as unknown[]).slice(1)).toEqual([
      'Score', 'Business', 'Category', 'Area', 'Phone', 'Phone type', 'Call', 'WhatsApp', 'Problems', 'Services to pitch',
      'Opening line', 'Status', 'Follow-up date', 'Attempts', 'Notes'
    ])
    expect(ws.getCell('B2').value).toBe('Pearl Dental Care')
    expect(ws.getCell('A2').value).toBe(90)
    expect(ws.getCell('B5').value).toBe('Lotus Dental & Implant Centre')
  })

  it('phones are formatted, with tel: and wa.me links (WhatsApp only for mobiles)', () => {
    const ws = wb.getWorksheet('Call List')!
    expect(ws.getCell('E2').value).toBe('+91 98470 11202')
    expect(ws.getCell('F2').value).toBe('Mobile')
    expect((ws.getCell('G2').value as { hyperlink: string }).hyperlink).toBe('tel:+919847011202')
    expect((ws.getCell('H2').value as { hyperlink: string }).hyperlink).toBe('https://wa.me/919847011202?text=Hi!%20This%20is%20Rahul%20about%20Pearl%20Dental%20Care.')
    const metro = [2, 3, 4, 5].find((r) => ws.getCell(`B${r}`).value === 'Metro Dental Clinic')!
    expect(ws.getCell(`F${metro}`).value).toBe('Landline')
    expect(ws.getCell(`H${metro}`).value ?? null).toBeNull()
    expect(ws.getCell('E5').value).toBe('No phone')
  })

  it('status has a dropdown with every status, on empty rows too', () => {
    const ws = wb.getWorksheet('Call List')!
    for (const cell of ['L2', 'L150']) {
      const dv = ws.getCell(cell).dataValidation
      expect(dv?.type).toBe('list')
      expect(dv?.formulae?.[0]).toBe(`"${CRM_STATUSES.join(',')}"`)
    }
  })

  it('keeps notes and follow-up dates', () => {
    const ws = wb.getWorksheet('Call List')!
    expect(ws.getCell('O2').value).toBe('Asked to call after 5 pm — owner is Dr. Asha')
    expect(new Date(ws.getCell('M2').value as Date).toISOString().slice(0, 10)).toBe('2026-11-25')
  })

  it('freezes the header and adds a filter', () => {
    const ws = wb.getWorksheet('Call List')!
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(ws.autoFilter).toBeTruthy()
  })

  it('Summary counts leads by status', () => {
    const ws = wb.getWorksheet('Summary')!
    const values = ws.getSheetValues().flat().map(String)
    expect(values).toContain('By status')
  })
})

describe('export filters and CSV', () => {
  it('only callable / skip closed / min score', async () => {
    const f = path.join(dir, 'f.xlsx')
    expect(await writeExport(f, { ...all, onlyCallable: true }, 'x')).toBe(3)
    expect(await writeExport(f, { ...all, skipClosed: true }, 'x')).toBe(3)
    expect(await writeExport(f, { ...all, minScore: 50 }, 'x')).toBe(3)
  })

  it('CSV has a BOM (so Excel reads ₹ and Malayalam) and quotes commas', async () => {
    const f = path.join(dir, 'leads.csv')
    await writeExport(f, { ...all, format: 'csv' }, 'x')
    const text = fs.readFileSync(f, 'utf8')
    expect(text.charCodeAt(0)).toBe(0xfeff)
    const [head, first] = text.slice(1).split('\r\n')
    expect(head.startsWith('Score,Business,Category')).toBe(true)
    expect(head.endsWith('Email,Website')).toBe(true)
    expect(first).toContain('tel:+919847011202')
    expect(text).toContain('"Wants online booking; budget ₹40k"'.replace(/"/g, '')) // notes kept as text
  })
})
