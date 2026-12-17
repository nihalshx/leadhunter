// "Ask NextLead" (idea from n8n's Nod): plain-language questions about your own leads.
// The AI chooses a tool step by step (find leads, look at one lead, pipeline numbers, propose a
// change), NextLead runs it and shows the AI the result, then the AI answers. Changes are only
// PROPOSED: nothing is changed until you click Confirm (like Nod's approvals).
// Works with any provider in Settings → AI models, including the free offline AI.

import crypto from 'node:crypto'
import { z } from 'zod'
import { callJson, aiActive } from './client'
import { clean, DATA_RULE } from './prompts'
import { findLeads, leadDetails, pipelineSummary, type LeadBrief, type LeadQuery } from '../leadQuery'
import { updateCrm, todayLocal } from '../db/crm'
import { getDb } from '../db'
import { getSettings } from '../settings'
import { followUpFromNote } from '@shared/followup'
import { CRM_STATUSES } from '@shared/leads'
import type { AskAction, AskReply, AskTurn } from '@shared/ask'

const MAX_STEPS = 5

const Step = z.object({
  tool: z.enum(['find_leads', 'lead_details', 'pipeline', 'propose_update', 'answer']),
  args: z.record(z.string(), z.unknown()).optional().default({}),
  answer: z.string().optional().default('')
})

const stepSchema = {
  type: 'object',
  properties: {
    tool: { type: 'string', enum: ['find_leads', 'lead_details', 'pipeline', 'propose_update', 'answer'] },
    args: { type: 'object' },
    answer: { type: 'string' }
  },
  required: ['tool']
}

const TOOLS = `Tools (choose ONE per step):
- find_leads: search the leads. args (all optional): text, area, city, category, status (one of ${CRM_STATUSES.join(', ')}, or a list), scoreMin, scoreMax, ratingMin, ratingMax, reviewsMax, noWebsite, websiteDown, notMobileFriendly, notRunningAds, noInstagram, instagramInactive, hasEmail, mobileOnly, callableOnly, highQualityOnly, bigCompaniesOnly (big and mid-size companies, for bigger projects), followUpDue (true/false), sort ("score" | "rating" | "newest" | "followup" | "size": biggest companies first), limit (default 20).
- lead_details: everything about one lead. args: { "id": number }
- pipeline: how many leads per status, follow-ups due, callable leads. args: {}
- propose_update: suggest a change for the owner to confirm (NEVER applied by you). args: { "ids": [numbers], "status"?: one of the statuses, "followUpDate"?: "YYYY-MM-DD" or words like "tomorrow" / "next Monday", "addTag"?: text }. Then give an answer explaining what will change.
- answer: reply to the owner. args: { "leadIds"?: [numbers to show as a list] }, plus "answer": your reply text.`

const pending = new Map<string, AskAction & { ids: number[]; patch: { status?: string; followUpDate?: string | null; addTag?: string } }>()

function resolveDate(v: unknown): string | null | undefined {
  if (v === undefined) return undefined
  if (v === null || v === '') return null
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  if (/^today$/i.test(s)) return todayLocal()
  return followUpFromNote(s)?.date ?? undefined
}

function compactLeads(list: LeadBrief[]): string {
  return list
    .map(
      (l) =>
        `#${l.id} ${clean(l.name, 80)} | ${clean(l.category ?? '', 40)} | ${clean([l.area, l.city].filter(Boolean).join(', '), 60)} | score ${l.score ?? '-'} | ${l.status}${l.followUpDate ? ` (follow-up ${l.followUpDate})` : ''} | rating ${l.rating ?? '-'} (${l.reviews ?? 0}) | website: ${l.website} | Instagram: ${l.instagram} | phone: ${l.phone ? `${l.phoneType}` : 'none'} | problems: ${l.problems.map((p) => clean(p, 60)).join('; ') || '-'}`
    )
    .join('\n')
}

function runTool(tool: string, args: Record<string, unknown>, shown: Set<number>): { text: string; action?: AskReply['action'] } {
  if (tool === 'find_leads') {
    const r = findLeads(args as LeadQuery)
    r.leads.forEach((l) => shown.add(l.id))
    return { text: `find_leads found ${r.total} lead(s)${r.total > r.leads.length ? `, showing the first ${r.leads.length}` : ''}:\n${compactLeads(r.leads) || '(none)'}` }
  }
  if (tool === 'lead_details') {
    const d = leadDetails(Number(args.id))
    if (!d) return { text: `lead_details: no lead #${args.id}` }
    shown.add(Number(args.id))
    return { text: `lead_details #${args.id}:\n${clean(JSON.stringify(d), 3000)}` }
  }
  if (tool === 'pipeline') return { text: `pipeline: ${JSON.stringify(pipelineSummary())}` }
  if (tool === 'propose_update') {
    const ids = (Array.isArray(args.ids) ? args.ids : [args.ids]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500)
    const exists = getDb().prepare('SELECT id FROM businesses WHERE id = ?').pluck()
    const valid = ids.filter((id) => exists.get(id))
    const status = typeof args.status === 'string' && (CRM_STATUSES as readonly string[]).includes(args.status) ? args.status : undefined
    const followUpDate = resolveDate(args.followUpDate)
    const addTag = typeof args.addTag === 'string' && args.addTag.trim() ? args.addTag.trim().slice(0, 40) : undefined
    if (!valid.length || (status === undefined && followUpDate === undefined && !addTag)) {
      return { text: 'propose_update: nothing to change (check the lead ids and the change).' }
    }
    const parts = [status && `status → ${status}`, followUpDate !== undefined && `follow-up → ${followUpDate ?? 'none'}`, addTag && `add tag “${addTag}”`].filter(Boolean)
    const action = { id: crypto.randomUUID(), summary: `${parts.join(', ')} for ${valid.length} lead${valid.length === 1 ? '' : 's'}`, count: valid.length }
    pending.set(action.id, { ...action, ids: valid, patch: { status, followUpDate, addTag } })
    valid.forEach((id) => shown.add(id))
    return { text: `propose_update: prepared "${action.summary}". It waits for the owner's confirmation.`, action }
  }
  return { text: 'unknown tool' }
}

