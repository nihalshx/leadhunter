import { AgentButton } from '@/pages/Agent'
import { Suspense, useEffect, useRef, useState } from 'react'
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
  Kanban, ClipboardCheck, CalendarDays, NotebookPen, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { CommandPalette, openPalette, type PaletteScreen } from './CommandPalette'
import { cn } from '@/lib/utils'
import { useTheme } from '@/lib/theme'
import { useAiMode } from '@/lib/aiMode'
import { Logo, LogoIcon } from './Logo'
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

function NavItem({ to, label, icon: Icon, end, badge, collapsed }: Item & { badge?: React.ReactNode; collapsed?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-center gap-2.5 rounded-lg py-[6px] text-[13.5px] font-medium transition-colors',
          collapsed ? 'justify-center px-0' : 'px-2.5',
          isActive ? 'bg-card text-foreground shadow-[var(--shadow-sheet)]' : 'text-foreground/65 hover:bg-foreground/[0.05] hover:text-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon className={cn('h-[17px] w-[17px] shrink-0', isActive ? 'text-foreground' : 'text-foreground/55 group-hover:text-foreground')} />
          {!collapsed && <span className="flex-1 truncate">{label}</span>}
          {collapsed ? badge && <span className="absolute top-0.5 right-1.5 scale-75">{badge}</span> : badge}
        </>
      )}
    </NavLink>
  )
}

const SCREENS: PaletteScreen[] = [
  ...GROUPS.flatMap((g) => g.items.map((i) => ({ to: i.to, label: i.label, icon: i.icon }))),
  { to: '/settings', label: 'Settings', icon: Settings, keywords: 'api key ai instagram backup scoring weights agency' }
]

