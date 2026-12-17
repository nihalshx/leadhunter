// The NextLead agent (D5). Builds on Ask NextLead: plans with tools, reads freely, and CHANGES
// only after the owner approves (big changes need a typed "yes"). Every change is logged and the
// last 20 can be undone. It never sends WhatsApp / SMS / email, deletes data, changes keys or
// gets past CAPTCHAs: no tool exists for those. Lead and web text is passed as data, not instructions.

import crypto from 'node:crypto'
import { z } from 'zod'
import { callJson, aiActive, currentProvider } from './client'
import { clean, DATA_RULE } from './prompts'
import { getDb } from '../db'
import { getSettings } from '../settings'
import { findLeads, leadDetails, pipelineSummary, type LeadQuery } from '../leadQuery'
import { deleteCallLog, followUpOptions, logCall, recordStatusChange, todayLocal, updateCrm } from '../db/crm'
import { todayPlan } from '../today'
import { calendarItems } from '../agenda'
import { addTodo, createNote, saveNote, searchNotes, getNote } from '../notes'
import { addChatNote, searchChats } from '../leadChat'
import { weeklyReport } from '../report'
import { excludeLead, unexcludeLead } from '../exclusions'
import { listSequences, startSequence, stopSequence } from '../sequences'
import { applySuggested, learningStatus, rollbackWeights, weightHistory } from '../review'
import { enqueue, nudgeTasks } from '../tasks/queue'
import { listJobViews } from '../db/searches'
import { whatsAppLink } from '../phone'
import { followUpFromNote } from '@shared/followup'
import { CALL_OUTCOMES, type CallOutcome } from '@shared/insights'
import { CRM_STATUSES } from '@shared/leads'
import { newBlockId } from '@shared/notes'
import type { AgentActionLog, AgentContext, AgentPlan, AgentReply, AgentStep, AgentTurn, Risk } from '@shared/agent'

export const BIG = 20
const MAX_STEPS = 6

// ---------- Lead names → ids (never guessed) ----------

type LeadRef = number | string
interface Resolved {
  ids: number[]
  ambiguous: { ref: string; options: { id: number; name: string; area: string | null }[] }[]
  missing: string[]
}

export function resolveLeads(refs: LeadRef[] | LeadRef | undefined): Resolved {
  const out: Resolved = { ids: [], ambiguous: [], missing: [] }
  const list = (Array.isArray(refs) ? refs : refs == null ? [] : [refs]).slice(0, 500)
  const db = getDb()
  for (const r of list) {
    if (typeof r === 'number' || /^\d+$/.test(String(r))) {
      const id = Number(r)
      if (db.prepare('SELECT 1 FROM businesses WHERE id = ? AND excluded_reason IS NULL').get(id)) out.ids.push(id)
      else out.missing.push(`#${id}`)
      continue
    }
    const name = String(r).trim().toLowerCase()
    const rows = db
      .prepare("SELECT id, name, COALESCE(area, city) AS area FROM businesses WHERE excluded_reason IS NULL AND LOWER(name) LIKE ? ORDER BY LENGTH(name) LIMIT 8")
      .all(`%${name}%`) as { id: number; name: string; area: string | null }[]
    const exact = rows.filter((x) => x.name.toLowerCase() === name)
    const pick = exact.length === 1 ? exact : rows
    if (pick.length === 1) out.ids.push(pick[0].id)
    else if (!pick.length) out.missing.push(String(r))
    else out.ambiguous.push({ ref: String(r), options: pick })
  }
  out.ids = [...new Set(out.ids)]
  return out
}

