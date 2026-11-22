# NextLead: final build plan (8 features + risk fixes)

> **How to use this:** save this file as `NEW-FEATURES.md` in the NextLead project folder, open Claude Code there and say:
> **"Read CLAUDE.md and NEW-FEATURES.md. Follow the Final build order. Stop after each step so I can test it."**
>
> This one file replaces the earlier `NEW-FEATURES.md` and `RISK-FIXES.md`.
> - **Part A** is the 8 features.
> - **Part B** is the fixes for known risks (R1–R10).
>
> Where Part A and Part B overlap, **Part B wins**.

---

## Final build order (the update list)

| Step | What | Sections | Default |
|---|---|---|---|
| 1 | Lock in today's behaviour with tests + CI gate | R4 | — |
| 2 | Shared foundation: task queue, browser lock, circuit breaker, snapshots, country/money helpers | Step 0, R5 | — |
| 3 | Scraping limits: list-only refresh, hot-lead focus, caches, backoff, usage meter | R1 | On |
| 4 | Signed remote selectors + layered extraction + daily self-test | R10 | On |
| 5 | **Feature 1:** Exclusion list + do-not-call import | 1 | On |
| 6 | **Feature 2:** Evidence + confidence, with **three-state ads** | 2, R3 | On |
| 7 | **Feature 3:** Money estimate: comparison first, low end only, calibration from clients | 3, R2 | On |
| 8 | **Feature 4:** Scan report (PDF + phone image) | 4 | On |
| 9 | **Feature 5:** Rival alerts as a daily Telegram digest | 5, R1, R6 | On |
| 10 | **Feature 6:** Review screen + learning score with an outcome ladder | 6, R8 | On |
| 11 | Start with the computer, catch-up runs, stay awake only while working | R6 | On |
| 12 | **Feature 7:** Radar: recently opened on Maps (all), Ad Library + Google Ads Transparency (hot leads), new domains (**off for India by default, owner can turn it on**) | 7, R3, R7 | Mixed |
| 13 | **Feature 8:** Template detection with strict matching | 8, R9 | **Off** |
| 14 | **Simple CRM upgrade:** Proposal sent, Not now, loss reasons, next-step rule, attempt limit, renewal reminder | Part C | On |
| 15 | **Callback date + time** from speech or text, with reminders | D1 | On |
| 16 | **Calendar** as its own page (separate from the Pipeline board) | D2 | On |
| 17 | **Notes and to-dos** (Notion-style pages) | D3 | On |
| 18 | **Lead chat** (voice → text timeline per lead) | D4 | On |
| 19 | **AI agent** (text + voice, does things after you approve) | D5 | On |

Each step: build it, run `npm run typecheck && npm test`, test it for real with small numbers, update the README, then **stop** for the owner to test.

---

# Part A: The 8 features

**The 8 features**

| # | Feature | Build order |
|---|---|---|
| 1 | Exclusion list ("never pitch") | 1st |
| 2 | Evidence + confidence for every problem | 2nd |
| 3 | "Money left on the table" estimate | 3rd |
| 4 | Free scan report (PDF + phone image) | 4th |
| 5 | "Lost to a rival" alerts | 5th |
| 6 | Fast lead review (approve / skip) + self-learning score | 6th |
| 7 | New-business radar (Maps, new domains, Meta Ad Library) | 7th |
| 8 | Template / stock-photo detection (image matching) | 8th |

The order matters: each feature builds on the ones before it.

---

## Rules for Claude Code

- All rules in **CLAUDE.md section 0** still apply:
  - explain in plain language
  - support Windows and macOS
  - **₹0 running cost**, using free tiers only
  - TypeScript everywhere
  - a no-AI fallback for every AI feature
  - human-like delays and daily caps
  - **never solve or bypass CAPTCHAs, consent pages or login walls** (pause and show the window instead)
  - **never send anything automatically**
- **Reuse existing modules. Do not rebuild them:**
  - `proposal.ts`: HTML → PDF
  - `competitors.ts`: nearby similar businesses and the strength score
  - `reviews.ts`, `scrapers/reviews.ts`, `reviewInsights.ts`: reviews
  - `changes.ts` and the `lead_changes` table: change tracking
  - `schedules.ts`: already finds NEW businesses from repeated searches
  - `telegram.ts`, `webhooks.ts`, `events.ts`: alerts
  - `scoring.ts` and `shared/insights.ts` (`Problem`): scoring
  - `scrapers/browser.ts`: hidden windows and partitions
  - `scrapers/selectors.ts`: all CSS selectors
- **Database:** only **append** new entries to `MIGRATIONS` in `electron/db/migrations.ts`. Never edit old ones. Never reset CRM data. Every new JSON field is optional and has a default, so old rows still load.
- The app is sold worldwide, and **India is the main market and the default** (region IN, currency INR). Money is always shown with a currency code, never a hard-coded "₹".
- Every feature has an **on/off switch** in Settings. Defaults are listed in the Final build order:
  - Template detection is **off**.
  - The new-domain watch is **off by default for India**. The owner can turn it on for India (or any market) in Settings at any time.
  - **Every default-off feature must have a clear switch in Settings.** Turning one on works immediately, with no restart.
  - The Ad Library and Google Ads Transparency checks run **only for hot leads** (R1).
- Update the README in plain language for every feature.

---

## Step 0: Shared foundation (build first; every feature depends on it)

### 0.1 Durable background task queue: `electron/tasks/`
Today, search jobs (`jobs/runner.ts`) and review runs (`reviews.ts`) each manage their own state. The new features add a lot of small background work: refreshing rivals, polling for new domains, Ad Library checks, building reports and hashing images. Put it all on **one queue that survives restarts**.

```sql
CREATE TABLE tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  kind         TEXT NOT NULL,              -- 'rival_refresh' | 'ct_poll' | 'domain_audit' | 'adlib_check' | 'scan_report' | 'image_hash' ...
  business_id  INTEGER REFERENCES businesses(id) ON DELETE CASCADE,
  payload_json TEXT NOT NULL DEFAULT '{}',
  dedupe_key   TEXT UNIQUE,                -- e.g. 'rival_refresh:123:2026-11-22' → same work is never queued twice
  status       TEXT NOT NULL DEFAULT 'queued', -- queued | running | done | failed | cancelled
  attempts     INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  run_after    TEXT NOT NULL DEFAULT (datetime('now')),
  last_error   TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX tasks_ready ON tasks(status, run_after);
```

- **Handlers:** each `kind` has a handler `(task, ctx) => Promise<void>`, registered in one map.
- **Claiming a task:** inside a transaction, `UPDATE … SET status='running' WHERE id = (SELECT id … LIMIT 1) RETURNING *`.
- **Retries:** use exponential backoff with jitter (1 min → 5 min → 30 min), then mark the task `failed` and keep the error.
- **Crash recovery:** on app start, set `running` tasks back to `queued`.
- **Browser lock (important):** add a **per-partition mutex** in `scrapers/browser.ts` (`withPartition('persist:maps', fn)`) and use it in **both** the search runner and the task queue. Two things must never drive the same hidden window at once. Search jobs always get priority.
- **Daily caps per source** live in Settings, with counters in a `source_usage(source, day, count)` table. When the cap is reached, the task's `run_after` moves to tomorrow.
- **Pause:** a global "Pause background work" switch, and the queue pauses automatically while a search job is running if the setting says so.
- A small **Background work** panel on the Jobs page: queued / running / failed counts, a **Retry failed** button, and the last error in plain English.

### 0.2 Source health ("circuit breaker"): `electron/tasks/health.ts`
Each outside source (`maps`, `maps_reviews`, `adlibrary`, `crtsh`, `website`) keeps a count of failures in a row.
- After **5 empty or failed extractions in a row**, the circuit **opens**: tasks for that source stop. Show the plain message "Ad Library layout may have changed — selectors need updating", send a Telegram alert, and offer **Test now**.
- A check, consent page or login wall detected on a source opens the circuit at once, and shows the window so the owner can handle it.
- One success resets the counter.

