// Notes and to-dos (D3). Pages with blocks, to-dos with dates (shown on the Calendar and Today),
// lead links, full-text search (FTS5), autosave versions (last 20). All local.

import fs from 'node:fs'
import { getDb } from './db'
import { mediaPath } from './media'
import { followUpOptions } from './db/crm'
import { followUpFromNote } from '@shared/followup'
import { dueWords, LEAD_LINK, newBlockId, plainText, type Block, type Note, type NoteDoc, type NoteListItem } from '@shared/notes'

const MAX_VERSIONS = 20

function parseDoc(s: string | null | undefined): NoteDoc {
  try {
    const d = JSON.parse(s || '{}')
    return { blocks: Array.isArray(d.blocks) ? d.blocks : [] }
  } catch {
    return { blocks: [] }
  }
}

export function listNotes(): NoteListItem[] {
  return (
    getDb().prepare('SELECT id, parent_id AS parentId, title, pinned, updated_at AS updatedAt FROM notes ORDER BY pinned DESC, sort, updated_at DESC').all() as (Omit<NoteListItem, 'pinned'> & {
      pinned: number
    })[]
  ).map((n) => ({ ...n, pinned: !!n.pinned }))
}

export function getNote(id: number): Note | null {
  const db = getDb()
  const r = db.prepare('SELECT id, parent_id AS parentId, title, pinned, updated_at AS updatedAt, content_json FROM notes WHERE id = ?').get(id) as
    | (Omit<NoteListItem, 'pinned'> & { pinned: number; content_json: string })
    | undefined
  if (!r) return null
  const leads = db
    .prepare('SELECT b.id, b.name FROM note_links l JOIN businesses b ON b.id = l.business_id WHERE l.note_id = ? ORDER BY b.name')
    .all(id) as { id: number; name: string }[]
  const { content_json, ...rest } = r
  return { ...rest, pinned: !!r.pinned, doc: parseDoc(content_json), leads }
}

const TEMPLATES: Record<string, Block[]> = {
  'Daily plan': [
    { id: '', type: 'h2', text: 'Today' },
    { id: '', type: 'todo', text: 'Calls due today', checked: false },
    { id: '', type: 'todo', text: 'Follow up on proposals', checked: false },
    { id: '', type: 'h2', text: 'Notes' },
    { id: '', type: 'p', text: '' }
  ],
  'Meeting notes': [
    { id: '', type: 'h2', text: 'Who' },
    { id: '', type: 'p', text: '' },
    { id: '', type: 'h2', text: 'What they need' },
    { id: '', type: 'bullet', text: '' },
    { id: '', type: 'h2', text: 'Next steps' },
    { id: '', type: 'todo', text: 'Send proposal @tomorrow', checked: false }
  ],
  'Campaign plan': [
    { id: '', type: 'h2', text: 'Goal' },
    { id: '', type: 'p', text: '' },
    { id: '', type: 'h2', text: 'Who to call' },
    { id: '', type: 'bullet', text: '' },
    { id: '', type: 'h2', text: 'Tasks' },
    { id: '', type: 'todo', text: '', checked: false }
  ]
}

/** The editable "Templates" folder (made once with Daily plan, Meeting notes, Campaign plan). */
export function templatesFolder(): number {
  const db = getDb()
  const existing = db.prepare("SELECT id FROM notes WHERE parent_id IS NULL AND title = 'Templates' ORDER BY id LIMIT 1").pluck().get() as number | undefined
  if (existing) return existing
  const folder = db.prepare("INSERT INTO notes (title, content_json, sort) VALUES ('Templates', ?, 999)").run(JSON.stringify({ blocks: [{ id: newBlockId(), type: 'p', text: 'Pages here are templates: edit them, or add your own.' }] })).lastInsertRowid as number
  for (const [title, blocks] of Object.entries(TEMPLATES))
    db.prepare('INSERT INTO notes (parent_id, title, content_json) VALUES (?, ?, ?)').run(folder, title, JSON.stringify({ blocks: blocks.map((b) => ({ ...b, id: newBlockId() })) }))
  return folder
}

export function listTemplates(): { id: number; title: string }[] {
  return getDb().prepare('SELECT id, title FROM notes WHERE parent_id = ? ORDER BY title').all(templatesFolder()) as { id: number; title: string }[]
}

