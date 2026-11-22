// Remote selector updates (R10.1). When Google or Instagram change their pages, a fixed
// `selectors.json` is published next to the installers (GitHub Releases). Every installed app
// checks for it on start and every 6 hours, and uses it only if:
//  - its Ed25519 signature matches the public key built into the app (nobody else can publish one),
//  - its version is newer than what the app already uses, and
//  - this app version is new enough for it (minAppVersion).
// Otherwise the built-in selectors stay. A verified file is kept on disk for the next start.

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app, net } from 'electron'
import { log } from '../logger'
import { applySelectorPack, builtinSelectorsVersion, selectorsVersion, type SelectorPack } from './selectors'

/** Public half of the signing key. The private half is the GitHub secret SELECTORS_SIGNING_KEY. */
export const SELECTORS_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA1jEhaCW4C6fg0I2NIPItRo2BrS2XV31PQnykLScy8T4=
-----END PUBLIC KEY-----
`

const BASE = (process.env.NEXTLEAD_SELECTORS_URL || 'https://github.com/nihalshx/nextlead-releases/releases/latest/download/').replace(/\/?$/, '/')

export function verifySignature(jsonText: string, signatureB64: string, publicKeyPem = SELECTORS_PUBLIC_KEY): boolean {
  try {
    return crypto.verify(null, Buffer.from(jsonText, 'utf8'), crypto.createPublicKey(publicKeyPem), Buffer.from(signatureB64.trim(), 'base64'))
  } catch {
    return false
  }
}

/** 1.10.0 > 1.9.3 */
export function versionAtLeast(have: string, need: string): boolean {
  const a = have.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  const b = need.split(/[.-]/).map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0)
  return true
}

export type PackCheck = { ok: true; pack: SelectorPack } | { ok: false; reason: string }

/** Everything that must be true before a selector file is used. */
export function checkPack(jsonText: string, signatureB64: string, appVersion: string, currentVersion: number, publicKeyPem = SELECTORS_PUBLIC_KEY): PackCheck {
  if (!verifySignature(jsonText, signatureB64, publicKeyPem)) return { ok: false, reason: 'signature does not match' }
  let pack: SelectorPack
  try {
    pack = JSON.parse(jsonText) as SelectorPack
  } catch {
    return { ok: false, reason: 'not valid JSON' }
  }
  if (typeof pack.version !== 'number' || !pack.maps?.place || !pack.mapsFields || !pack.mapsUrl || !pack.instagram || !pack.reviews || !pack.ads)
    return { ok: false, reason: 'missing parts' }
  if (pack.version <= currentVersion) return { ok: false, reason: `not newer (v${pack.version})` }
  if (pack.minAppVersion && !versionAtLeast(appVersion, pack.minAppVersion)) return { ok: false, reason: `needs NextLead ${pack.minAppVersion}` }
  return { ok: true, pack }
}

const dir = () => path.join(app.getPath('userData'), 'selectors')

function use(jsonText: string, sig: string, from: string): boolean {
  const r = checkPack(jsonText, sig, app.getVersion(), selectorsVersion)
  if (!r.ok) {
    log.info(`Selector file from ${from} not used: ${r.reason}`)
    return false
  }
  try {
    applySelectorPack(r.pack)
  } catch (err) {
    log.warn(`Selector file from ${from} could not be applied`, err)
    return false
  }
  log.info(`Using selectors v${r.pack.version} (${from}; built-in v${builtinSelectorsVersion})`)
  return true
}

function loadSaved(): void {
  try {
    const f = path.join(dir(), 'selectors.json')
    if (fs.existsSync(f)) use(fs.readFileSync(f, 'utf8'), fs.readFileSync(f + '.sig', 'utf8'), 'saved copy')
  } catch (err) {
    log.warn('Saved selector file unreadable', err)
  }
}

async function get(url: string): Promise<string | null> {
  const ctl = new AbortController()
  const t = setTimeout(() => ctl.abort(), 20_000)
  try {
    const res = await net.fetch(url, { signal: ctl.signal, cache: 'no-store' })
    return res.ok ? await res.text() : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

/** Look for a newer signed selector file. Returns true when a new one is now in use. */
export async function checkRemoteSelectors(): Promise<boolean> {
  const [json, sig] = await Promise.all([get(BASE + 'selectors.json'), get(BASE + 'selectors.json.sig')])
  if (!json || !sig) return false
  if (!use(json, sig, 'update')) return false
  fs.mkdirSync(dir(), { recursive: true })
  fs.writeFileSync(path.join(dir(), 'selectors.json'), json)
  fs.writeFileSync(path.join(dir(), 'selectors.json.sig'), sig)
  return true
}

let timer: NodeJS.Timeout | null = null
export function initRemoteSelectors(): void {
  loadSaved()
  if (process.env.NEXTLEAD_NO_SELECTOR_UPDATES) return
  setTimeout(() => void checkRemoteSelectors(), 30_000)
  timer = setInterval(() => void checkRemoteSelectors(), 6 * 3600_000)
}
export function stopRemoteSelectors(): void {
  if (timer) clearInterval(timer)
}