const COLLAPSE_KEY = 'nextlead.sidebar.collapsed'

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
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === '1')
  useEffect(() => localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0'), [collapsed])
  // A new screen starts at the top (the scroll area is shared by all screens).
  const scroller = useRef<HTMLElement>(null)
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [location.pathname])
  const badges: Record<string, React.ReactNode> = {
    '/calls': due.n > 0 && (
      <span className={cn('min-w-5 rounded-full px-1.5 py-px text-center text-[11px] font-bold tabular-nums', due.overdue ? 'bg-danger text-white' : 'bg-foreground text-background')}>{due.n}</span>
    ),
    '/jobs': running && <span className="h-2 w-2 rounded-full bg-success ring-2 ring-success/25" title="A search is running" />
  }
  const wide = location.pathname === '/pipeline'
  return (
    <div className="flex h-full bg-canvas">
      <aside className={cn('flex shrink-0 flex-col transition-[width] duration-200', collapsed ? 'w-[68px]' : 'w-[232px]')}>
        <div className={cn('flex items-center pt-5 pb-4', collapsed ? 'justify-center px-2' : 'justify-between pr-2 pl-5')}>
          {collapsed ? (
            <LogoIcon className="h-7 w-7" />
          ) : (
            <div>
              <Logo className="h-[26px] w-auto" />
              <div className="mt-0.5 pl-0.5 text-[11px] font-medium text-muted-foreground">by Codifykit</div>
            </div>
          )}
        </div>
        <nav className={cn('flex flex-1 flex-col gap-5 overflow-y-auto pt-1', collapsed ? 'px-2.5' : 'px-3')}>
          {GROUPS.map((g) => (
            <div key={g.title} className="flex flex-col gap-0.5">
              {collapsed ? <div className="mx-auto mb-1 h-px w-5 bg-border" /> : <div className="px-2.5 pb-1 text-xs font-medium text-muted-foreground">{g.title}</div>}
              {g.items.map((item) => (
                <NavItem key={item.to} {...item} badge={badges[item.to]} collapsed={collapsed} />
              ))}
            </div>
          ))}
        </nav>
        {activity && !collapsed && (
          <NavLink to="/calls" className="mx-3 mb-2 flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm hover:bg-foreground/[0.05]" title="Days in a row with at least one call or meeting">
            <Flame className={cn('h-4 w-4', activity.currentStreak > 0 ? 'text-orange-500' : 'text-muted-foreground')} />
            <span className="flex-1 leading-tight">
              <span className="text-[13px] font-semibold tabular-nums">{activity.currentStreak}-day streak</span>
              <span className="block text-[11px] text-muted-foreground">{activity.todayCount > 0 ? `${activity.todayCount} today, keep going` : activity.currentStreak > 0 ? 'Make a call today to keep it' : 'Make a call to start one'}</span>
            </span>
          </NavLink>
        )}
        <div className={cn('flex flex-col gap-0.5 border-t border-foreground/[0.07] py-3', collapsed ? 'px-2.5' : 'px-3')}>
          <AiModeSwitch collapsed={collapsed} />
          <NavItem to="/settings" label="Settings" icon={Settings} collapsed={collapsed} />
          <div className={cn('flex', collapsed ? 'flex-col gap-0.5' : 'gap-1')}>
            <button
              type="button"
              onClick={toggle}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className={cn('flex flex-1 cursor-pointer items-center gap-2.5 rounded-lg py-[6px] text-[13.5px] font-medium text-foreground/65 hover:bg-foreground/[0.05] hover:text-foreground', collapsed ? 'justify-center' : 'px-2.5')}
            >
              {isDark ? <Sun className="h-[17px] w-[17px]" /> : <Moon className="h-[17px] w-[17px]" />}
              {!collapsed && (isDark ? 'Light mode' : 'Dark mode')}
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Show the menu' : 'Make the menu narrow'}
              aria-label={collapsed ? 'Show the menu' : 'Make the menu narrow'}
              className="flex cursor-pointer items-center justify-center rounded-lg px-2 py-[6px] text-foreground/55 hover:bg-foreground/[0.05] hover:text-foreground"
            >
              {collapsed ? <PanelLeftOpen className="h-[17px] w-[17px]" /> : <PanelLeftClose className="h-[17px] w-[17px]" />}
            </button>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col py-2 pr-2">
        <main ref={scroller} className="relative min-w-0 flex-1 overflow-y-auto rounded-[14px] bg-background shadow-[var(--shadow-sheet)]">
          <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border/70 bg-background/85 px-6 backdrop-blur-md">
            <button
              type="button"
              onClick={openPalette}
              className="flex h-9 w-full max-w-md cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 text-left text-[13px] text-muted-foreground transition-colors hover:border-input"
            >
              <Search className="h-4 w-4" />
              <span className="flex-1">Find a lead or jump to a screen…</span>
              <kbd className="rounded border bg-muted px-1.5 py-px font-sans text-[11px]">Ctrl K</kbd>
            </button>
            <div className="flex-1" />
            {due.n > 0 && location.pathname !== '/calls' && (
              <NavLink to="/calls" className={cn('hidden items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] font-semibold md:flex', due.overdue ? 'bg-danger/10 text-danger' : 'bg-muted text-foreground')}>
                <PhoneCall className="h-4 w-4" />
                {due.n} to call{due.overdue ? ', some overdue' : ''}
              </NavLink>
            )}
            {location.pathname !== '/search' && (
              <NavLink to="/search" className="flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13.5px] font-semibold text-primary-foreground hover:bg-primary/85">
                <Search className="h-4 w-4" />
                New search
              </NavLink>
            )}
          </div>
          <RecordingBar />
          <UpdateBanner />
          <div className={cn('mx-auto px-8 pt-7 pb-28', wide ? 'max-w-none' : 'max-w-[1320px]')}>
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<div className="h-40" aria-busy="true" />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
      <CommandPalette screens={SCREENS} />
      <RecordMeetingDialog />
      <ReviewRunPill />
      <FirstRunGuide />
      {location.pathname !== '/ask' && <AgentButton />}
    </div>
  )
}

/** AI mode on/off, always visible in the sidebar. */
function AiModeSwitch({ collapsed }: { collapsed?: boolean }) {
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
      className={cn('flex cursor-pointer items-center gap-2.5 rounded-lg py-[6px] text-[13.5px] font-medium text-foreground/65 hover:bg-foreground/[0.05] hover:text-foreground', collapsed ? 'justify-center' : 'px-2.5')}
    >
      <Sparkles className={cn('h-[17px] w-[17px]', enabled && hasKey ? 'text-foreground' : 'text-foreground/55')} />
      {!collapsed && (
        <>
          <span className="flex-1 text-left leading-tight">
            AI mode
            {!hasKey && <span className="block text-[11px] font-normal text-muted-foreground">No AI connected yet</span>}
          </span>
          <span className={cn('relative h-[18px] w-8 shrink-0 rounded-full transition-colors', enabled ? 'bg-primary' : 'bg-input')}>
            <span className={cn('absolute top-[2px] left-[2px] h-[14px] w-[14px] rounded-full shadow-sm transition-transform', enabled ? 'translate-x-[14px] bg-primary-foreground' : 'bg-white')} />
          </span>
        </>
      )}
    </button>
  )
}
