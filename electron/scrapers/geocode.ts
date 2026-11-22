// Turn a place name ("Kakkanad, Kochi") into coordinates + an area box,
// using OpenStreetMap Nominatim (free; max 1 request per second; needs an honest User-Agent).

import { app, net } from 'electron'
import type { BBox, GeocodeResult } from '@shared/jobs'
import { log } from '../logger'

const ENDPOINT = 'https://nominatim.openstreetmap.org/search'
let lastRequest = 0
let chain: Promise<unknown> = Promise.resolve()

export function nominatimUserAgent(): string {
  return `NextLead-Desktop/${app.getVersion()} (local business research app)`
}

async function politeFetch(url: string): Promise<Response> {
  const run = async () => {
    const wait = lastRequest + 1100 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastRequest = Date.now()
    return net.fetch(url, {
      headers: { 'User-Agent': nominatimUserAgent(), 'Accept-Language': 'en' }
    })
  }
  const next = chain.then(run, run)
  chain = next.catch(() => undefined)
  return next
}

interface NominatimItem {
  display_name: string
  lat: string
  lon: string
  boundingbox: [string, string, string, string]
  addresstype?: string
  type?: string
  address?: { country_code?: string }
}

async function nominatim(params: Record<string, string>): Promise<GeocodeResult[]> {
  const url = `${ENDPOINT}?${new URLSearchParams({ format: 'jsonv2', limit: '5', addressdetails: '1', ...params })}`
  const res = await politeFetch(url)
  if (!res.ok) {
    log.warn(`Geocoding failed: HTTP ${res.status}`)
    throw new Error(`The map service answered with an error (${res.status}). Try again in a minute.`)
  }
  const items = (await res.json()) as NominatimItem[]
  return items.map((it) => ({
    displayName: it.display_name,
    lat: Number(it.lat),
    lng: Number(it.lon),
    bbox: it.boundingbox.map(Number) as BBox,
    kind: it.addresstype || it.type || '',
    country: it.address?.country_code ? it.address.country_code.toUpperCase() : undefined
  }))
}

/**
 * Areas and towns come first: a plain search for "Kakkanad, Kochi" tends to return a
 * restaurant or office *in* Kakkanad. So we try, in order:
 *  1. towns/areas matching the whole text,
 *  2. towns/areas matching the first part ("Kakkanad"), preferring ones that mention the rest ("Kochi"),
 *  3. anything (roads, landmarks, buildings).
 */
const cache = new Map<string, GeocodeResult[]>()

export async function geocode(query: string): Promise<GeocodeResult[]> {
  const q = query.trim()
  if (!q) return []
  const cached = cache.get(q.toLowerCase())
  if (cached) return cached
  const results = await lookup(q)
  if (results.length) cache.set(q.toLowerCase(), results)
  return results
}

async function lookup(q: string): Promise<GeocodeResult[]> {
  const out: GeocodeResult[] = []
  const add = (list: GeocodeResult[]) => {
    for (const r of list) if (!out.some((o) => o.displayName === r.displayName)) out.push(r)
  }
  add(await nominatim({ q, featureType: 'settlement' }))
  const parts = q.split(',').map((p) => p.trim()).filter(Boolean)
  if (!out.length && parts.length > 1) {
    const rest = parts.slice(1).map((p) => p.toLowerCase())
    const found = await nominatim({ q: parts[0], featureType: 'settlement' })
    const score = (r: GeocodeResult) => rest.filter((p) => r.displayName.toLowerCase().includes(p)).length
    add(found.map((r, i) => ({ r, i })).sort((a, b) => score(b.r) - score(a.r) || a.i - b.i).map((x) => x.r))
  }
  if (out.length < 5) add(await nominatim({ q }))
  return out.slice(0, 6)
}

/** A square box of `radiusKm` around a point (for manually entered coordinates). */
export function bboxAround(lat: number, lng: number, radiusKm: number): BBox {
  const dLat = radiusKm / 111
  const dLng = radiusKm / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)))
  return [lat - dLat, lat + dLat, lng - dLng, lng + dLng]
}
