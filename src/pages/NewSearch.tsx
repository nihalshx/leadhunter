import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Building2, Crosshair, Loader2, MapPin, Play, Search, ShieldCheck, Store } from 'lucide-react'
import { BEST_LEADS_FILTERS, DEFAULT_FILTERS, type BBox, type GeocodeResult, type SearchArea, type SearchFilters } from '@shared/jobs'
import { BIG_COMPANY_FILTERS, BIG_COMPANY_NICHES } from '@shared/size'
import { api } from '@/lib/api'
import { useAiMode } from '@/lib/aiMode'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { MapPreview } from '@/components/MapPreview'
import { SourcePausedBanner } from '@/components/BackgroundWork'
import { Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Switch } from '@/components/ui'

const NICHE_SUGGESTIONS = [
  'Dental clinics', 'Restaurants', 'Cafes', 'Bakeries', 'Beauty salons', 'Spas', 'Gyms', 'Yoga studios',
  'Real estate agents', 'Interior designers', 'Architects', 'Car dealers', 'Car repair', 'Hotels',
  'Resorts', 'Travel agencies', 'Schools', 'Coaching centres', 'Clinics', 'Physiotherapy', 'Pharmacies',
  'Opticians', 'Jewellery shops', 'Boutiques', 'Furniture shops', 'Event planners', 'Wedding photographers',
  'Lawyers', 'Chartered accountants', 'Pet shops', 'Veterinary clinics', 'Hospitals', 'Supermarkets'
]

interface Place {
  name: string
  lat: number
  lng: number
  country?: string
  bbox: BBox
}

function bboxAround(lat: number, lng: number, km: number): BBox {
  const dLat = km / 111
  const dLng = km / (111 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)))
  return [lat - dLat, lat + dLat, lng - dLng, lng + dLng]
}

function spanKm(b: BBox): number {
  const mid = (b[0] + b[1]) / 2
  return Math.max(b[1] - b[0], (b[3] - b[2]) * Math.cos((mid * Math.PI) / 180)) * 111
}

