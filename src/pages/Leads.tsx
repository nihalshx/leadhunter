import { Users } from 'lucide-react'
import { PlaceholderPage } from './Placeholder'

export function LeadsPage() {
  return (
    <PlaceholderPage
      title="Leads"
      description="Every business you have found, with scores, contact buttons and status."
      icon={<Users className="h-5 w-5" />}
      heading="No leads yet"
      phase={2}
    >
      Run your first search and the businesses will show up here.
    </PlaceholderPage>
  )
}
