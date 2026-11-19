import { Circle, Mic } from 'lucide-react'
import { askToRecord, useRecorder } from '@/lib/meetingRecorder'
import { MeetingCard, useMeetings } from '@/components/MeetingRecording'
import { Button, EmptyState, PageHeader } from '@/components/ui'

export function MeetingsPage() {
  const [list, update] = useMeetings(null)
  const r = useRecorder()
  return (
    <>
      <PageHeader
        title="Meetings"
        description="Record client calls on this laptop. NextLead writes the transcript, a summary and next steps, and puts them on the lead."
        actions={
          <Button onClick={() => askToRecord()} disabled={r.phase !== 'idle'}>
            <Circle className="h-4 w-4 fill-current text-danger" /> Record a meeting
          </Button>
        }
      />
      {list && list.length === 0 && (
        <EmptyState icon={<Mic className="h-6 w-6" />} title="No meetings recorded yet">
          Start a recording when your Zoom, Google Meet or WhatsApp Desktop call begins, and press Stop at the end. Or open a lead and click Record meeting.
        </EmptyState>
      )}
      <div className="space-y-4">
        {list?.map((m) => (
          <MeetingCard key={m.id} meeting={m} onChange={(x) => update(x, m.id)} />
        ))}
      </div>
    </>
  )
}