### 0.3 Business snapshots (history over time)
Features 3, 5 and 7 need to know how things changed, not just how they are now.

```sql
CREATE TABLE business_snapshots (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id       INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  taken_at          TEXT NOT NULL DEFAULT (datetime('now')),
  source            TEXT NOT NULL,        -- 'search' | 'recheck' | 'rival_refresh' | 'reviews'
  rating            REAL,
  review_count      INTEGER,
  latest_review_at  TEXT,
  has_website       INTEGER,
  website_reachable INTEGER,
  running_ads       INTEGER,              -- pixel/tag based
  adlib_active_ads  INTEGER,              -- from feature 7c, null if unknown
  ig_active         INTEGER,
  ig_followers      INTEGER
);
CREATE INDEX snapshots_biz_time ON business_snapshots(business_id, taken_at);
```

- Write a snapshot whenever a business is collected or checked again. Skip writing if nothing changed since the last one, so the table stays small.
- Keep everything for 12 months, then keep one snapshot per month.
- All "what changed" logic compares **two snapshots**. It never compares live pages against each other.

### 0.4 Country and money helpers: `shared/money.ts`
- Save `country` (ISO-2) on `searches` and `businesses`. Nominatim already returns `country_code`. Existing rows get `IN`.
- `formatMoney(amount, currency, locale)` built on `Intl.NumberFormat`. `formatINR` becomes a wrapper around it.
- `currencyForCountry('AE') → 'AED'` (a small map, with INR as the fallback).
- Phone parsing uses the lead's country first, then the Settings default region.

### 0.5 Tests (stability)
- Add **Vitest** as a dev dependency. It is free and is never shipped to users. Add `npm test` and run it in `.github/workflows/build.yml` before building.
- Put all calculation logic in **pure functions** (no Electron, no database), so it can be tested: matching, confidence rules, the estimate, the change rules, the logistic regression, dHash and domain parsing.
- **Fixture tests for scrapers:** save real HTML pages (an Ad Library results page, a crt.sh JSON response, a parked domain page, a Maps place page) under `tests/fixtures/`. Test that the parsers read them correctly. When a site changes its layout, update the fixture and the selectors together.

*Owner test for Step 0:* nothing new appears except the Background work panel. Searches work exactly as before, and `npm test` passes.

---

## 1. Exclusion list ("never pitch")

**Goal:** current clients, chains, franchises and do-not-call numbers are **never** pitched, alerted on or exported.

**Data**
```sql
CREATE TABLE exclusions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  kind       TEXT NOT NULL,         -- 'business' | 'place_id' | 'phone' | 'domain' | 'keyword' | 'client'
  value      TEXT NOT NULL,         -- normalised: E.164 phone, lowercase host without www, lowercase keyword
  reason     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(kind, value)
);
ALTER TABLE businesses ADD COLUMN excluded_reason TEXT;   -- cached result, NULL = not excluded
```

**How it works**
- A pure function `matchExclusion(business, phones, rules) → reason | null`:
  - **phone:** E.164 must match exactly.
  - **domain:** compare the host after removing `www.`, and also match subdomains.
  - **keyword:** Unicode-aware, case-insensitive, whole-word match on the business name. For example, "Apollo" matches "Apollo Dental" but not "Apollonia".
- **Cache the result** in `businesses.excluded_reason` so the Leads table stays fast. Recalculate it:
  - for one business, when it is inserted or updated;
  - for every business, in one transaction, when a rule is added or removed. This is fast even for tens of thousands of rows.
- **Enforce it at every exit point.** Add one helper, `notExcluded` (`AND b.excluded_reason IS NULL`), and use it in:
  - the Call Tracker
  - due sequence steps
  - Telegram and webhook emits
  - Excel/CSV export
  - Google Sheet sync
  - the MCP server
  - the weekly report
  - the new Review queue (feature 6)

  Write a test for each exit point.
- **UI:**
  - an "Exclude" button on lead detail and in Leads bulk actions
  - a Settings → **Exclusion list** page that can add, remove and search rules, and **import a CSV** of phone numbers or domains (for do-not-call lists)
  - a "Show excluded" toggle in Leads
  - a badge on lead detail with the reason and an **Undo**
- When a lead is marked **Won**, offer "Mark as client (never pitch)".

**Stability:** an exclusion only hides a lead; it never deletes data. Undo is always possible. Imports are deduplicated by `UNIQUE(kind, value)`.

*Owner test:* exclude one lead by phone and one by keyword. Both disappear from Leads, the Call Tracker, sequences, export and Telegram. Undo brings them back with their notes intact.

---

## 2. Evidence + confidence for every problem

**Goal:** every claim in a pitch ("not running ads", "not mobile-friendly", "Instagram inactive") has **proof**, a **date**, and a **confidence level**.

**Data:** extend `Problem` in `shared/insights.ts`. All new fields are optional, and zod fills in defaults when old rows are read.
```ts
interface Evidence {
  type: 'screenshot_crop' | 'text' | 'url' | 'date' | 'metric' | 'image_match'
  file?: string; rect?: { x: number; y: number; w: number; h: number }
  text?: string; url?: string; date?: string; metric?: { name: string; value: number | string }
}
interface Problem {
  /* existing fields */
  evidence?: Evidence[]
  confidence?: 'high' | 'medium' | 'low'
  checkedAt?: string
  source?: 'website_audit' | 'instagram_audit' | 'maps' | 'reviews' | 'adlibrary' | 'image_match'
}
```

**Confidence rules:** one pure function, `confidenceFor(signal, facts)`, with a test for every row in this table.

| Problem | High | Medium | Low (never pitched) |
|---|---|---|---|
| No website | No website on Maps **and** none found in socials/search | Only Maps shows none | — |
| Website not working | Failed in 2 checks ≥ 1 hour apart | Failed once | Blocked or bot wall |
| No ads found (see R3: three states, never pitched when "Unknown") | No active ads in the Meta Ad Library **and** the Google Ads Transparency Center | — | Pixel check only ("Unknown"), or the page only partly loaded |
| Not mobile-friendly | No viewport **and** the mobile screenshot is wider than the screen | One of the two | Render pass failed |
| Instagram inactive | Last post date read clearly, more than 90 days ago | Post grid read, but dates guessed | Not logged in or challenged |
| Low rating/reviews | Read from Maps | — | — |

**Evidence capture during audits:**
- Crop screenshots with Electron's `nativeImage.crop()` at audit time:
  - the top of the mobile page for "not mobile-friendly"
  - the footer for an old copyright year
- Save crops to `media/evidence/<businessId>/`.
- Store text evidence as short snippets (≤ 200 characters).

**Staleness:** evidence older than **30 days** (a setting) shows "may be outdated — Check again". Pitches use only problems that have **high/medium confidence and are not stale**. Rules pitches and AI pitches go through the same filter.

**UI:** each problem row on lead detail shows a small evidence thumbnail (tap to enlarge), "checked 3 days ago" and a confidence dot. Low-confidence problems sit in a collapsed "Unsure" section.

*Owner test:* open 10 leads. Every problem shows its proof and date, and the pitch never mentions an "Unsure" problem.

---

## 3. "Money left on the table" estimate

**Goal:** an honest range such as "**about ₹40,000–₹90,000 a month** is going to nearby competitors", shown in the **lead's own currency**, always labelled **"estimate"**, with the working shown. If the data isn't good enough, show **nothing**. Never invent a number.