const names = (ids: number[]) =>
  ids.length ? (getDb().prepare(`SELECT id, name FROM businesses WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as { id: number; name: string }[]) : []

function whenOf(v: unknown, time?: unknown): { date: string; time: string | null } | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s, time: typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : null }
  if (/^today$/i.test(s)) return { date: todayLocal(), time: typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : null }
  const f = followUpFromNote(s, new Date(), followUpOptions()) ?? followUpFromNote(`on ${s}`, new Date(), followUpOptions())
  return f ? { date: f.date, time: (typeof time === 'string' && /^\d{2}:\d{2}$/.test(time) ? time : f.time) ?? null } : null
}

// ---------- Tools ----------

interface Ctx {
  shown: Set<number>
  messages: NonNullable<AgentReply['messages']>
  openRoute?: string
}
interface Tool {
  description: string
  risk: Risk | 'info'
  args: z.ZodType<Record<string, unknown>>
  /** Read tools: run now and give the AI the result. */
  read?: (a: any, ctx: Ctx) => Promise<string> | string
  /** Change tools: turn the AI's args into a step for the approval card (nothing changes yet). */
  plan?: (a: any) => Omit<AgentStep, 'id' | 'status' | 'tool'>
  /** Run after approval. Returns a result line and how to undo it. */
  run?: (a: any) => { result: string; undo: Undo | null; before?: unknown; after?: unknown }
}

type Undo =
  | { kind: 'crm'; rows: { id: number; status: string; d: string | null; at: string | null; tags: string; budget: string | null; dm: string | null }[] }
  | { kind: 'call'; callId: number; crm: { id: number; status: string; d: string | null; at: string | null; attempts: number } }
  | { kind: 'message'; messageId: number }
  | { kind: 'todo'; noteId: number; blockText: string }
  | { kind: 'note'; noteId: number }
  | { kind: 'unexclude'; ids: number[] }
  | { kind: 'sequence'; ids: number[] }
  | { kind: 'weights'; versionId: number }

const leadsArg = z.union([z.array(z.union([z.number(), z.string()])), z.number(), z.string()])

function crmSnapshot(ids: number[]): Extract<Undo, { kind: 'crm' }> {
  const g = getDb().prepare('SELECT status, follow_up_date AS d, follow_up_at AS at, tags, budget, decision_maker AS dm FROM crm WHERE business_id = ?')
  return { kind: 'crm', rows: ids.map((id) => ({ id, ...((g.get(id) as any) ?? { status: 'New', d: null, at: null, tags: '', budget: null, dm: null }) })) }
}

function leadsStep(a: { leads: LeadRef[] | LeadRef }, what: (n: string, count: number) => string): Omit<AgentStep, 'id' | 'status' | 'tool'> {
  const r = resolveLeads(a.leads)
  const prev = names(r.ids)
  const count = r.ids.length
  const label = count === 1 ? prev[0]?.name ?? '1 lead' : `${count} leads`
  return {
    summary: what(label, count) + (r.missing.length ? ` (not found: ${r.missing.join(', ')})` : ''),
    risk: count > BIG ? 'big' : 'change',
    args: { ...a, ids: r.ids },
    preview: prev,
    ...(r.ambiguous.length ? { choices: r.ambiguous[0].options, summary: `${what(r.ambiguous[0].ref, 1)} — which “${r.ambiguous[0].ref}”?` } : {})
  }
}

export const TOOLS: Record<string, Tool> = {
  // ----- Read (runs automatically) -----
  find_leads: {
    description: 'Search leads. args: text, area, city, category, status (or list), scoreMin, scoreMax, noWebsite, notRunningAds, noInstagram, instagramInactive, followUpDue, highQualityOnly, bigCompaniesOnly (big and mid-size companies), sort (score|rating|newest|followup|size), limit',
    risk: 'read',
    args: z.record(z.string(), z.unknown()),
    read: (a, ctx) => {
      const r = findLeads(a as LeadQuery)
      r.leads.forEach((l) => ctx.shown.add(l.id))
      return `${r.total} lead(s): ${r.leads.map((l) => `#${l.id} ${clean(l.name, 60)} (${l.status}, score ${l.score ?? '-'}, ${clean(l.area ?? l.city ?? '', 30)}${l.followUpDate ? `, follow-up ${l.followUpDate}` : ''})`).join('; ')}`
    }
  },
  lead_details: {
    description: 'Everything about one lead. args: { lead: id or name }',
    risk: 'read',
    args: z.object({ lead: z.union([z.number(), z.string()]) }),
    read: (a, ctx) => {
      const r = resolveLeads(a.lead)
      if (r.ambiguous.length) return `Several leads match "${r.ambiguous[0].ref}": ${r.ambiguous[0].options.map((o) => `#${o.id} ${o.name} (${o.area ?? '-'})`).join('; ')}. Ask the owner which one.`
      const id = r.ids[0]
      if (!id) return 'No such lead.'
      ctx.shown.add(id)
      return clean(JSON.stringify(leadDetails(id)), 3000)
    }
  },
  pipeline: { description: 'Leads per status and what is due. args: {}', risk: 'read', args: z.object({}).passthrough(), read: () => JSON.stringify(pipelineSummary()) },
  today: { description: "Today's plan: due / overdue calls, hot leads, tasks. args: {}", risk: 'read', args: z.object({}).passthrough(), read: () => clean(JSON.stringify(todayPlan()), 3000) },
  calendar: {
    description: 'Calendar items between two dates. args: { from: YYYY-MM-DD, to: YYYY-MM-DD }',
    risk: 'read',
    args: z.object({ from: z.string(), to: z.string() }),
    read: async (a) => clean(JSON.stringify((await calendarItems(a.from, a.to)).map((i) => ({ date: i.date, time: i.time, kind: i.kind, title: i.title }))), 3000)
  },
  search_notes: { description: 'Search the owner\'s notes. args: { q }', risk: 'read', args: z.object({ q: z.string() }), read: (a) => clean(JSON.stringify(searchNotes(a.q)), 2000) },
  search_chats: {
    description: 'Search what leads said (chats, WhatsApp, call notes). args: { q, lead? }',
    risk: 'read',
    args: z.object({ q: z.string(), lead: z.union([z.number(), z.string()]).optional() }),
    read: (a) => clean(JSON.stringify(searchChats(a.q, a.lead ? resolveLeads(a.lead).ids[0] ?? null : null)), 2500)
  },
  weekly_report: { description: 'This week so far. args: {}', risk: 'read', args: z.object({}).passthrough(), read: () => weeklyReport().text },
  jobs: { description: 'Searches and their status. args: {}', risk: 'read', args: z.object({}).passthrough(), read: () => JSON.stringify(listJobViews().slice(0, 8).map((j) => ({ id: j.id, niche: j.niche, where: j.locationText, status: j.status, kept: j.counts.kept }))) },
  prepare_messages: {
    description: 'Prepare WhatsApp messages for leads so the OWNER can press Send himself (NextLead never sends). args: { leads, text? } (text may use {name})',
    risk: 'read',
    args: z.object({ leads: leadsArg, text: z.string().optional() }),
    read: (a, ctx) => {
      const r = resolveLeads(a.leads)
      const db = getDb()
      for (const id of r.ids.slice(0, 50)) {
        const row = db
          .prepare(
            `SELECT b.name, li.pitch_whatsapp AS pitch, p.e164 FROM businesses b LEFT JOIN lead_insights li ON li.business_id = b.id
             LEFT JOIN phones p ON p.id = (SELECT id FROM phones WHERE business_id = b.id AND e164 IS NOT NULL AND invalid = 0 AND type != 'landline' ORDER BY is_primary DESC, id LIMIT 1) WHERE b.id = ?`
          )
          .get(id) as { name: string; pitch: string | null; e164: string | null }
        if (!row?.e164) continue
        const text = (a.text ? String(a.text) : row.pitch ?? `Hi! I came across ${row.name} online — could I share a couple of quick ideas?`).replace(/\{name\}/g, row.name)
        ctx.messages.push({ businessId: id, name: row.name, text, url: whatsAppLink(row.e164, text) })
      }
      return `Prepared ${ctx.messages.length} message(s). The owner opens each one and presses Send himself.`
    }
  },
  open_screen: {
    description: 'Offer to open a screen. args: { route } e.g. "/calls", "/calendar", "/leads/12", "/notes", "/review"',
    risk: 'info',
    args: z.object({ route: z.string().regex(/^\/[\w/?=&-]*$/) }),
    read: (a, ctx) => ((ctx.openRoute = a.route), `The owner can open ${a.route}.`)
  },

  // ----- Changes (approval card first) -----
  set_status: {
    description: `Change status. args: { leads, status: one of ${CRM_STATUSES.join(', ')} }`,
    risk: 'change',
    args: z.object({ leads: leadsArg, status: z.enum(CRM_STATUSES) }),
    plan: (a) => leadsStep(a, (n) => `Set status of ${n} to ${a.status}`),
    run: (a) => {
      const undo = crmSnapshot(a.ids)
      for (const id of a.ids) updateCrm(id, { status: a.status })
      return { result: `Status set to ${a.status} for ${a.ids.length} lead(s).`, undo }
    }
  },
  set_follow_up: {
    description: 'Set the callback date/time. args: { leads, when: "tomorrow 4pm" | "YYYY-MM-DD", time?: "HH:MM" }',
    risk: 'change',
    args: z.object({ leads: leadsArg, when: z.string(), time: z.string().optional() }),
    plan: (a) => {
      const w = whenOf(a.when, a.time)
      const label = w ? `${w.date}${w.time ? ` ${w.time}` : ''}` : `“${a.when}” (not understood)`
      return { ...leadsStep(a, (n) => `Set follow-up for ${n} to ${label}`), args: { ...leadsStep(a, () => '').args, when: w } }
    },
    run: (a) => {
      if (!a.when) throw new Error('The date was not understood.')
      const undo = crmSnapshot(a.ids)
      for (const id of a.ids) updateCrm(id, { followUpDate: a.when.date, followUpTime: a.when.time })
      return { result: `Follow-up set for ${a.ids.length} lead(s).`, undo }
    }
  },
  add_tag: {
    description: 'Add a tag. args: { leads, tag }',
    risk: 'change',
    args: z.object({ leads: leadsArg, tag: z.string().min(1).max(40) }),
    plan: (a) => leadsStep(a, (n) => `Add tag “${a.tag}” to ${n}`),
    run: (a) => {
      const undo = crmSnapshot(a.ids)
      const g = getDb().prepare('SELECT tags FROM crm WHERE business_id = ?').pluck()
      for (const id of a.ids) {
        const cur = String(g.get(id) ?? '').split(',').map((t) => t.trim()).filter(Boolean)
        if (!cur.includes(a.tag)) cur.push(a.tag)
        updateCrm(id, { tags: cur.join(', ') })
      }
      return { result: `Tagged ${a.ids.length} lead(s).`, undo }
    }
  },
  log_call: {
    description: `Log a call. args: { lead, outcome: one of ${CALL_OUTCOMES.join(', ')}, note? }`,
    risk: 'change',
    args: z.object({ lead: z.union([z.number(), z.string()]), outcome: z.enum(CALL_OUTCOMES), note: z.string().optional() }),
    plan: (a) => leadsStep({ ...a, leads: a.lead }, (n) => `Log a call with ${n}: ${a.outcome}${a.note ? ` — “${a.note}”` : ''}`),
    run: (a) => {
      const id = a.ids[0]
      const db = getDb()
      const crm = (db.prepare('SELECT status, follow_up_date AS d, follow_up_at AS at, attempts FROM crm WHERE business_id = ?').get(id) as any) ?? { status: 'New', d: null, at: null, attempts: 0 }
      logCall(id, { outcome: a.outcome as CallOutcome, note: a.note ?? '' })
      const callId = db.prepare('SELECT MAX(id) FROM call_logs WHERE business_id = ?').pluck().get(id) as number
      return { result: 'Call logged.', undo: { kind: 'call', callId, crm: { id, ...crm } } }
    }
  },
  add_lead_note: {
    description: "Add a note to a lead's chat. args: { lead, text }",
    risk: 'change',
    args: z.object({ lead: z.union([z.number(), z.string()]), text: z.string().min(1) }),
    plan: (a) => leadsStep({ ...a, leads: a.lead }, (n) => `Add a note to ${n}: “${clean(a.text, 120)}”`),
    run: (a) => {
      void addChatNote(a.ids[0], a.text)
      const messageId = getDb().prepare('SELECT MAX(id) FROM lead_messages WHERE business_id = ?').pluck().get(a.ids[0]) as number
      return { result: 'Note added.', undo: { kind: 'message', messageId } }
    }
  },
  add_todo: {
    description: 'Add a to-do (Notes → To-dos). args: { text, when?, lead? }',
    risk: 'change',
    args: z.object({ text: z.string().min(1), when: z.string().optional(), lead: z.union([z.number(), z.string()]).optional() }),
    plan: (a) => {
      const w = a.when ? whenOf(a.when) : null
      const r = a.lead ? resolveLeads(a.lead) : null
      return {
        summary: `Add to-do “${clean(a.text, 100)}”${w ? ` on ${w.date}${w.time ? ` ${w.time}` : ''}` : ''}${r?.ids.length ? ` for ${names(r.ids)[0]?.name}` : ''}`,
        risk: 'change',
        args: { text: a.text, due: w ? (w.time ? `${w.date}T${w.time}` : w.date) : null, lead: r?.ids[0] ?? null },
        ...(r?.ambiguous.length ? { choices: r.ambiguous[0].options } : {})
      }
    },
    run: (a) => {
      const noteId = addTodo(a.text, a.due, a.lead ?? null)
      const blockText = getNote(noteId)!.doc.blocks.at(-1)!.text
      return { result: 'To-do added.', undo: { kind: 'todo', noteId, blockText } }
    }
  },
  create_note: {
    description: 'Create a Notes page. args: { title, text? } (lines starting "- [ ]" become to-dos)',
    risk: 'change',
    args: z.object({ title: z.string().min(1).max(200), text: z.string().optional() }),
    plan: (a) => ({ summary: `Create a note “${clean(a.title, 80)}”`, risk: 'change', args: a }),
    run: (a) => {
      const n = createNote({ title: a.title })
      const blocks = String(a.text ?? '')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => (/^\s*-\s*\[\s?\]\s*/.test(l) ? { id: newBlockId(), type: 'todo' as const, text: l.replace(/^\s*-\s*\[\s?\]\s*/, ''), checked: false } : /^\s*[-*]\s+/.test(l) ? { id: newBlockId(), type: 'bullet' as const, text: l.replace(/^\s*[-*]\s+/, '') } : { id: newBlockId(), type: 'p' as const, text: l }))
      if (blocks.length) saveNote(n.id, a.title, { blocks })
      return { result: `Note “${a.title}” created.`, undo: { kind: 'note', noteId: n.id } }
    }
  },
  exclude: {
    description: 'Never pitch these leads (hide, nothing deleted). args: { leads, reason? }',
    risk: 'change',
    args: z.object({ leads: leadsArg, reason: z.string().optional() }),
    plan: (a) => leadsStep(a, (n) => `Never pitch ${n}${a.reason ? ` (${a.reason})` : ''}`),
    run: (a) => {
      for (const id of a.ids) excludeLead(id, 'business', a.reason ?? 'Excluded by the agent')
      return { result: `${a.ids.length} lead(s) excluded.`, undo: { kind: 'unexclude', ids: a.ids } }
    }
  },
  start_sequence: {
    description: 'Put leads on a follow-up sequence. args: { leads, sequence: name }',
    risk: 'change',
    args: z.object({ leads: leadsArg, sequence: z.string() }),
    plan: (a) => {
      const seq = listSequences().find((s) => s.name.toLowerCase() === a.sequence.toLowerCase()) ?? listSequences().find((s) => s.name.toLowerCase().includes(a.sequence.toLowerCase()))
      const st = leadsStep(a, (n) => `Start “${seq?.name ?? a.sequence}” for ${n}${seq ? '' : ' (no such sequence)'}`)
      return { ...st, args: { ...st.args, sequenceId: seq?.id ?? null } }
    },
    run: (a) => {
      if (!a.sequenceId) throw new Error('That sequence does not exist.')
      const r = startSequence(a.ids, a.sequenceId)
      return { result: `${r.started} started${r.skipped ? `, ${r.skipped} skipped` : ''}.`, undo: { kind: 'sequence', ids: a.ids } }
    }
  },
  check_website: {
    description: "Check leads' websites again (in the background). args: { leads }",
    risk: 'change',
    args: z.object({ leads: leadsArg }),
    plan: (a) => leadsStep(a, (n) => `Check the website of ${n} again`),
    run: (a) => {
      for (const id of a.ids) enqueue('recheck_lead', { businessId: id, dedupeKey: `recheck_lead:${id}:agent` })
      nudgeTasks()
      return { result: `Queued ${a.ids.length} website check(s).`, undo: null }
    }
  },
  scan_report: {
    description: 'Make scan reports (PDF + phone image) — drafts, never sent. args: { leads }',
    risk: 'change',
    args: z.object({ leads: leadsArg }),
    plan: (a) => leadsStep(a, (n) => `Make a scan report for ${n}`),
    run: (a) => {
      for (const id of a.ids) enqueue('scan_report', { businessId: id, dedupeKey: `scan_report:${id}` })
      nudgeTasks()
      return { result: `Queued ${a.ids.length} scan report(s).`, undo: null }
    }
  },
  start_search: {
    description: 'Start a Google Maps search. args: { niche, location, max? (default 20) }',
    risk: 'change',
    args: z.object({ niche: z.string().min(2), location: z.string().min(2), max: z.number().int().min(1).max(200).optional() }),
    plan: (a) => ({ summary: `Search Google Maps for “${a.niche}” in ${a.location} (up to ${a.max ?? 20})`, risk: 'change', args: a }),
    run: () => {
      throw new Error('__async__')
    }
  },
  apply_learned_weights: {
    description: 'Apply the suggested scoring weights (only when Settings → Scoring has a suggestion). args: {}',
    risk: 'big',
    args: z.object({}).passthrough(),
    plan: () => {
      const s = learningStatus()
      return { summary: s.ready ? `Apply learned weights — ${s.message}` : `Apply learned weights (not ready: ${s.message})`, risk: 'big', args: {} }
    },
    run: () => {
      const before = weightHistory()[0]?.id ?? 0
      applySuggested()
      return { result: 'Learned weights applied; leads re-scored.', undo: before ? { kind: 'weights', versionId: before } : null }
    }
  }
}

// ---------- Plans ----------

const plans = new Map<string, AgentPlan>()

function logAction(tool: string, summary: string, undo: Undo | null): number {
  return getDb().prepare('INSERT INTO agent_actions (tool, summary, undo_json) VALUES (?, ?, ?)').run(tool, summary, undo ? JSON.stringify(undo) : null).lastInsertRowid as number
}

async function runStep(step: AgentStep): Promise<void> {
  const tool = TOOLS[step.tool]
  try {
    if (step.tool === 'start_search') {
      const { geocode } = await import('../scrapers/geocode')
      const { createJob } = await import('../jobs/runner')
      const { DEFAULT_FILTERS } = await import('@shared/jobs')
      const g = (await geocode(String(step.args.location)))[0]
      if (!g) throw new Error(`Could not find “${step.args.location}” on the map.`)
      const job = createJob({
        niche: String(step.args.niche),
        locationText: String(step.args.location),
        resolvedName: g.displayName,
        lat: g.lat,
        lng: g.lng,
        bbox: g.bbox,
        country: g.country,
        maxResults: Number(step.args.max ?? 20),
        area: 'normal',
        stages: { website: true, instagram: false, ai: true },
        filters: DEFAULT_FILTERS
      })
      step.result = `Search started (job #${job.id}) for ${g.displayName}.`
      step.actionId = logAction(step.tool, step.summary, null)
    } else {
      const r = tool.run!(step.args)
      step.result = r.result
      step.actionId = logAction(step.tool, step.summary, r.undo)
    }
    step.status = 'done'
  } catch (err) {
    step.status = 'failed'
    step.error = (err as Error).message
  }
}

