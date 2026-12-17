import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Activity, BadgeIndianRupee, CalendarClock, Flame, Handshake, Phone, PhoneCall, RefreshCcw, Search, Sun, Trophy, Users } from 'lucide-react'
import type { DashboardData, TodayPlan } from '@shared/insights'
import type { JobStatus } from '@shared/jobs'
import { api } from '@/lib/api'
import { Button, Card, CardBody, CardHeader, PageHeader } from '@/components/ui'
import { QualityBadge, ScoreBadge, SizeBadge } from '@/components/Crm'
import { cn } from '@/lib/utils'
import { StatusBadge } from '@/pages/Jobs'
import { AiPendingButton } from '@/components/AiPending'
import { MeetingsCard } from '@/components/Meetings'
import { ActivityGrid, HeatLegend, StreakStats } from '@/components/ActivityChart'
import { useActivity } from '@/lib/activity'
import type { RevenueSummary } from '@shared/deals'
import { useMoney } from '@/lib/money'
import { WeeklyReportCard } from '@/components/WeeklyReport'
import { GettingStartedCard } from '@/components/Onboarding'

const CARDS: { key: keyof DashboardData['totals']; label: string; icon: typeof Users; to: string }[] = [
  { key: 'leads', label: 'Total leads', icon: Users, to: '/leads' },
  { key: 'callable', label: 'Callable leads', icon: Phone, to: '/calls' },
  { key: 'followUpsDue', label: 'Follow-ups due today', icon: CalendarClock, to: '/calls' },
  { key: 'meetingsSet', label: 'Meetings set', icon: Handshake, to: '/leads' },
  { key: 'won', label: 'Won', icon: Trophy, to: '/leads' }
]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export function HomePage() {
  const [data, setData] = useState<DashboardData | null>(null)
  const [owner, setOwner] = useState('')

  useEffect(() => {
    void api.settings.get().then((s) => setOwner(s.agency.ownerName.trim().split(/\s+/)[0] ?? ''))
    api.dashboard.get().then(setData)
    const off = api.jobs.onUpdate((j) => {
      if (j.status !== 'running') api.dashboard.get().then(setData)
    })
    return off
  }, [])

  return (
    <>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        title={owner ? `${greeting()}, ${owner}` : greeting()}
        description="Here's your sales day at a glance."
        actions={
          <Link to="/calls">
            <Button>
              <PhoneCall className="h-4 w-4" /> Start calling
            </Button>
          </Link>
        }
      />
      <GettingStartedCard />
      {data && data.totals.leads > 0 && <TodayCard plan={data.today} />}
      <Card className="grid grid-cols-2 overflow-hidden sm:grid-cols-3 lg:grid-cols-5">
        {CARDS.map(({ key, label, icon: Icon, to }, i) => (
          <Link
            key={key}
            to={to}
            className={cn('group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/60', i > 0 && 'border-l', i >= 2 && 'max-lg:border-t')}
          >
            <span className="flex items-center gap-2 text-[13px] font-medium text-muted-foreground">
              <Icon className="h-4 w-4" />
              {label}
            </span>
            <span className="text-[32px] leading-none font-semibold tracking-[-0.03em] tabular-nums">{data ? data.totals[key] : '–'}</span>
          </Link>
        ))}
      </Card>
      <div className="mt-3">
        <AiPendingButton />
      </div>

      {data && data.totals.leads === 0 ? (
        <Card className="mt-6">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold">Welcome to NextLead</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Fill in your agency profile in Settings (it's used in your call openers), then run your first search.
              </p>
            </div>
            <div className="flex gap-2">
              <Link to="/settings">
                <Button variant="outline">Open Settings</Button>
              </Link>
              <Link to="/search">
                <Button>New search</Button>
              </Link>
            </div>
          </CardBody>
        </Card>
      ) : (
        data && (
          <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Card className="h-fit min-w-0">
              <CardHeader
                title="Best leads to call"
                description="Open, callable leads with the most problems you can solve. High quality first."
                action={
                  <Link to="/leads" className="text-[13px] font-medium text-muted-foreground hover:text-foreground">
                    All leads
                  </Link>
                }
              />
              <div>
                {data.topOpportunities.length === 0 && <p className="px-5 py-6 text-sm text-muted-foreground">No open callable leads.</p>}
                {data.topOpportunities.map((o) => (
                  <Link key={o.id} to={`/leads/${o.id}`} className="flex items-center gap-3 border-b px-5 py-3 last:border-0 hover:bg-muted/50">
                    <ScoreBadge score={o.score} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{o.name}</div>
                      <div className="truncate text-xs text-muted-foreground">{[o.area, ...o.problems].filter(Boolean).join(', ')}</div>
                    </div>
                    <SizeBadge size={o.size} short className="hidden sm:inline-flex" />
                    <QualityBadge quality={o.quality} reasons={o.qualityReasons} short className="hidden sm:inline-flex" />
                    <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">{o.status}</span>
                  </Link>
                ))}
              </div>
            </Card>
            <div className="min-w-0 space-y-6">
              <StatusChart data={data.byStatus} />
              <Card>
                <CardHeader title="Recent searches" />
                <div>
                  {data.recentSearches.map((s) => (
                    <Link key={s.id} to={`/leads?search=${s.id}`} className="flex items-center justify-between gap-3 border-b px-5 py-2.5 text-sm last:border-0 hover:bg-muted/50">
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{s.niche}</span> <span className="text-muted-foreground">in {s.locationText}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                        {s.kept} leads <StatusBadge status={s.status as JobStatus} />
                      </span>
                    </Link>
                  ))}
                </div>
              </Card>
            </div>
          </div>
        )
      )}
      <ActivityCard />
      {data && data.totals.leads > 0 && <WeeklyReportCard />}
      {data && data.totals.leads > 0 && <RevenueCard />}
      <MeetingsCard />
    </>
  )
}

