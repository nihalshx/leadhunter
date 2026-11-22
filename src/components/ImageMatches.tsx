// Lead detail → image matches (Feature 8): "This business vs also used by N others", with
// Confirm (then it may be pitched) or Not a match (never shown again for these images).
import { useEffect, useState } from 'react'
import { Images } from 'lucide-react'
import type { ImageFlagView } from '@shared/api'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Badge, Button, Card, CardBody, CardHeader } from '@/components/ui'

export function ImageMatchesPanel({ leadId, onChange }: { leadId: number; onChange: () => void }) {
  const toast = useToast()
  const [flags, setFlags] = useState<ImageFlagView[]>([])
  useEffect(() => void api.images.flags(leadId).then(setFlags), [leadId])
  if (!flags.length) return null
  const act = async (kind: string, v: 'confirm' | 'reject') => {
    setFlags(await api.images.verdict(leadId, kind, v))
    toast(v === 'confirm' ? 'Confirmed — it can now be used in pitches' : 'Noted — these images will not be matched again')
    onChange()
  }
  return (
    <Card>
      <CardHeader icon={<Images className="h-4 w-4" />} title="Image matches" description="Possible stock photos or templates. Nothing is pitched until you confirm it." />
      <CardBody className="space-y-4">
        {flags.map((f) => (
          <div key={f.kind} className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <b>{f.kind === 'templateImage' ? `Also used by ${f.others} other businesses` : 'Many recent posts look nearly the same'}</b>
              {f.sim != null && <Badge>{f.sim}% similar</Badge>}
              <Badge tone={f.status === 'confirmed' ? 'success' : 'warning'}>{f.status === 'confirmed' ? 'Confirmed' : 'Please confirm'}</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              {f.file && (
                <figure className="text-center text-xs text-muted-foreground">
                  <img src={`lh-media://${f.file}`} alt="This business" className="h-28 w-28 rounded-lg border object-cover" />
                  This business
                </figure>
              )}
              {f.otherFiles.slice(0, 3).map((o) => (
                <figure key={o} className="text-center text-xs text-muted-foreground">
                  <img src={`lh-media://${o}`} alt="Other business" className="h-28 w-28 rounded-lg border object-cover" />
                  Other business
                </figure>
              ))}
            </div>
            {f.status !== 'confirmed' && (
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void act(f.kind, 'confirm')}>
                  Confirm
                </Button>
                <Button size="sm" variant="outline" onClick={() => void act(f.kind, 'reject')}>
                  Not a match
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  )
}
