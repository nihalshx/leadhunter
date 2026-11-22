// The typed bridge between the UI (renderer) and the main process.
// The preload script exposes an object of this shape as `window.api`.

import type { AppSettings, DeepPartial, ScoringWeights, SecretKey, SecretStatus } from './settings'
import type { GeocodeResult, JobLogLine, JobView, NewSearchInput } from './jobs'
import type { LeadDetail, LeadRow } from './leads'
import type { CallQueueRow, CrmUpdate, DashboardData, LogCallInput } from './insights'
import type { ExportOptions, ExportResult } from './export'
import type { SheetsStatus, SheetsSyncResult } from './sheets'
import type { LeadChange, ScheduleInput, ScheduleView } from './schedules'
import type { TelegramStatus, WebhookConfig, WebhookDelivery } from './integrations'
import type { AiUsageSummary } from './aiUsage'
import type { CalendarMeeting, CalendarStatus } from './calendar'
import type { McpStatus } from './mcp'
import type { LiveBrowserFrame, LiveBrowserInput, LiveBrowserWhich } from './liveBrowser'
import type { MeetingView, StartMeetingInput } from './meetings'
import type { ActivityData } from './activity'
import type { PipelineColumn, PipelineQuery } from './pipeline'
import type { CompetitorComparison } from './competitors'
import type { WeeklyReport } from './report'
import type { AutoBackupStatus } from './backup'
import type { OnboardingStatus } from './onboarding'
import type { BackgroundState } from './tasks'
import type { ExclusionKind, ExclusionRule } from './exclusions'
import type { EstimateResult } from './estimate'
import type { Suggestion } from './learn'
import type { CalItem } from './agenda'
import type { Note, NoteDoc, NoteListItem } from './notes'
import type { ChatItem, Suggestion as ChatSuggestion } from './leadChat'
import type { AgentActionLog, AgentContext, AgentPlan, AgentReply, AgentTurn } from './agent'

export interface ImageFlagView {
  kind: 'templateImage' | 'repetitiveFeed'
  status: 'possible' | 'confirmed'
  file: string | null
  others: number
  sim: number | null
  otherFiles: string[]
  distance: number | null
}

export interface ReviewQueue {
  total: number
  cards: { id: number; name: string; category: string | null; area: string | null; score: number | null; estimateLow: number | null; estimateCurrency: string | null; radar: string | null }[]
}
export type LearningStatus = Suggestion & { current: ScoringWeights }

export interface ScanReportInfo {
  id: number
  businessId: number
  pdfFile: string | null
  pngFile: string | null
  lang: string
  createdAt: string
  sentAt: string | null
  exists: boolean
}

export interface EstimateView {
  result: EstimateResult | null
  computedAt: string | null
  money: boolean
  lowText: string | null
  rangeText: string | null
  comparison: string | null
  calibratedFrom: number
}
import type { LeadReviews, ReviewRunState, ReviewsLoginStatus } from './reviews'
import type { Sequence, SequenceRunView, SequenceStep, SequenceTask } from './sequences'
import type { Deal, ProposalDraft, ProposalInput, ProposalRecord, RevenueSummary } from './deals'
import type { UpdateStatus } from './updates'
import type { LocalAiStatus } from './localAi'
import type { AskReply, AskTurn } from './ask'
import type { InstagramLoginStatus } from './instagram'

export interface AppInfo {
  version: string
  platform: NodeJS.Platform
  userDataPath: string
  dbPath: string
  logsPath: string
  encryptionAvailable: boolean
}

export interface DbSummary {
  businesses: number
  searches: number
  callable: number
  followUpsDueToday: number
  meetingsSet: number
  won: number
}

export type FolderKind = 'data' | 'logs'

export interface AiRunState {
  running: boolean
  done: number
  total: number
  message: string
}