export function NewSearchPage() {
  const toast = useToast()
  const navigate = useNavigate()
  // The first-run guide can open this screen with ?niche=…&location=… filled in.
  const [params] = useSearchParams()
  const [niche, setNiche] = useState(() => params.get('niche') ?? '')
  const [location, setLocation] = useState(() => params.get('location') ?? '')
  const [results, setResults] = useState<GeocodeResult[] | null>(null)
  const [place, setPlace] = useState<Place | null>(null)
  const [finding, setFinding] = useState(false)
  const [manual, setManual] = useState(false)
  const [manualLat, setManualLat] = useState('')
  const [manualLng, setManualLng] = useState('')
  const [manualKm, setManualKm] = useState('3')
  const [maxResults, setMaxResults] = useState(20)
  const [area, setArea] = useState<SearchArea>('normal')
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS)
  const [bestOnly, setBestOnly] = useState(true)
  // Who to look for: local businesses (quick small jobs) or big companies (bigger projects).
  const [target, setTarget] = useState<'local' | 'big'>(() => (params.get('target') === 'big' ? 'big' : 'local'))
  const best = target === 'big' ? BIG_COMPANY_FILTERS : BEST_LEADS_FILTERS
  function chooseTarget(t: 'local' | 'big') {
    setTarget(t)
    if (t === 'big') {
      setArea('wide')
      setFilters((f) => ({ ...f, onlyNoWebsite: false }))
    }
  }
  const [starting, setStarting] = useState(false)
  const [checkWebsites, setCheckWebsites] = useState(true)
  const [useAi, setUseAi] = useState(true)
  const aiMode = useAiMode()
  const aiKey = aiMode.active
  const [checkInstagram, setCheckInstagram] = useState(true)
  const [igLoggedIn, setIgLoggedIn] = useState<boolean | null>(null)
  useEffect(() => {
    api.instagram.status().then((s) => setIgLoggedIn(s.loggedIn))
  }, [])

  async function findLocation(e?: FormEvent) {
    e?.preventDefault()
    if (!location.trim()) return
    setFinding(true)
    setResults(null)
    setPlace(null)
    try {
      const found = await api.geocode.search(location)
      setResults(found)
      if (found.length) choose(found[0])
      else toast('No place found. Try adding the city, e.g. “Kakkanad, Kochi”.', 'error')
    } catch {
      toast('Could not reach the map service. Check your internet connection.', 'error')
    } finally {
      setFinding(false)
    }
  }

  function choose(r: GeocodeResult) {
    // Very small boxes (a single building) are widened to about 2 km around the point.
    const bbox = spanKm(r.bbox) < 1.5 ? bboxAround(r.lat, r.lng, 1) : r.bbox
    setPlace({ name: r.displayName, lat: r.lat, lng: r.lng, bbox, country: r.country })
  }

  function applyManual() {
    const lat = Number(manualLat)
    const lng = Number(manualLng)
    const km = Math.max(0.5, Number(manualKm) || 3)
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      toast('Please enter valid coordinates, e.g. 10.0159 and 76.3419', 'error')
      return
    }
    setPlace({ name: `${lat.toFixed(4)}, ${lng.toFixed(4)} (within ${km} km)`, lat, lng, bbox: bboxAround(lat, lng, km) })
  }

  async function start() {
    if (!niche.trim()) return toast('Type what kind of business to look for', 'error')
    if (!place) return toast('Find and confirm the location first', 'error')
    setStarting(true)
    try {
      await api.jobs.create({
        niche: niche.trim(),
        locationText: location.trim() || place.name,
        resolvedName: place.name,
        lat: place.lat,
        lng: place.lng,
        bbox: place.bbox,
        country: place.country,
        maxResults,
        area,
        stages: { website: checkWebsites, instagram: checkInstagram, ai: useAi && !!aiKey },
        filters: bestOnly ? { ...filters, ...best, minReviews: Math.max(filters.minReviews ?? 0, best.minReviews ?? 0) } : filters
      })
      navigate('/jobs')
    } catch (err) {
      toast(err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : 'Could not start', 'error')
    } finally {
      setStarting(false)
    }
  }

  const setFilter = <K extends keyof SearchFilters>(key: K, value: SearchFilters[K]) => setFilters((f) => ({ ...f, [key]: value }))
  const numOrNull = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v))

  return (
    <>
      <PageHeader
        title="New Search"
        description="Pick a type of business and an area. NextLead finds them on Google Maps."
        actions={
          <Button onClick={start} disabled={starting || !place || !niche.trim()}>
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start search
          </Button>
        }
      />
      <SourcePausedBanner />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="1. What and where" />
            <CardBody className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs font-medium">Looking for</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['local', Store, 'Local businesses', 'Shops, clinics, salons. Many small, quick jobs.'],
                      ['big', Building2, 'Big companies', 'Hospitals, colleges, builders, showrooms. Bigger projects.']
                    ] as const
                  ).map(([value, Icon, label, hint]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={target === value}
                      onClick={() => chooseTarget(value)}
                      className={cn('cursor-pointer rounded-lg border p-3 text-left', target === value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted')}
                    >
                      <div className="flex items-center gap-1.5 text-sm font-medium">
                        <Icon className="h-4 w-4" /> {label}
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
                    </button>
                  ))}
                </div>
              </div>
              <Field label="Type of business" hint={target === 'big' ? 'Pick a big-budget type, or type your own.' : 'Type anything, or pick a suggestion.'}>
                <Input list="niche-suggestions" placeholder={target === 'big' ? 'e.g. Multi-speciality hospitals' : 'e.g. Dental clinics'} value={niche} onChange={(e) => setNiche(e.target.value)} />
                <datalist id="niche-suggestions">
                  {(target === 'big' ? BIG_COMPANY_NICHES : NICHE_SUGGESTIONS).map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Field>

              {!manual ? (
                <form onSubmit={findLocation} className="space-y-1.5">
                  <span className="text-xs font-medium">Location</span>
                  <div className="flex gap-2">
                    <Input placeholder="e.g. Kakkanad, Kochi" value={location} onChange={(e) => setLocation(e.target.value)} />
                    <Button type="submit" variant="outline" disabled={finding || !location.trim()}>
                      {finding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Find
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <Field label="Latitude">
                    <Input value={manualLat} placeholder="10.0159" onChange={(e) => setManualLat(e.target.value)} />
                  </Field>
                  <Field label="Longitude">
                    <Input value={manualLng} placeholder="76.3419" onChange={(e) => setManualLng(e.target.value)} />
                  </Field>
                  <Field label="Radius (km)">
                    <Input value={manualKm} onChange={(e) => setManualKm(e.target.value)} />
                  </Field>
                  <Button variant="outline" className="col-span-3" onClick={applyManual}>
                    <Crosshair className="h-4 w-4" /> Use these coordinates
                  </Button>
                </div>
              )}
              <button
                type="button"
                className="cursor-pointer text-xs text-link hover:underline"
                onClick={() => {
                  setManual(!manual)
                  setPlace(null)
                }}
              >
                {manual ? 'Search by place name instead' : 'Enter coordinates manually instead'}
              </button>

              {results && results.length > 1 && !manual && (
                <div className="space-y-1">
                  <div className="text-xs font-medium">Did you mean…</div>
                  {results.map((r) => (
                    <button
                      key={`${r.lat},${r.lng}`}
                      type="button"
                      onClick={() => choose(r)}
                      className={cn(
                        'flex w-full cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-left text-xs hover:bg-muted',
                        place && place.lat === r.lat && place.lng === r.lng && 'border-primary ring-1 ring-primary'
                      )}
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{r.displayName}</span>
                    </button>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="2. How many" />
            <CardBody className="space-y-4">
              <Field label="Maximum results" hint="Start small (10–20) to try it out.">
                <Input
                  type="number"
                  min={1}
                  max={500}
                  value={maxResults}
                  onChange={(e) => setMaxResults(Math.max(1, Math.min(500, Number(e.target.value) || 1)))}
                />
              </Field>
              <div className="space-y-1.5">
                <span className="text-xs font-medium">Search area</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['normal', 'Normal', 'One search around the centre. Best for a neighbourhood.'],
                      ['wide', 'Wide (grid)', 'Splits the area into parts. For a whole city or 100+ results.']
                    ] as const
                  ).map(([value, label, hint]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setArea(value)}
                      className={cn(
                        'cursor-pointer rounded-lg border p-3 text-left',
                        area === value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted'
                      )}
                    >
                      <div className="text-sm font-medium">{label}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
                    </button>
                  ))}
                </div>
              </div>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Area preview" description={place ? place.name : 'Find a location to see it on the map.'} />
            <CardBody>
              {place ? (
                <MapPreview lat={place.lat} lng={place.lng} bbox={place.bbox} />
              ) : (
                <div className="flex h-64 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground">
                  <MapPin className="mr-2 h-4 w-4" /> No location yet
                </div>
              )}
              {place && <p className="mt-2 text-xs text-muted-foreground">Area: about {spanKm(place.bbox).toFixed(1)} km across</p>}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="3. Lead quality" description="Places that don't match are skipped. Closed businesses are always skipped." />
            <CardBody className="space-y-3">
              <div className={cn('flex items-start gap-3 rounded-lg border p-3.5', bestOnly ? 'border-foreground/25 bg-muted/60' : '')}>
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{target === 'big' ? 'Well-known companies only' : 'Best leads only'}</div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {target === 'big'
                      ? `Keeps only places with a phone number and at least ${best.minReviews} Google reviews: busy, well-known companies with money to spend. Each lead also gets a size: Big company, Mid-size or Small.`
                      : `Keeps only businesses with a phone number and at least ${best.minReviews} Google reviews, so every lead is a real, active business you can call. Turn off to also collect brand-new or unlisted places.`}
                  </p>
                </div>
                <Switch checked={bestOnly} onChange={setBestOnly} />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={filters.onlyNoWebsite} onChange={(e) => setFilter('onlyNoWebsite', e.target.checked)} />
                <span>
                  Only businesses <b>without</b> a website
                </span>
              </label>
              {!bestOnly && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={filters.hasPhoneOnly} onChange={(e) => setFilter('hasPhoneOnly', e.target.checked)} />
                  Only businesses with a phone number
                </label>
              )}
              <div className="grid grid-cols-3 gap-3">
                <Field label="At least reviews" hint={bestOnly ? `Empty = ${best.minReviews}` : 'e.g. 5 (empty = any)'}>
                  <Input value={filters.minReviews ?? ''} onChange={(e) => setFilter('minReviews', numOrNull(e.target.value))} />
                </Field>
                <Field label="Rating below" hint="e.g. 4.0 (empty = any)">
                  <Input value={filters.ratingBelow ?? ''} onChange={(e) => setFilter('ratingBelow', numOrNull(e.target.value))} />
                </Field>
                <Field label="Reviews below" hint="e.g. 50 (empty = any)">
                  <Input value={filters.reviewsBelow ?? ''} onChange={(e) => setFilter('reviewsBelow', numOrNull(e.target.value))} />
                </Field>
              </div>
              <Field label="Skip names containing" hint="Comma separated, e.g. hospital, government">
                <Input value={filters.excludeKeywords} onChange={(e) => setFilter('excludeKeywords', e.target.value)} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="4. Extra checks" />
            <CardBody className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={checkWebsites} onChange={(e) => setCheckWebsites(e.target.checked)} />
                <span>
                  <b>Website audit</b> — screenshots, mobile-friendly, speed, ads/pixels, emails and social links.
                  <span className="block text-xs text-muted-foreground">Takes about 20–40 seconds per website.</span>
                </span>
              </label>
              <label className={cn('flex items-start gap-2 text-sm', !aiKey && 'opacity-60')}>
                <input type="checkbox" className="mt-1" disabled={!aiKey} checked={useAi && !!aiKey} onChange={(e) => setUseAi(e.target.checked)} />
                <span>
                  <b>AI review</b> — AI rates each website's design and writes the call opener and WhatsApp message
                  in your pitch language.
                  <span className="block text-xs text-muted-foreground">
                    {!aiMode.enabled
                      ? 'AI mode is off (switch in the sidebar) — template pitches are used.'
                      : !aiMode.hasKey
                        ? 'Connect an AI model (free Gemini key works) in Settings → AI models to turn this on. Without it, template pitches are used.'
                        : 'Uses your free daily AI quota; if it runs out, templates are used and the rest can be done later.'}
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={checkInstagram} onChange={(e) => setCheckInstagram(e.target.checked)} />
                <span>
                  <b>Instagram audit</b> — followers, last post, posts per month and the latest 9 posts (for businesses whose
                  website links to Instagram).
                  <span className="block text-xs text-muted-foreground">
                    {igLoggedIn === false
                      ? 'Not logged in: links are saved but not checked. Log in with a spare account in Settings → Instagram.'
                      : '10–25 seconds per profile, with a daily limit, to keep your spare account safe.'}
                  </span>
                </span>
              </label>
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  )
}
