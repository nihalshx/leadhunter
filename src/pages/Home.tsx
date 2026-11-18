import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarClock, Handshake, Phone, Search, Trophy, Users } from 'lucide-react'
import type { DbSummary } from '@shared/api'
import { api } from '@/lib/api'
import { Button, Card, CardBody, PageHeader } from '@/components/ui'

const CARDS: { key: keyof DbSummary; label: string; icon: typeof Users }[] = [
  { key: 'businesses', label: 'Total leads', icon: Users },
  { key: 'callable', label: 'Callable leads', icon: Phone },
  { key: 'followUpsDueToday', label: 'Follow-ups due', icon: CalendarClock },
  { key: 'meetingsSet', label: 'Meetings set', icon: Handshake },
  { key: 'won', label: 'Won', icon: Trophy }
]

export function HomePage() {
  const [summary, setSummary] = useState<DbSummary | null>(null)

  useEffect(() => {
    api.db.summary().then(setSummary)
  }, [])

  return (
    <>
      <PageHeader
        title="Home"
        description="Your sales pipeline at a glance."
        actions={
          <Link to="/search">
            <Button>
              <Search className="h-4 w-4" /> New search
            </Button>
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {CARDS.map(({ key, label, icon: Icon }) => (
          <Card key={key}>
            <CardBody className="p-4">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-medium">{label}</span>
                <Icon className="h-4 w-4" />
              </div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{summary ? summary[key] : '–'}</div>
            </CardBody>
          </Card>
        ))}
      </div>

      {summary && summary.businesses === 0 && (
        <Card className="mt-6">
          <CardBody className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-semibold">Welcome to Lead Hunter 👋</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Start by filling in your agency profile in Settings. Searching for businesses arrives in the next
                phase.
              </p>
            </div>
            <Link to="/settings">
              <Button variant="outline">Open Settings</Button>
            </Link>
          </CardBody>
        </Card>
      )}
    </>
  )
}
