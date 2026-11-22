// Notes and to-dos (D3): a simple Notion-style block document, stored as JSON.

export type BlockType = 'p' | 'h1' | 'h2' | 'h3' | 'bullet' | 'number' | 'todo' | 'quote' | 'divider' | 'image'

export interface Block {
  id: string
  type: BlockType
  text: string
  /** To-dos. */
  checked?: boolean
  /** To-dos: 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM' (from "@tomorrow", "@15 Jan 4pm", or the Calendar). */
  due?: string | null
  /** Images: path inside the media folder. */
  file?: string
}

export interface NoteDoc {
  blocks: Block[]
}

export interface NoteListItem {
  id: number
  parentId: number | null
  title: string
  pinned: boolean
  updatedAt: string
}

export interface Note extends NoteListItem {
  doc: NoteDoc
  /** Leads mentioned in this page. */
  leads: { id: number; name: string }[]
}

export const BLOCK_LABELS: Record<BlockType, string> = {
  p: 'Text',
  h1: 'Heading 1',
  h2: 'Heading 2',
  h3: 'Heading 3',
  bullet: 'Bulleted list',
  number: 'Numbered list',
  todo: 'To-do',
  quote: 'Quote',
  divider: 'Divider',
  image: 'Image'
}

/** "@[Pearl Dental](lead:12)" → lead links in a block's text. */
export const LEAD_LINK = /@\[([^\]]{1,120})\]\(lead:(\d+)\)/g

export function newBlockId(): string {
  return Math.random().toString(36).slice(2, 10)
}

export function plainText(doc: NoteDoc): string {
  return doc.blocks
    .map((b) => b.text.replace(LEAD_LINK, '$1'))
    .filter(Boolean)
    .join('\n')
}

/** "Call Ravi @tomorrow 4pm" → the date words after the last "@" (not a lead link). */
export function dueWords(text: string): string | null {
  const t = text.replace(LEAD_LINK, '')
  const i = t.lastIndexOf('@')
  if (i < 0) return null
  const w = t.slice(i + 1).trim()
  return w && !w.startsWith('[') ? w : null
}