**Inputs:** Settings → **Estimate inputs**, one row per **niche × country**:
- average customer value (in that country's currency)
- reviews per 100 customers, as a low/high range (default 2–5)

India defaults are filled in for common niches: dental, salon, gym, restaurant, clinic, real estate and coaching. Other countries start empty, and the app asks the owner to fill them the first time they are needed.

**Calculation:** `estimateGap(input) → Estimate | { skipped: reason }`, a pure function.
1. **Competitor set:** same category, within 3 km. If there are fewer than 3, widen to 5 km and then 10 km. Use the rivals pinned in feature 5 when they exist. Leave out excluded businesses and the lead itself.
2. **Review speed (reviews per month)** for the lead and for each competitor, using the best source available:
   1. review dates from `reviews.ts`: the count over the last 90 days, divided by 3;
   2. the difference between two snapshots at least 30 days apart;
   3. lifetime reviews ÷ months since the oldest review. This is marked lower confidence.
3. **Benchmark** = the **median** of the top 3 competitors by review speed. The median stops one huge chain from inflating the result.
4. Customers per month = reviews per month × 100 ÷ (reviews per 100 customers). Use the high end of the review rate for the low estimate, and the low end for the high estimate.
5. **Gap** = (benchmark customers − lead customers) × average customer value.
   - Clip it at **3×** the lead's own estimated volume, so the number stays believable.
   - Round to 2 significant figures.
6. **Skip** (show nothing) when:
   - there are fewer than 2 competitors with data;
   - the gap is ≤ 0;
   - the lead has fewer than 5 reviews and no dates;
   - there are no inputs for that country or niche.
7. Add the **reasons**, using evidence from feature 2:
   - "Rival: 4.7★ / 310 reviews vs your 3.9★ / 42"
   - "3 of 4 nearby competitors have a website"

**Data**
```sql
CREATE TABLE lead_estimates (
  business_id INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  low REAL, high REAL, currency TEXT, method TEXT, confidence TEXT,
  inputs_json TEXT, reasons_json TEXT, computed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```
Recalculate when the lead's reviews, snapshots, competitors or the inputs change.

**Safety rules (from R2; these win over anything above):**
- Show the **comparison first** ("rivals get about 3× more new reviews").
- Show money **only at high confidence**.
- Pitches and scan reports show **only the low end**.
- Calibrate the ratio from real client answers. Ask when a lead is marked **Won**.
- Add the "Test on businesses you know" screen.

**Where it shows:**
- lead detail, with a "How is this worked out?" expander that lists each number used
- a sortable "Est. monthly gap" column in Leads and in the Excel export
- an optional line in the pitches ("could be missing", never accusing)
- the scan report

**Tests:**
- known inputs give a known range
- each skip rule works
- the median stays robust to an outlier
- the clipping works
- currency formatting is correct for IN, AE, US and GB

*Owner test:* 5 leads with competitors and reviews show a range with the working. Editing the inputs changes the range. A lead with very little data shows "Not enough data yet".

---

## 4. Free scan report (PDF + phone image)

**Goal:** the Bustem "Scan my brand free" hook with **no hosting**: a one-page report you attach in WhatsApp, SMS or email.

**Build**
- `electron/reports/scanReport.ts`:
  - `buildScanData(businessId)`, which collects the score, high/medium problems with evidence, the estimate, the competitor table and the agency profile;
  - `renderScanHtml(data, lang)`, a **pure function that returns an HTML string**, so it can be snapshot-tested.
- **Rendering:** reuse the hidden-window approach from `proposal.ts`.
  - **PDF:** A4 via `printToPDF`.
  - **PNG:** a 1080 px wide window. Read `document.body.scrollHeight`, resize the window to fit, then call `capturePage()`.
  - Bundle the fonts locally, including Noto subsets for Indian scripts and Arabic, with `dir="rtl"` support.
- **Security** (scraped text is untrusted):
  - **HTML-escape every scraped value**, such as business names and review text
  - the window has JavaScript off, `sandbox: true` and a strict CSP (`default-src 'none'; img-src file: data:; style-src 'unsafe-inline'; font-src file:`)
  - images come only from the app's media folder
- **Contents:**
  - the agency logo and name
  - the business name and date
  - a big score
  - the top 3–5 problems, each with an evidence thumbnail
  - the money estimate (if any)
  - "How nearby competitors compare" (3 rows)
  - "What we'd fix first"
  - contact details and a QR code (reuse `QrCode.tsx` / `qrcode-generator`)
- **Caching:** keep a hash of the report data. If nothing changed, reuse the existing files.
  ```sql
  CREATE TABLE scan_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    data_hash TEXT NOT NULL, pdf_file TEXT, png_file TEXT, lang TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT
  );
  ```
- **Bulk:** "Make scan reports for selected" queues `scan_report` tasks (Step 0), one at a time.
- **Send:** "Send scan report" opens the lead's channel with a short message filled in: WhatsApp (`wa.me`), SMS or email. It also shows the file in its folder so the owner can attach it. Log "Scan report sent" on the timeline, and allow it as a sequence step. **Nothing is sent automatically.**
- Excluded leads (feature 1) cannot get a report.

**Reference (ideas only):** `open-local-audit` (MIT, GitHub `Esquetta/open-local-audit`), for evidence-backed small-business report sections and wording.

*Owner test:* make reports for 3 leads (one of them in Malayalam or Hindi). Open the PDF and PNG on your phone. The text is readable without zooming and nothing overflows the page.

---

## 5. "Lost to a rival" alerts

**Goal:** a timely, specific reason to call, such as "Smile Dental got 14 new reviews this month, you got 1", like Bustem's "Lost sale" notifications.

**Pinned rivals** (so comparisons stay stable and don't jump around)
```sql
CREATE TABLE lead_rivals (
  business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  rival_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  rank        INTEGER NOT NULL,
  picked_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (business_id, rival_id)
);
```
- Pick the top 3 by `compareCompetitors()` strength, from the same category within the same distance rule as feature 3.
- Re-pick only **every 30 days**, or when a rival closes or becomes excluded.

**Refreshing**
- A `rival_refresh` task per rival, with `dedupe_key = rival_refresh:<rivalId>:<week>`. It opens the Maps place page in `persist:maps` under the browser lock and reads the rating, review count and latest review date.
- It writes a snapshot (0.3) and respects the `maps` daily cap and the circuit breaker.
- If several leads share the same rival, it is refreshed **once**.
- Frequency: weekly for leads in active sequences or with status Call back / Interested, monthly for the rest.

**Change rules:** `rivalChanges(leadSnapsA, leadSnapsB, rivalSnapsA, rivalSnapsB) → Change[]`, a pure function with **thresholds** so small noise never triggers an alert.

| Kind | Fires when |
|---|---|
| `rival_review_surge` | The rival gained ≥ 5 reviews in 30 days **and** ≥ 2× the lead's gain |
| `rival_overtook_rating` | The rival's rating went from ≤ the lead's to ≥ the lead's + 0.2 |
| `rival_new_website` / `rival_started_ads` / `rival_ig_active` | Flipped between two snapshots, confirmed by evidence |
| `own_rating_drop` | The lead's own rating dropped ≥ 0.2, or a 1–2★ review appeared |

**No repeat alerts:** add `dedupe_key TEXT UNIQUE` and `rival_id` to `lead_changes` with a migration. The key is `kind:lead:rival:month`, so each change alerts once.

**Delivery:**
- Use the existing `emitEvent('lead.changed')` → Telegram and webhooks.
- At most **one Telegram message per lead per day**, grouped into a single digest.
- Quiet hours setting: no messages at night.
- A Home card, "Fresh reasons to call", sorted by score.
- Each alert has a suggested one-line opener (AI, with a rules fallback) that uses the change.
- Optionally add a call step to the lead's sequence.
- Excluded leads and leads with status Won or Lost get no alerts.

**Reference (ideas only):** `gosom/google-maps-scraper` (MIT), for how place and review data is read. Keep using our own scraper and `selectors.ts`.

*Owner test:* edit a stored rival snapshot to fake +10 reviews and run the refresh on 5 leads. One grouped Telegram message arrives, the Home card shows it, and running it again sends nothing new.

---

## 6. Fast lead review (approve / skip) + self-learning score

**Goal:** the Bustem "AI flags → human confirms → approve or decline" queue, plus a score that **learns from your Won/Lost results**.

**6a. Review screen**
- New sidebar item **Review** shows one card at a time:
  - score and the estimate
  - the desktop and mobile screenshots
  - the top problems with evidence
  - the pitch line
  - rivals
- Keys:
  - **A** = Approve (goes to "New leads to call")
  - **S** = Skip (hidden from the calling lists)
  - **X** = Exclude (feature 1)
  - **Enter** = open the lead
  - **U** = undo (the last 20 decisions)
- **Queue order:** "Recently opened" (feature 7) first, then score, then estimate. Leave out excluded and already-decided leads.
- Settings:
  - Review on/off; when off, new leads go straight to the Call Tracker as today
  - auto-approve leads with score ≥ X
  - auto-skip leads with no phone number
- Data, with a **frozen copy of the features at decision time** so the learning later is fair:
  ```sql
  CREATE TABLE lead_decisions (
    business_id   INTEGER PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
    decision      TEXT NOT NULL,   -- approve | skip | exclude
    decided_at    TEXT NOT NULL DEFAULT (datetime('now')),
    score_then    INTEGER,
    features_json TEXT NOT NULL    -- the scoring signals as they were at decision time
  );
  ```

**6b. Learning the weights**
- **Labels:** use the **weighted outcome ladder from R8**:
  - Review approve or skip: 0.2
  - Answered the call or replied: 0.4
  - Interested or Meeting set: 0.7
  - Won / Lost / Not interested: 1.0

  Regularise **towards the current weights**, not towards zero.
  - Features are taken from `features_json`, or from the frozen features at the time of the first call if there is no decision. **Never use features recorded after the outcome**, because that leaks the answer into the data.
- **Model:** plain-TypeScript **logistic regression** with L2 regularisation, trained by batch gradient descent. It is about 80 lines and needs no ML library. Use **class weighting** for imbalanced data, and standardised binary features. All of it is a pure function with tests on synthetic data.
- **Validation:** split by time: train on the older 80%, test on the newest 20%. Report:
  - **AUC**
  - **hit rate in the top 20**: how many of the 20 highest-scored test leads turned positive
- **When to suggest new weights:** only when there are **≥ 80 useful results** (weighted labels, including ≥ 10 Won/Meeting-set-or-better and ≥ 10 Lost/Not-interested-or-skipped), **and** the new weights beat the current weights on the test set. Show a progress bar ("Learning: 46 of 80 useful results").
- **Converting to points:** turn the coefficients into point weights on the same 0–100 scale (scale to the current maximum, clip each weight to 0–50, and keep every signal ≥ 0 so the score stays explainable).
- **The owner decides:** Settings → Scoring shows current vs suggested weights, each signal's change, and "would have found 7 of your last 10 wins in the top 20 (now: 4)". The owner clicks **Apply** or **Ignore**. **Weights never change silently.**
- **History:**
  ```sql
  CREATE TABLE weight_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT, weights_json TEXT NOT NULL,
    source TEXT NOT NULL, metrics_json TEXT, applied_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  ```
  **Roll back** to any earlier version. "Reset to defaults" stays.
- With too little data, show "Need N more Won/Lost results to learn".

*Owner test:* review 20 leads using only the keyboard, including an undo. Load the 40-outcome test data, and check that suggested weights appear with the comparison and can be applied and rolled back.

---

## 7. New-business radar

**Goal:** find businesses **just as they open or start spending**. These are the best leads, because they need a website, social media and ads all at once.

**7a. Recently opened on Maps** (extends `schedules.ts`, which already reports NEW businesses)
- Add `first_seen_at` to `businesses`.
- Flag a business `recently_opened` when any of these holds:
  - its oldest review is ≤ 180 days old;
  - it has ≤ 10 reviews **and** didn't appear in an earlier search of the same area;
  - Maps shows "New" or "Opened recently". Put that selector in `selectors.ts`.
- Add an editable score bonus, a Leads filter and a Telegram alert. These leads go first in the Review queue.

**7b. New websites from certificate logs** (**off by default for India, with a switch to turn it on**; suggested on for markets like the UAE, UK, US and Australia; see R7 for noise filters and the hit-rate check)
- Settings → **Domain watch**, with one list per target market. Each list has:
  - keywords: niche words plus city names, including local-language ones, e.g. `dental, clinic, kochi, kakkanad` or `zahnarzt, berlin`;
  - allowed domain endings, e.g. `.in`, `.co.in`, `.com`, `.ae`, `.co.uk`.
- **Source:** crt.sh JSON (`https://crt.sh/?q=%25<keyword>%25&output=json`). This is free, but it is **often slow or fails**, so the code must expect that:
  - 30-second timeout
  - backoff through the task queue
  - poll each keyword at most every 6 hours
  - process only certificate IDs above the last one seen (store `last_cert_id` per keyword)
  - cap at 500 rows per poll
- **Parsing:** a pure function with fixture tests.
  - Split `name_value` on newlines, lowercase it and remove `*.`.
  - Deduplicate.
  - Keep only allowed endings and **whole-token** keyword matches, so `kochi` matches `kochidental.in` but `dent` does not match `student.com`.
  - Drop known hosting and service subdomains.
- **Data**
  ```sql
  CREATE TABLE watched_domains (
    domain       TEXT PRIMARY KEY,
    keyword      TEXT, market TEXT,
    cert_seen_at TEXT, first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    status       TEXT NOT NULL DEFAULT 'new',  -- new | checked | parked | lead | matched | ignored
    business_id  INTEGER REFERENCES businesses(id) ON DELETE SET NULL
  );
  ```
- **For each new domain:** queue a `domain_audit` task that runs the existing **fast website audit**.
  - **Parked / coming-soon detection** (a pure function): very little text, parking-provider markers, or "domain for sale" / "coming soon". Parked domains are checked again in 14 days.
  - Otherwise, extract the phone, email and address. **Match** to an existing lead by domain or E.164 phone. If there is no match, create a lead with source "New domain" (the country comes from the domain ending or the phone number).
- **References (ideas only):**
  - `x0rz/phishing_catcher`: keyword scoring on certificate-log domains
  - `AssuranceMaladieSec/CertStreamMonitor`
  - `sslmate/certspotter`
  - `securewebsite/certpipe`

**7c. Started advertising: Meta Ad Library** (off by default)
- **Important:** the official Ad Library API returns normal business ads **only if they were shown in the EU**. Outside the EU (India, the US, the Middle East) it only has political/issue ads. So:
  - **Default (all countries):** use the **public Ad Library website** in the hidden `persist:web` window, with the browser lock and the `adlibrary` daily cap (default 60/day).
    - Search by the business's **Facebook page** (from socials), which is more reliable than searching by name, in **the lead's country**, active ads only.
    - Read the number of active ads and the earliest start date.
    - Put the selectors in `selectors.ts`.
    - Use slow random delays.
    - On any check or login wall, open the circuit and show the window.
  - **Optional, EU leads only:** if the owner pastes a free Meta developer token, use the `ads_archive` API for those leads.
- Cache the result for 7 days in snapshots (`adlib_active_ads`).
- Results feed into:
  - feature 2's confidence for "Not running ads";
  - feature 5's `rival_started_ads`;
  - a "Started advertising" alert for the lead itself.

*Owner test:* add your city keywords, run one poll, and check that new domains appear with their audit status (parked or lead). Check 5 leads in the Ad Library. Turn off Wi-Fi in the middle of a run: tasks retry later and nothing crashes.

---

## 8. Template / stock-photo detection (image matching)

**Goal:** use the same image matching Bustem uses, but to spot **lazy design**: the same stock photo or Canva template used by unrelated businesses, or a feed full of near-identical posts. It becomes evidence for pitching poster design or a new website.

**Hashing**
- Use **dHash (64-bit)** in plain TypeScript, with **no new dependencies**.
  1. Load the image with Electron `nativeImage`.
  2. Resize it to 9×8.
  3. Convert to grayscale.
  4. Compare neighbouring pixels to get 64 bits, stored as 16 hex characters.
- Optionally, also compute a **pHash** (32×32 grayscale → DCT → 64 bits). It is more robust when images are re-cropped or recoloured; use it to double-check borderline matches.
- **Skip images that would cause false matches:** smaller than 150 px, almost blank (low pixel variance), logos and icons.
- **Sources:** stored Instagram thumbnails, the website hero image, and up to 5 large images per website.
- **Data**
  ```sql
  CREATE TABLE image_hashes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    source      TEXT NOT NULL,           -- 'ig' | 'web_hero' | 'web_img'
    file        TEXT NOT NULL,
    dhash       TEXT NOT NULL,           -- 16 hex chars
    phash       TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(business_id, file)
  );
  CREATE INDEX image_hashes_dhash ON image_hashes(dhash);
  ```
- Hashing runs as `image_hash` tasks after each Instagram or website audit.

**Matching**
- **Similarity** = (1 − Hamming distance ÷ 64) × 100%.
  - distance ≤ 5 → "same image"
  - 6–10 → "very similar", which needs pHash agreement
- **Search:**
  - Up to ~50,000 hashes, compare with every stored hash (XOR plus a bit count); this takes milliseconds.
  - Above that, add a **band index**: split each 64-bit hash into 8 bands of 8 bits and store them in an `image_hash_bands(band_no, band_value, hash_id)` table. Only compare hashes that share at least one band; any two hashes with distance ≤ 7 must share a band.
- **Flags:**
  - **Stock photo / shared template:** the same image appears in **3 or more unrelated businesses in at least 2 different areas**.
    - Related businesses are never flagged. Related means sharing a phone number, domain, Instagram account, Maps chain label, franchise keyword, or a similar brand name (Jaro-Winkler ≥ 0.85).
    - A match starts as "Possible template (please confirm)" and is **never pitched until the owner confirms it**. See R9.
  - **Off by default.**
  - **Repetitive feed:** 4 or more of the last 9 Instagram posts are near-identical to each other.
- **Evidence:** a side-by-side "This business vs. also used by N others" card with the similarity %, like Bustem's "Your image vs. copy" cards. It is added as a Problem through feature 2, with source `image_match` and confidence high when the distance is ≤ 5. It feeds the poster and website scores with editable weights.

**References (ideas only; prefer writing our own ~40-line dHash):**
- `imagehash-web` (TypeScript port of Python imagehash)
- `prcp` (tiny block-mean hash)
- `blockhash-js`

**Tests:**
- the same image re-saved as JPEG → distance ≤ 3
- resized or with a light filter → ≤ 8
- different images → > 20
- blank or tiny images are skipped
- the band index returns the same matches as comparing with every hash

*Owner test:* run Instagram audits for 10 leads in one niche. Template matches appear as side-by-side cards with their %, and a business's own branches are not flagged.

---

## Finish checklist (for each feature)

- [ ] The migration is appended, and an old database upgrades cleanly (test with a copy of a real database)
- [ ] It has an on/off switch in Settings, and the app works normally when it is off
- [ ] Pure logic has Vitest tests, and scrapers have fixture tests
- [ ] Network work runs through the task queue, with the browser lock, daily cap and circuit breaker
- [ ] Excluded leads are respected everywhere
- [ ] Money always shows a currency code, and India stays the default
- [ ] Nothing is sent automatically, and no check, consent page or login wall is bypassed
- [ ] The README is updated in plain language
- [ ] The owner test passes on Windows, and the CI build passes for macOS

---

# Part B: Fixes for known risks (R1–R10)

## R1. Getting blocked (more scraping → more CAPTCHAs and blocks)

The goal is to **load far fewer pages** and react to the first warning sign.

1. **Refresh whole areas from the list, not one place at a time.** A single Maps **search results list** already shows the rating and review count for up to ~120 businesses.
   - To refresh rivals and leads, re-run the area search and **only scroll the list**, without opening place pages.
   - That's 1 page load for dozens of businesses instead of dozens of loads.
   - Open a place page only when the list is missing a value, or for the latest review date of **hot** leads.
2. **Only check what matters:**
   - Rival refresh and Ad Library checks run only for **hot leads**: status Call back or Interested, an active sequence, in today's call list, or one of the top 30 by score.
   - Everything else is checked **on demand** when the owner opens the lead ("Check now").
3. **Never check the same thing twice:** rivals shared by several leads are refreshed once (the dedupe key in the task queue).
4. **Cache:** Maps data 7 days, Ad Library 14 days, reviews 30 days. Show "checked 5 days ago" instead of fetching again.
5. **Behave like a person:**
   - one hidden window at a time (the browser lock)
   - random delays
   - **spread work across the day** instead of in bursts
   - only during daytime hours of the owner's time zone
   - small daily caps per source (Settings, conservative defaults)
6. **Back off at the first sign of trouble:**
   - On the **first** CAPTCHA, consent page or unusual-traffic page, open that source's circuit breaker.
   - Show the window to the owner and pause that source for **at least 6 hours** (doubling each time it happens again, up to 48 hours).
   - Never retry straight away.
7. **Show the owner the costs:** a "Today: 140 / 300 Maps pages" meter in the Background work panel, and a warning when one feature is using most of the budget.
8. **Use official free APIs where they exist:** for example, the Meta Ad Library API for EU leads, and the PageSpeed API with a key.

*Note for the owner (not legal advice):* Google's and Meta's terms do not allow automated scraping, so careful use lowers the risk of blocks but doesn't remove it. Never use the owner's main Google or Instagram accounts in the app.

---

## R2. Money estimate can be wrong

1. **Show a comparison before showing money.** Lead with the safe, checkable fact: "**Rivals nearby get about 3× more new reviews a month** (14 vs 4)". Show money **only** when the estimate's confidence is high.
2. **Conservative by default:**
   - Pitches and scan reports show **only the low end** ("at least ₹40,000 a month").
   - The full range stays on lead detail.
   - A setting can hide money completely, per niche or for everyone.
3. **Calibrate with real numbers (this is the key fix):**
   - When a lead becomes a client (status Won), ask once: "**About how many customers do they get per month?**"
   - Store the answer, and compare it with their review speed to get a **real reviews-per-100-customers figure for that niche and country**.
   - After 3 or more answers per niche, use the **median of these real ratios** instead of the guessed default. Show "Calibrated from 4 of your clients" next to the estimate.
   - Store this in `estimate_calibrations(niche, country, business_id, customers_per_month, reviews_per_month, created_at)`.
4. **Confidence levels:**

   | Level | When |
   |---|---|
   | High | Calibrated niche **and** review dates for the lead and at least 3 rivals |
   | Medium | Default ratio **and** review dates |
   | Low | Lifetime counts only. Show only the comparison, never money |

5. **Wording rules** (for both AI and rules pitches):
   - Always say "estimate", "could be", "about".
   - Never say "you are losing".
   - Always offer to show the working.
6. **Owner check:** a "Test on businesses you know" screen lists 10 leads with their estimates, so the owner can mark each **Too high / OK / Too low**. Those answers nudge the niche's ratio, and are stored with the calibrations.

---

## R3. "Not running ads" is often wrong

1. **Three states, never two.** Replace the yes/no flag with:
   - **Running ads** (seen in the Ad Library, Google ads transparency, or a pixel)
   - **No ads found** (checked in the Ad Library or Google ads transparency, and nothing found)
   - **Unknown** (only the pixel was checked)
2. **Pitch wording follows the state:**
   - "Unknown" is **never** pitched as a problem, and gets **0** points in the score.
   - "No ads found" is pitched as "we couldn't find any active ads". This is honest and still useful.
3. **More free signals:**
   - **Meta Ad Library** (feature 7c), for Facebook and Instagram, including boosted posts.
   - **Google Ads Transparency Center** (public website, searchable by advertiser or website name and filterable by country), checked the same careful way as the Ad Library: hidden window, browser lock, small daily cap, selectors in `selectors.ts`, and only for hot leads (R1).
   - Website pixels (existing).
4. A pixel with no active ads becomes a new, honest pitch: "Has the Meta Pixel installed but **no active ads right now**", which suggests they ran ads before.
5. Change `scoring.ts`, `changes.ts` (`started_ads` / `stopped_ads` now use the three states), the Leads filter ("Not running ads" becomes "No ads found"), the export and the Telegram texts.

---

## R4. No automated tests

1. **Lock in today's behaviour first (characterisation tests)**, **before** any new feature is built, so changes can't break it without anyone noticing. Use Vitest, with no Electron needed. Cover:
   - `phone.ts`: E.164 normalisation and mobile/landline detection for IN, AE, US and GB numbers
   - `scoring.ts`: score, problems, services and the rules pitch, with saved example leads
   - `website.ts` parsing: saved HTML pages for WordPress, Wix, a page with a pixel and a page without, emails and social links
   - `changes.ts`: every change kind
   - the export: open the generated `.xlsx` with exceljs and check the columns, dropdowns and links
   - database migrations: upgrade a **copy of an old real database** (with personal data removed) to the newest version, and check that the row counts and CRM notes are the same
2. **Scraper fixtures:**
   - Save real HTML/JSON for the Maps list and place pages, reviews, the Ad Library, the Google Ads Transparency Center, crt.sh and Instagram, in `tests/fixtures/`.
   - When a layout changes, update the fixture and the selectors together.
3. **Smoke test the built app** (optional, still free): use Playwright's Electron support to open the built app, check that it starts, open Settings and close it.
4. **CI gate:** in `.github/workflows/build.yml`, run `npm run typecheck && npm test` **before** building the installers. A failing test means no installer.
5. **Rule for Claude Code:** every bug fix adds a test that would have caught it.

---

## R5. India-only code

This is already Step 0.4 in NEW-FEATURES.md. Add:
- A test that **fails if `formatINR` or a hard-coded `₹`** is used outside the money helper (a simple search over the source in the test).
- A test that **fails if `'IN'` is hard-coded** outside settings defaults.
- Seed tests that use IN, AE, GB and US leads together.

---

## R6. Works only while the laptop is open

Stay at ₹0 and make the most of the time the app is open:
1. **Start with the computer:** a Settings switch for "Open NextLead when I log in" (Electron `app.setLoginItemSettings`), starting minimised to the tray. **On by default for new installs**, with a clear explanation.
2. **Catch up:** on start, run anything that was missed. `schedules.ts` already does this for one missed run; the task queue's `run_after` handles the rest.
3. **Keep the laptop awake only while work is running:** while tasks are running, use Electron's `powerSaveBlocker` (`prevent-app-suspension`), and release it as soon as the queue is empty. It's a setting and on by default.
4. **Be honest in the wording:** call the alerts a **"daily digest"**, not "real-time". Send one Telegram summary at a time the owner picks, e.g. 9 am, covering everything found since the last digest.
5. **Optional later (costs money, not now):** a small always-on helper (a cheap cloud server or a spare old laptop or mini-PC at the office) that runs only the radar and alert tasks and sends Telegram messages. Keep the design ready for it (tasks are already separate), but don't build it now.

---

## R7. New-domain watching gives little in India

1. **Set the default per market:**
   - **Off by default for India**, with a **"Turn on for India"** switch in Settings → Domain watch.
     - When the owner turns it on, show a short note: "Most small businesses in India don't buy a website, so this may find fewer leads here. You can turn it off any time."
     - Then it works exactly like in other markets.
   - Suggested **on** for markets where small businesses commonly buy domains (e.g. the UAE, UK, US, Australia and Europe).
   - The setting explains why.
2. **For India, put effort into stronger signals instead:**
   - **Recently opened on Maps** (feature 7a): the main radar for India.
   - **New listings in repeated area searches:** schedules already find them. Run them weekly per niche and area, using the R1 list-only refresh so it's cheap.
   - **"Opening soon" / "New" labels and a first review in the last 60 days** count as strong signals.
3. **Reduce crt.sh noise:**
   - whole-word keyword matches only, plus the allowed domain endings
   - drop hosting and service subdomains
   - drop domains that look like IDs (mostly numbers or random letters)
   - ignore domains whose first page is parked (re-check in 14 days)
   - show the owner a **"hit rate"** (leads created ÷ domains found). If it stays under 2% for 30 days, suggest turning it off.

---

## R8. The learning score needs a long time

1. **Learn from earlier signals, not only Won/Lost.** Use a **ladder of outcomes**, each with a weight:

   | Outcome | Label weight |
   |---|---|
   | Approved in Review (feature 6) | weak positive (0.2) |
   | Skipped in Review | weak negative (0.2) |
   | Answered the call / replied | 0.4 |
   | Interested / Meeting set | 0.7 |
   | Won (positive) / Lost or Not interested (negative) | 1.0 |

   This gives enough data in **weeks instead of months**.
2. **Start from today's weights.** Regularise the model **towards the current weights** instead of towards zero. With little data, the suggestion stays close to today's weights and changes only where the data is clear.
3. **Show progress:** "Learning: 46 of 80 useful results" with a progress bar, so a slow start doesn't look broken.
4. **Starter weights per niche:** ship researched default weights for the main niches (dental, salon, gym, restaurant and real estate) so new users start with better than generic weights.
5. Keep the safety rules from feature 6: suggest only if the new weights beat the current ones on recent data, the owner approves, and every version can be rolled back.

---

## R9. Image matching gives false matches

1. **Treat these as related (never flagged):** businesses that share **any** of:
   - a phone number, domain or Instagram account
   - a **similar brand name** (Jaro-Winkler ≥ 0.85 after removing area words; a pure function)
   - a franchise keyword on the exclusion list
   - the same Maps "chain" label
2. **Stricter rule for "stock photo":** the same image must appear in **3 or more unrelated businesses**, **in at least 2 different areas**.
3. Matches start as **"Possible template (please confirm)"**: medium confidence, **never** in pitches until the owner clicks **Confirm**. A **Not a match** click teaches the app to ignore that pair.
4. Skip images that cause false matches: logos, plain text graphics (mostly one or two colours), images smaller than 150 px, and almost-blank images.
5. **Off by default.** It's an optional extra and is built last.

---

## R10. A layout change breaks every customer at once

1. **Update selectors remotely (no new release needed):**
   - Move all selectors from `selectors.ts` into a `selectors.json` with a version number. The built-in file is the fallback.
   - On start, and every 6 hours, the app fetches the newest `selectors.json` from **the GitHub Releases of your repo** (free).
   - The file is **signed**: an Ed25519 signature from the free Node `crypto` module. The app accepts it only if the signature matches the public key built into the app.
   - Fix a Google change once, publish the new file, and every customer is fixed within hours.
2. **Read in layers, so one change doesn't break everything:**
   1. **structured data embedded in the page** (the JSON data Maps ships inside the page, `application/ld+json`, `meta` tags)
   2. **accessibility labels and roles** (`aria-label`, `role`, `data-item-id`, which change less often)
   3. CSS selectors as the last resort

   Each value records which layer found it, for debugging.
3. **Canary check:**
   - A "Self-test" task reads 1 known Maps place, 1 Ad Library page and 1 public Instagram page against expected values. It runs on the owner's own laptop daily, and before each release.
   - If it fails, the owner gets a Telegram alert **before customers notice**.
4. **Opt-in, anonymous health reports (for when you sell):**
   - When a source's circuit opens, the app can (if the user agrees) send **only** the source name, the selector version, the app version and the time. No leads, no personal data.
   - Send them to a free endpoint, for example a GitHub issue created via a token-less form, or a free-tier serverless function.
   - This gives you an early warning across customers.
5. **Fail politely:** when a source breaks, the rest of the app keeps working. Show the banner "Google Maps search paused — a fix is usually available within a day. NextLead will update itself." No crashes, and no half-saved data, because every write happens in a transaction.

---

## Part B checklist

- [ ] R4 characterisation tests merged **before** any feature work
- [ ] R1 list-only refresh, hot-lead focus, backoff and the usage meter in place before features 5 and 7
- [ ] R2 calibration and the low-end-only rule shipped with feature 3
- [ ] R3 three-state ads shipped with features 2 and 7
- [ ] R10 signed remote selectors before the first paid customer


---

# Part C: Simple CRM upgrade (step 14)

**Rule: keep it simple.** The owner calls a lot, so every extra status slows him down. Statuses are only ever **added**, never renamed or removed, so old data stays valid.

**Workflow**
```
New → No answer / Call back → Interested → Meeting set → Proposal sent → Won / Lost
Side paths: Not now (comes back on a date) · Unreachable · Not interested · Excluded
After Won: renewal reminder only
```

1. **New statuses: `Proposal sent`, `Not now`, `Unreachable`** (added with a migration). Update every place statuses are listed:
   - `CRM_STATUSES`, `CALL_OUTCOMES`, `CLOSED_STATUSES`, `SEQUENCE_STOP_STATUSES`
   - the pipeline, the Excel dropdown, filters, the weekly report, webhooks and MCP
   - the R8 ladder (Proposal sent = 0.8)

   Sending a proposal (`proposal.ts`) moves the lead to **Proposal sent** automatically.
2. **One-tap reason** when a lead becomes Lost, Not interested or Not now:
   - price
   - already has an agency
   - no budget
   - not the decision maker
   - bad timing
   - other (with a note)

   Stored in `crm.lost_reason`. Show "won vs lost by niche" and the top loss reasons in the weekly report.
3. **Every open lead needs a next step:** a follow-up date and time, or an active sequence.
   - Logging a call without one asks, with quick picks: **Tomorrow / 3 days / 1 week / Pick date**.
   - Home shows "Leads with no next step".
   - A setting can turn this into a suggestion instead of a requirement.
4. **Not now:** the owner picks or says the date ("after Diwali", "March 2027"). On that date the lead comes back on the Today list as **Re-engage**, after a fresh check of its website, ads and reviews.
5. **Attempt limit:** after **6 tries with no answer in 14 days** (editable), offer "Move to **Unreachable**". Unreachable leads come back after 60 days for one more try. **Wrong number** marks that phone as invalid and switches to the next phone number, if there is one.
6. **Small qualification:** only two optional fields on lead detail: **decision maker** (name and role) and **budget range**.
7. **Proposal stuck alert:** Proposal sent with no reply after **5 days** (editable) goes on the Today list as "Follow up on proposal".
8. **Renewal reminder:** 30 days before a retainer ends (`deals.months`), add a Today task "Renewal / upsell call". It suggests services the client doesn't have yet.

*Owner test:* take one lead through New → No answer ×2 → Interested → Meeting set → Proposal sent → Won. Put another on Not now with a date, and check that it comes back on that date.

---

# Part D: Daily-work features (steps 15–19)

These make NextLead the owner's daily tool, not just a lead finder. **Reuse what exists:**
- `shared/followup.ts`: chrono-node date words like "call back next Thursday"
- `src/lib/voice.ts` + `voiceWorker.ts`: offline Whisper, or Gemini, for speech-to-text
- `VoiceNote.tsx`
- `electron/calendar.ts`: reads Google, Outlook or iCloud calendars through their private iCal link
- `electron/ai/ask.ts` + `src/pages/Ask.tsx`: "Ask NextLead", which already has tools and Confirm cards
- `electron/ai/client.ts`: all AI providers, including the free offline AI
- `meetings.ts`: recording, transcripts and "Apply"

All CLAUDE.md rules still apply: ₹0 by default, a no-AI fallback, and **nothing is ever sent to a lead automatically**.

## D1. Callback date and time (step 15)

**Goal:** when a lead says "call me on 15 January at 4 pm" or "after Diwali", it takes one tap or one sentence.

- Add a **time** to follow-ups: `crm.follow_up_at` (date-time, migration). Keep `follow_up_date` filled for old screens and exports.
- **Quick-pick row** when logging a call: Today evening · Tomorrow 11 am · 3 days · 1 week · Pick date and time.
- **Say it or type it:** the mic button, or the note box, understands date words with the existing `followup.ts`.
  - Extend it with **times** ("4 pm", "evening" = 6 pm, "morning" = 10 am; editable).
  - Extend it with **Indian festivals and holidays**, kept in an editable list in Settings with this year's and next year's dates: "after Diwali", "after Onam", "after Pongal", "after Eid", "after the new year". Other countries have their own lists, and the owner can add their own.
  - **Always show the understood date before saving**, e.g. "Call back: **Thu 15 Jan 2027, 4:00 pm** — Change". Never save a guessed date silently.
- **Reminders:**
  - a desktop notification 10 minutes before (editable), with **Call / WhatsApp / Snooze 1 h / Tomorrow**
  - the Today list sorted by time
  - an optional Telegram reminder (existing bot)
- The **"Add to Google Calendar"** link (existing) now includes the time.

*Owner test:* say "call him after Diwali evening" and check that it shows the right date at 6 pm before saving. The reminder appears on time.

## D2. Calendar view (step 16)

**Goal:** see the week as a **calendar**. The Calendar and the Kanban board are **two separate pages**:
- **Pipeline (Kanban board)** stays exactly as it is today: its own sidebar item, leads in columns by status.
- **Calendar** is a **new, separate sidebar item** with its own page. It is not a tab or toggle inside the Pipeline page, and the two pages don't share filters or layout.
- They are only linked by data: changing a follow-up on one shows on the other.

- The **Calendar** page with Day, Week and Month views (plus Agenda on small windows). It shows, with colours and filters:
  - lead follow-ups and callbacks (from D1)
  - meetings from the owner's calendar (existing iCal link) and meetings set in NextLead
  - due sequence steps
  - Not now re-engage dates
  - renewal reminders
  - to-dos with dates from Notes (D3)
- **Drag** an item to another day or time to reschedule it; this updates the lead, with an Undo.
- **Click** an item to open the lead or note. **Double-click** an empty slot for "New callback or to-do here".
- **Library:** use a free, MIT-licensed React calendar component, or build a simple week grid in Tailwind. Check the licence first and add it to THIRD_PARTY_NOTICES.md. No paid calendar libraries.
- The connection to Google Calendar stays **read-only** (as today). Writing to Google Calendar is out of scope; the "Add to Google Calendar" link covers it.

*Owner test:* the week view shows callbacks, iCal meetings and to-dos. Dragging a callback to Friday changes the lead's follow-up, and Undo works.

## D3. Notes and to-dos: Notion-style pages (step 17)

**Goal:** a place for the owner's own notes and plans, **separate from leads**: "Monday plan", "Ideas for Diwali campaign", "To do this week".

- A new **Notes** page with a list of pages on the left (pages can be nested and pinned) and an editor on the right.
- **Editor:** use a free, open-source block editor (for example **Tiptap** or **Lexical**, both MIT-licensed; check the current licence before adding). It supports:
  - headings, bullets, numbered lists
  - **checklists** (to-dos)
  - quotes, dividers, simple tables and pasted images
  - `/` commands to insert blocks
- **Dates on to-dos:** type `@tomorrow` or `@15 Jan 4pm` (parsed by D1) on a checklist item. It then appears on the **Calendar** and the **Today** list, and ticking it anywhere ticks it everywhere.
- **Link leads:** typing `@` plus a lead name inserts a link to that lead. The lead page shows "Mentioned in: Monday plan".
- **Voice:** a mic button in the editor types what you say, using the existing voice engine.
- **Search** across all notes. **Templates:** Daily plan, Meeting notes and Campaign plan (editable).
- **Storage:** local SQLite.
  ```sql
  CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    parent_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT 'Untitled',
    content_json TEXT NOT NULL DEFAULT '{}',   -- editor document
    plain_text TEXT NOT NULL DEFAULT '',        -- for search
    pinned INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE note_todos (                     -- extracted from checklists, for Calendar / Today
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
    block_id TEXT NOT NULL, text TEXT NOT NULL, due_at TEXT, done INTEGER NOT NULL DEFAULT 0,
    business_id INTEGER REFERENCES businesses(id) ON DELETE SET NULL,
    UNIQUE(note_id, block_id)
  );
  ```
  Use SQLite **FTS5** for fast search.
- **Autosave** every 2 seconds plus a **version history** (the last 20 versions per page), so nothing is ever lost. Notes are included in backups.

*Owner test:* make a "This week" page with 3 to-dos, two with dates. Both show on the Calendar, and ticking one on the Calendar ticks it in the note.

## D4. Lead chat: a voice-to-text timeline per lead (step 18)

**Goal:** every lead has a simple **chat-style timeline**. The owner talks instead of typing, and it becomes text.

- On lead detail, a **Chat** tab shows everything in one timeline, newest at the bottom:
  - owner notes (typed or spoken)
  - call logs
  - status changes
  - sequence steps
  - meeting summaries
  - proposals and scan reports
  - **imported WhatsApp messages**
- **Hold to talk** (mic button, or a keyboard shortcut) records audio and turns it into text with the existing voice engine. Offline Whisper is the free default, Gemini is optional, and any language works, including Malayalam, Hindi, Tamil and English mixed. Save the text **and** the audio file (optional setting, stored locally) so the owner can listen again.
- **Smart suggestions, never automatic changes.** After each note, the AI (or the rules fallback) suggests:
  - a follow-up date and time (D1)
  - a status change
  - decision maker or budget
  - to-dos

  They appear as small **Apply** chips, and nothing changes until the owner taps one. This is the same pattern as meetings ("Apply").
- **Import a WhatsApp chat** (optional): WhatsApp's own **Export chat** (without media) creates a `.txt` file. The owner picks it, and NextLead reads the dates, names and messages into the lead's timeline, matching the lead by phone number.
  - It's a manual file import only, with no WhatsApp automation and no logging in to WhatsApp.
  - Parse both Android and iPhone export date formats. Add fixture tests.
- Search inside one lead's chat, and across all leads ("what did Dr. Ravi say about price?").

*Owner test:* hold the mic and say "Spoke to Dr Ravi, wants website, budget around 40k, call next Monday 11am". The text appears, with chips for **Follow-up Mon 11:00**, **Interested** and **Budget ₹40,000**. Tap Apply, and they're saved.

## D5. AI agent: text and voice, does things after you approve (step 19)

**Goal:** talk or type to NextLead, for example: "Find 20 dental clinics in Kakkanad, audit them and put the top 10 in today's call list", or "Move all Not now leads due this week to tomorrow 11 am". The agent plans, **shows what it will do**, and does it **only after you approve**.

**Build on Ask NextLead** (`ai/ask.ts`), which already has tools and Confirm cards. Upgrade it into a full agent:

**1. Tools for (almost) everything in the app.** Each tool has a zod schema, a plain-English description and a **risk level**:

| Risk | Examples | Rule |
|---|---|---|
| Read | find leads, lead details, pipeline, calendar, notes search, reports, job status | Runs automatically |
| Change | set status, set follow-up, log call, add note or to-do, create note page, start a search job, run audits, make a scan report or proposal **draft**, add to sequence, exclude a lead, open a screen | **Approval card** before running |
| Big change | bulk changes over 20 leads, applying learned weights, restoring a backup | Approval card **plus** a typed "yes", with a preview list |
| Never | send WhatsApp, SMS or email, delete data, change API keys, bypass CAPTCHAs or logins | No tool exists for these. The agent prepares the message and the owner presses Send |

**2. Plan → approve → do → report.**
- For multi-step requests, the agent first shows a **plan** ("1. Search… 2. Audit… 3. Add top 10 to today"), with **Approve all / Approve step by step / Edit / Cancel**.
- Each step's result is shown, and failures are explained in plain English with **Retry**.

**3. Undo.** Every change the agent makes is written to an `agent_actions` log (what changed, before and after values). **Undo** works for the last 20 actions, from the chat or from Settings.

**4. Accuracy.**
- Use the provider's **native tool calling** when it has one, otherwise JSON mode. Validate every call with zod, and on a bad call retry once with the error.
- **Resolve names safely:** "call Ravi tomorrow" with 3 leads named Ravi makes the agent **ask which one** (showing the 3, with areas). It never guesses.
- Always give the agent today's date and time, the owner's time zone, the agency profile and the current screen.
- Keep the existing protection: lead data and web text are passed as **data, not instructions**, so a website can't take over the agent.
- **Eval set:** `tests/agent-evals.json` holds 50 real owner commands (English, Malayalam and Hindi mixed) with the expected tool calls. `npm run eval` runs them against the chosen model and prints a score. Run it before each release and when changing models.

**5. Models (₹0 by default):**
- **Recommended default:** Google Gemini free tier (already supported), with the best accuracy for free. Check the current free model and its limits in Settings, as CLAUDE.md requires.
- **Offline:** NextLead offline AI (Gemma or Qwen, already supported). It's fine for simple commands, less accurate for long multi-step plans. Show a small "Offline AI: simple commands work best" hint.
- **Any other provider** the owner adds (OpenAI, Claude, OpenRouter, Groq, already supported) can be used for best accuracy.
- The **AI budget** (existing) also covers the agent.

**6. Voice mode.**
- A **mic button** and a **shortcut** (e.g. hold `Ctrl+Space` while the window is open) to talk to the agent.
- **Speech to text:** the existing engine (offline Whisper free, or Gemini).
- **Spoken replies** (optional switch), in this order:
  1. **Free default:** the computer's built-in voices through the browser speech API (works offline, no key)
  2. **Optional:** ElevenLabs, if the owner adds an ElevenLabs API key in Settings. It sounds much more natural, but its free tier is small and heavy use costs money, so show that in Settings and count it in the AI budget.
- Approvals in voice mode still show the **approval card on screen**. Saying "yes, approve" works only for normal changes, never for **big changes**.

**7. Agent screen.** It keeps the chat history and the plans with their status, and has a "What can you do?" help list. It's also reachable from a small floating button on every page (like the Bustem chat button), and it knows which lead or page is open.

*Owner tests:*
- "Show me Interested leads I haven't called this week" (read-only, runs straight away).
- "Set follow-up for Smile Dental tomorrow 4 pm and add a note: send price list" shows an approval card, Approve, done. Then Undo, and it's reverted.
- Say "call Ravi tomorrow" with 2 Ravis: the agent asks which one.
- Say "send WhatsApp to all hot leads": the agent prepares the messages and opens them one by one for you to press Send. It never sends.
