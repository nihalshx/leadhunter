// Getting started: which setup steps are done (for the first-run guide and the Home checklist).

import { getDb } from './db'
import { getSettings } from './settings'
import { aiActive } from './ai/client'
import { instagramLoggedIn } from './scrapers/instagram'
import { googleSignedIn } from './scrapers/reviews'
import type { ChecklistItem, OnboardingStatus } from '@shared/onboarding'

export async function onboardingStatus(): Promise<OnboardingStatus> {
  const s = getSettings()
  const db = getDb()
  const n = (sql: string) => (db.prepare(sql).pluck().get() as number) ?? 0
  const a = s.agency
  const safe = async (f: () => Promise<boolean>) => {
    try {
      return await f()
    } catch {
      return false
    }
  }
  const items: ChecklistItem[] = [
    {
      key: 'profile',
      label: 'Add your agency profile',
      done: !!(a.agencyName.trim() && a.ownerName.trim() && (a.phone.trim() || a.email.trim())),
      optional: false,
      hint: 'Your name and agency go into call openers, WhatsApp messages and proposals.',
      to: '/settings?tab=Agency%20profile'
    },
    {
      key: 'prices',
      label: 'Set your service prices',
      done: a.services.some((x) => x.startingPrice.trim()),
      optional: false,
      hint: 'Starting prices fill in your proposals.',
      to: '/settings?tab=Agency%20profile'
    },
    {
      key: 'ai',
      label: 'Turn on AI (free options)',
      done: await safe(aiActive),
      optional: true,
      hint: 'Better pitches and website / poster reviews. Without AI, templates are used.',
      to: '/settings?tab=AI%20models'
    },
    {
      key: 'instagram',
      label: 'Log in to Instagram (spare account)',
      done: await safe(instagramLoggedIn),
      optional: true,
      hint: 'Needed to check how active a lead’s Instagram is.',
      to: '/settings?tab=Instagram'
    },
    {
      key: 'google',
      label: 'Log in to Google for reviews (spare account)',
      done: await safe(googleSignedIn),
      optional: true,
      hint: 'Google shows reviews only when signed in.',
      to: '/settings?tab=Google%20reviews'
    },
    { key: 'search', label: 'Run your first search', done: n('SELECT COUNT(*) FROM searches') > 0, optional: false, hint: 'A niche and an area, e.g. Dental clinics in Kakkanad.', to: '/search' },
    {
      key: 'review',
      label: 'Approve your first leads on Review',
      done: n("SELECT COUNT(*) FROM lead_decisions WHERE source = 'owner'") > 0,
      optional: false,
      hint: 'New leads wait there: A = approve, S = skip, X = never pitch.',
      to: '/review'
    },
    { key: 'call', label: 'Log your first call', done: n('SELECT COUNT(*) FROM call_logs') > 0, optional: false, hint: 'Call Tracker: call, then press what happened.', to: '/calls' },
    {
      key: 'buddy',
      label: 'Make the buddy yours',
      done: (() => {
        const m = s.mascot?.list.find((x) => x.id === s.mascot.activeId) ?? s.mascot?.list[0]
        return !s.mascot?.enabled || !m || m.name !== 'Nexi' || m.shapeId !== 'sprout' || m.color !== 'theme'
      })(),
      optional: true,
      hint: 'Give it a name, a shape and a colour (Settings → Appearance).',
      to: '/settings?tab=Appearance'
    },
    {
      key: 'backup',
      label: 'Keep automatic backups on',
      done: s.backup.auto,
      optional: false,
      hint: 'A copy of your data every day, in Documents → NextLead backups.',
      to: '/settings?tab=Data'
    }
  ]
  return { items, done: items.filter((i) => i.done).length, total: items.length, leads: n('SELECT COUNT(*) FROM businesses') }
}
