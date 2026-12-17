// Database schema, applied step by step. Each entry upgrades the database by one
// version (tracked in SQLite's `PRAGMA user_version`). Never edit an old entry
// once released: add a new one instead, so existing databases upgrade safely.

export const MIGRATIONS: string[] = [
  /* v1: initial schema */ `
  CREATE TABLE searches (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    niche         TEXT NOT NULL,
    location_text TEXT NOT NULL,
    resolved_name TEXT,
    lat           REAL,
    lng           REAL,
    bbox_json     TEXT,
    max_results   INTEGER NOT NULL DEFAULT 20,
    options_json  TEXT NOT NULL DEFAULT '{}',
    status        TEXT NOT NULL DEFAULT 'queued',  -- queued | running | paused | cancelled | done | error
    stage         TEXT,
    counts_json   TEXT NOT NULL DEFAULT '{}',
    error         TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE businesses (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    place_id        TEXT UNIQUE,
    name            TEXT NOT NULL,
    category        TEXT,
    address         TEXT,
    area            TEXT,
    city            TEXT,
    lat             REAL,
    lng             REAL,
    maps_url        TEXT,
    rating          REAL,
    review_count    INTEGER,
    hours_json      TEXT,
    website_url     TEXT,
    first_search_id INTEGER REFERENCES searches(id) ON DELETE SET NULL,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- A business can appear in many searches. Stage flags let a job resume
  -- exactly where it stopped after a pause, crash or app restart.
  CREATE TABLE search_results (
    search_id       INTEGER NOT NULL REFERENCES searches(id) ON DELETE CASCADE,
    business_id     INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    already_in_list INTEGER NOT NULL DEFAULT 0,
    details_done    INTEGER NOT NULL DEFAULT 0,
    website_done    INTEGER NOT NULL DEFAULT 0,
    instagram_done  INTEGER NOT NULL DEFAULT 0,
    ai_done         INTEGER NOT NULL DEFAULT 0,
    scoring_done    INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (search_id, business_id)
  );

  CREATE TABLE phones (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    raw         TEXT NOT NULL,
    e164        TEXT UNIQUE,
    type        TEXT NOT NULL DEFAULT 'unknown',   -- mobile | landline | unknown
    source      TEXT NOT NULL DEFAULT 'maps',      -- maps | website
    is_primary  INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_phones_business ON phones(business_id);

  CREATE TABLE emails (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    email       TEXT NOT NULL,
    source_url  TEXT,
    mx_valid    INTEGER,
    UNIQUE (business_id, email)
  );

  CREATE TABLE socials (
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    platform    TEXT NOT NULL,   -- instagram | facebook | linkedin | x | youtube | tiktok | whatsapp
    url         TEXT NOT NULL,
    handle      TEXT,
    PRIMARY KEY (business_id, platform, url)
  );

  CREATE TABLE website_audits (
    business_id      INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    data_json        TEXT NOT NULL DEFAULT '{}',
    desktop_shot     TEXT,
    mobile_shot      TEXT,
    ai_score         INTEGER,
    ai_issues_json   TEXT,
    ai_summary       TEXT,
    ai_pending       INTEGER NOT NULL DEFAULT 0,
    audited_at       TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE instagram_audits (
    business_id      INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    status           TEXT NOT NULL DEFAULT 'not_checked',
    data_json        TEXT NOT NULL DEFAULT '{}',
    post_images_json TEXT,
    ai_score         INTEGER,
    ai_issues_json   TEXT,
    ai_summary       TEXT,
    ai_pending       INTEGER NOT NULL DEFAULT 0,
    audited_at       TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE lead_insights (
    business_id       INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    opportunity_score INTEGER NOT NULL DEFAULT 0,
    callable          INTEGER NOT NULL DEFAULT 0,
    problems_json     TEXT NOT NULL DEFAULT '[]',
    services_json     TEXT NOT NULL DEFAULT '[]',
    pitch_call        TEXT,
    pitch_whatsapp    TEXT,
    generated_by      TEXT NOT NULL DEFAULT 'rules',  -- ai | rules
    ai_pending        INTEGER NOT NULL DEFAULT 0,
    updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE crm (
    business_id    INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    status         TEXT NOT NULL DEFAULT 'New',
    follow_up_date TEXT,
    attempts       INTEGER NOT NULL DEFAULT 0,
    assigned_to    TEXT,
    tags           TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT '',
    updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX idx_crm_status ON crm(status);
  CREATE INDEX idx_crm_follow_up ON crm(follow_up_date);

  CREATE TABLE call_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    at          TEXT NOT NULL DEFAULT (datetime('now')),
    outcome     TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT ''
  );
  CREATE INDEX idx_call_logs_business ON call_logs(business_id);

  CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,

  /* v2: job progress, attention flags, job log lines, Maps feature id */ `
  ALTER TABLE searches ADD COLUMN progress_json TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE searches ADD COLUMN attention_json TEXT;
  ALTER TABLE businesses ADD COLUMN data_id TEXT;
  CREATE INDEX idx_businesses_data_id ON businesses(data_id);

  CREATE TABLE job_logs (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    search_id INTEGER NOT NULL REFERENCES searches(id) ON DELETE CASCADE,
    at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    level     TEXT NOT NULL DEFAULT 'info',
    message   TEXT NOT NULL
  );
  CREATE INDEX idx_job_logs_search ON job_logs(search_id);
  `,

  /* v3: Google Sheets sync — what NextLead last wrote to the Sheet, to spot edits made there */ `
  CREATE TABLE sheet_sync (
    business_id    INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    status         TEXT NOT NULL DEFAULT '',
    follow_up_date TEXT NOT NULL DEFAULT '',
    notes          TEXT NOT NULL DEFAULT ''
  );
  `,

  /* v4: schedules (repeat a search / re-check leads) and the changes found on leads */ `
  CREATE TABLE schedules (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    kind        TEXT NOT NULL,                 -- search | recheck
    name        TEXT NOT NULL,
    input_json  TEXT NOT NULL,                 -- what to run (NewSearchInput for a search; RecheckTarget for a re-check)
    freq        TEXT NOT NULL,                 -- daily | weekly | monthly
    weekday     INTEGER NOT NULL DEFAULT 1,    -- 0 = Sunday … 6 = Saturday (weekly)
    monthday    INTEGER NOT NULL DEFAULT 1,    -- 1–28 (monthly)
    time        TEXT NOT NULL DEFAULT '09:00', -- HH:MM local time
    enabled     INTEGER NOT NULL DEFAULT 1,
    next_run_at TEXT,                          -- ISO time
    last_run_at TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  ALTER TABLE searches ADD COLUMN schedule_id INTEGER REFERENCES schedules(id) ON DELETE SET NULL;
  CREATE INDEX idx_searches_schedule ON searches(schedule_id);

  CREATE TABLE lead_changes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    kind        TEXT NOT NULL,                 -- e.g. started_ads, website_down, instagram_quiet
    text        TEXT NOT NULL,
    good_for_us INTEGER NOT NULL DEFAULT 1,    -- 1 = a new reason to call (e.g. website down)
    seen        INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX idx_lead_changes_business ON lead_changes(business_id);
  CREATE INDEX idx_lead_changes_at ON lead_changes(at);
  `,

  /* v5: webhook delivery log (last 200) */ `
  CREATE TABLE webhook_deliveries (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    hook_id TEXT NOT NULL,
    event   TEXT NOT NULL,
    at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    ok      INTEGER NOT NULL,
    status  INTEGER,
    error   TEXT
  );
  `,

  /* v6: every AI request, for the usage & cost screen and the monthly budget */ `
  CREATE TABLE ai_usage (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    provider      TEXT NOT NULL,
    model         TEXT NOT NULL,
    purpose       TEXT NOT NULL,                 -- text | vision | test
    label         TEXT NOT NULL,
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    ok            INTEGER NOT NULL,
    error         TEXT
  );
  CREATE INDEX idx_ai_usage_at ON ai_usage(at);
  `,

  /* v7: recorded client meetings (audio file on disk, transcript, summary) */ `
  CREATE TABLE meetings (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id    INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
    title          TEXT NOT NULL,
    started_at     TEXT NOT NULL,
    duration_s     INTEGER NOT NULL DEFAULT 0,
    audio_file     TEXT,                          -- inside <userData>/meetings
    audio_bytes    INTEGER NOT NULL DEFAULT 0,
    sources        TEXT NOT NULL DEFAULT 'mic',   -- mic | mic+system
    status         TEXT NOT NULL,                 -- recording | recorded | transcribing | summarising | done | failed
    transcript     TEXT,
    transcribed_by TEXT,                          -- offline | gemini
    summary_json   TEXT,
    summarised_by  TEXT,                          -- ai | none
    applied        INTEGER NOT NULL DEFAULT 0,
    error          TEXT,
    created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_meetings_business ON meetings(business_id);
  `,

  /* v8: deals won (value and monthly retainer) and proposals sent */ `
  CREATE TABLE deals (
    business_id   INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    services_json TEXT NOT NULL DEFAULT '[]',
    one_time      INTEGER NOT NULL DEFAULT 0,   -- rupees
    monthly       INTEGER NOT NULL DEFAULT 0,   -- rupees per month (retainer)
    months        INTEGER,                      -- how long the retainer runs; NULL = ongoing
    start_date    TEXT NOT NULL,                -- YYYY-MM-DD
    notes         TEXT NOT NULL DEFAULT '',
    created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE proposals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    file_path   TEXT NOT NULL,
    items_json  TEXT NOT NULL,
    one_time    INTEGER NOT NULL DEFAULT 0,
    monthly     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_proposals_business ON proposals(business_id);
  `,

  /* v9: follow-up sequences (day 1 WhatsApp → day 3 call → …) and which leads are on one */ `
  CREATE TABLE sequences (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL,
    steps_json TEXT NOT NULL,                  -- [{ day, kind: whatsapp|call, text }]
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE TABLE sequence_runs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    sequence_id INTEGER NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
    start_date  TEXT NOT NULL,                 -- YYYY-MM-DD = day 1
    step        INTEGER NOT NULL DEFAULT 0,    -- index of the next step to do
    status      TEXT NOT NULL DEFAULT 'active', -- active | done | stopped
    stop_reason TEXT,
    history_json TEXT NOT NULL DEFAULT '[]',   -- [{ step, at, result: done|skipped }]
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_sequence_runs_business ON sequence_runs(business_id, status);
  INSERT INTO sequences (name, steps_json) VALUES ('Standard follow-up', '[{"day":1,"kind":"whatsapp","text":"{pitch}"},{"day":3,"kind":"call","text":"Call and ask if they saw your WhatsApp message."},{"day":7,"kind":"whatsapp","text":"Hi, just following up on my message about {name}. Would a quick 10-minute chat this week work? — {owner}, {agency}"}]');
  `,

  /* v10: Google reviews read for a lead (latest reviews + what they say) */ `
  CREATE TABLE review_checks (
    business_id   INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    status        TEXT NOT NULL,                -- ok | no_reviews | error
    error         TEXT,
    reviews_json  TEXT NOT NULL DEFAULT '[]',   -- [{ rating, text, when, ownerReplied }] (no reviewer names)
    insights_json TEXT,
    checked_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  `,

  /* v11: every status change (for the weekly report: how many became Interested / Meeting set / Won) */ `
  CREATE TABLE status_changes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    from_status TEXT,
    to_status   TEXT NOT NULL,
    at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_status_changes_at ON status_changes(at);
  `,

  /* v12: shared foundation — background task queue, daily usage per source, source health,
     business history snapshots, and a country on searches and businesses (existing rows: IN) */ `
  CREATE TABLE tasks (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    kind         TEXT NOT NULL,
    business_id  INTEGER REFERENCES businesses(id) ON DELETE CASCADE,
    payload_json TEXT NOT NULL DEFAULT '{}',
    dedupe_key   TEXT UNIQUE,
    status       TEXT NOT NULL DEFAULT 'queued',   -- queued | running | done | failed | cancelled
    attempts     INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    run_after    TEXT NOT NULL DEFAULT (datetime('now')),
    last_error   TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX tasks_ready ON tasks(status, run_after);

  CREATE TABLE source_usage (
    source TEXT NOT NULL,
    day    TEXT NOT NULL,                     -- YYYY-MM-DD, local time
    count  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (source, day)
  );

  CREATE TABLE source_health (
    source       TEXT PRIMARY KEY,
    failures     INTEGER NOT NULL DEFAULT 0,  -- failures in a row
    open_until   TEXT,                        -- ISO time; source paused until then
    opened_count INTEGER NOT NULL DEFAULT 0,  -- how often it opened (pause doubles)
    reason       TEXT,
    last_error   TEXT,
    updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE business_snapshots (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id       INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    taken_at          TEXT NOT NULL DEFAULT (datetime('now')),
    source            TEXT NOT NULL,          -- search | recheck | rival_refresh | reviews
    rating            REAL,
    review_count      INTEGER,
    latest_review_at  TEXT,
    has_website       INTEGER,
    website_reachable INTEGER,
    running_ads       INTEGER,
    adlib_active_ads  INTEGER,
    ig_active         INTEGER,
    ig_followers      INTEGER
  );
  CREATE INDEX snapshots_biz_time ON business_snapshots(business_id, taken_at);

  ALTER TABLE searches ADD COLUMN country TEXT;
  ALTER TABLE businesses ADD COLUMN country TEXT;
  UPDATE searches SET country = 'IN' WHERE country IS NULL;
  UPDATE businesses SET country = 'IN' WHERE country IS NULL;
  `,

  /* v13: exclusion list ("never pitch": clients, chains, do-not-call numbers) */ `
  CREATE TABLE exclusions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    kind       TEXT NOT NULL,          -- business | place_id | phone | domain | keyword | client
    value      TEXT NOT NULL,          -- normalised: E.164, host without www, lowercase keyword, business id
    reason     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(kind, value)
  );
  ALTER TABLE businesses ADD COLUMN excluded_reason TEXT;   -- cached result, NULL = not excluded
  CREATE INDEX businesses_excluded ON businesses(excluded_reason);
  `,

  /* v14: ad checks (Meta Ad Library, Google Ads Transparency) for three-state ads (R3) */ `
  CREATE TABLE ad_checks (
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    source      TEXT NOT NULL,              -- adlibrary | adstransparency
    status      TEXT NOT NULL,              -- ok | partial | error
    active_ads  INTEGER,                    -- null = could not tell
    query       TEXT,                       -- page name / domain searched
    url         TEXT,                       -- the results page (proof)
    checked_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (business_id, source)
  );
  `,

  /* v15: money estimate (Feature 3) + calibration from real clients (R2) */ `
  CREATE TABLE lead_estimates (
    business_id  INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    low          REAL,
    high         REAL,
    currency     TEXT,
    method       TEXT,
    confidence   TEXT,
    skipped      TEXT,                 -- reason when there is no estimate
    inputs_json  TEXT,
    reasons_json TEXT,
    result_json  TEXT,
    computed_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE estimate_calibrations (
    id                  INTEGER PRIMARY KEY AUTOINCREMENT,
    niche               TEXT NOT NULL,
    country             TEXT NOT NULL,
    business_id         INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
    customers_per_month REAL,
    reviews_per_month   REAL,
    verdict             TEXT,          -- too_high | ok | too_low (owner check), NULL for a client answer
    created_at          TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX estimate_calibrations_niche ON estimate_calibrations(niche, country);
  `,

  /* v16: free scan reports (Feature 4) */ `
  CREATE TABLE scan_reports (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    data_hash   TEXT NOT NULL,
    pdf_file    TEXT,
    png_file    TEXT,
    lang        TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    sent_at     TEXT
  );
  CREATE INDEX scan_reports_biz ON scan_reports(business_id);
  `,

  /* v17: pinned rivals + no-repeat rival alerts (Feature 5) */ `
  CREATE TABLE lead_rivals (
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    rival_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    rank        INTEGER NOT NULL,
    picked_at   TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (business_id, rival_id)
  );
  CREATE INDEX lead_rivals_rival ON lead_rivals(rival_id);
  ALTER TABLE lead_changes ADD COLUMN dedupe_key TEXT;
  ALTER TABLE lead_changes ADD COLUMN rival_id INTEGER;
  ALTER TABLE lead_changes ADD COLUMN opener TEXT;
  ALTER TABLE lead_changes ADD COLUMN digested_at TEXT;
  CREATE UNIQUE INDEX lead_changes_dedupe ON lead_changes(dedupe_key);
  `,

  /* v18: Review queue decisions, frozen features, weight history (Feature 6, R8) */ `
  CREATE TABLE lead_decisions (
    business_id   INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    decision      TEXT NOT NULL,                 -- approve | skip | exclude
    decided_at    TEXT NOT NULL DEFAULT (datetime('now')),
    score_then    INTEGER,
    features_json TEXT NOT NULL,                 -- scoring signals at decision time
    source        TEXT NOT NULL DEFAULT 'owner'  -- owner | auto | migration
  );
  CREATE TABLE lead_features (
    business_id   INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    features_json TEXT NOT NULL,                 -- frozen at the first call (when there is no decision)
    frozen_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE weight_versions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    weights_json TEXT NOT NULL,
    source       TEXT NOT NULL,                  -- defaults | learned | manual | rollback | starter:<niche>
    metrics_json TEXT,
    applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  -- Radar (Feature 7): why a business was found (recently_opened, adlib, new_domain …).
  ALTER TABLE businesses ADD COLUMN radar_kind TEXT;
  -- Leads that existed before the Review screen stay in the calling lists.
  INSERT INTO lead_decisions (business_id, decision, score_then, features_json, source)
    SELECT b.id, 'approve', li.opportunity_score, '[]', 'migration' FROM businesses b LEFT JOIN lead_insights li ON li.business_id = b.id;
  `,

  /* v19: new-business radar (Feature 7) */ `
  ALTER TABLE businesses ADD COLUMN first_seen_at TEXT;
  UPDATE businesses SET first_seen_at = created_at;
  ALTER TABLE businesses ADD COLUMN lead_source TEXT;       -- NULL = Google Maps; 'new_domain'
  CREATE TABLE watched_domains (
    domain        TEXT PRIMARY KEY,
    keyword       TEXT,
    market        TEXT,
    cert_id       INTEGER,
    cert_seen_at  TEXT,
    first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    checked_at    TEXT,
    status        TEXT NOT NULL DEFAULT 'new',               -- new | checked | parked | lead | matched | ignored | error
    business_id   INTEGER REFERENCES businesses(id) ON DELETE SET NULL
  );
  CREATE TABLE ct_keywords (
    market         TEXT NOT NULL,
    keyword        TEXT NOT NULL,
    last_cert_id   INTEGER NOT NULL DEFAULT 0,
    last_polled_at TEXT,
    PRIMARY KEY (market, keyword)
  );
  `,

  /* v20: template / stock-photo detection (Feature 8, R9) */ `
  CREATE TABLE image_hashes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    source      TEXT NOT NULL,                 -- ig | web_hero | web_img
    file        TEXT NOT NULL,
    dhash       TEXT NOT NULL,
    phash       TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(business_id, file)
  );
  CREATE INDEX image_hashes_dhash ON image_hashes(dhash);
  CREATE TABLE image_hash_bands (
    band_no    INTEGER NOT NULL,
    band_value INTEGER NOT NULL,
    hash_id    INTEGER NOT NULL REFERENCES image_hashes(id) ON DELETE CASCADE,
    PRIMARY KEY (band_no, band_value, hash_id)
  );
  CREATE TABLE image_flags (
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    kind        TEXT NOT NULL,                 -- templateImage | repetitiveFeed
    status      TEXT NOT NULL DEFAULT 'possible', -- possible | confirmed
    detail_json TEXT NOT NULL DEFAULT '{}',
    updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (business_id, kind)
  );
  CREATE TABLE image_pair_ignores (
    a TEXT NOT NULL,
    b TEXT NOT NULL,
    PRIMARY KEY (a, b)
  );
  `,

  /* v21: simple CRM upgrade (Part C): reasons, qualification, invalid phones */ `
  ALTER TABLE crm ADD COLUMN lost_reason TEXT;
  ALTER TABLE crm ADD COLUMN lost_note TEXT;
  ALTER TABLE crm ADD COLUMN decision_maker TEXT;
  ALTER TABLE crm ADD COLUMN budget TEXT;
  ALTER TABLE phones ADD COLUMN invalid INTEGER NOT NULL DEFAULT 0;
  `,

  /* v22: callback time (D1) */ `
  ALTER TABLE crm ADD COLUMN follow_up_at TEXT;       -- local 'YYYY-MM-DDTHH:MM' when a time was given
  ALTER TABLE crm ADD COLUMN reminded_at TEXT;        -- reminder shown for this follow_up_at
  `,

  /* v23: Notes and to-dos (D3), also shown on the Calendar (D2) */ `
  CREATE TABLE notes (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id    INTEGER REFERENCES notes(id) ON DELETE CASCADE,
    title        TEXT NOT NULL DEFAULT 'Untitled',
    content_json TEXT NOT NULL DEFAULT '{}',
    plain_text   TEXT NOT NULL DEFAULT '',
    pinned       INTEGER NOT NULL DEFAULT 0,
    sort         INTEGER NOT NULL DEFAULT 0,
    created_at   TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE note_todos (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id     INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    block_id    TEXT NOT NULL,
    text        TEXT NOT NULL,
    due_at      TEXT,                          -- 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:MM' (local)
    done        INTEGER NOT NULL DEFAULT 0,
    business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
    UNIQUE(note_id, block_id)
  );
  CREATE INDEX note_todos_due ON note_todos(due_at);
  CREATE TABLE note_versions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id      INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    content_json TEXT NOT NULL,
    saved_at     TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE note_links (
    note_id     INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    PRIMARY KEY (note_id, business_id)
  );
  CREATE VIRTUAL TABLE notes_fts USING fts5(title, plain_text, content='notes', content_rowid='id');
  CREATE TRIGGER notes_ai AFTER INSERT ON notes BEGIN
    INSERT INTO notes_fts(rowid, title, plain_text) VALUES (new.id, new.title, new.plain_text);
  END;
  CREATE TRIGGER notes_ad AFTER DELETE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, plain_text) VALUES ('delete', old.id, old.title, old.plain_text);
  END;
  CREATE TRIGGER notes_au AFTER UPDATE ON notes BEGIN
    INSERT INTO notes_fts(notes_fts, rowid, title, plain_text) VALUES ('delete', old.id, old.title, old.plain_text);
    INSERT INTO notes_fts(rowid, title, plain_text) VALUES (new.id, new.title, new.plain_text);
  END;
  `,

  /* v24: lead chat (D4) — owner notes (typed or spoken) and imported WhatsApp messages */ `
  CREATE TABLE lead_messages (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    kind        TEXT NOT NULL DEFAULT 'note',      -- note | whatsapp
    author      TEXT,
    incoming    INTEGER NOT NULL DEFAULT 0,        -- WhatsApp: 1 = from the lead
    text        TEXT NOT NULL,
    audio_file  TEXT,
    UNIQUE(business_id, at, text)
  );
  CREATE INDEX lead_messages_biz ON lead_messages(business_id, at);
  CREATE VIRTUAL TABLE lead_messages_fts USING fts5(text, content='lead_messages', content_rowid='id');
  CREATE TRIGGER lead_messages_ai AFTER INSERT ON lead_messages BEGIN
    INSERT INTO lead_messages_fts(rowid, text) VALUES (new.id, new.text);
  END;
  CREATE TRIGGER lead_messages_ad AFTER DELETE ON lead_messages BEGIN
    INSERT INTO lead_messages_fts(lead_messages_fts, rowid, text) VALUES ('delete', old.id, old.text);
  END;
  `,

  /* v25: AI agent action log, for Undo (D5) */ `
  CREATE TABLE agent_actions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    tool        TEXT NOT NULL,
    summary     TEXT NOT NULL,
    before_json TEXT NOT NULL DEFAULT '{}',
    after_json  TEXT NOT NULL DEFAULT '{}',
    undo_json   TEXT,                           -- how to undo (NULL = cannot)
    undone      INTEGER NOT NULL DEFAULT 0
  );
  `,

  /* v26: lead quality — open / temporarily_closed / permanently_closed from Google Maps (NULL = not known) */ `
  ALTER TABLE businesses ADD COLUMN business_status TEXT;
  CREATE INDEX IF NOT EXISTS businesses_name_lower ON businesses(lower(name));
  `,

  /* v27: company size (large / medium / small) from public signals, worked out when a lead is scored */ `
  ALTER TABLE lead_insights ADD COLUMN company_size TEXT;
  ALTER TABLE lead_insights ADD COLUMN size_points INTEGER;
  ALTER TABLE lead_insights ADD COLUMN size_reasons_json TEXT;
  `
]