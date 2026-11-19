import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'
import { UpdateBanner } from './Updates'
import { RecordingBar, RecordMeetingDialog } from './MeetingRecording'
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
  Users
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/lib/theme'
import { useAiMode } from '@/lib/aiMode'
import { Logo } from './Logo'

const NAV = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/ask', label: 'Ask NextLead', icon: MessageSquare },
  { to: '/search', label: 'New Search', icon: Search },
  { to: '/jobs', label: 'Jobs', icon: ListChecks },
  { to: '/schedules', label: 'Schedules', icon: Repeat },
  { to: '/leads', label: 'Leads', icon: Users },
  { to: '/calls', label: 'Call Tracker', icon: PhoneCall },
  { to: '/meetings', label: 'Meetings', icon: Mic },
  { to: '/export', label: 'Export', icon: FileSpreadsheet }
]

function NavItem({ to, label, icon: Icon, end }: (typeof NAV)[number]) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
          isActive
            ? 'bg-accent text-accent-foreground'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        )
      }
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </NavLink>
  )
}

export function Layout() {
  const { isDark, toggle } = useTheme()
  const location = useLocation()
  const navigate = useNavigate()
  // The tray menu and notifications open screens (e.g. Call Tracker).
  useEffect(() => api.app.onNavigate((route) => navigate(route)), [navigate])
  return (
    <div className="flex h-full">
      <aside className="flex w-56 shrink-0 flex-col border-r bg-sidebar">
        <div className="px-5 pt-5 pb-4">
          <Logo className="h-7 w-auto" />
          <div className="mt-1 pl-0.5 text-[11px] font-medium text-muted-foreground">by Codifykit</div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {NAV.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
        </nav>
        <div className="flex flex-col gap-1 border-t px-3 py-3">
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
        <div className="mx-auto max-w-7xl px-6 py-8">
          <ErrorBoundary resetKey={location.pathname}>
            <Outlet />
          </ErrorBoundary>
        </div>
      </main>
      <RecordMeetingDialog />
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
