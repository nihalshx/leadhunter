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
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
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
    const relative = decodeURIComponent(path.posix.join(url.hostname, url.pathname))
    const full = path.resolve(mediaRoot(), relative)
    // Never serve anything outside the media folder.
    if (!full.startsWith(path.resolve(mediaRoot()) + path.sep) || !fs.existsSync(full)) {
      return new Response('Not found', { status: 404 })
    }
    return net.fetch(pathToFileURL(full).toString())
  })
}

export function removeBusinessMedia(businessId: number): void {
  fs.rmSync(path.join(mediaRoot(), 'business', String(businessId)), { recursive: true, force: true })
}
