// Runs before the UI loads. Exposes a small, typed, safe API as `window.api`.
// The UI never gets direct access to Node.js or the file system.

import { contextBridge, ipcRenderer } from 'electron'
import type { NextLeadApi } from '@shared/api'

// Errors reach the screens as plain sentences (without Electron's "Error invoking remote method…").
const invoke = (channel: string, ...args: unknown[]) =>
  ipcRenderer.invoke(channel, ...args).catch((err: unknown) => {
    const raw = err instanceof Error ? err.message : String(err)
    throw new Error(raw.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, ''))
  })

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: NextLeadApi = {
  app: {
    info: () => invoke('app:info'),
    openFolder: (kind) => invoke('app:openFolder', kind),
    onNavigate: (cb) => subscribe('app:navigate', cb)
  },
  settings: {
    get: () => invoke('settings:get'),
    save: (patch) => invoke('settings:save', patch),
    resetScoring: () => invoke('settings:resetScoring'),
    onChange: (cb) => subscribe('settings:changed', cb)
  },
  secrets: {
    status: () => invoke('secrets:status'),
    set: (key, value) => invoke('secrets:set', key, value)
  },
  db: {
    summary: () => invoke('db:summary')
  },
  geocode: {
    search: (query) => invoke('geocode:search', query)
  },
  jobs: {
    create: (input) => invoke('jobs:create', input),
    list: () => invoke('jobs:list'),
    logs: (id) => invoke('jobs:logs', id),
    pause: (id) => invoke('jobs:pause', id),
    resume: (id) => invoke('jobs:resume', id),
    cancel: (id) => invoke('jobs:cancel', id),
    showBrowser: (visible, which) => invoke('jobs:showBrowser', visible, which),
    browserVisible: () => invoke('jobs:browserVisible'),
    onUpdate: (cb) => subscribe('jobs:update', cb),
    onLog: (cb) => subscribe('jobs:log', cb)
  },
  leads: {
    list: () => invoke('leads:list'),
    get: (id) => invoke('leads:get', id),
    auditWebsite: (id) => invoke('leads:auditWebsite', id),
    remove: (ids) => invoke('leads:remove', ids),
    setStatus: (ids, status) => invoke('leads:setStatus', ids, status)
  },
  data: {
    sizes: () => invoke('data:sizes'),
    backup: () => invoke('data:backup'),
    restore: () => invoke('data:restore'),
    clearMedia: () => invoke('data:clearMedia')
  },
  crm: {
    update: (id, patch) => invoke('crm:update', id, patch),
    logCall: (id, input) => invoke('crm:logCall', id, input),
    deleteCall: (callId, leadId) => invoke('crm:deleteCall', callId, leadId),
    queue: () => invoke('crm:queue')
  },
  dashboard: {
    get: () => invoke('dashboard:get')
  },
  instagram: {
    status: () => invoke('instagram:status'),
    login: () => invoke('instagram:login'),
    logout: () => invoke('instagram:logout'),
    auditLead: (id) => invoke('instagram:auditLead', id)
  },
  ai: {
    testKey: (purpose) => invoke('ai:testKey', purpose),
    usageSummary: () => invoke('ai:usageSummary'),
    transcribe: (base64, mimeType) => invoke('ai:transcribe', base64, mimeType),
    exportUsage: () => invoke('ai:exportUsage'),
    usage: () => invoke('ai:usage'),
    runPending: () => invoke('ai:runPending'),
    stopPending: () => invoke('ai:stopPending'),
    state: () => invoke('ai:state'),
    onProgress: (cb) => subscribe('ai:progress', cb),
    reviewLead: (id) => invoke('ai:reviewLead', id)
  },
  sheets: {
    status: () => invoke('sheets:status'),
    script: () => invoke('sheets:script'),
    connect: (url) => invoke('sheets:connect', url),
    disconnect: () => invoke('sheets:disconnect'),
    sync: () => invoke('sheets:sync'),
    openSheet: () => invoke('sheets:open'),
    onChange: (cb) => subscribe('sheets:changed', cb)
  },
  schedules: {
    list: () => invoke('schedules:list'),
    save: (id, input) => invoke('schedules:save', id, input),
    setEnabled: (id, enabled) => invoke('schedules:setEnabled', id, enabled),
    remove: (id) => invoke('schedules:remove', id),
    runNow: (id) => invoke('schedules:runNow', id)
  },
  changes: {
    list: (opts) => invoke('changes:list', opts),
    markSeen: (ids) => invoke('changes:markSeen', ids)
  },
  telegram: {
    status: () => invoke('telegram:status'),
    connect: (token) => invoke('telegram:connect', token),
    newCode: () => invoke('telegram:newCode'),
    test: () => invoke('telegram:test'),
    disconnect: () => invoke('telegram:disconnect')
  },
  webhooks: {
    create: () => invoke('webhooks:create'),
    save: (hooks) => invoke('webhooks:save', hooks),
    test: (hook) => invoke('webhooks:test', hook),
    sendAll: (id) => invoke('webhooks:sendAll', id),
    deliveries: () => invoke('webhooks:deliveries')
  },
  updates: {
    status: () => invoke('updates:status'),
    check: () => invoke('updates:check'),
    install: () => invoke('updates:install'),
    openDownload: () => invoke('updates:openDownload'),
    onStatus: (cb) => subscribe('updates:status', cb)
  },
  localAi: {
    status: () => invoke('localai:status'),
    download: (id) => invoke('localai:download', id),
    cancel: (id) => invoke('localai:cancel', id),
    remove: (id) => invoke('localai:remove', id),
    onStatus: (cb) => subscribe('localai:status', cb)
  },
  calendar: {
    status: () => invoke('calendar:status'),
    connect: (url) => invoke('calendar:connect', url),
    disconnect: () => invoke('calendar:disconnect'),
    meetings: (days) => invoke('calendar:meetings', days)
  },
  activity: {
    get: (weeks) => invoke('activity:get', weeks)
  },
  report: {
    weekly: (offset) => invoke('report:weekly', offset ?? 0)
  },
  autoBackup: {
    status: () => invoke('backup:status'),
    now: () => invoke('backup:now'),
    open: () => invoke('backup:open'),
    pickFolder: () => invoke('backup:pickFolder')
  },
  onboarding: {
    status: () => invoke('onboarding:status')
  },
  competitors: {
    get: (id) => invoke('competitors:get', id)
  },
  agent: {
    send: (history, message, ctx) => invoke('agent:send', history, message, ctx),
    approve: (planId, stepIds, confirmText) => invoke('agent:approve', planId, stepIds, confirmText),
    cancel: (planId, stepIds) => invoke('agent:cancel', planId, stepIds),
    choose: (planId, stepId, leadId) => invoke('agent:choose', planId, stepId, leadId),
    actions: () => invoke('agent:actions'),
    undo: (id) => invoke('agent:undo', id),
    speak: (text) => invoke('agent:speak', text)
  },
  mascot: {
    draw: (description) => invoke('mascot:draw', description)
  },
  chat: {
    timeline: (id) => invoke('chat:timeline', id),
    add: (id, text, audio) => invoke('chat:add', id, text, audio),
    apply: (id, s) => invoke('chat:apply', id, s),
    importWhatsApp: (id, text, fileName) => invoke('chat:importWhatsApp', id, text, fileName),
    search: (q, id) => invoke('chat:search', q, id)
  },
  notes: {
    list: () => invoke('notes:list'),
    get: (id) => invoke('notes:get', id),
    create: (input) => invoke('notes:create', input),
    save: (id, title, doc) => invoke('notes:save', id, title, doc),
    remove: (id) => invoke('notes:remove', id),
    pin: (id, pinned) => invoke('notes:pin', id, pinned),
    move: (id, parentId) => invoke('notes:move', id, parentId),
    search: (q) => invoke('notes:search', q),
    versions: (id) => invoke('notes:versions', id),
    restore: (versionId) => invoke('notes:restore', versionId),
    templates: () => invoke('notes:templates'),
    addTodo: (text, due, businessId) => invoke('notes:addTodo', text, due, businessId),
    mentioning: (businessId) => invoke('notes:mentioning', businessId),
    saveImage: (dataUrl) => invoke('notes:saveImage', dataUrl)
  },
  agenda: {
    items: (from, to) => invoke('agenda:items', from, to),
    move: (id, date, time) => invoke('agenda:move', id, date, time),
    todoDone: (todoId, done) => invoke('agenda:todoDone', todoId, done)
  },
  images: {
    flags: (id) => invoke('images:flags', id),
    verdict: (id, kind, v) => invoke('images:verdict', id, kind, v)
  },
  radar: {
    stats: () => invoke('radar:stats'),
    pollNow: () => invoke('radar:pollNow'),
    checkAds: (id) => invoke('radar:checkAds', id)
  },
  review: {
    queue: () => invoke('review:queue'),
    decide: (id, d) => invoke('review:decide', id, d),
    undo: (id) => invoke('review:undo', id)
  },
  learning: {
    status: () => invoke('learning:status'),
    apply: () => invoke('learning:apply'),
    starter: (niche) => invoke('learning:starter', niche),
    rollback: (id) => invoke('learning:rollback', id),
    history: () => invoke('learning:history')
  },
  scan: {
    latest: (id) => invoke('scan:latest', id),
    make: (id, lang) => invoke('scan:make', id, lang),
    send: (id, channel) => invoke('scan:send', id, channel),
    open: (id, which) => invoke('scan:open', id, which),
    bulk: (ids, lang) => invoke('scan:bulk', ids, lang)
  },
  estimate: {
    get: (id) => invoke('estimate:get', id),
    recompute: (id) => invoke('estimate:recompute', id),
    recomputeAll: () => invoke('estimate:recomputeAll'),
    testList: () => invoke('estimate:testList'),
    verdict: (id, v) => invoke('estimate:verdict', id, v),
    calibrate: (id, customers) => invoke('estimate:calibrate', id, customers)
  },
  exclusions: {
    list: (search) => invoke('exclusions:list', search),
    add: (kind, value, reason) => invoke('exclusions:add', kind, value, reason),
    remove: (id) => invoke('exclusions:remove', id),
    import: (text, reason) => invoke('exclusions:import', text, reason),
    excludeLead: (id, by, reason) => invoke('exclusions:excludeLead', id, by, reason),
    unexcludeLead: (id) => invoke('exclusions:unexcludeLead', id),
    counts: () => invoke('exclusions:counts')
  },
  tasks: {
    state: () => invoke('tasks:state'),
    setPaused: (paused) => invoke('tasks:setPaused', paused),
    retryFailed: () => invoke('tasks:retryFailed'),
    testSource: (source) => invoke('tasks:testSource', source),
    runSelfTest: () => invoke('tasks:runSelfTest'),
    onState: (cb) => subscribe('tasks:state', cb)
  },
  reviews: {
    get: (id) => invoke('reviews:get', id),
    start: (ids) => invoke('reviews:start', ids),
    stop: () => invoke('reviews:stop'),
    state: () => invoke('reviews:state'),
    onState: (cb) => subscribe('reviews:state', cb),
    status: () => invoke('reviews:status'),
    login: () => invoke('reviews:login'),
    logout: () => invoke('reviews:logout')
  },
  pipeline: {
    get: (q) => invoke('pipeline:get', q ?? {})
  },
  sequences: {
    list: () => invoke('sequences:list'),
    save: (input) => invoke('sequences:save', input),
    remove: (id) => invoke('sequences:delete', id),
    start: (ids, sequenceId) => invoke('sequences:start', ids, sequenceId),
    stop: (businessId) => invoke('sequences:stop', businessId),
    run: (businessId) => invoke('sequences:run', businessId),
    tasks: () => invoke('sequences:tasks'),
    complete: (runId, result) => invoke('sequences:complete', runId, result)
  },
  deals: {
    get: (id) => invoke('deals:get', id),
    save: (d) => invoke('deals:save', d),
    remove: (id) => invoke('deals:delete', id),
    revenue: () => invoke('revenue:summary')
  },
  proposals: {
    draft: (id) => invoke('proposals:draft', id),
    create: (input) => invoke('proposals:create', input),
    list: (id) => invoke('proposals:list', id),
    open: (id) => invoke('proposals:open', id),
    show: (id) => invoke('proposals:show', id),
    remove: (id) => invoke('proposals:delete', id)
  },
  agency: {
    logo: () => invoke('agency:logo'),
    pickLogo: () => invoke('agency:pickLogo'),
    clearLogo: () => invoke('agency:clearLogo')
  },
  meetings: {
    list: (businessId) => invoke('meetings:list', businessId ?? null),
    get: (id) => invoke('meetings:get', id),
    start: (input) => invoke('meetings:start', input),
    append: (id, data) => invoke('meetings:append', id, data),
    finish: (id, durationS) => invoke('meetings:finish', id, durationS),
    setStatus: (id, status, error) => invoke('meetings:status', id, status, error ?? null),
    saveTranscript: (id, text) => invoke('meetings:saveTranscript', id, text),
    transcribeGemini: (id) => invoke('meetings:transcribeGemini', id),
    summarise: (id) => invoke('meetings:summarise', id),
    apply: (id) => invoke('meetings:apply', id),
    link: (id, businessId) => invoke('meetings:link', id, businessId),
    rename: (id, title) => invoke('meetings:rename', id, title),
    deleteAudio: (id) => invoke('meetings:deleteAudio', id),
    delete: (id) => invoke('meetings:delete', id)
  },
  liveBrowser: {
    start: (which) => invoke('livebrowser:start', which),
    stop: () => invoke('livebrowser:stop'),
    available: () => invoke('livebrowser:available'),
    control: (on) => invoke('livebrowser:control', on),
    input: (ev) => invoke('livebrowser:input', ev),
    openWindow: (which) => invoke('livebrowser:openWindow', which),
    onFrame: (cb) => subscribe('livebrowser:frame', cb)
  },
  mcp: {
    status: () => invoke('mcp:status'),
    newToken: () => invoke('mcp:newToken')
  },
  ask: {
    send: (history, message) => invoke('ask:send', history, message),
    confirm: (id) => invoke('ask:confirm', id),
    cancel: (id) => invoke('ask:cancel', id)
  },
  export: {
    count: (opts) => invoke('export:count', opts),
    run: (opts) => invoke('export:run', opts),
    openFile: (path) => invoke('export:openFile', path),
    showInFolder: (path) => invoke('export:showInFolder', path)
  }
}

contextBridge.exposeInMainWorld('api', api)
