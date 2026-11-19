// What a lead's Google reviews say: complaint and praise themes. Uses the AI when it is on;
// otherwise simple keyword rules (English, with a few common Indian-English phrases).

import { aiActive, callJson } from './ai/client'
import { ReviewThemes, reviewThemesJsonSchema, reviewThemesPrompt } from './ai/prompts'
import { log } from './logger'
import type { ReviewInsights, ReviewItem, ReviewTheme } from '@shared/reviews'

const COMPLAINTS: [string, RegExp][] = [
  ['Long waiting time', /\b(wait(ed|ing)?|waited for|queue|delay(ed)?|late|took (so )?long|hours? to|kept us)\b/i],
  ['Hard to reach by phone', /\b(phone|call(s|ed)?|calling)\b.{0,40}\b(not|no|never|didn'?t|doesn'?t|don'?t|unreachable|switched off|busy)\b|\b(no one|nobody) (picks|picked|answers|answered)|not (picking|attending)|unreachable/i],
  ['Hard to book an appointment', /\b(appointment|booking|book(ed)?|slot)\b.{0,50}\b(not|no|never|difficult|hard|cancel+ed|couldn'?t|unable)\b|\b(no|without) (prior )?appointment\b/i],
  ['Slow to reply', /\b(no|never|didn'?t|don'?t|doesn'?t) (get a )?(reply|replied|respond|response|revert|call back|called back)\b|whatsapp.{0,30}\b(no|never|not)\b/i],
  ['Rude or unhelpful staff', /\b(rude|arrogant|unprofessional|attitude|misbehav|impolite|careless|not helpful|unhelpful)\b/i],
  ['High prices', /\b(expensive|costly|overcharg|over ?priced|too much money|high (price|fee|charge)s?|looting|fleec)\b/i],
  ['Cleanliness', /\b(dirty|unhygienic|unclean|smell(y|s)?|not clean|hygiene)\b/i],
  ['Treatment or service quality', /\b(worst|pathetic|terrible|horrible|botched|wrong (treatment|diagnosis)|pain(ful)? (after|for days)|waste of (time|money))\b/i]
]
const PRAISE: [string, RegExp][] = [
  ['Friendly, caring staff', /\b(friendly|caring|kind|polite|courteous|supportive|patient(ly)? (explained|listened))\b/i],
  ['Good treatment or service', /\b(excellent|great|best|good|amazing|wonderful|perfect|painless|satisfied|recommend)\b/i],
  ['Clean place', /\b(clean|hygienic|neat|well maintained)\b/i],
  ['Explains clearly', /\b(explain(ed|s)?|clear(ly)?|transparent)\b/i],
  ['Fair prices', /\b(affordable|reasonable|fair (price|cost)|value for money|cheap)\b/i],
  ['On time', /\b(on time|no wait(ing)?|punctual|quick|prompt)\b/i]
]

function quoteFrom(text: string, re: RegExp): string {
  const m = text.match(re)
  if (!m || m.index == null) return text.slice(0, 120)
  const start = Math.max(0, text.lastIndexOf(' ', Math.max(0, m.index - 40)))
  const s = text.slice(start, start + 130).trim()
  return (start > 0 ? '…' : '') + s + (start + 130 < text.length ? '…' : '')
}

function themes(reviews: ReviewItem[], list: [string, RegExp][], filter: (r: ReviewItem) => boolean): ReviewTheme[] {
  const out: ReviewTheme[] = []
  for (const [theme, re] of list) {
    const hits = reviews.filter((r) => filter(r) && re.test(r.text))
    if (hits.length) out.push({ theme, count: hits.length, quote: quoteFrom(hits[0].text, re) })
  }
  return out.sort((a, b) => b.count - a.count)
}

function stats(reviews: ReviewItem[]) {
  const rated = reviews.filter((r) => r.rating != null)
  return {
    recentAvg: rated.length ? Math.round((rated.reduce((s, r) => s + r.rating!, 0) / rated.length) * 10) / 10 : null,
    ownerReplyRate: reviews.length ? reviews.filter((r) => r.ownerReplied).length / reviews.length : null,
    read: reviews.length
  }
}

export function rulesInsights(reviews: ReviewItem[]): ReviewInsights {
  // Complaints from 1–3 star reviews; praise from 4–5 star ones (or unrated text).
  const complaints = themes(reviews, COMPLAINTS, (r) => (r.rating ?? 3) <= 3)
  const praise = themes(reviews, PRAISE, (r) => (r.rating ?? 5) >= 4).slice(0, 4)
  const s = stats(reviews)
  const low = reviews.filter((r) => r.rating != null && r.rating <= 3).length
  const summary = !reviews.length
    ? 'No reviews to read.'
    : `${s.read} recent review${s.read === 1 ? '' : 's'}${s.recentAvg != null ? `, ${s.recentAvg} stars on average` : ''}; ${low ? `${low} unhappy` : 'no unhappy ones'}${complaints[0] ? ` — mostly about ${complaints[0].theme.toLowerCase()}` : ''}.`
  return { complaints, praise, summary, ...s, generatedBy: 'rules' }
}

/** AI themes when the AI is on and there are enough reviews; rules otherwise. */
export async function reviewInsights(name: string, category: string | null, reviews: ReviewItem[]): Promise<ReviewInsights> {
  const rules = rulesInsights(reviews)
  if (reviews.filter((r) => r.text).length < 3 || !(await aiActive())) return rules
  try {
    const ai = await callJson({
      label: `review insights for ${name}`,
      parts: [{ text: reviewThemesPrompt(name, category, reviews.filter((r) => r.text)) }],
      schema: ReviewThemes,
      jsonSchema: reviewThemesJsonSchema
    })
    return { ...rules, complaints: ai.complaints, praise: ai.praise, summary: ai.summary, generatedBy: 'ai' }
  } catch (err) {
    log.warn(`Review insights by AI failed for ${name}; using rules`, (err as Error).message)
    return rules
  }
}