export function createNote(input: { parentId?: number | null; title?: string; templateId?: number | null } = {}): Note {
  const db = getDb()
  let doc: NoteDoc = { blocks: [{ id: newBlockId(), type: 'p', text: '' }] }
  let title = input.title?.trim() || 'Untitled'
  if (input.templateId) {
    const t = getNote(input.templateId)
    if (t) {
      doc = { blocks: t.doc.blocks.map((b) => ({ ...b, id: newBlockId(), checked: b.type === 'todo' ? false : b.checked })) }
      if (!input.title) title = t.title === 'Daily plan' ? `Plan ${new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}` : t.title
    }
  }
  const id = db.prepare('INSERT INTO notes (parent_id, title, content_json, plain_text) VALUES (?, ?, ?, ?)').run(input.parentId ?? null, title, JSON.stringify(doc), plainText(doc))
    .lastInsertRowid as number
  syncDerived(id, doc)
  return getNote(id)!
}

/** "Send price list @tomorrow 4pm" → "Send price list" (the date is shown separately). */
export function todoTitle(text: string): string {
  const t = text.replace(LEAD_LINK, '$1')
  const w = dueWords(text)
  return (w ? t.slice(0, t.lastIndexOf('@')) : t).trim()
}

/** To-dos and lead links from the blocks (kept in sync on every save). */
function syncDerived(noteId: number, doc: NoteDoc): void {
  const db = getDb()
  const linkIds = new Set<number>()
  const todos: { block: Block; due: string | null; lead: number | null }[] = []
  for (const b of doc.blocks) {
    const leads = [...b.text.matchAll(LEAD_LINK)].map((m) => Number(m[2]))
    leads.forEach((l) => linkIds.add(l))
    if (b.type !== 'todo') continue
    let due = b.due ?? null
    if (!due) {
      const w = dueWords(b.text)
      const f = w ? followUpFromNote(w.startsWith('after') || w.startsWith('next') ? w : `on ${w}`, new Date(), followUpOptions()) ?? followUpFromNote(w, new Date(), followUpOptions()) : null
      if (f) due = f.time ? `${f.date}T${f.time}` : f.date
    }
    todos.push({ block: b, due, lead: leads[0] ?? null })
  }
  const exists = db.prepare('SELECT id FROM businesses WHERE id = ?').pluck()
  db.transaction(() => {
    db.prepare('DELETE FROM note_links WHERE note_id = ?').run(noteId)
    for (const l of linkIds) if (exists.get(l)) db.prepare('INSERT OR IGNORE INTO note_links (note_id, business_id) VALUES (?, ?)').run(noteId, l)
    const keep = todos.map((t) => t.block.id)
    db.prepare(`DELETE FROM note_todos WHERE note_id = ? AND block_id NOT IN (${keep.map(() => '?').join(',') || "''"})`).run(noteId, ...keep)
    const up = db.prepare(
      `INSERT INTO note_todos (note_id, block_id, text, due_at, done, business_id) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(note_id, block_id) DO UPDATE SET text = excluded.text, due_at = excluded.due_at, done = excluded.done, business_id = excluded.business_id`
    )
    for (const t of todos)
      up.run(noteId, t.block.id, todoTitle(t.block.text) || '(to-do)', t.due, t.block.checked ? 1 : 0, t.lead && exists.get(t.lead) ? t.lead : null)
  })()
}

/** Autosave (every ~2 s from the editor). Keeps a version at most once a minute, the last 20. */
export function saveNote(id: number, title: string, doc: NoteDoc): Note {
  const db = getDb()
  const clean: NoteDoc = { blocks: (doc.blocks ?? []).slice(0, 2000).map((b) => ({ ...b, id: b.id || newBlockId(), text: String(b.text ?? '').slice(0, 10_000) })) }
  const prev = db.prepare('SELECT title, content_json FROM notes WHERE id = ?').get(id) as { title: string; content_json: string } | undefined
  if (!prev) throw new Error('This page was deleted.')
  const last = db.prepare("SELECT saved_at > datetime('now', '-60 seconds') FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT 1").pluck().get(id)
  if (!last && prev.content_json !== JSON.stringify(clean)) {
    db.prepare('INSERT INTO note_versions (note_id, title, content_json) VALUES (?, ?, ?)').run(id, prev.title, prev.content_json)
    db.prepare(`DELETE FROM note_versions WHERE note_id = ? AND id NOT IN (SELECT id FROM note_versions WHERE note_id = ? ORDER BY id DESC LIMIT ${MAX_VERSIONS})`).run(id, id)
  }
  db.prepare("UPDATE notes SET title = ?, content_json = ?, plain_text = ?, updated_at = datetime('now') WHERE id = ?").run(
    String(title || 'Untitled').slice(0, 200),
    JSON.stringify(clean),
    plainText(clean),
    id
  )
  syncDerived(id, clean)
  return getNote(id)!
}

