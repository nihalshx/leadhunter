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
}

export interface ExportResult {
  /** null when the owner cancelled the save dialog. */
  filePath: string | null
  rows: number
}
