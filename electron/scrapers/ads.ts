// Meta Ad Library and Google Ads Transparency (Feature 7c, R3): public pages, read in the hidden
// `persist:web` window under the browser lock, slowly. Never logs in, never solves a check: a
// login wall or check page stops and pauses that source.

import { getWindow, sleep } from './browser'
import { ADS } from './selectors'
import { withPartition } from '../tasks/lock'
import { bumpUsage } from '../tasks/queue'
import { earliestAdStart, parseAdLibraryText, parseTransparencyText } from '@shared/radar'

export class AdsCheckPageError extends Error {}

export interface AdPageResult {
  activeAds: number | null
  /** Earliest "Started running on" date seen (Ad Library only). */
  since: string | null
  url: string
  status: 'ok' | 'partial'
}

async function readText(url: string): Promise<{ text: string; finalUrl: string }> {
  return withPartition(
    'persist:web',
    async () => {
      const win = await getWindow('persist:web')
      try {
        await win.loadURL(url)
      } catch (err) {
        if (!String((err as Error)?.message ?? err).includes('ERR_ABORTED')) throw err
      }
      await sleep(ADS.waitMs + Math.round(Math.random() * 3000))
      const text = String((await win.webContents.executeJavaScript('document.body ? document.body.innerText : ""', true).catch(() => '')) ?? '')
      const finalUrl = win.webContents.getURL()
      await win.loadURL('about:blank').catch(() => undefined)
      return { text, finalUrl }
    },
    'Ad check'
  )
}

function stopOnCheck(text: string, finalUrl: string): void {
  const t = text.toLowerCase()
  if (/\/login|checkpoint|\/sorry\//.test(finalUrl) || ADS.checkTexts.some((x: string) => t.includes(x))) {
    throw new AdsCheckPageError('The ads page asked to log in or to prove it is human.')
  }
}

/** Active ads for a Facebook page name / handle or business name, in one country. */
export async function readAdLibrary(query: string, country: string): Promise<AdPageResult> {
  bumpUsage('adlibrary')
  const url = ADS.adLibraryUrl.replace('{country}', encodeURIComponent(country)).replace('{query}', encodeURIComponent(query))
  const { text, finalUrl } = await readText(url)
  const n = parseAdLibraryText(text)
  if (n == null) stopOnCheck(text, finalUrl)
  return { activeAds: n, since: n ? earliestAdStart(text) : null, url, status: n == null ? 'partial' : 'ok' }
}

/** Ads pointing to a website, in one country. */
export async function readAdsTransparency(domain: string, country: string): Promise<AdPageResult> {
  bumpUsage('adstransparency')
  const url = ADS.transparencyUrl.replace('{country}', encodeURIComponent(country)).replace('{domain}', encodeURIComponent(domain))
  const { text, finalUrl } = await readText(url)
  const n = parseTransparencyText(text)
  if (n == null) stopOnCheck(text, finalUrl)
  return { activeAds: n, since: null, url, status: n == null ? 'partial' : 'ok' }
}