/** Approve and run steps (all, or the given ones). Big steps need confirmText "yes". */
export async function approvePlan(planId: string, stepIds?: string[], confirmText?: string): Promise<AgentPlan> {
  const plan = plans.get(planId)
  if (!plan) throw new Error('This plan has expired. Ask again.')
  for (const step of plan.steps) {
    if (step.status !== 'waiting' || (stepIds && !stepIds.includes(step.id))) continue
    if (step.risk === 'big' && confirmText?.trim().toLowerCase() !== 'yes') {
      step.error = 'Big change: type “yes” to confirm.'
      continue
    }
    await runStep(step)
  }
  return plan
}

export function cancelPlan(planId: string, stepIds?: string[]): AgentPlan | null {
  const plan = plans.get(planId)
  if (!plan) return null
  for (const s of plan.steps) if (s.status === 'waiting' || s.status === 'needs_choice') if (!stepIds || stepIds.includes(s.id)) s.status = 'cancelled'
  return plan
}

/** "Which Ravi?" — the owner picked one. */
export function chooseLead(planId: string, stepId: string, leadId: number): AgentPlan {
  const plan = plans.get(planId)
  const step = plan?.steps.find((s) => s.id === stepId)
  if (!plan || !step) throw new Error('This plan has expired.')
  const tool = TOOLS[step.tool]
  const orig = { ...((step.args as { _orig?: Record<string, unknown> })._orig ?? step.args) }
  if ('leads' in orig) orig.leads = [leadId]
  if ('lead' in orig) orig.lead = leadId
  const fresh = tool.plan!(orig)
  Object.assign(step, fresh, { args: { ...fresh.args, _orig: orig }, status: fresh.choices ? 'needs_choice' : 'waiting', choices: fresh.choices })
  return plan
}

