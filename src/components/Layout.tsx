import { AgentButton } from '@/pages/Agent'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'
import { UpdateBanner } from './Updates'
import { RecordingBar, RecordMeetingDialog } from './MeetingRecording'
import { ReviewRunPill } from './Reviews'
import { FirstRunGuide } from './Onboarding'
import { api } from '@/lib/api'
import {
  FileSpreadsheet,
  Mic,
  Home,
  ListChecks,
  MessageSquare,
  Moon,
  PhoneCall,
  Repeat,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  Flame,
  Kanban, ClipboardCheck, CalendarDays, NotebookPen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/lib/theme'
import { useAiMode } from '@/lib/aiMode'
import { Logo } from './Logo'
import { useActivity } from '@/lib/activity'
import { useJobs } from '@/lib/useJobs'

type Item = { to: string; label: string; icon: typeof Home; end?: boolean }
const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Today',
    items: [
      { to: '/', label: 'Home', icon: Home, end: true },
      { to: '/review', label: 'Review', icon: ClipboardCheck },
      { to: '/calls', label: 'Call Tracker', icon: PhoneCall },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
      { to: '/notes', label: 'Notes', icon: NotebookPen },
      { to: '/ask', label: 'Agent', icon: MessageSquare }
    ]
  },
  {
    title: 'Find',
    items: [
      { to: '/search', label: 'New Search', icon: Search },
      { to: '/jobs', label: 'Jobs', icon: ListChecks },
      { to: '/schedules', label: 'Schedules', icon: Repeat }
    ]
  },
  {
    title: 'Work',
    items: [
      { to: '/leads', label: 'Leads', icon: Users },
      { to: '/pipeline', label: 'Pipeline', icon: Kanban },
      { to: '/meetings', label: 'Meetings', icon: Mic },
      { to: '/export', label: 'Export', icon: FileSpreadsheet }
    ]
  }
]

function NavItem({ to, label, icon: Icon, end, badge }: Item & { badge?: React.ReactNode }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-lg px-3 py-[7px] text-sm font-medium transition-colors',
          isActive
            ? 'bg-card text-foreground shadow-[var(--shadow-card)] ring-1 ring-border/80'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('h-[17px] w-[17px] shrink-0', isActive ? 'text-foreground' : 'text-muted-foreground group-hover:text-foreground')} />
          <span className="flex-1 truncate">{label}</span>
          {badge}
        </>
      )}
    </NavLink>
  )
}

/** Follow-ups due (red when some are overdue), for the Call Tracker item. */
function useDueCount() {
  const [due, setDue] = useState<{ n: number; overdue: boolean }>({ n: 0, overdue: false })
  useEffect(() => {
    let alive = true
    const load = () =>
      void Promise.all([api.dashboard.get(), api.sequences.tasks()]).then(
        ([d, tasks]) => alive && setDue({ n: d.today.overdue + d.today.dueToday + tasks.length, overdue: d.today.overdue > 0 })
      )
    load()
    window.addEventListener('nextlead:activity', load)
    window.addEventListener('focus', load)
    const t = setInterval(load, 60_000)
    return () => {
      alive = false
      window.removeEventListener('nextlead:activity', load)
      window.removeEventListener('focus', load)
      clearInterval(t)
    }
  }, [])
  return due
}

export function Layout() {
  const { isDark, toggle } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  // The tray menu and notifications open screens (e.g. Call Tracker).
  useEffect(() => api.app.onNavigate((route) => navigate(route)), [navigate])
  const activity = useActivity(4)
  const due = useDueCount()
  const jobs = useJobs()
  const running = jobs.some((j) => j.status === 'running' || j.status === 'queued')
  const badges: Record<string, React.ReactNode> = {
    '/calls': due.n > 0 && (
      <span className={cn('min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-bold tabular-nums', due.overdue ? 'bg-danger text-white' : 'bg-foreground text-background')}>{due.n}</span>
    ),
    '/jobs': running && <span className="h-2 w-2 rounded-full bg-success" title="A search is running" />
  }
  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r bg-sidebar">
        <div className="px-5 pt-5 pb-3">
          <Logo className="h-7 w-auto" />
          <div className="mt-1 pl-0.5 text-[11px] font-medium text-muted-foreground">by Codifykit</div>
        </div>
        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pt-2">
          {GROUPS.map((g) => (
            <div key={g.title} className="flex flex-col gap-0.5">
              <div className="label-caps px-3 pb-1">{g.title}</div>
              {g.items.map((item) => (
                <NavItem key={item.to} {...item} badge={badges[item.to]} />
              ))}
            </div>
          ))}
        </nav>
        {activity && (
          <NavLink to="/" className="mx-3 mb-2 flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-sm shadow-[var(--shadow-card)] hover:bg-muted" title="Days in a row with at least one call or meeting">
            <Flame className={cn('h-4 w-4', activity.currentStreak > 0 ? 'text-orange-500' : 'text-muted-foreground')} />
            <span className="flex-1">
              <span className="font-semibold tabular-nums">{activity.currentStreak}-day streak</span>
              <span className="block text-[11px] text-muted-foreground">{activity.todayCount > 0 ? `${activity.todayCount} today · keep going` : activity.currentStreak > 0 ? 'Make a call today to keep it' : 'Make a call to start one'}</span>
            </span>
          </NavLink>
        )}
        <div className="flex flex-col gap-0.5 border-t px-3 py-3">
          <AiModeSwitch />
          <NavItem to="/settings" label="Settings" icon={Settings} />
          <button
            type="button"
            onClick={toggle}
            className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {isDark ? 'Light mode' : 'Dark mode'}
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <RecordingBar />
        <UpdateBanner />
        <div className={cn('mx-auto px-8 py-8', location.pathname === '/pipeline' ? 'max-w-none' : 'max-w-[1360px]')}>
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
      <RecordMeetingDialog />
      <ReviewRunPill />
      <FirstRunGuide />
      {location.pathname !== '/ask' && <AgentButton />}
    </div>
  )
}

/** AI mode on/off, always visible in the sidebar. */
function AiModeSwitch() {
  const { enabled, hasKey, setEnabled } = useAiMode()
  const title = !hasKey
    ? 'No AI model connected yet — add one in Settings → AI models. Until then the app uses templates.'
    : enabled
      ? 'AI mode is on: AI reviews websites and Instagram posters and writes pitches. Click to switch off (templates only, no AI requests).'
      : 'AI mode is off: rules and templates only, no AI requests. Click to switch on.'
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      title={title}
      onClick={() => setEnabled(!enabled)}
      className="flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Sparkles className={cn('h-4 w-4', enabled && hasKey && 'text-primary')} />
      <span className="flex-1 text-left">
        AI mode
        {!hasKey && <span className="block text-[11px] font-normal">no key yet</span>}
      </span>
      <span className={cn('relative h-5 w-9 shrink-0 rounded-full transition-colors', enabled ? 'bg-primary' : 'bg-input')}>
        <span className={cn('absolute top-0.5 left-0.5 h-4 w-4 rounded-full shadow transition-transform', enabled ? 'translate-x-4 bg-primary-foreground' : 'bg-white')} />
      </span>
    </button>
  )
}
