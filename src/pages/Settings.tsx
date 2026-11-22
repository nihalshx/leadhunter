import { RadarSettingsTab } from '@/components/RadarSettings'
import { LearningCard } from '@/components/Learning'
import { EstimateSettingsTab } from '@/components/EstimateSettings'
import { ExclusionsTab } from '@/components/Exclusions'
import { MascotStudio } from '@/components/MascotStudio'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { FolderOpen, KeyRound, Loader2, Lock, Plus, RotateCcw, Save, Trash2 } from 'lucide-react'
import { AiPendingButton } from '@/components/AiPending'
import { useAiMode } from '@/lib/aiMode'
import type { InstagramLoginStatus } from '@shared/instagram'
import type { AppInfo } from '@shared/api'
import type { AutoBackupStatus } from '@shared/backup'
import { formatMoney } from '@shared/money'

const CURRENCIES = ['INR', 'AED', 'SAR', 'QAR', 'OMR', 'KWD', 'BHD', 'USD', 'GBP', 'EUR', 'AUD', 'CAD', 'NZD', 'SGD', 'MYR', 'LKR', 'NPR', 'BDT', 'PKR', 'ZAR']
import {
  PITCH_LANGUAGES,
  SCORING_LABELS,
  type AppSettings,
  type ScoringWeights,
  type SecretKey,
  type SecretStatus,
  type ThemeMode
} from '@shared/settings'
import { api } from '@/lib/api'
import { AI_PROVIDERS, aiKeyError, providerInfo, type AiProviderId, type AiProviderInfo } from '@shared/aiProviders'
import { useSearchParams } from 'react-router-dom'
import { SheetsConnectCard } from '@/components/Sheets'
import { TelegramCard, WebhooksCard } from '@/components/Integrations'
import { CalendarCard, McpCard } from '@/components/CalendarMcp'
import { AiUsageTab, VisionCard } from '@/components/AiUsage'
import { AboutUpdatesTab } from '@/components/Updates'
import { LocalAiCard } from '@/components/LocalAi'
import { VoiceSettingsTab } from '@/components/VoiceSettings'
import { useTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useToast } from '@/components/Toast'
import { SequencesSettings } from '@/components/Sequences'
import { ReviewsSettings } from '@/components/Reviews'
import { Badge, Button, Card, CardBody, CardHeader, Field, Input, PageHeader, Select, Switch, Textarea } from '@/components/ui'

const TABS = ['AI models', 'AI usage & budget', 'Instagram', 'Google reviews', 'Agency profile', 'Follow-up sequences', 'Voice notes', 'Google Sheets', 'Telegram & webhooks', 'Calendar & AI apps', 'Reminders & startup', 'Scraping', 'Scoring', 'Radar', 'Estimate inputs', 'Exclusion list', 'Data', 'Appearance', 'About & updates'] as const
type Tab = (typeof TABS)[number]

type Updater = <S extends keyof AppSettings>(section: S, value: Partial<AppSettings[S]> | AppSettings[S]) => void

