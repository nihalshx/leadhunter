import { ListChecks } from 'lucide-react'
import { PlaceholderPage } from './Placeholder'

export function JobsPage() {
  return (
    <PlaceholderPage
      title="Jobs"
      description="Live progress of your searches, with pause, resume and cancel."
      icon={<ListChecks className="h-5 w-5" />}
      heading="No jobs yet"
      phase={2}
    >
      Each search runs as a job here. You can pause it, close the app, and continue later.
    </PlaceholderPage>
  )
}
