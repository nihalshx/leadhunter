// Scan-to-call: a QR code of the lead's number. Point your phone's camera at it and the phone
// dials (or opens WhatsApp with the message ready), so you can call from your own phone.

import { useEffect, useMemo, useRef, useState } from 'react'
import qrcode from 'qrcode-generator'
import { MessageCircle, Phone, QrCode as QrIcon, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui'

/** Black-on-white QR (always light, so every phone camera reads it). */
export function QrCode({ value, size = 168, className }: { value: string; size?: number; className?: string }) {
  const cells = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(value)
    q.make()
    const n = q.getModuleCount()
    const dark: [number, number][] = []
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) dark.push([c, r])
    return { n, dark }
  }, [value])
  const pad = 4 // the quiet zone QR readers need
  const total = cells.n + pad * 2
  return (
    <svg viewBox={`0 0 ${total} ${total}`} width={size} height={size} className={cn('rounded-lg bg-white', className)} shapeRendering="crispEdges" role="img" aria-label={`QR code: ${value}`}>
      <rect width={total} height={total} fill="#fff" />
      <path d={cells.dark.map(([x, y]) => `M${x + pad} ${y + pad}h1v1h-1z`).join('')} fill="#111" />
    </svg>
  )
}

/** "Scan to call" button with a small panel: a Call QR and (for mobiles) a WhatsApp QR. */
export function ScanToCall({
  e164,
  display,
  whatsappText,
  mobile,
  size = 'md',
  label = true,
  open: openProp,
  onOpenChange
}: {
  e164: string
  display: string
  whatsappText?: string | null
  mobile: boolean
  size?: 'sm' | 'md'
  label?: boolean
  open?: boolean
  onOpenChange?: (v: boolean) => void
}) {
  const [own, setOwn] = useState(false)
  const open = openProp ?? own
  const setOpen = (v: boolean) => (onOpenChange ? onOpenChange(v) : setOwn(v))
  const [kind, setKind] = useState<'call' | 'whatsapp'>('call')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  useEffect(() => {
    if (!open) setKind('call')
  }, [open])
  const wa = `https://wa.me/${e164.replace('+', '')}${whatsappText ? `?text=${encodeURIComponent(whatsappText)}` : ''}`
  const value = kind === 'call' ? `tel:${e164}` : wa
  return (
    <div className="relative" ref={box}>
      <Button variant="outline" size={size === 'sm' ? 'sm' : undefined} onClick={() => setOpen(!open)} title="Show a QR code: scan it with your phone to call">
        <QrIcon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} /> {label && 'Scan to call'}
      </Button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-2 w-64 rounded-2xl border bg-card p-4 shadow-[var(--shadow-pop)]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex rounded-lg bg-muted p-0.5 text-xs font-medium">
              <button type="button" onClick={() => setKind('call')} className={cn('flex items-center gap-1 rounded-md px-2.5 py-1', kind === 'call' ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
                <Phone className="h-3 w-3" /> Call
              </button>
              {mobile && (
                <button type="button" onClick={() => setKind('whatsapp')} className={cn('flex items-center gap-1 rounded-md px-2.5 py-1', kind === 'whatsapp' ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
                  <MessageCircle className="h-3 w-3" /> WhatsApp
                </button>
              )}
            </div>
            <button type="button" onClick={() => setOpen(false)} className="text-muted-foreground hover:text-foreground" aria-label="Close">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex justify-center rounded-xl border bg-white p-2">
            <QrCode value={value} size={200} />
          </div>
          <div className="mt-3 text-center text-sm font-semibold tabular-nums">{display}</div>
          <p className="mt-1 text-center text-xs text-muted-foreground">
            {kind === 'call' ? 'Point your phone’s camera here, then tap the number to call.' : 'Scan to open WhatsApp on your phone with the message ready.'}
          </p>
        </div>
      )}
    </div>
  )
}