export function deleteNote(id: number): void {
  getDb().prepare('DELETE FROM notes WHERE id = ?').run(id)
}
export function pinNote(id: number, pinned: boolean): void {
  getDb().prepare('UPDATE notes SET pinned = ? WHERE id = ?').run(pinned ? 1 : 0, id)
}
export function moveNote(id: number, parentId: number | null): void {
  if (parentId === id) return
  getDb().prepare('UPDATE notes SET parent_id = ? WHERE id = ?').run(parentId, id)
}

export function searchNotes(q: string): { id: number; title: string; snippet: string }[] {
  const terms = q
    .replace(/["*()^:]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((t) => `"${t}"*`)
    .join(' ')
  if (!terms) return []
  return getDb()
    .prepare(`SELECT n.id, n.title, snippet(notes_fts, 1, '«', '»', '…', 12) AS snippet FROM notes_fts JOIN notes n ON n.id = notes_fts.rowid WHERE notes_fts MATCH ? ORDER BY rank LIMIT 30`)
    .all(terms) as { id: number; title: string; snippet: string }[]
}

export function noteVersions(id: number): { id: number; title: string; savedAt: string }[] {
  return getDb().prepare('SELECT id, title, saved_at AS savedAt FROM note_versions WHERE note_id = ? ORDER BY id DESC').all(id) as { id: number; title: string; savedAt: string }[]
}
export function restoreVersion(versionId: number): Note {
  const v = getDb().prepare('SELECT note_id, title, content_json FROM note_versions WHERE id = ?').get(versionId) as { note_id: number; title: string; content_json: string } | undefined
  if (!v) throw new Error('That version is gone.')
  return saveNote(v.note_id, v.title, parseDoc(v.content_json))
}

/** A to-do added from the Calendar or the agent lands in the "To-dos" page. */
export function addTodo(text: string, due: string | null, businessId: number | null = null): number {
  const db = getDb()
  let id = db.prepare("SELECT id FROM notes WHERE parent_id IS NULL AND title = 'To-dos' ORDER BY id LIMIT 1").pluck().get() as number | undefined
  if (!id) id = createNote({ title: 'To-dos' }).id
  const n = getNote(id)!
  const name = businessId ? (db.prepare('SELECT name FROM businesses WHERE id = ?').pluck().get(businessId) as string | undefined) : undefined
  const block: Block = { id: newBlockId(), type: 'todo', text: name ? `${text} @[${name}](lead:${businessId})` : text, checked: false, due }
  saveNote(id, n.title, { blocks: [...n.doc.blocks.filter((b) => b.text || b.type !== 'p'), block] })
  return id
}

/** Lead page: "Mentioned in: Monday plan". */
export function notesMentioning(businessId: number): { id: number; title: string }[] {
  return getDb().prepare('SELECT n.id, n.title FROM note_links l JOIN notes n ON n.id = l.note_id WHERE l.business_id = ? ORDER BY n.updated_at DESC').all(businessId) as {
    id: number
    title: string
  }[]
}

/** Pasted image → saved in the media folder. */
export function saveNoteImage(dataUrl: string): string {
  const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
  if (!m) throw new Error('Only PNG, JPEG, WebP or GIF images.')
  const buf = Buffer.from(m[2], 'base64')
  if (buf.length > 8 * 1024 * 1024) throw new Error('That image is over 8 MB.')
  const rel = `notes/${Date.now()}-${newBlockId()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`
  fs.writeFileSync(mediaPath(rel), buf)
  return rel
}

/** To-dos due today or earlier, not done (Today list). */
export function todosDue(): { id: number; noteId: number; text: string; due: string }[] {
  const t = new Date()
  const today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
  return getDb()
    .prepare('SELECT id, note_id AS noteId, text, due_at AS due FROM note_todos WHERE done = 0 AND due_at IS NOT NULL AND substr(due_at, 1, 10) <= ? ORDER BY due_at')
    .all(today) as { id: number; noteId: number; text: string; due: string }[]
}
