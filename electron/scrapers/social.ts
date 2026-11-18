// Find social-media links (and their handles) among the links on a web page.

import type { SocialLink, SocialPlatform } from '@shared/website'

interface Rule {
  platform: SocialPlatform
  host: RegExp
  /** Returns the handle, or null if this link isn't a profile (share buttons, posts…). */
  handle: (u: URL) => string | null
}

const first = (u: URL) => u.pathname.split('/').filter(Boolean)[0] ?? ''
const segs = (u: URL) => u.pathname.split('/').filter(Boolean)

const RULES: Rule[] = [
  {
    platform: 'instagram',
    host: /(^|\.)instagram\.com$|(^|\.)instagr\.am$/,
    handle: (u) => {
      const h = first(u)
      return h && !/^(p|reel|reels|tv|explore|accounts|stories|direct|about|developer|legal)$/i.test(h) ? h.replace(/^@/, '') : null
    }
  },
  {
    platform: 'facebook',
    host: /(^|\.)(facebook|fb)\.com$|(^|\.)fb\.me$/,
    handle: (u) => {
      const s = segs(u)
      if (!s.length) return null
      if (/^(sharer|sharer\.php|share|share\.php|dialog|plugins|tr|login|privacy|policies|help|events|watch|photo\.php|story\.php|hashtag|groups)$/i.test(s[0])) return null
      if (s[0] === 'profile.php') return u.searchParams.get('id')
      if (s[0] === 'pages' && s.length >= 2) return s[s.length - 1]
      if (s[0] === 'p' && s[1]) return s[1] // newer page links: facebook.com/p/Name-12345/
      return s[0]
    }
  },
  {
    platform: 'linkedin',
    host: /(^|\.)linkedin\.com$/,
    handle: (u) => {
      const s = segs(u)
      return s.length >= 2 && /^(company|in|school|showcase)$/i.test(s[0]) ? s[1] : null
    }
  },
  {
    platform: 'x',
    host: /(^|\.)(twitter|x)\.com$/,
    handle: (u) => {
      const h = first(u)
      return h && !/^(intent|share|home|search|hashtag|i|login|privacy|tos|explore|settings)$/i.test(h) ? h.replace(/^@/, '') : null
    }
  },
  {
    platform: 'youtube',
    host: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/,
    handle: (u) => {
      const s = segs(u)
      if (!s.length) return null
      if (s[0].startsWith('@')) return s[0]
      if (/^(channel|c|user)$/i.test(s[0]) && s[1]) return s[1]
      return null // single videos / embeds are not the channel
    }
  },
  {
    platform: 'tiktok',
    host: /(^|\.)tiktok\.com$/,
    handle: (u) => (first(u).startsWith('@') ? first(u) : null)
  },
  {
    platform: 'whatsapp',
    host: /(^|\.)wa\.me$|(^|\.)whatsapp\.com$/,
    handle: (u) => {
      if (/wa\.me$/.test(u.hostname)) return first(u).replace(/\D/g, '') || null
      const phone = u.searchParams.get('phone')
      if (phone) return phone.replace(/\D/g, '') || null
      if (u.hostname.startsWith('chat.')) return first(u) || null
      return null
    }
  }
]

export function classifySocial(href: string, base?: string): SocialLink | null {
  let u: URL
  try {
    u = new URL(href, base)
  } catch {
    return null
  }
  if (!/^https?:$/.test(u.protocol)) return null
  const host = u.hostname.toLowerCase().replace(/^(www|m|mobile|web)\./, '')
  for (const rule of RULES) {
    if (!rule.host.test(host)) continue
    const handle = rule.handle(u)
    if (!handle) return null
    const clean = `${u.protocol}//${u.hostname.replace(/^(m|mobile|web)\./, 'www.')}${u.pathname.replace(/\/+$/, '')}${
      rule.platform === 'whatsapp' || u.pathname.endsWith('profile.php') ? u.search : ''
    }`
    return { platform: rule.platform, url: clean, handle: decodeURIComponent(handle) }
  }
  return null
}

/** Unique social profiles from a list of hrefs (one entry per platform + handle). */
export function extractSocials(hrefs: string[], base?: string): SocialLink[] {
  const out: SocialLink[] = []
  for (const href of hrefs) {
    const s = classifySocial(href, base)
    if (!s) continue
    // WhatsApp numbers: "9446336766" and "919446336766" are the same number.
    const keyOf = (x: SocialLink) => (x.platform === 'whatsapp' && x.handle ? x.handle.slice(-10) : (x.handle ?? x.url).toLowerCase())
    const key = keyOf(s)
    if (!out.some((o) => o.platform === s.platform && keyOf(o) === key)) out.push(s)
  }
  return out
}