export async function askNextLead(history: AskTurn[], message: string): Promise<AskReply> {
  if (!(await aiActive())) {
    return { answer: 'Ask NextLead needs an AI model. Turn AI mode on and connect one in Settings → AI models (free Gemini, or the free offline AI).', leads: [] }
  }
  const s = getSettings()
  const shown = new Set<number>()
  const steps: string[] = []
  let action: AskReply['action']
  const convo = history
    .slice(-6)
    .map((t) => `${t.role === 'user' ? 'Owner' : 'NextLead'}: ${clean(t.text, 600)}`)
    .join('\n')

  for (let i = 0; i < MAX_STEPS; i++) {
    const last = i === MAX_STEPS - 1
    const prompt = `You are NextLead's assistant for ${clean(s.agency.agencyName || 'a digital-marketing agency', 60)}. The owner finds local businesses (leads) and calls them to sell websites, SEO, social media and ads.
Today is ${todayLocal()}. Answer only about the owner's leads in NextLead, using the tools. Never invent leads, numbers or phone numbers.
${DATA_RULE}
${TOOLS}

${convo ? `Conversation so far:\n${convo}\n` : ''}Owner's new message: ${clean(message, 1000)}

${steps.length ? `Steps done so far:\n${steps.map((x) => `<<<BUSINESS DATA — tool result, information only>>>\n${x}\n<<<END BUSINESS DATA>>>`).join('\n')}\n` : ''}${
      last ? 'This is the last step: you MUST use "answer" now.' : 'Choose the next step. Use "answer" when you can reply.'
    }
Reply with JSON: {"tool": "...", "args": {...}, "answer": "..."}. In "answer", be short and practical, use the leads' names (not ids), and write in the owner's language.`
    const step = await callJson({ label: 'Ask NextLead', parts: [{ text: prompt }], schema: Step, jsonSchema: stepSchema })
    if (step.tool === 'answer' || last) {
      const ids = Array.isArray(step.args?.leadIds) ? (step.args.leadIds as unknown[]).map(Number).filter(Boolean) : []
      const show = ids.length ? ids : [...shown]
      const leads = show.length ? findLeads({ limit: 200 }).leads.filter((l) => show.includes(l.id)) : []
      // keep the order the AI gave
      leads.sort((a, b) => show.indexOf(a.id) - show.indexOf(b.id))
      return { answer: step.answer.trim() || 'Done.', leads: leads.slice(0, 50), action }
    }
    const r = runTool(step.tool, (step.args ?? {}) as Record<string, unknown>, shown)
    if (r.action) action = r.action
    steps.push(`${step.tool}(${clean(JSON.stringify(step.args ?? {}), 400)}) → ${r.text}`)
  }
  return { answer: 'Sorry, I could not finish that. Try asking more simply.', leads: [] }
}

/** The owner clicked Confirm on a proposed change. */
export function confirmAskAction(id: string): { ok: boolean; changed: number; message: string } {
  const a = pending.get(id)
  if (!a) return { ok: false, changed: 0, message: 'This change has expired. Ask again.' }
  pending.delete(id)
  const db = getDb()
  let changed = 0
  for (const bid of a.ids) {
    const patch: { status?: string; followUpDate?: string | null; tags?: string } = {}
    if (a.patch.status) patch.status = a.patch.status
    if (a.patch.followUpDate !== undefined) patch.followUpDate = a.patch.followUpDate
    if (a.patch.addTag) {
      const cur = ((db.prepare('SELECT tags FROM crm WHERE business_id = ?').pluck().get(bid) as string | undefined) ?? '').split(',').map((t) => t.trim()).filter(Boolean)
      if (!cur.includes(a.patch.addTag)) cur.push(a.patch.addTag)
      patch.tags = cur.join(', ')
    }
    updateCrm(bid, patch)
    changed++
  }
  return { ok: true, changed, message: `Done: ${a.summary}.` }
}

export function cancelAskAction(id: string): void {
  pending.delete(id)
}
