// Screenshots and images live in <userData>/media, not in the database.
// The UI shows them through a private `lh-media://` address that can only read that folder.

import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { app, net, protocol } from 'electron'

export const MEDIA_SCHEME = 'lh-media'

/** Must run before the app is ready. */
export function registerMediaScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
  ])
}

export function mediaRoot(): string {
  return path.join(app.getPath('userData'), 'media')
}

/** Absolute path for a file inside the media folder (creating its folder). */
export function mediaPath(relative: string): string {
  const full = path.join(mediaRoot(), relative)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  return full
}

export function handleMediaProtocol(): void {
  protocol.handle(MEDIA_SCHEME, (request) => {
    const url = new URL(request.url)
    // lh-media://meetings/<file> = meeting recordings (kept outside the media cache, which can be cleared).
    const meetings = url.hostname === 'meetings'
    const root = meetings ? path.join(app.getPath('userData'), 'meetings') : mediaRoot()
    const relative = decodeURIComponent(meetings ? url.pathname : path.posix.join(url.hostname, url.pathname))
    const full = path.resolve(root, '.' + path.posix.sep + relative.replace(/^\/+/, ''))
    // Never serve anything outside the media folder.
    if (!full.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(full)) {
      return new Response('Not found', { status: 404 })
    }
    // NextLead's own screen reads meeting recordings with fetch() (offline transcription).
    return net.fetch(pathToFileURL(full).toString()).then((res) => {
      const headers = new Headers(res.headers)
      headers.set('access-control-allow-origin', '*')
      return new Response(res.body, { status: res.status, headers })
    })
  })
}

export function removeBusinessMedia(businessId: number): void {
  fs.rmSync(path.join(mediaRoot(), 'business', String(businessId)), { recursive: true, force: true })
}
