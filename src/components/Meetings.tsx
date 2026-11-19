// Home → today's meetings from the owner's calendar, linked to leads.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Circle, Video } from 'lucide-react'
import type { CalendarMeeting, CalendarStatus } from '@shared/calendar'
import { api } from '@/lib/api'
import { Card, CardBody } from '@/components/ui'
import { cn } from '@/lib/utils'
import { askToRecord, useRecorder } from '@/lib/meetingRecorder'

function time(m: CalendarMeeting) {
  if (m.allDay) return 'All day'
  const f = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  return m.end ? `${f(m.start)} – ${f(m.end)}` : f(m.start)
}

export function MeetingsCard() {
  const [st, setSt] = useState<CalendarStatus | null>(null)
  const [list, setList] = useState<CalendarMeeting[] | null>(null)

  useEffect(() => {
    let alive = true
    const load = async () => {
      const s = await api.calendar.status()
      if (!alive) return
      setSt(s)
      if (s.connected) {
        const m = await api.calendar.meetings()
        if (alive) setList(m)
      }
    }
    void load()
    const t = setInterval(load, 10 * 60_000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  const rec = useRecorder()
  if (!st?.connected || !list) return null
  const now = Date.now()
  return (
    <Card className="mb-6">
      <CardBody>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <CalendarDays className="h-4 w-4" /> Today's meetings{st.source ? ` · ${st.source}` : ''}
          </div>
          {st.error && <span className="text-xs text-danger">{st.error}</span>}
        </div>
        {list.length === 0 ? (
          <div className="text-sm text-muted-foreground">No meetings in your calendar today.</div>
        ) : (
          <ul className="divide-y">
            {list.map((m, i) => {
              const past = !m.allDay && new Date(m.end ?? m.start).getTime() < now
              return (
                <li key={i} className={cn('flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm', past && 'opacity-50')}>
                  <span className="w-36 shrink-0 tabular-nums text-muted-foreground">{time(m)}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{m.title}</span>
                  {m.lead ? (
                    <Link to={`/leads/${m.lead.id}`} className="truncate text-link hover:underline" title={`Matched by ${m.lead.matchedBy}`}>
                      {m.lead.name}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">Not linked to a lead</span>
                  )}
                  {!past && (
                    <button
                      type="button"
                      disabled={rec.phase !== 'idle'}
                      onClick={() => askToRecord({ businessId: m.lead?.id ?? null, businessName: m.lead?.name ?? null, title: m.title })}
                      className="inline-flex items-center gap-1 text-xs text-link hover:underline disabled:opacity-50"
                    >
                      <Circle className="h-3 w-3 fill-current text-danger" /> Record
                    </button>
                  )}
                  {m.joinUrl && (
                    <a href={m.joinUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-link hover:underline">
                      <Video className="h-3.5 w-3.5" /> Join
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}