function num(value: string, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

export function SettingsPage() {
  const toast = useToast()
  const [params] = useSearchParams()
  const [tab, setTab] = useState<Tab>(() => (TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'AI models')
  const [saved, setSaved] = useState<AppSettings | null>(null)
  const [draft, setDraft] = useState<AppSettings | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.settings.get().then((s) => {
      setSaved(s)
      setDraft(s)
    })
  }, [])

  // Theme is saved instantly by the theme toggle, so it is left out of this form.
  const withoutTheme = (x: AppSettings | null) =>
    x ? { ...x, theme: undefined, savedViews: undefined, webhooks: undefined, mcp: undefined, ai: { ...x.ai, enabled: undefined }, agency: { ...x.agency, logoFile: undefined }, backup: { ...x.backup, folder: undefined }, onboarding: undefined } : x
  const dirty = useMemo(
    () => JSON.stringify(withoutTheme(saved)) !== JSON.stringify(withoutTheme(draft)),
    [saved, draft]
  )

  const update: Updater = (section, value) =>
    setDraft((d) => {
      if (!d) return d
      const current = d[section]
      const next = typeof current === 'object' && !Array.isArray(current) ? { ...current, ...(value as object) } : value
      return { ...d, [section]: next }
    })

  async function save() {
    if (!draft) return
    setSaving(true)
    try {
      // Theme and saved views are saved by their own screens.
      // Webhooks and AI-apps access are saved by their own cards too.
      const { theme: _theme, savedViews: _views, webhooks: _hooks, mcp: _mcp, ...rest } = draft
      // The AI mode switch saves itself (sidebar / this page), so don't overwrite it from the form.
      rest.ai = { ...rest.ai, enabled: undefined as unknown as boolean }
      // The logo is saved by its own picker.
      rest.agency = { ...rest.agency, logoFile: undefined as unknown as string }
      // The backup folder picker and the Getting started checklist save themselves.
      rest.backup = { ...rest.backup, folder: undefined as unknown as string }
      ;(rest as Partial<AppSettings>).onboarding = undefined
      const result = await api.settings.save(rest)
      setSaved(result)
      setDraft(result)
      toast('Settings saved')
    } catch {
      toast('Could not save settings. Check the logs folder for details.', 'error')
    } finally {
      setSaving(false)
    }
  }

  async function resetScoring() {
    const result = await api.settings.resetScoring()
    setSaved(result)
    setDraft(result)
    toast('Scoring weights reset to defaults')
  }

  if (!draft) return null

  return (
    <>
      <PageHeader
        title="Settings"
        description="Everything is saved on this computer only."
        actions={
          <Button onClick={save} disabled={!dirty || saving}>
            <Save className="h-4 w-4" /> {saving ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}
          </Button>
        }
      />
      <div className="flex gap-6">
        <nav className="flex w-44 shrink-0 flex-col gap-1">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                'cursor-pointer rounded-lg px-3 py-2 text-left text-sm font-medium',
                tab === t ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted'
              )}
            >
              {t}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1 space-y-6">
          {tab === 'AI models' && (
            <ApiKeysTab
              s={draft}
              update={update}
              dirty={dirty}
              onSaved={(r) => {
                setSaved(r)
                setDraft((d) => (d ? { ...d, ai: { ...d.ai, provider: r.ai.provider, model: r.ai.model } } : d))
              }}
            />
          )}
          {tab === 'AI usage & budget' && <AiUsageTab s={draft} update={update} />}
          {tab === 'Voice notes' && (
            <>
              <VoiceSettingsTab s={draft} update={update} dirty={dirty} />
              <Card className="mt-6">
                <CardBody>
                  <Switch checked={draft.chat.keepAudio} onChange={(v) => update('chat', { keepAudio: v })} label="Keep the recording of voice notes in a lead's chat (stored only on this computer) so you can listen again" />
                </CardBody>
              </Card>
              <AgentVoiceCard s={draft} update={update} />
            </>
          )}
          {tab === 'Instagram' && <InstagramTab s={draft} update={update} />}
          {tab === 'Agency profile' && <AgencyTab s={draft} update={update} />}
          {tab === 'Follow-up sequences' && <SequencesSettings />}
          {tab === 'Google reviews' && <ReviewsSettings s={draft} update={update} />}
          {tab === 'Google Sheets' && <SheetsTab s={draft} update={update} />}
          {tab === 'Telegram & webhooks' && (
            <>
              <TelegramCard>
                <div className="flex flex-col items-start gap-3 border-t pt-4">
                  <div className="text-xs text-muted-foreground">What to send (click Save changes at the top after changing):</div>
                  <Switch checked={draft.telegram.digest} onChange={(v) => update('telegram', { digest: v })} label="Morning plan (at the time set in Reminders & startup)" />
                  <Switch checked={draft.telegram.scheduleResults} onChange={(v) => update('telegram', { scheduleResults: v })} label="Schedule results (new businesses, changes on leads)" />
                  <Switch checked={draft.telegram.searchAlerts} onChange={(v) => update('telegram', { searchAlerts: v })} label="A search finished or needs me" />
                  <Switch checked={draft.telegram.weekly} onChange={(v) => update('telegram', { weekly: v })} label="Weekly report on Monday morning" />
                </div>
              </TelegramCard>
              <WebhooksCard />
            </>
          )}
          {tab === 'Calendar & AI apps' && (
            <>
              <CalendarCard />
              <McpCard />
            </>
          )}
          {tab === 'Reminders & startup' && <DesktopTab s={draft} update={update} />}
          {tab === 'Scraping' && <ScrapingTab s={draft} update={update} />}
          {tab === 'Scoring' && <ScoringTab s={draft} update={update} onReset={resetScoring} />}
          {tab === 'Radar' && <RadarSettingsTab s={draft} update={update} />}
          {tab === 'Estimate inputs' && <EstimateSettingsTab s={draft} update={update} />}
          {tab === 'Exclusion list' && <ExclusionsTab />}
          {tab === 'Data' && <DataTab s={draft} update={update} />}
          {tab === 'Appearance' && <AppearanceTab />}
          {tab === 'About & updates' && <AboutUpdatesTab s={draft} update={update} />}
        </div>
      </div>
    </>
  )
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
}

// ---------------- AI models ----------------

