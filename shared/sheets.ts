// Google Sheets connection (via a small Apps Script the owner pastes into his own Sheet).

export interface SheetsStatus {
  connected: boolean
  /** Spreadsheet name and link, as reported by the Sheet on the last contact. */
  sheetName: string | null
  sheetUrl: string | null
  syncing: boolean
  lastSyncAt: string | null
  /** Leads written on the last sync. */
  lastRows: number
  /** Status / follow-up / note changes brought back from the Sheet on the last sync. */
  lastPulled: number
  lastError: string | null
}

export interface SheetsSyncResult {
  rows: number
  pulled: number
  sheetUrl: string | null
}
