// AI mode (on/off) shared by every screen. Off = rules and templates only, no AI requests.

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api } from './api'

interface AiModeState {
  /** The switch position. */
  enabled: boolean
  /** An AI provider is connected (key saved, or a local model). */
  hasKey: boolean
  /** AI will really be used: switch on and a key saved. */
  active: boolean
  setEnabled: (on: boolean) => Promise<void>
  refresh: () => Promise<void>
}

const AiModeContext = createContext<AiModeState | null>(null)

export function AiModeProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState(true)
  const [hasKey, setHasKey] = useState(false)

  const refresh = useCallback(async () => {
    const u = await api.ai.usage()
    setEnabledState(u.enabled)
    setHasKey(u.hasKey)
  }, [])

  useEffect(() => {
    void refresh()
    return api.settings.onChange((s) => setEnabledState(s.ai.enabled !== false))
  }, [refresh])

  const setEnabled = useCallback(async (on: boolean) => {
    setEnabledState(on)
    await api.settings.save({ ai: { enabled: on } })
  }, [])

  return (
    <AiModeContext.Provider value={{ enabled, hasKey, active: enabled && hasKey, setEnabled, refresh }}>{children}</AiModeContext.Provider>
  )
}

export function useAiMode(): AiModeState {
  const ctx = useContext(AiModeContext)
  if (!ctx) throw new Error('useAiMode must be used inside AiModeProvider')
  return ctx
}