// ---------- Undo ----------

export function listAgentActions(): AgentActionLog[] {
  return (getDb().prepare('SELECT id, at, tool, summary, undone, undo_json IS NOT NULL AS can FROM agent_actions ORDER BY id DESC LIMIT 20').all() as any[]).map((r) => ({
    id: r.id,
    at: r.at,
    tool: r.tool,
    summary: r.summary,
    undone: !!r.undone,
    canUndo: !!r.can && !r.undone
  }))
}

export function undoAgentAction(id: number): string {
  const db = getDb()
  const recent = db.prepare('SELECT id FROM agent_actions ORDER BY id DESC LIMIT 20').pluck().all() as number[]
  if (!recent.includes(id)) throw new Error('Only the last 20 actions can be undone.')
  const row = db.prepare('SELECT summary, undo_json, undone FROM agent_actions WHERE id = ?').get(id) as { summary: string; undo_json: string | null; undone: number }
  if (row.undone) return 'Already undone.'
  if (!row.undo_json) throw new Error('This one cannot be undone.')
  const u = JSON.parse(row.undo_json) as Undo
  db.transaction(() => {
    if (u.kind === 'crm')
      for (const r of u.rows) {
        const now = db.prepare('SELECT status FROM crm WHERE business_id = ?').pluck().get(r.id) as string
        db.prepare('UPDATE crm SET status = ?, follow_up_date = ?, follow_up_at = ?, tags = ?, budget = ?, decision_maker = ? WHERE business_id = ?').run(r.status, r.d, r.at, r.tags, r.budget, r.dm, r.id)
        if (now !== r.status) recordStatusChange(r.id, now, r.status)
      }
    else if (u.kind === 'call') {
      deleteCallLog(u.callId)
      db.prepare('UPDATE crm SET status = ?, follow_up_date = ?, follow_up_at = ?, attempts = ? WHERE business_id = ?').run(u.crm.status, u.crm.d, u.crm.at, u.crm.attempts, u.crm.id)
    } else if (u.kind === 'message') db.prepare('DELETE FROM lead_messages WHERE id = ?').run(u.messageId)
    else if (u.kind === 'note') db.prepare('DELETE FROM notes WHERE id = ?').run(u.noteId)
    else if (u.kind === 'unexclude') u.ids.forEach((i) => unexcludeLead(i))
    else if (u.kind === 'sequence') u.ids.forEach((i) => stopSequence(i, 'Undone'))
    else if (u.kind === 'weights') rollbackWeights(u.versionId)
    else if (u.kind === 'todo') {
      const n = getNote(u.noteId)
      if (n) {
        const i = n.doc.blocks.map((b) => b.text).lastIndexOf(u.blockText)
        if (i >= 0) saveNote(n.id, n.title, { blocks: n.doc.blocks.filter((_, j) => j !== i) })
      }
    }
    db.prepare('UPDATE agent_actions SET undone = 1 WHERE id = ?').run(id)
  })()
  return `Undone: ${row.summary}`
}

