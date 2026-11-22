// The active mascot from Settings (live: updates when Settings are saved).
import { useEffect, useState } from 'react'
import { activeMascot, cleanMascot, type MascotConfig } from '@shared/mascot'
import { api } from '@/lib/api'

const pick = (s: Parameters<typeof activeMascot>[0]) => {
  const a = activeMascot(s)
  return a ? cleanMascot(a) : null
}

export function useMascot(): MascotConfig | null {
  const [m, setM] = useState<MascotConfig | null>(null)
  useEffect(() => {
    void api.settings.get().then((s) => setM(pick(s.mascot)))
    return api.settings.onChange((s) => setM(pick(s.mascot)))
  }, [])
  return m
}
