// Lead detail → Free scan report: make the one-page PDF + phone image, then open WhatsApp / SMS /
// email with a message ready. The owner attaches the file and presses Send — never automatic.
import { useEffect, useState } from 'react'
import { FileText, Image, Loader2, Mail, MessageCircle, MessageSquare } from 'lucide-react'
import type { ScanReportInfo } from '@shared/api'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'
import { Button, Card, CardBody, CardHeader, Select } from '@/components/ui'

const LANGS = [
  ['', 'Pitch language'],
  ['en', 'English'],
  ['ml', 'Malayalam'],
  ['hi', 'Hindi'],
  ['ta', 'Tamil'],
  ['ar', 'Arabic']
] as const

export function ScanReportPanel({ leadId, excluded, hasPhone, hasEmail }: { leadId: number; excluded: boolean; hasPhone: boolean; hasEmail: boolean }) {
  const toast = useToast()
  const [rep, setRep] = useState<ScanReportInfo | null>(null)
  const [lang, setLang] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => void api.scan.latest(leadId).then(setRep), [leadId])
  const run = async (fn: () => Promise<ScanReportInfo | void>, ok?: string) => {
    setBusy(true)
    try {
      const r = await fn()
      if (r) setRep(r)
      if (ok) toast(ok)
    } catch (e) {
      toast((e as Error).message, 'error')
    } finally {
      setBusy(false)
    }
  }
  if (excluded) return null
  return (
    <Card>
      <CardHeader
        icon={<FileText className="h-4 w-4" />}
        title="Free scan report"
        description="A one-page summary to send them: score, problems with proof, how nearby competitors compare, and what you'd fix first."
      />
      <CardBody className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Select className="h-8 w-40" value={lang} onChange={(e) => setLang(e.target.value)}>
            {LANGS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
          <Button size="sm" disabled={busy} onClick={() => void run(() => api.scan.make(leadId, lang || undefined), 'Scan report ready')}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />} {rep?.exists ? 'Make again' : 'Make report'}
          </Button>
        </div>
        {rep?.exists && (
          <>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void run(() => api.scan.open(rep.id, 'pdf'))}>
                <FileText className="h-3.5 w-3.5" /> Open PDF
              </Button>
              <Button size="sm" variant="outline" onClick={() => void run(() => api.scan.open(rep.id, 'png'))}>
                <Image className="h-3.5 w-3.5" /> Open phone image
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {hasPhone && (
                <Button size="sm" className="bg-success" onClick={() => void run(() => api.scan.send(leadId, 'whatsapp'), 'WhatsApp opened — attach the image from the folder and press Send')}>
                  <MessageCircle className="h-3.5 w-3.5" /> Send on WhatsApp
                </Button>
              )}
              {hasPhone && (
                <Button size="sm" variant="outline" onClick={() => void run(() => api.scan.send(leadId, 'sms'), 'Messages opened')}>
                  <MessageSquare className="h-3.5 w-3.5" /> SMS
                </Button>
              )}
              {hasEmail && (
                <Button size="sm" variant="outline" onClick={() => void run(() => api.scan.send(leadId, 'email'), 'Email opened — attach the PDF')}>
                  <Mail className="h-3.5 w-3.5" /> Email
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Made {new Date(rep.createdAt + (rep.createdAt.endsWith('Z') ? '' : 'Z')).toLocaleString()}
              {rep.sentAt && ` · sent ${new Date(rep.sentAt).toLocaleDateString()}`}. NextLead opens the chat and shows the file; you attach it and press Send.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  )
}
