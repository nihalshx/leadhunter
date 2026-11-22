// Daily self-test ("canary", R10.3): reads one well-known place and checks the answer looks
// right. If it fails, the owner hears about it (desktop + Telegram) before customers notice,
// and before a release. Other features add their own checks (Ad Library, Instagram).

import { getDb } from './db'
import { log } from './logger'
import { selectorsVersion } from './scrapers/selectors'
import { enqueue, localDay, registerTask } from './tasks/queue'

export interface SelfTestCheck {
  name: string
  run: () => Promise<{ ok: boolean; detail: string } | null> // null = skipped (e.g. not logged in)
}
export interface SelfTestResult {
  at: string
  ok: boolean
  selectorsVersion: number
  results: { name: string; ok: boolean; detail: string }[]
}

const checks: SelfTestCheck[] = []
export function registerSelfTestCheck(c: SelfTestCheck): void {
  if (!checks.some((x) => x.name === c.name)) checks.push(c)
}

/** A famous place whose page is stable. */
export const CANARY_PLACE = { url: 'https://www.google.com/maps/place/Taj+Mahal/data=!4m7!3m6!1s0x39747121d702ff6d:0xdd2ae4803f767dde!8m2!3d27.1751448!4d78.0421422!16zL20vMGw4Y2I!19sChIJbf8C1yFxdDkR3n12P4DkKt0', name: /taj mahal/i }

registerSelfTestCheck({
  name: 'Google Maps place page',
  run: async () => {
    const { readPlacePage } = await import('./scrapers/maps')
    const d = await readPlacePage(CANARY_PLACE.url)
    if (!d) return { ok: false, detail: 'The place page could not be read.' }
    const problems: string[] = []
    if (!CANARY_PLACE.name.test(d.name || '')) problems.push(`name was “${d.name || 'empty'}”`)
    if (d.rating == null) problems.push('no rating')
    return problems.length ? { ok: false, detail: `Unexpected answer: ${problems.join(', ')}.` } : { ok: true, detail: `${d.name}, rated ${d.rating}` }
  }
})

const KEY = 'selftest_last'
export function lastSelfTest(): SelfTestResult | null {
  const v = getDb().prepare('SELECT value FROM settings WHERE key = ?').pluck().get(KEY) as string | undefined
  try {
    return v ? (JSON.parse(v) as SelfTestResult) : null
  } catch {
    return null
  }
}

type Alert = (title: string, body: string) => void
let alert: Alert = () => {}
export function setSelfTestAlert(fn: Alert): void {
  alert = fn
}

export async function runSelfTest(): Promise<SelfTestResult> {
  const results: SelfTestResult['results'] = []
  for (const c of checks) {
    try {
      const r = await c.run()
      if (r) results.push({ name: c.name, ...r })
    } catch (err) {
      results.push({ name: c.name, ok: false, detail: (err as Error).message })
    }
  }
  const out: SelfTestResult = { at: new Date().toISOString(), ok: results.every((r) => r.ok), selectorsVersion, results }
  getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(KEY, JSON.stringify(out))
  log[out.ok ? 'info' : 'warn'](`Self-test ${out.ok ? 'passed' : 'FAILED'}: ${results.map((r) => `${r.name}: ${r.ok ? 'OK' : r.detail}`).join('; ')}`)
  if (!out.ok) {
    const bad = results.filter((r) => !r.ok)
    alert('NextLead self-test failed', `${bad.map((r) => `${r.name}: ${r.detail}`).join(' ')} A site may have changed its layout; a fix usually follows within a day.`)
  }
  return out
}

export function registerSelfTestTask(): void {
  registerTask('selftest', { source: 'maps', run: async () => void (await runSelfTest()) })
}

/** Queue today's self-test (once a day). */
export function planSelfTest(): void {
  enqueue('selftest', { dedupeKey: `selftest:${localDay()}`, maxAttempts: 2 })
}