// ---------- The conversation loop ----------

const Step = z.object({
  tool: z.string(),
  args: z.record(z.string(), z.unknown()).optional().default({}),
  answer: z.string().optional().default('')
})
const stepSchema = {
  type: 'object',
  properties: { tool: { type: 'string' }, args: { type: 'object' }, answer: { type: 'string' } },
  required: ['tool']
}

/** The model: given the prompt, return one step. Injected in tests and the eval runner. */
export type AgentModel = (prompt: string) => Promise<{ tool: string; args?: Record<string, unknown>; answer?: string }>

export const defaultModel: AgentModel = async (prompt) => callJson({ label: 'NextLead agent', parts: [{ text: prompt }], schema: Step, jsonSchema: stepSchema })

function toolList(): string {
  return Object.entries(TOOLS)
    .map(([name, t]) => `- ${name} [${t.risk === 'read' || t.risk === 'info' ? 'runs now' : 'needs approval'}]: ${t.description}`)
    .join('\n')
}

export function buildPrompt(history: AgentTurn[], message: string, ctx: AgentContext, steps: string[], planned: string[], last: boolean): string {
  const s = getSettings()
  const now = new Date()
  const convo = history
    .slice(-6)
    .map((t) => `${t.role === 'user' ? 'Owner' : 'Agent'}: ${clean(t.text, 500)}`)
    .join('\n')
  return `You are the NextLead agent for ${clean(s.agency.agencyName || 'a digital-marketing agency', 60)} (owner: ${clean(s.agency.ownerName || 'the owner', 40)}).
Now: ${now.toDateString()} ${now.toTimeString().slice(0, 5)} (owner's local time, ${Intl.DateTimeFormat().resolvedOptions().timeZone}). Current screen: ${clean(ctx.route ?? '/', 60)}.
You help find and call local businesses (leads). Use the tools. Never invent leads, numbers or phone numbers.
Rules: read tools run at once; change tools are only PROPOSED (the owner approves them). There is NO tool to send WhatsApp/SMS/email, delete data, change keys or get past CAPTCHAs — for messages use prepare_messages, the owner presses Send. If a name could mean several leads, use lead_details first and ask which one; never guess.
${DATA_RULE}
Tools (one per step):
${toolList()}
- answer: reply to the owner. args: { leadIds?: [numbers to list] }

${convo ? `Conversation:\n${convo}\n` : ''}Owner's new message: ${clean(message, 1000)}
${steps.length ? `\nResults so far:\n${steps.map((x) => `<<<DATA>>>\n${x}\n<<<END DATA>>>`).join('\n')}\n` : ''}${planned.length ? `\nProposed for approval so far: ${planned.join('; ')}\n` : ''}
${last ? 'Last step: use "answer" now.' : 'Choose the next step; use "answer" when done.'}
Reply with JSON {"tool": "...", "args": {...}, "answer": "..."}. Keep "answer" short, use lead names, write in the owner's language.`
}

