// Read-only access for AI apps (MCP).

export interface McpStatus {
  enabled: boolean
  running: boolean
  /** e.g. http://127.0.0.1:47817/mcp */
  url: string
  /** The secret key AI apps must send (only while turned on). */
  token: string | null
  error: string | null
  lastUse: { at: string; client: string } | null
}