/** The GitHub-style activity chart: calls and meetings per day for the last year, with streaks. */
function ActivityCard() {
  const a = useActivity(53)
  if (!a) return null
  const empty = a.totals.calls + a.totals.meetings === 0
  return (
    <Card className="my-6">
      <CardHeader
        icon={<Activity />}
        title="Your activity"
        description={
          empty
            ? 'Every call you log and every meeting you record fills in a square.'
            : `${a.totals.calls} call${a.totals.calls === 1 ? '' : 's'}${a.totals.meetings ? ` and ${a.totals.meetings} meeting${a.totals.meetings === 1 ? '' : 's'}` : ''} in the last year · ${a.totals.activeDays} active day${a.totals.activeDays === 1 ? '' : 's'}${a.todayCount ? ` · ${a.todayCount} today` : ''}`
        }
        action={<HeatLegend />}
      />
      <CardBody className="flex flex-col gap-6 xl:flex-row xl:items-center">
        <div className="min-w-0 flex-1">
          <ActivityGrid data={a} cell={17} fit />
        </div>
        <StreakStats data={a} className="xl:w-[260px] xl:shrink-0 xl:grid-cols-1" />
      </CardBody>
    </Card>
  )
}


/** Money from deals you won: this month, monthly recurring, all-time, and what converts best. */
function RevenueCard() {
  const { fmt: money, short } = useMoney()
  const [r, setR] = useState<RevenueSummary | null>(null)
  useEffect(() => {
    const load = () => void api.deals.revenue().then(setR)
    load()
    window.addEventListener('nextlead:revenue', load)
    window.addEventListener('focus', load)
    return () => {
      window.removeEventListener('nextlead:revenue', load)
      window.removeEventListener('focus', load)
    }
  }, [])
  if (!r) return null
  if (!r.allTime && !r.mrr && !r.thisMonth)
    return (
      <Card className="mb-6">
        <CardHeader
          icon={<BadgeIndianRupee />}
          title="Revenue"
          description="When a lead says yes, open it and record the deal (one-time amount and monthly retainer). Your revenue shows up here."
        />
      </Card>
    )
  const stats = [
    { label: 'This month', value: r.thisMonth },
    { label: 'Monthly recurring', value: r.mrr },
    { label: 'Total earned', value: r.allTime }
  ]
  return (
    <Card className="mb-6">
      <CardHeader
        icon={<BadgeIndianRupee />}
        title="Revenue"
        description={`${r.wonCount} client${r.wonCount === 1 ? '' : 's'} won`}
        action={
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[var(--primary)]" /> Monthly
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[var(--heat-2)]" /> One-time
            </span>
          </div>
        }
      />
      <CardBody className="grid grid-cols-1 gap-6 xl:grid-cols-[220px_minmax(0,1fr)_280px]">
        <div className="grid grid-cols-3 gap-3 xl:grid-cols-1">
          {stats.map((x) => (
            <div key={x.label} className="rounded-xl bg-muted p-3.5">
              <div className="label-caps">{x.label}</div>
              <div className="mt-1 text-2xl font-bold tracking-tight tabular-nums">{money(x.value)}</div>
            </div>
          ))}
        </div>
        <div className="h-56 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={r.months} margin={{ top: 8, right: 0, bottom: 0, left: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }} />
              <YAxis width={52} tickLine={false} axisLine={false} tickFormatter={short} tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }} />
              <Tooltip
                cursor={{ fill: 'var(--muted)' }}
                contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)' }}
                formatter={(v, name) => [money(Number(v)), name === 'recurring' ? 'Monthly' : 'One-time']}
              />
              <Bar dataKey="recurring" stackId="a" fill="var(--primary)" maxBarSize={36} isAnimationActive={false} />
              <Bar dataKey="oneTime" stackId="a" fill="var(--heat-2)" radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="min-w-0">
          <div className="label-caps mb-2">What converts best</div>
          {r.best.length === 0 ? (
            <p className="text-sm text-muted-foreground">Win a few more clients to see which business types and areas convert best.</p>
          ) : (
            <div className="space-y-2">
              {r.best.map((b) => (
                <div key={b.kind + b.name} className="flex items-center gap-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{b.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {b.kind === 'type' ? 'Type' : 'Area'} · {b.won} of {b.leads} won ({Math.round(b.rate * 100)}%)
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums">{short(b.revenue)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  )
}

/** One series (leads per status): a single hue, direct value labels, no legend. */
function StatusChart({ data }: { data: DashboardData['byStatus'] }) {
  const height = data.length * 30 + 16
  return (
    <Card>
      <CardHeader title="Leads by status" />
      <CardBody className="pt-3">
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} layout="vertical" margin={{ top: 0, right: 36, bottom: 0, left: 0 }} barCategoryGap={6}>
              <XAxis type="number" hide allowDecimals={false} />
              <YAxis
                type="category"
                dataKey="status"
                width={116}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
              />
              <Tooltip
                cursor={{ fill: 'var(--muted)' }}
                contentStyle={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12, color: 'var(--foreground)' }}
                formatter={(v) => [`${v} leads`, '']}
                separator=""
              />
              <Bar dataKey="count" fill="var(--primary)" radius={[0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false}>
                <LabelList dataKey="count" position="right" style={{ fill: 'var(--foreground)', fontSize: 12 }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardBody>
    </Card>
  )
}

/** The morning digest: what to do today, at the top of Home. */
function TodayCard({ plan }: { plan: TodayPlan }) {
  const due = plan.overdue + plan.dueToday
  const anything = due || plan.hotNew || plan.changes
  return (
    <Card className="mb-6 overflow-hidden">
      <CardBody className="flex flex-wrap items-start gap-6">
        <div className="min-w-56 flex-1">
          <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <Sun className="h-4 w-4" /> Today's plan
          </div>
          <div className="mt-2 text-lg font-semibold">
            {anything ? (
              <>
                {due > 0 && (
                  <span>
                    {due} follow-up{due === 1 ? '' : 's'} to call
                    {plan.overdue > 0 && <span className="text-danger"> ({plan.overdue} overdue)</span>}
                  </span>
                )}
                {due > 0 && plan.hotNew > 0 && <span className="text-muted-foreground"> · </span>}
                {plan.hotNew > 0 && (
                  <span>
                    {plan.hotNew} hot new lead{plan.hotNew === 1 ? '' : 's'}
                  </span>
                )}
                {(due > 0 || plan.hotNew > 0) && plan.changes > 0 && <span className="text-muted-foreground"> · </span>}
                {plan.changes > 0 && (
                  <span>
                    {plan.changes} new reason{plan.changes === 1 ? '' : 's'} to call
                  </span>
                )}
              </>
            ) : (
              'Nothing due today — a good day for a new search.'
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to="/calls">
              <Button size="sm">
                <PhoneCall className="h-3.5 w-3.5" /> Start calling
              </Button>
            </Link>
            {!anything && (
              <Link to="/search">
                <Button size="sm" variant="outline">
                  <Search className="h-3.5 w-3.5" /> New search
                </Button>
              </Link>
            )}
          </div>
        </div>
        {plan.recentChanges.length > 0 && (
          <div className="w-full max-w-md min-w-64 flex-1">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <RefreshCcw className="h-3.5 w-3.5" /> Fresh reasons to call
            </div>
            <ul className="space-y-1.5">
              {plan.recentChanges.map((c) => (
                <li key={c.id}>
                  <Link to={`/leads/${c.businessId}`} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-muted" title={c.opener ? `Opener: ${c.opener}` : undefined}>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
                    <span className="min-w-0 truncate font-medium">{c.name}</span>
                    <span className="truncate text-xs text-muted-foreground">{c.text}</span>
                  </Link>
                  {c.opener && (
                    <button
                      type="button"
                      className="ml-5 text-left text-xs text-link hover:underline"
                      onClick={() => void navigator.clipboard.writeText(c.opener!)}
                      title={c.opener}
                    >
                      Copy opener
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {((plan.tasks?.length ?? 0) > 0 || (plan.noNextStep?.length ?? 0) > 0) && (
          <div className="w-full max-w-md min-w-64 flex-1">
            {(plan.tasks?.length ?? 0) > 0 && (
              <>
                <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <RefreshCcw className="h-3.5 w-3.5" /> Today's tasks
                </div>
                <ul className="mb-3 space-y-1.5">
                  {plan.tasks!.map((t) => (
                    <li key={`${t.kind}-${t.businessId}-${t.noteId ?? 0}-${t.text}`}>
                      <Link to={t.noteId ? `/notes?id=${t.noteId}` : `/leads/${t.businessId}`} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-muted">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-warning" />
                        <span className="min-w-0 truncate font-medium">{t.name}</span>
                        <span className="truncate text-xs text-muted-foreground">{t.text}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {(plan.noNextStep?.length ?? 0) > 0 && (
              <>
                <div className="mb-2 text-xs font-medium text-muted-foreground">Leads with no next step</div>
                <ul className="space-y-1.5">
                  {plan.noNextStep!.map((l) => (
                    <li key={l.id}>
                      <Link to={`/leads/${l.id}`} className="flex items-center gap-2 rounded-md px-1 py-0.5 text-sm hover:bg-muted">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
                        <span className="min-w-0 truncate font-medium">{l.name}</span>
                        <span className="text-xs text-muted-foreground">{l.status}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {plan.hotLeads.length > 0 && (
          <div className="w-full max-w-md min-w-64 flex-1">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Flame className="h-3.5 w-3.5" /> Hot new leads (score 70+, not called yet)
            </div>
            <ul className="space-y-1.5">
              {plan.hotLeads.map((l) => (
                <li key={l.id}>
                  <Link to={`/leads/${l.id}`} className="flex items-center gap-3 rounded-md px-1 py-0.5 hover:bg-muted">
                    <ScoreBadge score={l.score} />
                    <span className="min-w-0 truncate text-sm font-medium">{l.name}</span>
                    {l.area && <span className="truncate text-xs text-muted-foreground">{l.area}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardBody>
    </Card>
  )
}
