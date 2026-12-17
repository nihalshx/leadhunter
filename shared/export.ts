// Excel / CSV export options.

export type ExportScope = { kind: 'all' } | { kind: 'search'; searchId: number } | { kind: 'ids'; ids: number[]; label: string }

export interface ExportOptions {
  scope: ExportScope
  format: 'xlsx' | 'csv'
  /** Only leads with a phone number. */
  onlyCallable: boolean
  /** Leave out Won / Lost / Not interested. */
  skipClosed: boolean
  minScore: number
  /** Only High quality leads (open, callable, established, not a chain). */
  highQualityOnly?: boolean
  /** Only big and mid-size companies, biggest first. */
  bigCompaniesOnly?: boolean
}

export interface ExportResult {
  /** null when the owner cancelled the save dialog. */
  filePath: string | null
  rows: number
}