export async function agentReply(history: AgentTurn[], message: string, context: AgentContext = {}, model: AgentModel = defaultModel): Promise<AgentReply> {
  if (model === defaultModel && !(await aiActive()))
    return { answer: 'The agent needs an AI model. Turn AI mode on and connect one in Settings → AI models (free Gemini, or the free offline AI).', leads: [] }
  const ctx: Ctx = { shown: new Set(), messages: [] }
  const steps: string[] = []
  const plan: AgentPlan = { id: crypto.randomUUID(), steps: [] }
  let answer = ''
  for (let i = 0; i < MAX_STEPS; i++) {
    const last = i === MAX_STEPS - 1
    let step: { tool: string; args?: Record<string, unknown>; answer?: string }
    try {
      step = await model(buildPrompt(history, message, context, steps, plan.steps.map((s) => s.summary), last))
    } catch (err) {
      return { answer: `Sorry, the AI could not answer: ${(err as Error).message}`, leads: [] }
    }
    if (step.tool === 'answer' || last) {
      answer = step.answer?.trim() || 'Done.'
      const ids = Array.isArray(step.args?.leadIds) ? (step.args!.leadIds as unknown[]).map(Number).filter(Boolean) : []
      ids.forEach((x) => ctx.shown.add(x))
      break
    }
    const tool = TOOLS[step.tool]
    if (!tool) {
      steps.push(`${step.tool}: no such tool. Use one from the list.`)
      continue
    }
    const parsed = tool.args.safeParse(step.args ?? {})
    if (!parsed.success) {
      // Bad call: tell the model once what was wrong (it retries on the next step).
      steps.push(`${step.tool}: invalid args — ${parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}`)
      continue
    }
    if (tool.read) {
      steps.push(`${step.tool}(${clean(JSON.stringify(parsed.data), 300)}) → ${await tool.read(parsed.data, ctx)}`)
      continue
    }
    const p = tool.plan!(parsed.data)
    plan.steps.push({ id: crypto.randomUUID().slice(0, 8), tool: step.tool, status: p.choices ? 'needs_choice' : 'waiting', ...p, args: { ...p.args, _orig: parsed.data } })
    steps.push(`${step.tool}: proposed “${p.summary}” — waits for the owner's approval${p.choices ? ' (the owner must pick which lead)' : ''}.`)
  }
  const needChoice = plan.steps.find((s) => s.status === 'needs_choice')
  if (needChoice && !/which/i.test(answer)) answer = `${answer ? `${answer} ` : ''}Which one did you mean? ${needChoice.choices!.map((c) => `${c.name}${c.area ? ` (${c.area})` : ''}`).join(', ')}`
  if (plan.steps.length) plans.set(plan.id, plan)
  const shownIds = [...ctx.shown].slice(0, 50)
  const leads = shownIds.length
    ? (getDb()
        .prepare(
          `SELECT b.id, b.name, COALESCE(b.area, b.city) AS area, COALESCE(c.status, 'New') AS status, li.opportunity_score AS score FROM businesses b
           LEFT JOIN crm c ON c.business_id = b.id LEFT JOIN lead_insights li ON li.business_id = b.id WHERE b.id IN (${shownIds.map(() => '?').join(',')})`
        )
        .all(...shownIds) as AgentReply['leads'])
    : []
  const local = /offline|ollama|local/i.test(currentProvider().name)
  return {
    answer,
    leads,
    ...(plan.steps.length ? { plan } : {}),
    ...(ctx.messages.length ? { messages: ctx.messages } : {}),
    ...(ctx.openRoute ? { openRoute: ctx.openRoute } : {}),
    ...(local ? { hint: 'Offline AI: simple commands work best.' } : {})
  }
}
