// Automatic daily backup of the database.

export interface AutoBackupStatus {
  enabled: boolean
  folder: string
  keep: number
  last: { at: string; file: string; bytes: number } | null
  /** The last automatic backup failed (e.g. folder missing). */
  error: string | null
  /** Backups in the folder, newest first. */
  files: { name: string; bytes: number; date: string }[]
}
