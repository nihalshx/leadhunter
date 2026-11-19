// Tell activity charts and streak counters to refresh (after a call is logged or a meeting recorded).
import { useEffect, useState } from 'react'
import type { ActivityData } from '@shared/activity'
import { api } from '@/lib/api'

const EVENT = 'nextlead:activity'
export const activityChanged = () => window.dispatchEvent(new Event(EVENT))

export function useActivity(weeks = 53): ActivityData | null {
  const [data, setData] = useState<ActivityData | null>(null)
  useEffect(() => {
    let alive = true
    const load = () => void api.activity.get(weeks).then((d) => alive && setData(d))
    load()
    window.addEventListener(EVENT, load)
    window.addEventListener('focus', load)
    const t = setInterval(load, 5 * 60_000)
    return () => {
      alive = false
      window.removeEventListener(EVENT, load)
      window.removeEventListener('focus', load)
      clearInterval(t)
    }
  }, [weeks])
  return data
}
