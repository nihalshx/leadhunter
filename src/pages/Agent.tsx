// Agent screen (D5): the full chat with plans, approvals and Undo.
import { AgentChat } from '@/components/AgentChat'
import { Card, PageHeader } from '@/components/ui'
import { useState } from 'react'
import { Bot } from 'lucide-react'

export function AgentPage() {
  return (
    <>
      <PageHeader title="Agent" description="Talk or type: it plans, shows what it will do, and changes things only after you approve. Every change can be undone." />
      <Card className="p-4">
        <AgentChat />
      </Card>
    </>
  )
}

/** Floating button on every page: the agent in a side drawer, aware of the open page. */
export function AgentButton() {
  const [open, setOpen] = useState(false)
  return (
    <>
      {!open && (
        <button
          type="button"
          title="Agent"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:opacity-90"
        >
          <Bot className="h-5 w-5" />
        </button>
      )}
      {open && (
        <div className="fixed bottom-5 right-5 z-40 flex h-[70vh] w-[420px] max-w-[calc(100vw-2.5rem)] flex-col rounded-xl border bg-background p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <b className="flex items-center gap-2 text-sm">
              <Bot className="h-4 w-4" /> Agent
            </b>
            <button type="button" className="text-sm text-muted-foreground hover:underline" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <AgentChat compact />
          </div>
        </div>
      )}
    </>
  )
}
