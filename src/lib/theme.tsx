// Light / dark mode. The choice is saved in Settings (system / light / dark).

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { ThemeMode } from '@shared/settings'
import { api } from './api'

interface ThemeState {
  mode: ThemeMode
  isDark: boolean
  setMode: (mode: ThemeMode) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeState | null>(null)

const media = window.matchMedia('(prefers-color-scheme: dark)')

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>('system')
  const [systemDark, setSystemDark] = useState(media.matches)

  useEffect(() => {
    api.settings.get().then((s) => setModeState(s.theme))
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  const isDark = mode === 'dark' || (mode === 'system' && systemDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
  }, [isDark])

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next)
    void api.settings.save({ theme: next })
  }, [])

  const toggle = useCallback(() => setMode(isDark ? 'light' : 'dark'), [isDark, setMode])

  return <ThemeContext.Provider value={{ mode, isDark, setMode, toggle }}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
