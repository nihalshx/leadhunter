// The NextLead agent (D5): plans, shows what it will do, and changes things only after approval.

export type Risk = 'read' | 'change' | 'big'

export interface AgentStep {
  id: string
  tool: string
  /** Plain-English line for the approval card, e.g. "Set follow-up for Smile Dental to Thu 4:00 pm". */
  summary: string
  risk: Risk
  args: Record<string, unknown>
  status: 'waiting' | 'needs_choice' | 'done' | 'failed' | 'cancelled'
  /** When a name matched several leads: pick one (never guessed). */
  choices?: { id: number; name: string; area: string | null }[]
  /** Leads this step changes (for the preview list). */
  preview?: { id: number; name: string }[]
  result?: string
  error?: string
  /** agent_actions row, for Undo. */
  actionId?: number
}

export interface AgentPlan {
  id: string
  steps: AgentStep[]
}

export interface AgentReply {
  answer: string
  /** Leads to show as a list. */
  leads: { id: number; name: string; area: string | null; status: string; score: number | null }[]
  /** Changes waiting for approval (Approve all / step by step / cancel). */
  plan?: AgentPlan
  /** Messages prepared for the owner to send himself (never sent by NextLead). */
  messages?: { businessId: number; name: string; text: string; url: string }[]
  /** Open this screen (route) if the owner wants. */
  openRoute?: string
  /** "Offline AI: simple commands work best". */
  hint?: string
}

export interface AgentTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface AgentContext {
  /** Current screen, e.g. "/leads/12". */
  route?: string
}

export interface AgentActionLog {
  id: number
  at: string
  tool: string
  summary: string
  undone: boolean
  canUndo: boolean
}
