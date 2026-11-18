import { FileSpreadsheet } from 'lucide-react'
import { PlaceholderPage } from './Placeholder'

export function ExportPage() {
  return (
    <PlaceholderPage
      title="Export"
      description="Download your leads as an Excel file (also opens in Google Sheets)."
      icon={<FileSpreadsheet className="h-5 w-5" />}
      heading="Excel export"
      phase={5}
    >
      The file will have a Call List with status dropdowns, tap-to-call and WhatsApp links.
    </PlaceholderPage>
  )
}
