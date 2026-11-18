// Small OpenStreetMap preview of the chosen search area.

import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { BBox } from '@shared/jobs'

export function MapPreview({ lat, lng, bbox }: { lat: number; lng: number; bbox: BBox }) {
  const ref = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const layer = useRef<L.LayerGroup | null>(null)

  useEffect(() => {
    if (!ref.current || map.current) return
    map.current = L.map(ref.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors'
    }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => {
      map.current?.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    if (!map.current || !layer.current) return
    const [s, n, w, e] = bbox
    layer.current.clearLayers()
    const bounds = L.latLngBounds([s, w], [n, e])
    L.rectangle(bounds, { color: '#4f46e5', weight: 2, fillOpacity: 0.08 }).addTo(layer.current)
    L.circleMarker([lat, lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#4f46e5', fillOpacity: 1 }).addTo(layer.current)
    map.current.fitBounds(bounds.pad(0.15), { maxZoom: 15 })
  }, [lat, lng, bbox])

  return <div ref={ref} className="h-64 w-full overflow-hidden rounded-lg border" />
}
