// Money on screen, in the agency's currency (Settings → Agency profile). India / INR by default.
import { useEffect, useState } from 'react'
import { DEFAULT_CURRENCY, currencySymbol, formatMoney, formatMoneyShort } from '@shared/money'
import { api } from '@/lib/api'

let current = DEFAULT_CURRENCY
const listeners = new Set<(c: string) => void>()
let loaded = false
function load() {
  if (loaded) return
  loaded = true
  const set = (c: string) => {
    current = (c || DEFAULT_CURRENCY).toUpperCase()
    listeners.forEach((l) => l(current))
  }
  void api.settings.get().then((s) => set(s.agency.currency))
  api.settings.onChange((s) => set(s.agency.currency))
}

export function useMoney() {
  load()
  const [currency, setCurrency] = useState(current)
  useEffect(() => {
    listeners.add(setCurrency)
    return () => void listeners.delete(setCurrency)
  }, [])
  return {
    currency,
    symbol: currencySymbol(currency),
    fmt: (n: number) => formatMoney(n, currency),
    short: (n: number) => formatMoneyShort(n, currency)
  }
}
