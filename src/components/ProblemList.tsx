// Problems with their proof (Feature 2): a confidence dot, "checked 3 days ago", a small proof
// picture (tap to enlarge) and links / snippets. Unsure problems sit in a collapsed section and
// are never used in pitches.
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import type { Confidence, Problem } from '@shared/insights'
import { cn } from '@/lib/utils'

const DOT: Record<Confidence, string> = { high: 'bg-emerald-500', medium: 'bg-amber-500', low: 'bg-muted-foreground/40' }
const SURE: Record<Confidence, string> = { high: 'Sure (checked clearly)', medium: 'Fairly sure (one sign)', low: 'Unsure — never pitched' }

function ago(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000)
  return days <= 0 ? 'checked today' : days === 1 ? 'checked yesterday' : `checked ${days} days ago`
}

export function ProblemList({ problems, staleDays, onRecheck }: { problems: Problem[]; staleDays: number; onRecheck?: () => void }) {
  const [big, setBig] = useState<string | null>(null)
  const [showUnsure, setShowUnsure] = useState(false)
  const sure = problems.filter((p) => p.confidence !== 'low')
  const unsure = problems.filter((p) => p.confidence === 'low')
  const row = (p: Problem) => {
    const stale = !!p.checkedAt && Date.now() - new Date(p.checkedAt).getTime() > staleDays * 86400_000
    const pic = p.evidence?.find((e) => e.file)
    return (
      <li key={p.key} className="flex items-start justify-between gap-3 text-sm">
        <span className="flex min-w-0 items-start gap-2">
          <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', DOT[p.confidence ?? 'high'])} title={SURE[p.confidence ?? 'high']} />
          <span className="min-w-0">
            {p.text}
            <span className="block text-xs text-muted-foreground">
              {p.checkedAt && (stale ? <span className="text-amber-600 dark:text-amber-400">may be outdated — </span> : null)}
              {p.checkedAt && ago(p.checkedAt)}
              {stale && onRecheck && (
                <button type="button" className="ml-1 text-link hover:underline" onClick={onRecheck}>
                  Check again
                </button>
              )}
              {p.evidence
                ?.filter((e) => !e.file)
                .slice(0, 3)
                .map((e, i) => (
                  <span key={i} className="ml-0 block truncate">
                    {e.url ? (
                      <a href={e.url} target="_blank" rel="noreferrer" className="text-link hover:underline">
                        {e.text || e.url} <ExternalLink className="inline h-3 w-3" />
                      </a>
                    ) : e.metric ? (
                      `${e.metric.name}: ${e.metric.value}`
                    ) : e.date ? (
                      `${e.text ? `${e.text}: ` : ''}${new Date(e.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                    ) : (
                      e.text
                    )}
                  </span>
                ))}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-start gap-2">
          {pic?.file && (
            <button type="button" onClick={() => setBig(pic.file!)} title="Proof — tap to enlarge" className="cursor-zoom-in">
              <img src={`lh-media://${pic.file}`} alt="Proof" className="h-12 w-9 rounded border object-cover object-top" />
            </button>
          )}
          {p.points > 0 && <span className="text-xs text-muted-foreground tabular-nums">+{p.points}</span>}
        </span>
      </li>
    )
  }
  return (
    <>
      {sure.length === 0 && unsure.length === 0 ? (
        <p className="text-sm text-muted-foreground">No problems found — their online presence looks good.</p>
      ) : (
        <ul className="space-y-2">{sure.map(row)}</ul>
      )}
      {unsure.length > 0 && (
        <div className="mt-3">
          <button type="button" className="text-xs text-muted-foreground hover:underline" onClick={() => setShowUnsure((v) => !v)}>
            {showUnsure ? '▾' : '▸'} Unsure ({unsure.length}) — not used in pitches
          </button>
          {showUnsure && <ul className="mt-2 space-y-2 opacity-80">{unsure.map(row)}</ul>}
        </div>
      )}
      {big && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-6" onClick={() => setBig(null)}>
          <img src={`lh-media://${big}`} alt="Proof" className="max-h-full max-w-full rounded-lg shadow-2xl" />
        </div>
      )}
    </>
  )
}