export interface NextLeadApi {
  app: {
    info(): Promise<AppInfo>
    openFolder(kind: FolderKind): Promise<void>
    /** The tray or a notification asks to open a screen, e.g. '/calls'. */
    onNavigate(cb: (route: string) => void): () => void
  }
  settings: {
    get(): Promise<AppSettings>
    save(patch: DeepPartial<AppSettings>): Promise<AppSettings>
    resetScoring(): Promise<AppSettings>
    /** Called whenever settings are saved anywhere in the app. */
    onChange(cb: (s: AppSettings) => void): () => void
  }
  secrets: {
    status(): Promise<Record<SecretKey, SecretStatus>>
    set(key: SecretKey, value: string | null): Promise<Record<SecretKey, SecretStatus>>
  }
  db: {
    summary(): Promise<DbSummary>
  }
  geocode: {
    search(query: string): Promise<GeocodeResult[]>
  }
  jobs: {
    create(input: NewSearchInput): Promise<JobView>
    list(): Promise<JobView[]>
    logs(id: number): Promise<JobLogLine[]>
    pause(id: number): Promise<void>
    resume(id: number): Promise<void>
    cancel(id: number): Promise<void>
    showBrowser(visible: boolean, which?: 'maps' | 'instagram'): Promise<void>
    browserVisible(): Promise<boolean>
    /** Subscribe to live updates; returns an unsubscribe function. */
    onUpdate(cb: (job: JobView) => void): () => void
    onLog(cb: (line: JobLogLine) => void): () => void
  }
  leads: {
    list(): Promise<LeadRow[]>
    get(id: number): Promise<LeadDetail | null>
    /** Check (or re-check) this lead's website now. */
    auditWebsite(id: number): Promise<LeadDetail | null>
    /** Delete leads for good. Returns how many were deleted. */
    remove(ids: number[]): Promise<number>
    setStatus(ids: number[], status: string): Promise<void>
  }
  data: {
    sizes(): Promise<{ databaseBytes: number; mediaBytes: number }>
    backup(): Promise<string | null>
    restore(): Promise<{ restored: boolean; message: string }>
    clearMedia(): Promise<number>
  }
  crm: {
    update(id: number, patch: CrmUpdate): Promise<LeadDetail | null>
    logCall(id: number, input: LogCallInput): Promise<LeadDetail | null>
    deleteCall(callId: number, leadId: number): Promise<LeadDetail | null>
    queue(): Promise<{ due: CallQueueRow[]; fresh: CallQueueRow[]; today: string }>
  }
  dashboard: {
    get(): Promise<DashboardData>
  }
  instagram: {
    status(): Promise<InstagramLoginStatus>
    /** Opens the Instagram window on the login page; resolves when logged in or closed. */
    login(): Promise<InstagramLoginStatus>
    logout(): Promise<InstagramLoginStatus>
    /** Check this lead's Instagram now. */
    auditLead(id: number): Promise<{ lead: LeadDetail | null; message: string }>
  }
  ai: {
    /** Test the saved Gemini key; also lists Flash models the key can use. */
    testKey(purpose?: 'text' | 'vision'): Promise<{ ok: boolean; message: string; models: string[] }>
    /** Voice note → text with Gemini (audio as base64). */
    transcribe(base64: string, mimeType: string): Promise<string>
    /** This month's AI requests, tokens and estimated cost. */
    usageSummary(): Promise<AiUsageSummary>
    /** Save all AI requests as a CSV file (asks where). Returns the path, or null if cancelled. */
    exportUsage(): Promise<string | null>
    usage(): Promise<{ used: number; limit: number; exhausted: boolean; waiting: number; hasKey: boolean; enabled: boolean; pending: number }>
    runPending(): Promise<AiRunState>
    stopPending(): Promise<void>
    state(): Promise<AiRunState>
    onProgress(cb: (s: AiRunState) => void): () => void
    /** AI review + AI pitch for one lead now. */
    reviewLead(id: number): Promise<{ lead: LeadDetail | null; outcome: string }>
  }
  export: {
    /** How many leads the options would export (for the preview). */
    count(opts: ExportOptions): Promise<number>
    /** Ask where to save, then write the file. */
    run(opts: ExportOptions): Promise<ExportResult>
    openFile(path: string): Promise<void>
    showInFolder(path: string): Promise<void>
  }
  sheets: {
    status(): Promise<SheetsStatus>
    /** The Apps Script to paste into the Google Sheet. */
    script(): Promise<string>
    /** Test the Web app link and save it. */
    connect(url: string): Promise<SheetsStatus>
    disconnect(): Promise<SheetsStatus>
    sync(): Promise<SheetsSyncResult>
    openSheet(): Promise<void>
    onChange(cb: (s: SheetsStatus) => void): () => void
  }
  schedules: {
    list(): Promise<ScheduleView[]>
    /** Create (id null) or change a schedule. */
    save(id: number | null, input: ScheduleInput): Promise<ScheduleView[]>
    setEnabled(id: number, enabled: boolean): Promise<ScheduleView[]>
    remove(id: number): Promise<ScheduleView[]>
    runNow(id: number): Promise<ScheduleView[]>
  }
  changes: {
    list(opts?: { businessId?: number; days?: number; limit?: number }): Promise<LeadChange[]>
    markSeen(ids?: number[]): Promise<void>
  }
  telegram: {
    status(): Promise<TelegramStatus>
    /** Check the bot key with Telegram, save it, and show a pairing code. */
    connect(token: string): Promise<TelegramStatus>
    newCode(): Promise<TelegramStatus>
    test(): Promise<{ ok: boolean; message: string }>
    disconnect(): Promise<TelegramStatus>
  }
  webhooks: {
    /** A new webhook with a fresh signing secret (not saved yet). */
    create(): Promise<WebhookConfig>
    save(hooks: WebhookConfig[]): Promise<WebhookConfig[]>
    test(hook: WebhookConfig): Promise<{ ok: boolean; message: string }>
    sendAll(id: string): Promise<{ sent: number; failed: number }>
    deliveries(): Promise<WebhookDelivery[]>
  }
  updates: {
    status(): Promise<UpdateStatus>
    check(): Promise<UpdateStatus>
    /** Windows: restart now to install the downloaded version. */
    install(): Promise<{ ok: boolean; message: string }>
    /** macOS/Linux: open the download page. */
    openDownload(): Promise<void>
    onStatus(cb: (s: UpdateStatus) => void): () => void
  }
  localAi: {
    status(): Promise<LocalAiStatus>
    /** Starts (or resumes) downloading a model; progress arrives through onStatus. */
    download(id: string): Promise<void>
    cancel(id: string): Promise<void>
    remove(id: string): Promise<void>
    onStatus(cb: (s: LocalAiStatus) => void): () => void
  }
  ask: {
    send(history: AskTurn[], message: string): Promise<AskReply>
    confirm(actionId: string): Promise<{ ok: boolean; changed: number; message: string }>
    cancel(actionId: string): Promise<void>
  }
  calendar: {
    status(): Promise<CalendarStatus>
    connect(url: string): Promise<CalendarStatus>
    disconnect(): Promise<CalendarStatus>
    /** Meetings from the start of today for `days` days (default 1). */
    meetings(days?: number): Promise<CalendarMeeting[]>
  }
  activity: {
    /** Calls and meetings per day for the last `weeks` weeks (default 53), with streaks. */
    get(weeks?: number): Promise<ActivityData>
  }
  report: {
    /** 0 = this week so far, 1 = last week. */
    weekly(offset?: number): Promise<WeeklyReport>
  }
  autoBackup: {
    status(): Promise<AutoBackupStatus>
    /** Back up now (today's file). */
    now(): Promise<AutoBackupStatus>
    open(): Promise<void>
    pickFolder(): Promise<AutoBackupStatus>
  }
  onboarding: {
    status(): Promise<OnboardingStatus>
  }
  competitors: {
    /** Similar businesses nearby (from your own data) and who is doing better. */
    get(businessId: number): Promise<CompetitorComparison | null>
  }
  /** AI agent (D5): plans, shows what it will do, changes things only after you approve. */
  agent: {
    send(history: AgentTurn[], message: string, ctx?: AgentContext): Promise<AgentReply>
    /** Run approved steps (all, or some). Big changes need confirmText "yes". */
    approve(planId: string, stepIds?: string[], confirmText?: string): Promise<AgentPlan>
    cancel(planId: string, stepIds?: string[]): Promise<AgentPlan | null>
    /** Pick which lead was meant ("which Ravi?"). */
    choose(planId: string, stepId: string, leadId: number): Promise<AgentPlan>
    actions(): Promise<AgentActionLog[]>
    undo(actionId: number): Promise<string>
    /** ElevenLabs voice (only with a key in Settings); audio as a data URL. */
    speak(text: string): Promise<string | null>
  }
  /** My mascot: draw a shape with AI (no AI → a plain message). */
  mascot: {
    draw(description: string): Promise<{ ok: true; definition: import('open-bot-avatar').AvatarDefinition } | { ok: false; error: string }>
  }
  /** Lead chat (D4): one timeline per lead; suggestions are only applied when you tap them. */
  chat: {
    timeline(businessId: number): Promise<ChatItem[]>
    /** Save a typed / spoken note (audio as a data URL, kept only if Settings say so) and get suggestions. */
    add(businessId: number, text: string, audio?: string | null): Promise<{ timeline: ChatItem[]; suggestions: ChatSuggestion[] }>
    apply(businessId: number, s: ChatSuggestion): Promise<LeadDetail | null>
    /** WhatsApp's own "Export chat" (.txt, without media). */
    importWhatsApp(businessId: number, text: string, fileName?: string): Promise<{ added: number; skipped: number; warning: string | null }>
    search(q: string, businessId?: number | null): Promise<{ businessId: number; name: string; at: string; text: string }[]>
  }
  /** Notes and to-dos (D3). */
  notes: {
    list(): Promise<NoteListItem[]>
    get(id: number): Promise<Note | null>
    create(input?: { parentId?: number | null; title?: string; templateId?: number | null }): Promise<Note>
    /** Autosave. */
    save(id: number, title: string, doc: NoteDoc): Promise<Note>
    remove(id: number): Promise<void>
    pin(id: number, pinned: boolean): Promise<void>
    move(id: number, parentId: number | null): Promise<void>
    search(q: string): Promise<{ id: number; title: string; snippet: string }[]>
    versions(id: number): Promise<{ id: number; title: string; savedAt: string }[]>
    restore(versionId: number): Promise<Note>
    templates(): Promise<{ id: number; title: string }[]>
    addTodo(text: string, due: string | null, businessId?: number | null): Promise<number>
    mentioning(businessId: number): Promise<{ id: number; title: string }[]>
    /** Saves a pasted image; returns its media path. */
    saveImage(dataUrl: string): Promise<string>
  }
  /** Calendar page (D2): callbacks, meetings, sequence steps, renewals, to-dos, your calendar. */
  agenda: {
    items(from: string, to: string): Promise<CalItem[]>
    /** Reschedule (lead follow-up or to-do). Returns what Undo needs. */
    move(id: string, date: string, time: string | null): Promise<{ undo: { id: string; date: string; time: string | null } }>
    todoDone(todoId: number, done: boolean): Promise<void>
  }
  /** Template / stock-photo matches (Feature 8): Confirm before they are ever pitched. */
  images: {
    flags(businessId: number): Promise<ImageFlagView[]>
    verdict(businessId: number, kind: string, v: 'confirm' | 'reject'): Promise<ImageFlagView[]>
  }
  /** New-business radar: domain watch, ad checks. */
  radar: {
    stats(): Promise<{
      found30: number
      leads30: number
      hitRate: number | null
      suggestOff: boolean
      recent: { domain: string; keyword: string | null; market: string | null; status: string; businessId: number | null; firstSeenAt: string }[]
    }>
    /** Queue a domain-watch poll and ad checks for hot leads now. Returns how many tasks were added. */
    pollNow(): Promise<number>
    /** Check the Ad Library / Ads Transparency for one lead now (in the background). */
    checkAds(businessId: number): Promise<number>
  }
  /** Review screen: approve / skip / exclude new leads (A / S / X). */
  review: {
    queue(): Promise<ReviewQueue>
    decide(businessId: number, decision: 'approve' | 'skip' | 'exclude'): Promise<ReviewQueue>
    undo(businessId: number): Promise<ReviewQueue>
  }
  /** Self-learning score: suggestions only; the owner applies or ignores. */
  learning: {
    status(): Promise<LearningStatus>
    apply(): Promise<ScoringWeights>
    starter(niche: string): Promise<ScoringWeights>
    rollback(versionId: number): Promise<ScoringWeights>
    history(): Promise<{ id: number; weights: ScoringWeights; source: string; metrics: unknown; appliedAt: string }[]>
  }
  /** Free scan report (PDF + phone image). Nothing is sent automatically. */
  scan: {
    latest(businessId: number): Promise<ScanReportInfo | null>
    /** Makes (or reuses, if nothing changed) the PDF and PNG. lang: en | hi | ml | ta | ar. */
    make(businessId: number, lang?: string): Promise<ScanReportInfo>
    /** Opens WhatsApp / SMS / email with a message ready and shows the file to attach. */
    send(businessId: number, channel: 'whatsapp' | 'sms' | 'email'): Promise<ScanReportInfo>
    open(reportId: number, which: 'pdf' | 'png'): Promise<void>
    /** Queue reports for many leads (made one at a time in the background). Returns how many were queued. */
    bulk(businessIds: number[], lang?: string): Promise<number>
  }
  /** "Money left on the table" estimate (comparison first; money only at high confidence). */
  estimate: {
    get(businessId: number): Promise<EstimateView>
    recompute(businessId: number): Promise<EstimateView>
    /** After the inputs changed. Returns how many leads have an estimate. */
    recomputeAll(): Promise<number>
    testList(): Promise<{ id: number; name: string; area: string | null; view: EstimateView }[]>
    verdict(businessId: number, v: 'too_high' | 'ok' | 'too_low'): Promise<{ id: number; name: string; area: string | null; view: EstimateView }[]>
    /** A client told you about how many customers they get a month. */
    calibrate(businessId: number, customersPerMonth: number): Promise<{ saved: boolean; niche: string | null; answers: number }>
  }
  /** Never-pitch list: clients, chains, do-not-call numbers. Excluding hides; it never deletes. */
  exclusions: {
    list(search?: string): Promise<ExclusionRule[]>
    add(kind: ExclusionKind, value: string, reason?: string | null): Promise<{ added: boolean; excludedLeads: number }>
    remove(id: number): Promise<number>
    /** A CSV or list of phone numbers / websites (do-not-call list). */
    import(text: string, reason?: string): Promise<{ phones: number; domains: number; skipped: number; excludedLeads: number }>
    /** Returns the lead's exclusion reason afterwards. */
    excludeLead(id: number, by?: 'business' | 'client' | 'phone' | 'domain', reason?: string | null): Promise<string | null>
    /** Undo: removes every rule that matches this lead. */
    unexcludeLead(id: number): Promise<number>
    counts(): Promise<{ rules: number; excludedLeads: number }>
  }
  /** Background work: re-checks and refreshes that run between searches. */
  tasks: {
    state(): Promise<BackgroundState>
    setPaused(paused: boolean): Promise<BackgroundState>
    retryFailed(): Promise<BackgroundState>
    /** Clear a paused source so it is tried again now. */
    testSource(source: string): Promise<BackgroundState>
    /** Read one well-known place now to check that NextLead can still read Google Maps. */
    runSelfTest(): Promise<BackgroundState>
    onState(cb: (s: BackgroundState) => void): () => void
  }
  reviews: {
    get(businessId: number): Promise<LeadReviews>
    /** Read Google reviews for these leads in the background (one run at a time). */
    start(businessIds: number[]): Promise<ReviewRunState>
    stop(): Promise<void>
    state(): Promise<ReviewRunState>
    onState(cb: (s: ReviewRunState) => void): () => void
    /** Signed in to Google in the reviews browser? */
    status(): Promise<ReviewsLoginStatus>
    /** Opens the Google sign-in window; resolves when it closes. */
    login(): Promise<ReviewsLoginStatus>
    logout(): Promise<ReviewsLoginStatus>
  }
  pipeline: {
    get(q?: PipelineQuery): Promise<PipelineColumn[]>
  }
  sequences: {
    list(): Promise<Sequence[]>
    save(input: { id?: number | null; name: string; steps: SequenceStep[] }): Promise<Sequence[]>
    remove(id: number): Promise<Sequence[]>
    /** Starts today; closed leads are skipped. */
    start(businessIds: number[], sequenceId: number): Promise<{ started: number; skipped: number }>
    stop(businessId: number): Promise<void>
    /** The lead's current (or last) sequence. */
    run(businessId: number): Promise<SequenceRunView | null>
    /** Steps due today or earlier. */
    tasks(): Promise<SequenceTask[]>
    complete(runId: number, result?: 'done' | 'skipped'): Promise<SequenceRunView | null>
  }
  deals: {
    get(businessId: number): Promise<Deal | null>
    /** Saves the deal and marks the lead Won. */
    save(deal: Deal): Promise<Deal>
    remove(businessId: number): Promise<void>
    revenue(): Promise<RevenueSummary>
  }
  proposals: {
    draft(businessId: number): Promise<ProposalDraft>
    /** Makes the PDF in Documents/NextLead proposals. */
    create(input: ProposalInput): Promise<ProposalRecord>
    list(businessId: number): Promise<ProposalRecord[]>
    open(id: number): Promise<void>
    show(id: number): Promise<void>
    remove(id: number): Promise<void>
  }
  agency: {
    /** The logo as a data URL, or null. */
    logo(): Promise<string | null>
    pickLogo(): Promise<string | null>
    clearLogo(): Promise<null>
  }
  meetings: {
    /** All meetings (newest first), or one lead's. */
    list(businessId?: number | null): Promise<MeetingView[]>
    get(id: number): Promise<MeetingView>
    start(input: StartMeetingInput): Promise<MeetingView>
    /** A piece of the recording (saved to disk straight away). */
    append(id: number, data: Uint8Array): Promise<void>
    finish(id: number, durationS: number): Promise<MeetingView>
    setStatus(id: number, status: 'transcribing' | 'recorded' | 'failed', error?: string | null): Promise<MeetingView>
    /** Offline transcript made in this window; the summary follows. */
    saveTranscript(id: number, text: string): Promise<MeetingView>
    transcribeGemini(id: number): Promise<MeetingView>
    summarise(id: number): Promise<MeetingView>
    /** Put the suggested status, follow-up and a notes line on the lead. */
    apply(id: number): Promise<MeetingView>
    link(id: number, businessId: number | null): Promise<MeetingView>
    rename(id: number, title: string): Promise<MeetingView>
    deleteAudio(id: number): Promise<MeetingView>
    delete(id: number): Promise<void>
  }
  liveBrowser: {
    /** Start showing one of NextLead's browsers in the panel. ok=false if it isn't open yet. */
    start(which: LiveBrowserWhich): Promise<{ ok: boolean; url: string | null }>
    stop(): Promise<void>
    /** Browsers opened so far in this session. */
    available(): Promise<LiveBrowserWhich[]>
    /** Let mouse and keyboard reach the page (the owner took control). */
    control(on: boolean): Promise<void>
    input(ev: LiveBrowserInput): Promise<void>
    openWindow(which: LiveBrowserWhich): Promise<void>
    onFrame(cb: (frame: LiveBrowserFrame) => void): () => void
  }
  mcp: {
    status(): Promise<McpStatus>
    newToken(): Promise<McpStatus>
  }
}