function SecretField({
  secretKey,
  label,
  placeholder,
  status,
  onChange,
  validate
}: {
  secretKey: SecretKey
  label: string
  placeholder: string
  status?: SecretStatus
  onChange: (s: Record<SecretKey, SecretStatus>) => void
  /** Plain-English problem with the pasted value, or undefined when it looks fine. */
  validate?: (value: string) => string | undefined
}) {
  const toast = useToast()
  const [value, setValue] = useState('')
  const aiMode = useAiMode()
  const problem = value.trim() && validate ? validate(value) : undefined

  async function store(v: string | null) {
    try {
      onChange(await api.secrets.set(secretKey, v))
      void aiMode.refresh()
      setValue('')
      toast(v ? `${label} saved securely` : `${label} removed`)
    } catch {
      toast(`Could not save ${label}`, 'error')
    }
  }

  return (
    <Field
      label={
        <span className="flex items-center gap-2">
          {label}
          {status?.set ? (
            <Badge tone="success">
              <Lock className="h-3 w-3" /> Saved (ends with …{status.hint})
            </Badge>
          ) : (
            <Badge>Not set</Badge>
          )}
        </span>
      }
    >
      <div className="flex gap-2">
        <Input
          type="password"
          autoComplete="off"
          placeholder={status?.set ? 'Paste a new key to replace the saved one' : placeholder}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button variant="outline" disabled={!value.trim() || !!problem} onClick={() => store(value.trim())}>
          Save key
        </Button>
        {status?.set && (
          <Button variant="ghost" size="icon" title="Remove key" onClick={() => store(null)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>
      {problem && <p className="pt-1.5 text-xs text-danger">{problem}</p>}
    </Field>
  )
}

function ApiKeysTab({ s, update, dirty, onSaved }: { s: AppSettings; update: Updater; dirty: boolean; onSaved: (r: AppSettings) => void }) {
  const toast = useToast()
  const aiMode = useAiMode()
  const [status, setStatus] = useState<Record<SecretKey, SecretStatus>>()
  useEffect(() => {
    api.secrets.status().then(setStatus)
  }, [])
  const p = providerInfo(s.ai.provider)
  const [localReady, setLocalReady] = useState(false)
  useEffect(() => {
    if (p.id !== 'local') return
    const check = (st: { models: { id: string; downloaded: boolean }[] }) => setLocalReady(st.models.some((m) => m.id === s.ai.model && m.downloaded))
    void api.localAi.status().then(check)
    return api.localAi.onStatus(check)
  }, [p.id, s.ai.model])
  const ready =
    p.id === 'local' ? localReady : p.id === 'ollama' ? true : p.id === 'compatible' ? !!s.ai.customUrl.trim() : !!(p.secret && status?.[p.secret]?.set)

  // Picking a provider is saved straight away, so its key and "Test" work at once.
  async function pick(id: AiProviderId) {
    if (id === p.id) return
    try {
      const r = await api.settings.save({ ai: { provider: id, model: providerInfo(id).defaultModel } })
      onSaved(r)
      void aiMode.refresh()
      toast(`AI provider: ${providerInfo(id).name}`)
    } catch {
      toast('Could not change the AI provider', 'error')
    }
  }

  return (
    <>
      <Card>
        <CardHeader
          title="AI provider"
          description="Choose which AI writes your pitches and reviews websites and Instagram posters. Google Gemini is free. Without any AI, the app still works using built-in rules."
        />
        <CardBody>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {AI_PROVIDERS.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => void pick(x.id)}
                className={cn(
                  'cursor-pointer rounded-lg border p-3 text-left transition-colors',
                  x.id === p.id ? 'border-primary bg-accent' : 'hover:bg-muted'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{x.name}</span>
                  {x.id === p.id ? <Badge tone="primary">In use</Badge> : x.free ? <Badge tone="success">Free option</Badge> : null}
                </div>
                <div className="mt-1 text-xs leading-snug text-muted-foreground">{x.cost}</div>
                {!x.vision && <div className="mt-1 text-[11px] text-muted-foreground">Text only (no picture reviews)</div>}
              </button>
            ))}
          </div>
        </CardBody>
      </Card>

      {p.id === 'local' ? (
        <LocalAiCard s={s} onSaved={onSaved}>
          <AiModeToggle />
          <AiKeyTools hasKey={ready} dirty={dirty} provider={p} onPickModel={(m) => update('ai', { model: m })} />
        </LocalAiCard>
      ) : (
      <Card>
        <CardHeader
          title={`${p.name} settings`}
          description={
            p.keyUrl ? (
              <span>
                {p.id === 'ollama' ? 'Install Ollama and download a model first: ' : 'Get a key at '}
                <a href={p.keyUrl} target="_blank" rel="noreferrer" className="text-link hover:underline">
                  {p.keyUrl.replace(/^https?:\/\//, '')}
                </a>
                {p.id === 'ollama' ? ' (then e.g. "ollama pull gemma3").' : '. Keys are stored encrypted on this computer.'}
              </span>
            ) : (
              'Any service with an OpenAI-style API. Enter its address, a key if it needs one, and the model name.'
            )
          }
        />
        <CardBody className="space-y-4">
          {p.secret && (
            <SecretField
              key={p.secret}
              secretKey={p.secret}
              label={`${p.name} API key${p.id === 'compatible' ? ' (optional)' : ''}`}
              placeholder={p.keyHint || 'Paste your API key'}
              status={status?.[p.secret]}
              onChange={setStatus}
              validate={(v) => aiKeyError(p.id, v)}
            />
          )}
          <Grid>
            {p.id === 'ollama' && (
              <Field label="Ollama address" hint="Leave as is if Ollama runs on this computer.">
                <Input value={s.ai.ollamaUrl} onChange={(e) => update('ai', { ollamaUrl: e.target.value })} />
              </Field>
            )}
            {p.id === 'compatible' && (
              <Field label="Server address (base URL)" hint="Ends with /v1, e.g. http://localhost:1234/v1 for LM Studio.">
                <Input placeholder="https://…/v1" value={s.ai.customUrl} onChange={(e) => update('ai', { customUrl: e.target.value })} />
              </Field>
            )}
            <Field label="Model" hint={p.defaultModel ? `Suggested: ${p.defaultModel}. Click Test to see every model you can use.` : 'Click Test to see the models on this server.'}>
              <Input list="ai-models" value={s.ai.model} placeholder={p.defaultModel} onChange={(e) => update('ai', { model: e.target.value })} />
            </Field>
            {p.id !== 'ollama' && p.id !== 'compatible' && <div />}
            <Field label="Max AI requests per minute" hint={p.id === 'google' ? "Keep below Google's free limit." : 'Keep below your plan\'s limit.'}>
              <Input
                type="number"
                min={1}
                value={s.ai.requestsPerMinute}
                onChange={(e) => update('ai', { requestsPerMinute: num(e.target.value, s.ai.requestsPerMinute) })}
              />
            </Field>
            <Field label="Max AI requests per day">
              <Input
                type="number"
                min={1}
                value={s.ai.requestsPerDay}
                onChange={(e) => update('ai', { requestsPerDay: num(e.target.value, s.ai.requestsPerDay) })}
              />
            </Field>
          </Grid>
          {!p.vision && (
            <p className="rounded-md bg-warning/10 p-2 text-xs">
              {p.name} models here can't look at pictures, so website-design and Instagram-poster reviews are skipped. Pitches are still written by AI.
            </p>
          )}
          {!p.free && <p className="text-xs text-muted-foreground">{p.name} charges per use. NextLead's per-day limit above also limits your spend.</p>}
          <AiModeToggle />
          <AiKeyTools hasKey={ready} dirty={dirty} provider={p} onPickModel={(m) => update('ai', { model: m })} />
        </CardBody>
      </Card>
      )}

      <VisionCard s={s} update={update} dirty={dirty} />

      <Card>
        <CardHeader
          title="Google PageSpeed (optional)"
          description="Adds a website performance score. Off by default. A key is optional but avoids rate limits."
        />
        <CardBody className="space-y-4">
          <Switch
            checked={s.ai.usePageSpeed}
            onChange={(v) => update('ai', { usePageSpeed: v })}
            label="Use PageSpeed Insights in website audits"
          />
          <SecretField
            secretKey="pageSpeedApiKey"
            label="PageSpeed API key"
            placeholder="Optional"
            status={status?.pageSpeedApiKey}
            onChange={setStatus}
          />
        </CardBody>
      </Card>
    </>
  )
}

function AiModeToggle() {
  const { enabled, hasKey, setEnabled } = useAiMode()
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
      <div className="text-sm">
        <div className="font-medium">AI mode {enabled ? 'on' : 'off'}</div>
        <div className="text-xs text-muted-foreground">
          {enabled
            ? hasKey
              ? 'AI reviews websites and Instagram posters and writes pitches in your language.'
              : 'On, but no key saved yet — templates are used until you add one.'
            : 'Off: rules and templates only. No AI requests, so none of your free quota is used. Your key stays saved.'}
        </div>
      </div>
      <Switch checked={enabled} onChange={(v) => void setEnabled(v)} label={enabled ? 'On' : 'Off'} />
    </div>
  )
}

function AiKeyTools({ hasKey, dirty, provider, onPickModel }: { hasKey: boolean; dirty: boolean; provider: AiProviderInfo; onPickModel: (m: string) => void }) {
  const [testing, setTesting] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string; models: string[] } | null>(null)
  const [usage, setUsage] = useState<{ used: number; limit: number; exhausted: boolean } | null>(null)
  useEffect(() => {
    api.ai.usage().then(setUsage)
  }, [result])

  async function test() {
    setTesting(true)
    try {
      setResult(await api.ai.testKey())
    } catch {
      setResult({ ok: false, message: 'The test failed. Check your internet connection.', models: [] })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onClick={test} disabled={!hasKey || testing || dirty} title={dirty ? 'Save changes first' : undefined}>
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />} Test connection
        </Button>
        {usage && (
          <span className="text-xs text-muted-foreground">
            Today: {usage.used} of {usage.limit} AI requests used
            {usage.exhausted ? ` — ${provider.name} says the quota or credits are used up` : ''}.
            {provider.id === 'google' ? " Google's free quota resets at midnight US Pacific time (≈ 12:30–1:30 pm India)." : ''}
          </span>
        )}
      </div>
      {dirty && <p className="text-xs text-muted-foreground">Click Save changes at the top, then test.</p>}
      {!hasKey && <p className="text-xs text-muted-foreground">{provider.id === 'compatible' ? 'Enter the server address and save first.' : 'Save a key first.'} Without AI, the app uses its built-in templates.</p>}
      {result && (
        <div className={cn('rounded-md p-2 text-sm', result.ok ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger')}>{result.message}</div>
      )}
      {result && result.models.length > 0 && (
        <div className="text-xs">
          <span className="text-muted-foreground">Models you can use ({result.models.length}) — click to choose, then Save changes: </span>
          <span className="flex flex-wrap gap-1 pt-1">
            {result.models.slice(0, 40).map((m) => (
              <button key={m} type="button" onClick={() => onPickModel(m)} className="cursor-pointer rounded border px-1.5 py-0.5 hover:bg-muted">
                {m}
              </button>
            ))}
          </span>
          {result.models.length > 40 && (
            <span className="block pt-1 text-muted-foreground">…and {result.models.length - 40} more: start typing in the Model box to search them all.</span>
          )}
        </div>
      )}
      <datalist id="ai-models">
        {(result?.models ?? []).map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <AiPendingButton />
    </div>
  )
}

// ---------------- Instagram ----------------

function InstagramLoginCard() {
  const toast = useToast()
  const [status, setStatus] = useState<InstagramLoginStatus | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    api.instagram.status().then(setStatus)
  }, [])

  async function login() {
    setBusy(true)
    try {
      const s = await api.instagram.login()
      setStatus(s)
      toast(s.loggedIn ? 'Logged in to Instagram' : 'Instagram window closed — not logged in', s.loggedIn ? 'success' : 'error')
    } finally {
      setBusy(false)
    }
  }
  async function logout() {
    if (!window.confirm('Log out of Instagram in NextLead? Instagram checks will stop until you log in again.')) return
    setStatus(await api.instagram.logout())
    toast('Logged out of Instagram')
  }

  return (
    <Card>
      <CardHeader
        title="Instagram login"
        description="Use a spare Instagram account, not your main one. NextLead only looks at business profiles, slowly, and never posts, likes or messages."
      />
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm">
            Status:{' '}
            {status?.loggedIn ? <Badge tone="success">Logged in</Badge> : <Badge>Not logged in</Badge>}
            {status && (
              <span className="text-xs text-muted-foreground">
                · {status.checkedToday} of {status.dailyCap} profiles checked today
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={login} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {busy ? 'Waiting for you to log in…' : status?.loggedIn ? 'Open Instagram window' : 'Log in to Instagram'}
            </Button>
            {status?.loggedIn && (
              <Button variant="ghost" onClick={logout}>
                Log out
              </Button>
            )}
          </div>
        </div>
        {busy && (
          <p className="rounded-md bg-muted p-2 text-xs">
            An Instagram window has opened. Log in with your spare account there (and finish any check Instagram asks for yourself).
            It closes by itself once you're logged in — or close it when you're done.
          </p>
        )}
      </CardBody>
    </Card>
  )
}

function InstagramTab({ s, update }: { s: AppSettings; update: Updater }) {
  const ig = s.instagram
  return (
    <>
      <InstagramLoginCard />
      <Card>
        <CardHeader title="Safety limits" description="Slow and steady keeps the spare account safe." />
        <CardBody>
          <Grid>
            <Field label="Profiles per day (daily cap)">
              <Input
                type="number"
                min={1}
                value={ig.dailyCap}
                onChange={(e) => update('instagram', { dailyCap: num(e.target.value, ig.dailyCap) })}
              />
            </Field>
            <Field label="“Low followers” below">
              <Input
                type="number"
                min={0}
                value={ig.lowFollowerThreshold}
                onChange={(e) =>
                  update('instagram', { lowFollowerThreshold: num(e.target.value, ig.lowFollowerThreshold) })
                }
              />
            </Field>
            <Field label="Minimum wait between profiles (seconds)">
              <Input
                type="number"
                min={1}
                value={ig.minDelaySec}
                onChange={(e) => update('instagram', { minDelaySec: num(e.target.value, ig.minDelaySec) })}
              />
            </Field>
            <Field label="Maximum wait between profiles (seconds)">
              <Input
                type="number"
                min={1}
                value={ig.maxDelaySec}
                onChange={(e) => update('instagram', { maxDelaySec: num(e.target.value, ig.maxDelaySec) })}
              />
            </Field>
          </Grid>
        </CardBody>
      </Card>
    </>
  )
}

// ---------------- Agency ----------------

function LogoPicker() {
  const toast = useToast()
  const [logo, setLogo] = useState<string | null>(null)
  useEffect(() => void api.agency.logo().then(setLogo), [])
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-28 items-center justify-center overflow-hidden rounded-lg border bg-white">
        {logo ? <img src={logo} alt="Your logo" className="max-h-8 max-w-24 object-contain" /> : <span className="text-xs text-neutral-400">No logo</span>}
      </div>
      <Button size="sm" variant="outline" onClick={() => api.agency.pickLogo().then(setLogo, (e: Error) => toast(e.message, 'error'))}>
        {logo ? 'Change' : 'Choose image'}
      </Button>
      {logo && (
        <Button size="sm" variant="ghost" onClick={() => api.agency.clearLogo().then(setLogo)}>
          Remove
        </Button>
      )}
    </div>
  )
}

function AgencyTab({ s, update }: { s: AppSettings; update: Updater }) {
  const a = s.agency
  const setService = (i: number, patch: Partial<(typeof a.services)[number]>) =>
    update('agency', { services: a.services.map((sv, idx) => (idx === i ? { ...sv, ...patch } : sv)) })

  return (
    <Card>
      <CardHeader title="Agency profile" description="Used to write call openers and WhatsApp messages that sound like you, and on your proposals." />
      <CardBody className="space-y-5">
        <Grid>
          <Field label="Agency name">
            <Input value={a.agencyName} onChange={(e) => update('agency', { agencyName: e.target.value })} />
          </Field>
          <Field label="Your name">
            <Input value={a.ownerName} onChange={(e) => update('agency', { ownerName: e.target.value })} />
          </Field>
          <Field label="Phone (on proposals)">
            <Input value={a.phone} placeholder="+91 98xxx xxxxx" onChange={(e) => update('agency', { phone: e.target.value })} />
          </Field>
          <Field label="Email (on proposals)">
            <Input type="email" value={a.email} onChange={(e) => update('agency', { email: e.target.value })} />
          </Field>
          <Field label="Website (on proposals)">
            <Input value={a.website} placeholder="youragency.in" onChange={(e) => update('agency', { website: e.target.value })} />
          </Field>
          <Field label="Currency" hint="Used for your prices, proposals, deals and revenue.">
            <Select value={a.currency} onChange={(e) => update('agency', { currency: e.target.value })}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} — {formatMoney(1000, c)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Logo (on proposals)">
            <LogoPicker />
          </Field>
          <Field label="Pitch language">
            <Select value={a.pitchLanguage} onChange={(e) => update('agency', { pitchLanguage: e.target.value })}>
              {PITCH_LANGUAGES.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </Select>
          </Field>
        </Grid>
        <div>
          <div className="mb-1 text-xs font-medium">Services you offer (starting price is optional)</div>
          <p className="mb-2 text-xs text-muted-foreground">Prices fill in your proposals. Write monthly ones like “{formatMoney(8000, a.currency)}/month”.</p>
          <div className="space-y-2">
            {a.services.map((sv, i) => (
              <div key={i} className="flex gap-2">
                <Input value={sv.name} placeholder="Service" onChange={(e) => setService(i, { name: e.target.value })} />
                <Input
                  className="w-48"
                  value={sv.startingPrice}
                  placeholder={`e.g. ${formatMoney(15000, a.currency)}`}
                  onChange={(e) => setService(i, { startingPrice: e.target.value })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  title="Remove"
                  onClick={() => update('agency', { services: a.services.filter((_, idx) => idx !== i) })}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => update('agency', { services: [...a.services, { name: '', startingPrice: '' }] })}
          >
            <Plus className="h-3.5 w-3.5" /> Add service
          </Button>
        </div>
        <Field label="Rules for every AI pitch (one per line)" hint="e.g. Never mention price on the first call · Always offer a free website audit · We don't build mobile apps">
          <Textarea rows={4} value={a.pitchRules} onChange={(e) => update('agency', { pitchRules: e.target.value })} placeholder={'Never mention price on the first call\nAlways offer a free website audit'} />
        </Field>
        <Field label="Your tone — paste 1–3 of your own best messages (optional)" hint="The AI copies their tone and length, not their content. Templates (without AI) don't use this.">
          <Textarea rows={5} value={a.styleExamples} onChange={(e) => update('agency', { styleExamples: e.target.value })} placeholder="Hi Doctor 🙂 This is Rahul from Codifykit…" />
        </Field>
      </CardBody>
    </Card>
  )
}

// ---------------- Scraping ----------------

function SheetsTab({ s, update }: { s: AppSettings; update: Updater }) {
  return (
    <>
      <SheetsConnectCard />
      <Card>
        <CardHeader title="Sync options" description="Click Save changes at the top after changing these." />
        <CardBody className="space-y-4">
          <Switch
            checked={s.sheets.autoSync}
            onChange={(v) => update('sheets', { autoSync: v })}
            label="Update the Sheet automatically (after every search, and every 30 minutes while NextLead is open)"
          />
          <Switch
            checked={s.sheets.skipClosed}
            onChange={(v) => update('sheets', { skipClosed: v })}
            label="Leave out Won, Lost and Not interested leads"
          />
          <p className="text-xs text-muted-foreground">
            Tip: in the Sheet, change only <b>Status</b>, <b>Follow-up date</b> and <b>Notes</b> — those come back into NextLead on the next sync.
            Other columns are rewritten by NextLead each time.
          </p>
        </CardBody>
      </Card>
    </>
  )
}

function DesktopTab({ s, update }: { s: AppSettings; update: Updater }) {
  const d = s.desktop
  return (
    <Card>
      <CardHeader title="Reminders & startup" description="Click Save changes at the top after changing these." />
      <CardBody className="space-y-5">
        <div className="space-y-2">
          <Switch checked={d.dailyDigest} onChange={(v) => update('desktop', { dailyDigest: v })} label="Morning reminder: follow-ups due, overdue calls and hot new leads" />
          {d.dailyDigest && (
            <Field label="Show it at" hint="Once a day. If the laptop was off, it shows when you open NextLead.">
              <Input type="time" className="w-36" value={d.digestTime} onChange={(e) => update('desktop', { digestTime: e.target.value || '09:00' })} />
            </Field>
          )}
        </div>
        <Switch checked={d.weeklyReport} onChange={(v) => update('desktop', { weeklyReport: v })} label="Monday morning: a short report of last week (calls, meetings, wins)" />
        <Switch checked={d.jobAlerts} onChange={(v) => update('desktop', { jobAlerts: v })} label="Tell me when a search finishes or needs me (e.g. Google asks for a check)" />
        <Switch
          checked={d.closeToTray}
          onChange={(v) => update('desktop', { closeToTray: v })}
          label="Keep NextLead running in the tray when I close the window (searches and reminders continue)"
        />
        <Switch checked={d.startAtLogin} onChange={(v) => update('desktop', { startAtLogin: v })} label="Start NextLead in the tray when my computer starts" />
        <p className="-mt-1 text-xs text-muted-foreground">
          NextLead only works while it is open: the morning plan, rival checks and background work need it running. It starts quietly in the tray and uses almost nothing while idle.
        </p>
        <CallRules s={s} update={update} />
        <CallbackSettings s={s} update={update} />
        <Switch checked={d.keepAwake} onChange={(v) => update('desktop', { keepAwake: v })} label="Keep the computer awake while a search or background work is running (it can sleep again as soon as the work is done)" />
        <p className="text-xs text-muted-foreground">To close NextLead completely, right-click its tray icon and choose Quit NextLead.</p>
      </CardBody>
    </Card>
  )
}

function ScrapingTab({ s, update }: { s: AppSettings; update: Updater }) {
  const sc = s.scraping
  return (
    <Card>
      <CardHeader title="Scraping" description="How fast and how the app visits Google Maps and websites." />
      <CardBody>
        <Grid>
          <Field label="Minimum wait between places (seconds)">
            <Input
              type="number"
              min={0}
              value={sc.minDelaySec}
              onChange={(e) => update('scraping', { minDelaySec: num(e.target.value, sc.minDelaySec) })}
            />
          </Field>
          <Field label="Maximum wait between places (seconds)">
            <Input
              type="number"
              min={0}
              value={sc.maxDelaySec}
              onChange={(e) => update('scraping', { maxDelaySec: num(e.target.value, sc.maxDelaySec) })}
            />
          </Field>
          <Field label="Default country for phone numbers" hint="Two-letter code, e.g. IN for India.">
            <Input
              maxLength={2}
              value={sc.defaultRegion}
              onChange={(e) => update('scraping', { defaultRegion: e.target.value.toUpperCase() })}
            />
          </Field>
          <Field label="Browsers at the same time" hint="1 is safest.">
            <Input
              type="number"
              min={1}
              max={3}
              value={sc.concurrency}
              onChange={(e) => update('scraping', { concurrency: num(e.target.value, sc.concurrency) })}
            />
          </Field>
          <Field label="Proxy (optional)" hint="e.g. http://host:port or socks5://host:port">
            <Input value={sc.proxy} placeholder="None" onChange={(e) => update('scraping', { proxy: e.target.value })} />
          </Field>
          <Field label="Custom user-agent (optional)" hint="Leave empty to use the built-in browser's own.">
            <Input value={sc.userAgent} placeholder="Default" onChange={(e) => update('scraping', { userAgent: e.target.value })} />
          </Field>
        </Grid>
      </CardBody>
    </Card>
  )
}

// ---------------- Scoring ----------------

function ScoringTab({ s, update, onReset }: { s: AppSettings; update: Updater; onReset: () => void }) {
  return (
    <>
    <Card className="mb-6">
      <CardHeader
        title="Review screen"
        description="New leads wait on the Review page (A approve · S skip · X never pitch) before they reach “New leads to call”. Your decisions also teach the score."
      />
      <CardBody className="space-y-3">
        <Switch checked={s.review.enabled} onChange={(v) => update('review', { enabled: v })} label="Review new leads before calling (off = they go straight to the Call Tracker)" />
        <Field label="Approve automatically when the score is at least (0 = never)">
          <Input type="number" min={0} max={100} className="w-28" value={s.review.autoApproveMin} onChange={(e) => update('review', { autoApproveMin: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
        </Field>
        <Switch checked={s.review.autoSkipNoPhone} onChange={(v) => update('review', { autoSkipNoPhone: v })} label="Skip leads without a phone number automatically" />
      </CardBody>
    </Card>
    <LearningCard onApplied={(w) => update('scoring', w)} />
    <Card className="mb-6">
      <CardHeader
        title="Proof and confidence"
        description="Every problem shows its proof, when it was checked, and how sure NextLead is. Unsure problems are never used in pitches and add no points. Ads are only called “No ads found” after the Meta Ad Library or Google Ads Transparency was checked."
      />
      <CardBody>
        <Field label="Facts older than this many days are marked “may be outdated” and left out of pitches">
          <Input
            type="number"
            min={1}
            max={365}
            className="w-28"
            value={s.evidence.staleDays}
            onChange={(e) => update('evidence', { staleDays: Math.max(1, Math.min(365, Number(e.target.value) || 30)) })}
          />
        </Field>
      </CardBody>
    </Card>
    <Card>
      <CardHeader
        title="Opportunity score weights"
        description="Points added when a business has each problem. The total is capped at 100."
        action={
          <Button variant="outline" size="sm" onClick={onReset}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
          </Button>
        }
      />
      <CardBody>
        <div className="grid grid-cols-1 gap-x-8 gap-y-2 md:grid-cols-2">
          {(Object.keys(SCORING_LABELS) as (keyof ScoringWeights)[]).map((key) => (
            <div key={key} className="flex items-center justify-between gap-3 border-b py-2 last:border-0">
              <span className="text-sm">{SCORING_LABELS[key]}</span>
              <Input
                type="number"
                min={0}
                max={100}
                className="w-20 text-right"
                value={s.scoring[key]}
                onChange={(e) => update('scoring', { [key]: num(e.target.value, s.scoring[key]) })}
              />
            </div>
          ))}
        </div>
      </CardBody>
    </Card>
    </>
  )
}

// ---------------- Data ----------------

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`
  return `${(n / 1024 ** 3).toFixed(2)} GB`
}

function AutoBackupCard({ s, update }: { s: AppSettings; update: Updater }) {
  const toast = useToast()
  const [st, setSt] = useState<AutoBackupStatus | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => void api.autoBackup.status().then(setSt), [])
  const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <>
    <Card className="mb-6">
      <CardHeader
        title="Privacy"
        description="NextLead keeps your leads on this computer only. Nothing is sent anywhere unless you switch it on here."
      />
      <CardBody>
        <Switch
          checked={s.privacy.healthReports}
          onChange={(v) => update('privacy', { healthReports: v })}
          label="Help fix broken sources faster: when Google Maps or another site stops working, send an anonymous note (only the site name, version numbers and time — never leads or personal data)"
        />
      </CardBody>
    </Card>
    <Card className="mb-6">
      <CardHeader
        title="Automatic backups"
        description="Once a day NextLead saves a copy of all your data to a folder and keeps the newest ones. Pick a folder that syncs (Google Drive, OneDrive) to keep a copy off this laptop too."
      />
      <CardBody className="space-y-4">
        <Switch checked={s.backup.auto} onChange={(v) => update('backup', { auto: v })} label="Back up automatically every day" />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Folder:</span>
          <code className="max-w-full truncate rounded-md bg-muted px-2 py-1 text-xs">{st?.folder ?? '…'}</code>
          <Button size="sm" variant="outline" onClick={async () => setSt(await api.autoBackup.pickFolder())}>
            Change…
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void api.autoBackup.open()}>
            <FolderOpen className="h-3.5 w-3.5" /> Open
          </Button>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Keep the newest">
            <div className="flex items-center gap-2">
              <Input type="number" min={1} max={365} className="w-24" value={s.backup.keep} onChange={(e) => update('backup', { keep: Math.max(1, Number(e.target.value) || 14) })} />
              <span className="text-sm text-muted-foreground">daily backups</span>
            </div>
          </Field>
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              const r = await api.autoBackup.now()
              setSt(r)
              setBusy(false)
              toast(r.error ? `Backup failed: ${r.error}` : 'Backup saved', r.error ? 'error' : undefined)
            }}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Back up now
          </Button>
        </div>
        <div className="text-sm">
          {st?.error ? (
            <span className="text-danger">Last automatic backup failed: {st.error}</span>
          ) : st?.last ? (
            <span className="text-muted-foreground">
              Last backup: <b className="text-foreground">{when(st.last.at)}</b> · {(st.last.bytes / 1048576).toFixed(1)} MB · {st.files.length} kept
            </span>
          ) : (
            <span className="text-muted-foreground">No backup yet — the first one is made a minute after NextLead starts.</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">To go back to a backup: Restore (below) and pick a file from this folder.</p>
      </CardBody>
    </Card>
    </>
  )
}

function DataTab({ s, update }: { s: AppSettings; update: Updater }) {
  const toast = useToast()
  const [info, setInfo] = useState<AppInfo>()
  const [sizes, setSizes] = useState<{ databaseBytes: number; mediaBytes: number }>()
  const [busy, setBusy] = useState<string | null>(null)
  const refresh = () => {
    api.app.info().then(setInfo)
    api.data.sizes().then(setSizes)
  }
  useEffect(refresh, [])

  const open = (kind: 'data' | 'logs') => api.app.openFolder(kind).catch(() => toast('Could not open the folder', 'error'))

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label)
    try {
      await fn()
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Something went wrong', 'error')
    } finally {
      setBusy(null)
      refresh()
    }
  }

  return (
    <>
      <AutoBackupCard s={s} update={update} />
      <Card>
        <CardHeader title="Your data" description="All leads, notes and settings are stored in one file on this computer." />
        <CardBody className="space-y-4">
          {info && (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">App version</dt>
              <dd>{info.version}</dd>
              <dt className="text-muted-foreground">Database file</dt>
              <dd className="font-mono text-xs break-all">{info.dbPath}</dd>
              <dt className="text-muted-foreground">Size</dt>
              <dd>{sizes ? `${formatBytes(sizes.databaseBytes)} data · ${formatBytes(sizes.mediaBytes)} screenshots & images` : '…'}</dd>
              <dt className="text-muted-foreground">Key encryption</dt>
              <dd>
                {info.encryptionAvailable ? (
                  <Badge tone="success">
                    <KeyRound className="h-3 w-3" /> Protected by your operating system
                  </Badge>
                ) : (
                  <Badge tone="warning">Not available on this system</Badge>
                )}
              </dd>
            </dl>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => open('data')}>
              <FolderOpen className="h-4 w-4" /> Open data folder
            </Button>
            <Button variant="outline" onClick={() => open('logs')}>
              <FolderOpen className="h-4 w-4" /> Open logs folder
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Backup & restore"
          description="Make a backup every week or so, and keep it somewhere safe (Google Drive, a pen drive). Screenshots and Instagram images are not included — they come back when leads are checked again."
        />
        <CardBody className="flex flex-wrap gap-2">
          <Button
            onClick={() =>
              run('backup', async () => {
                const file = await api.data.backup()
                if (file) toast('Backup saved')
              })
            }
            disabled={!!busy}
          >
            {busy === 'backup' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Back up now…
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              run('restore', async () => {
                const res = await api.data.restore()
                if (res.message) toast(res.message, res.restored ? 'success' : 'error')
              })
            }
            disabled={!!busy}
          >
            <RotateCcw className="h-4 w-4" /> Restore from a backup…
          </Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Free up space" description="Deletes saved website screenshots and Instagram images. Your leads, notes and audit results stay." />
        <CardBody>
          <Button
            variant="outline"
            disabled={!!busy || !sizes?.mediaBytes}
            onClick={() => {
              if (!window.confirm('Delete all saved screenshots and Instagram images?')) return
              void run('media', async () => {
                const freed = await api.data.clearMedia()
                toast(`Freed ${formatBytes(freed)}`)
              })
            }}
          >
            <Trash2 className="h-4 w-4" /> Clear screenshots & images{sizes ? ` (${formatBytes(sizes.mediaBytes)})` : ''}
          </Button>
        </CardBody>
      </Card>
    </>
  )
}

// ---------------- Appearance ----------------

function AppearanceTab() {
  const { mode, setMode } = useTheme()
  const options: { value: ThemeMode; label: string }[] = [
    { value: 'system', label: 'Match my computer' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' }
  ]
  return (
    <div className="space-y-6">
    <Card>
      <CardHeader title="Appearance" description="Saved instantly." />
      <CardBody className="flex gap-2">
        {options.map((o) => (
          <Button key={o.value} variant={mode === o.value ? 'primary' : 'outline'} onClick={() => setMode(o.value)}>
            {o.label}
          </Button>
        ))}
      </CardBody>
    </Card>
    <MascotStudio />
    </div>
  )
}

/** Part C call rules. */
function CallRules({ s, update }: { s: AppSettings; update: Updater }) {
  const c = s.crm
  const num = (k: keyof AppSettings['crm'], label: string, min: number, max: number) => (
    <label className="flex items-center gap-2 text-sm">
      <Input type="number" className="w-20" min={min} max={max} value={Number(c[k])} onChange={(e) => update('crm', { [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })} />
      <span className="text-muted-foreground">{label}</span>
    </label>
  )
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="text-sm font-medium">Call rules</div>
      <Switch checked={c.requireNextStep} onChange={(v) => update('crm', { requireNextStep: v })} label="Every open lead needs a next step (follow-up date or a sequence); off = only a suggestion" />
      {num('attemptLimit', 'unanswered calls …', 2, 20)}
      {num('attemptDays', '… within this many days → offer “Unreachable”', 3, 60)}
      {num('unreachableDays', 'days before an Unreachable lead comes back for one more try', 7, 365)}
      {num('proposalStaleDays', 'days without a reply → “Follow up on proposal”', 1, 30)}
      {num('renewalDays', 'days before a retainer ends → “Renewal / upsell call”', 7, 90)}
    </div>
  )
}

/** D1: callback times, reminders and festival dates. */
function CallbackSettings({ s, update }: { s: AppSettings; update: Updater }) {
  const f = s.followUp
  const t = (k: 'morning' | 'afternoon' | 'evening' | 'night', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <Input type="time" className="w-28" value={f[k]} onChange={(e) => update('followUp', { [k]: e.target.value || f[k] })} />
      <span className="text-muted-foreground">“{label}”</span>
    </label>
  )
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="text-sm font-medium">Callback times and reminders</div>
      <div className="grid grid-cols-2 gap-2">
        {t('morning', 'morning')}
        {t('afternoon', 'afternoon')}
        {t('evening', 'evening')}
        {t('night', 'night / tonight')}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Input type="number" className="w-20" min={0} max={120} value={f.remindMinutes} onChange={(e) => update('followUp', { remindMinutes: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })} />
        <span className="text-muted-foreground">minutes before a callback, show a reminder</span>
      </label>
      <Switch checked={f.telegram} onChange={(v) => update('followUp', { telegram: v })} label="Also send callback reminders to Telegram" />
      <div className="text-xs text-muted-foreground">Festivals for “after Diwali” etc. — one line each: names, then dates (YYYY-MM-DD). Please check the dates each year.</div>
      <Textarea
        rows={6}
        className="font-mono text-xs"
        defaultValue={f.festivals.map((x) => `${x.names.join(' / ')}: ${x.dates.join(', ')}`).join('\n')}
        onBlur={(e) =>
          update('followUp', {
            festivals: e.target.value
              .split('\n')
              .map((line) => {
                const [names, dates] = line.split(':')
                return {
                  names: (names ?? '').split('/').map((x) => x.trim().toLowerCase()).filter(Boolean),
                  dates: (dates ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))
                }
              })
              .filter((x) => x.names.length && x.dates.length)
          })
        }
      />
    </div>
  )
}

/** D5: spoken agent replies — the computer's voices (free) or ElevenLabs (own key). */
function AgentVoiceCard({ s, update }: { s: AppSettings; update: Updater }) {
  const [status, setStatus] = useState<Record<SecretKey, SecretStatus>>()
  useEffect(() => void api.secrets.status().then(setStatus), [])
  return (
    <Card className="mt-6">
      <CardHeader title="Agent voice replies" description="The agent can read its answers aloud. The computer's own voices are free and work offline. ElevenLabs sounds more natural but needs your own key; its free tier is small and heavier use costs money." />
      <CardBody className="space-y-3">
        <Select value={s.agent.speakReplies} onChange={(e) => update('agent', { speakReplies: e.target.value as AppSettings['agent']['speakReplies'] })}>
          <option value="off">Off</option>
          <option value="system">Computer voice (free)</option>
          <option value="elevenlabs">ElevenLabs (your key)</option>
        </Select>
        {s.agent.speakReplies === 'elevenlabs' && (
          <>
            <SecretField secretKey="elevenlabsApiKey" label="ElevenLabs API key" placeholder="Paste your key" status={status?.elevenlabsApiKey} onChange={setStatus} />
            <Field label="Voice ID (from your ElevenLabs Voices page)">
              <Input value={s.agent.elevenVoiceId} onChange={(e) => update('agent', { elevenVoiceId: e.target.value.trim() })} />
            </Field>
          </>
        )}
      </CardBody>
    </Card>
  )
}
