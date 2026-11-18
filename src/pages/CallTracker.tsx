import { PhoneCall } from 'lucide-react'
import { PlaceholderPage } from './Placeholder'

export function CallTrackerPage() {
  return (
    <PlaceholderPage
      title="Call Tracker"
      description="Today's follow-ups and the best new leads to call."
      icon={<PhoneCall className="h-5 w-5" />}
      heading="Nothing to call yet"
      phase={4}
    >
      Overdue follow-ups will show in red, and new leads are sorted by opportunity score.
    </PlaceholderPage>
  )
}
