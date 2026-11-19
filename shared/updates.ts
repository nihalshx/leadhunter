// New versions of NextLead.

export interface UpdateStatus {
  /** disabled = not an installed copy (development). none = up to date. available = newer version to download (Mac/Linux).
   *  downloading / ready = Windows is fetching / has fetched the new version. */
  state: 'idle' | 'disabled' | 'checking' | 'none' | 'available' | 'downloading' | 'ready' | 'error'
  current: string
  /** The newer version, e.g. "1.1.0". */
  version: string | null
  percent: number | null
  error: string | null
  /** true on macOS/Linux: you download the new version from the website yourself. */
  manual: boolean
  checkedAt: string | null
}
