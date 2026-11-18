import { Search } from 'lucide-react'
import { PlaceholderPage } from './Placeholder'

export function NewSearchPage() {
  return (
    <PlaceholderPage
      title="New Search"
      description="Pick a niche and a location, and Lead Hunter finds the businesses for you."
      icon={<Search className="h-5 w-5" />}
      heading="Search is coming next"
      phase={2}
    >
      You will type something like “Dental clinics” + “Kakkanad, Kochi”, confirm the place on a small map, and press Start.
    </PlaceholderPage>
  )
}
