import { beforeEach, describe, expect, it } from 'vitest'
import { getDb, openDatabase } from '../../electron/db'
import { seedV1, tempDir } from '../db'
import { addTodo, createNote, getNote, listTemplates, noteVersions, notesMentioning, saveNote, searchNotes, todosDue } from '../../electron/notes'
import { calendarItems, moveCalendarItem, setTodoDone } from '../../electron/agenda'
import { updateCrm } from '../../electron/db/crm'
import { newBlockId } from '../../shared/notes'

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const plus = (n: number) => ymd(new Date(Date.now() + n * 86400_000))
let pearl = 0
beforeEach(() => {
  openDatabase(tempDir())
  seedV1(getDb())
  pearl = getDb().prepare("SELECT id FROM businesses WHERE name = 'Pearl Dental Care'").pluck().get() as number
})

describe('Notes and to-dos (D3) on the Calendar (D2)', () => {
  it('"This week" with 3 to-dos, two dated: both show on the Calendar; ticking on the Calendar ticks the note', async () => {
    const n = createNote({ title: 'This week' })
    saveNote(n.id, 'This week', {
      blocks: [
        { id: 'a', type: 'todo', text: 'Send price list @tomorrow 4pm', checked: false },
        { id: 'b', type: 'todo', text: `Visit @[Pearl Dental Care](lead:${pearl}) @${plus(3)}`, checked: false },
        { id: 'c', type: 'todo', text: 'Buy SIM card', checked: false }
      ]
    })
    const items = (await calendarItems(plus(0), plus(7))).filter((i) => i.kind === 'todo')
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({ date: plus(1), time: '16:00' })
    setTodoDone(items[0].todoId!, true)
    expect(getNote(n.id)!.doc.blocks.find((b) => b.id === 'a')!.checked).toBe(true)
    expect(notesMentioning(pearl)).toEqual([{ id: n.id, title: 'This week' }])
  })
  it('dragging a to-do moves it in the note too; dragging a callback changes the lead, and undo restores it', async () => {
    const id = addTodo('Call the printer', plus(1))
    const t = (await calendarItems(plus(0), plus(2))).find((i) => i.kind === 'todo')!
    moveCalendarItem(t.id, plus(2), '11:00')
    expect(getNote(id)!.doc.blocks.at(-1)!.due).toBe(`${plus(2)}T11:00`)
    updateCrm(pearl, { followUpDate: plus(1), followUpTime: '10:00' })
    const r = moveCalendarItem(`lead:${pearl}`, plus(4), '15:00')
    expect(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(pearl)).toBe(`${plus(4)}T15:00`)
    moveCalendarItem(r.undo.id, r.undo.date, r.undo.time)
    expect(getDb().prepare('SELECT follow_up_at FROM crm WHERE business_id = ?').pluck().get(pearl)).toBe(`${plus(1)}T10:00`)
  })
  it('search, versions, templates, today list', () => {
    const n = createNote({ title: 'Diwali campaign ideas' })
    saveNote(n.id, n.title, { blocks: [{ id: newBlockId(), type: 'p', text: 'Offer free whitening posters for dentists' }] })
    expect(searchNotes('whiten').map((h) => h.id)).toContain(n.id)
    getDb().prepare("UPDATE note_versions SET saved_at = datetime('now', '-2 minutes')").run()
    saveNote(n.id, n.title, { blocks: [{ id: 'x', type: 'p', text: 'changed' }] })
    expect(noteVersions(n.id).length).toBeGreaterThanOrEqual(1)
    expect(listTemplates().map((t) => t.title).sort()).toEqual(['Campaign plan', 'Daily plan', 'Meeting notes'])
    addTodo('Pay rent', plus(0))
    expect(todosDue().map((t) => t.text)).toContain('Pay rent')
  })
})

describe('to-do titles', () => {
  it('leave out the date words (the date is shown separately)', async () => {
    const { todoTitle } = await import('../../electron/notes')
    expect(todoTitle('Send price list @tomorrow 4pm')).toBe('Send price list')
    expect(todoTitle('Visit @[Orchid Dental](lead:3) @friday')).toBe('Visit Orchid Dental')
    expect(todoTitle('Call @[Orchid Dental](lead:3)')).toBe('Call Orchid Dental')
  })
})
