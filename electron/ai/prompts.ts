// Prompts and the JSON shapes we ask Gemini to return (checked with zod).

import { z } from 'zod'
import { SERVICES } from '@shared/insights'
import type { AppSettings } from '@shared/settings'
import type { WebsiteAudit } from '@shared/website'

// ---------------- Website design review ----------------

export const DesignReview = z.object({
  design_score: z.coerce.number().int().min(1).max(10),
  issues: z.array(z.string().min(2).max(200)).max(8),
  summary: z.string().min(3).max(300)
})
export type DesignReview = z.infer<typeof DesignReview>

export const designReviewJsonSchema = {
  type: 'object',
  properties: {
    design_score: { type: 'integer', minimum: 1, maximum: 10, description: '1 = very poor, 10 = excellent' },
    issues: { type: 'array', items: { type: 'string' }, maxItems: 6, description: 'Short, specific problems a visitor would notice' },
    summary: { type: 'string', description: 'One plain-English line' }
  },
  required: ['design_score', 'issues', 'summary']
}

export function designReviewPrompt(name: string, category: string | null, a: WebsiteAudit): string {
  return `You are a senior web designer reviewing a small local business website for a digital-marketing agency in India.
Business: ${name}${category ? ` (${category})` : ''}
Website: ${a.finalUrl ?? a.inputUrl}
Facts from an automatic check: HTTPS ${a.https ? 'yes' : 'no'}; mobile viewport tag ${a.viewport ? 'yes' : 'no'}; response time ${a.responseMs ?? '?'} ms; built with ${a.cms}; contact form ${a.contactForm ? 'yes' : 'no'}; WhatsApp button ${a.whatsappButton ? 'yes' : 'no'}; copyright year ${a.copyrightYear ?? 'unknown'}.

The first image is the desktop homepage (1366×768). The second image is the mobile homepage (390×844).
Judge only what you can see: modern vs outdated look, a clear call-to-action / booking button, readability on mobile, trust signals (reviews, certifications, real photos), and image quality.
Be fair and specific. Do not invent problems you cannot see. Write issues in plain English (max 6, short).
Return JSON: { "design_score": 1-10, "issues": [..], "summary": "one line" }.`
}

// ---------------- Instagram poster review ----------------

export const PosterReview = z.object({
  poster_score: z.coerce.number().int().min(1).max(10),
  issues: z.array(z.string().min(2).max(200)).max(8),
  summary: z.string().min(3).max(300)
})
export type PosterReview = z.infer<typeof PosterReview>

export const posterReviewJsonSchema = {
  type: 'object',
  properties: {
    poster_score: { type: 'integer', minimum: 1, maximum: 10, description: '1 = very poor, 10 = excellent' },
    issues: { type: 'array', items: { type: 'string' }, maxItems: 6 },
    summary: { type: 'string', description: 'One plain-English line' }
  },
  required: ['poster_score', 'issues', 'summary']
}

export function posterReviewPrompt(name: string, category: string | null, p: { followers: number | null; posts: number | null; lastPostAt: string | null; postsLast30: number | null }): string {
  return `You are a social-media designer reviewing a local business's Instagram for a digital-marketing agency in India.
Business: ${name}${category ? ` (${category})` : ''}
Followers: ${p.followers ?? 'unknown'}; total posts: ${p.posts ?? 'unknown'}; posts in the last 30 days: ${p.postsLast30 ?? 'unknown'}; last post: ${p.lastPostAt ? p.lastPostAt.slice(0, 10) : 'unknown'}.

The image is a 3×3 grid of their latest posts (newest top-left).
Judge only what you can see: design quality of posters, consistent branding and colours, text readability, professional photos vs low-quality templates, and variety (offers, reels, testimonials, before/after, team).
Be fair and specific; do not invent things you cannot see. Issues in plain English (max 6, short).
Return JSON: { "poster_score": 1-10, "issues": [..], "summary": "one line" }.`
}

// ---------------- Pitch ----------------

export const Pitch = z.object({
  pitch_call: z.string().min(20).max(1200),
  pitch_whatsapp: z.string().min(10).max(800),
  services: z.array(z.string()).max(5)
})
export type Pitch = z.infer<typeof Pitch>

export const pitchJsonSchema = {
  type: 'object',
  properties: {
    pitch_call: { type: 'string', description: '2–3 sentence phone opener' },
    pitch_whatsapp: { type: 'string', description: 'Short WhatsApp message (2–3 lines)' },
    services: { type: 'array', items: { type: 'string', enum: [...SERVICES] }, maxItems: 4 }
  },
  required: ['pitch_call', 'pitch_whatsapp', 'services']
}

export interface PitchFacts {
  name: string
  category: string | null
  area: string | null
  city: string | null
  rating: number | null
  reviewCount: number | null
  websiteUrl: string | null
  problems: string[]
  websiteSummary: string | null
  instagramSummary: string | null
}

export function pitchPrompt(f: PitchFacts, settings: AppSettings): string {
  const a = settings.agency
  const services = a.services
    .filter((s) => s.name.trim())
    .map((s) => `- ${s.name}${s.startingPrice.trim() ? ` (from ${s.startingPrice.trim()})` : ''}`)
    .join('\n')
  const language = a.pitchLanguage || 'English'
  return `You write short sales openers for a digital-marketing agency calling local businesses in India.
Agency: ${a.agencyName || '(not given)'}; caller: ${a.ownerName || '(not given)'}.
Agency services:
${services || '- Website design\n- SEO\n- Social media management / poster design\n- Meta / Google Ads\n- WhatsApp / automation'}

Business: ${f.name}${f.category ? ` — ${f.category}` : ''}${f.area || f.city ? ` in ${[f.area, f.city].filter(Boolean).join(', ')}` : ''}
Google rating: ${f.rating ?? 'unknown'} (${f.reviewCount ?? 0} reviews)
Website: ${f.websiteUrl ?? 'none'}
Problems we found:
${f.problems.length ? f.problems.map((p) => `- ${p}`).join('\n') : '- none obvious'}
${f.websiteSummary ? `Website design review: ${f.websiteSummary}` : ''}
${f.instagramSummary ? `Instagram review: ${f.instagramSummary}` : ''}

Write in ${language}${language !== 'English' ? ' (natural, conversational; keep brand names and "WhatsApp", "Instagram", "Google" in English)' : ''}.
Rules: friendly, specific to this business, honest, never insulting or exaggerated about their business. Mention at most the 2 most important problems as opportunities. Do not invent facts or prices that are not given. Use the caller's and agency's names if given.
- pitch_call: 2–3 sentences to say on the phone, ending with a soft question asking for a short meeting or call.
- pitch_whatsapp: a short WhatsApp message (2–3 lines, max one emoji).
- services: which of these to pitch: ${SERVICES.join('; ')}.
Return JSON: { "pitch_call": "...", "pitch_whatsapp": "...", "services": [..] }.`
}
