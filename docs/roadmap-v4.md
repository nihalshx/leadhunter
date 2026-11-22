# NextLead v4 roadmap (NEW-FEATURES.md)

Built on the branch `claude/ai-models`, one step at a time; after each step: tests, real test, stop,
owner tests, then the next. ₹0 running cost throughout. The full plan is `NEW-FEATURES.md`.

## Check of the plan against the app and the real websites (22 Nov 2026)

| Finding | What it means | Proposed handling |
|---|---|---|
| **Google hides review counts from signed-out visitors.** Tested live: the Maps results data still has the rating, but the review-count field is now empty for every place (it was index `[4][8]`). | Features 3 (money estimate), 5 (rival review surge), 7a ("≤ 10 reviews") and R1 (refresh from the list) need review counts. Signed out, only the rating is available. | **Decided (owner, 22 Nov): mix of both.** Review counts and dates come from the signed-in **Google reviews** browser (spare account) **only for hot leads and their 3 rivals** (Call back, Interested, in a sequence, today's call list, top 30 by score) — about 30–60 businesses a day, daily cap 60, slow pauses, daytime only, at least 6 h pause after any Google check. Everyone else: rating only, plus a **Check reviews now** button on the lead. Not signed in → rating only everywhere, with "Sign in to Google for review data". |
| Meta Ad Library website works signed out (tested). | Feature 7c / R3 are possible without a Facebook login. | As planned: hidden window, hot leads only, small daily cap, stop on any login wall. |
| Google Ads Transparency Center works signed out (tested: domain search shows the ad count). | R3 "three-state ads" is possible. | As planned, hot leads only. |
| crt.sh is slow and flaky (tested: one 502 error, then 21 s for one keyword) and returns some non-domain names (company addresses). | Feature 7b must expect failures and filter names. | As planned (task queue with backoff, whole-word matching, endings filter). Off by default for India. |
| Feature 2 "no website found in socials **and search**". | "Search" would mean scraping Google Search: more blocking risk. | Use Maps + website socials + Instagram bio link only. |
| Feature 3 India defaults for "average customer value". | These are guesses. | Ship them as clearly marked starter values; money is shown only when calibrated from your own clients (R2), so a guess never reaches a pitch. |
| R10.4 "token-less GitHub issue form". | GitHub has no way to create issues without a token. | Opt-in reports to a free Vercel function (already used for the website), or leave for later (only needed when selling). |
| R10.1 signed selector file. | Needs a private signing key that only the owner keeps. | Generate the key pair once; the private key lives as a GitHub Actions secret, never in the app or the repo. |
| Already built: start with the computer (setting exists, off by default), catch-up of missed schedules, weekly report, deals with retainer months, QR, competitors, reviews, sequences, Ask NextLead with Confirm cards, voice notes, iCal calendar. | Steps 11, 14, 16, 19 reuse these. | R6.1 changes only the default for new installs. |
| D3 Tiptap: the core and most extensions are MIT, some extensions are paid ("Pro"). | — | Use only MIT parts; licence checked before adding. |

## Steps

| Step | What | Status |
|---|---|---|
| 1 | Tests that lock in today's behaviour + CI gate (R4) | built — owner testing |
| 2 | Shared foundation: task queue, browser lock, circuit breaker, snapshots, country/money helpers (Step 0, R5) | built |
| 3 | Scraping limits: list-only refresh, hot-lead focus, caches, backoff, usage meter (R1) | built |
| 4 | Signed remote selectors + layered extraction + daily self-test (R10) | built — owner: add the SELECTORS_SIGNING_KEY secret |
| 5 | Feature 1: exclusion list + do-not-call import | built |
| 6 | Feature 2: evidence + confidence, three-state ads (R3) | built |
| 7 | Feature 3: money estimate (R2) | built |
| 8 | Feature 4: scan report (PDF + phone image) | built |
| 9 | Feature 5: rival alerts as a daily Telegram digest | built |
| 10 | Feature 6: review screen + learning score (R8) | built |
| 11 | Start with the computer, catch-up, stay awake while working (R6) | built |
| 12 | Feature 7: radar (recently opened, Ad Library, Ads Transparency, new domains) | built |
| 13 | Feature 8: template detection (off by default) | built |
| 14 | Simple CRM upgrade (Part C) | built |
| 15 | Callback date + time (D1) | built |
| 16 | Calendar page (D2) | built |
| 17 | Notes and to-dos (D3) | built |
| 18 | Lead chat (D4) | built |
| 19 | AI agent (D5) | built |

## Step 19 — D5: AI agent (built)

- `electron/ai/agent.ts`: tools with zod args and a risk level — **read** (find leads, lead details, pipeline, today,
  calendar, search notes, search chats, weekly report, jobs, prepare WhatsApp messages, open a screen) run at once;
  **change** (status, follow-up date/time, tag, log call, lead note, to-do, note page, exclude, sequence, website
  re-check, scan report, start a search) become an approval card; **big** (> 20 leads, apply learned weights) need a
  typed "yes". No tool exists to send WhatsApp/SMS/email, delete data, change keys or get past CAPTCHAs — messages are
  prepared as wa.me links the owner opens and sends.
- Plan → Approve all / step by step / Cancel → results per step with Retry. Names are resolved safely: several matches
  → "which one?" with the choices; never guessed. Bad tool calls are explained back to the model (zod errors) so it
  can fix them. Today's date, time, time zone, agency profile and the current screen go into every prompt; lead and web
  text is wrapped as data (existing DATA_RULE).
- Migration v25 `agent_actions` with how to undo each change; **Undo** for the last 20 (chat → Recent actions).
- Agent screen (sidebar, replaces Ask NextLead; the old page stays at /ask-classic) and a floating button on every
  page. Mic + F8. Spoken replies (Settings → Voice notes): computer voices (free, offline) or ElevenLabs with the
  owner's key + voice ID. Saying "yes, approve" approves normal changes only, never big ones. Offline AI shows
  "simple commands work best".
- `tests/agent-evals.json`: 50 owner commands (English, Malayalam in script and romanised, Hindi in script and
  romanised) with expected tools; `npm run eval` runs them against the chosen model (nothing is approved) and writes
  `agent-eval.txt` in the data folder. Scripted-model tests cover the owner tests (read-only, approve + undo, two Ravis,
  "send WhatsApp to all", big change, bad call recovery).

## Step 18 — D4: lead chat (built)

- Migration v24: `lead_messages` (notes and WhatsApp messages, optional audio file, unique per time+text) with FTS5.
- Lead detail **Chat**: one timeline (oldest → newest) of owner notes, calls, status changes, sequence steps, meeting
  summaries, proposals, scan reports and WhatsApp messages (yours on the right, theirs on the left), with search.
  Type or hold-to-talk (mic, F9) with the existing voice engine; Settings → Voice notes can keep the audio locally.
- Suggestions after each note — AI (JSON, zod-checked, any language) when AI is on, rules otherwise
  (`suggestFromNote`: follow-up date/time, status, budget, decision maker, to-dos) — shown as **Apply** chips;
  nothing changes until tapped. Test: "Spoke to Dr Ravi, wants website, budget around 40k, call next Monday 11am" →
  Follow-up Mon 11:00, Interested, Budget ₹40,000, Decision maker Dr Ravi.
- **Import WhatsApp chat**: WhatsApp's own Export chat (.txt, without media), Android and iPhone formats
  (fixture tests), multi-line messages, system lines skipped, warns when the file's phone number isn't this lead's.
  Manual file only — no WhatsApp automation or login.
- `searchChats` across all leads (messages + call notes), used by the AI agent.

## Step 17 — D3: Notes and to-dos (built)

- Migration v23: `notes` (nested, pinned), `note_todos` (from checklist blocks; due date/time; done; linked lead),
  `note_versions` (autosave keeps one per minute, last 20), `note_links` (lead mentions), FTS5 `notes_fts` with triggers.
- Editor (no new dependency; a simple block editor of our own): text, headings, bullets, numbered, to-dos, quote,
  divider, pasted images (saved in the media folder); `/` command menu; Enter / Backspace behave like Notion.
  `@tomorrow 4pm` / `@15 Jan` on a to-do → due date (D1 parser, shown as a chip); `@name` → lead link (popup);
  mic button types speech; full-text search; editable **Templates** folder (Daily plan, Meeting notes, Campaign plan);
  autosave every 2 s; version history with Restore. Lead page shows "Mentioned in: …". Due to-dos on Home → Today's
  tasks. Tables were left out (keeps the editor simple).

## Step 16 — D2: Calendar page (built)

- Its own sidebar item and page, separate from the Pipeline board (which is unchanged). Day / Week / Month / Agenda
  (Agenda is the default on narrow windows). Shows callbacks (D1 times), lead meetings, Not now / retry dates, every
  sequence step in range, renewals, note to-dos and the owner's iCal calendar (read-only), with colour filters.
- Drag a callback / to-do to another day or hour to reschedule (lead follow-up or to-do date — the note text follows),
  **Undo move**; click opens the lead / note / meeting link; double-click an empty slot adds a to-do there. Ticking a
  to-do on the Calendar ticks it in the note. No calendar library: a Tailwind grid.

## Step 15 — D1: callback date and time (built)

- Migration v22: `crm.follow_up_at` (local `YYYY-MM-DDTHH:MM`), `reminded_at`; `follow_up_date` stays filled.
- `shared/followup.ts`: times ("4 pm") and day parts (morning 10:00, afternoon 15:00, evening 18:00, night 20:00 —
  editable), festivals ("after Diwali / Onam / Pongal / Eid / the new year" → the day after the next date) from an
  editable list in Settings (starter India dates for this year and next; check yearly). Tests: "call him after Diwali
  evening" → 30 Oct 2027, 6 pm.
- Call log: quick picks Today evening · Tomorrow 11 am · 3 days · 1 week · date-and-time picker, and the understood
  date is always shown ("Call back: Thu, 14 Jan 2027, 4:00 pm — Change") before saving. CRM panel: time box next to the
  date. Call tracker sorted by date then time, time shown. "Add to Google Calendar" includes the time.
- `electron/reminders.ts`: notification N minutes before (default 10) with Call / WhatsApp / Snooze 1 h / Tomorrow
  (buttons on macOS; click opens the lead), once per time; optional Telegram reminder.

## Step 14 — Simple CRM upgrade, Part C (built)

- Statuses added (never renamed): **Proposal sent**, **Not now**, **Unreachable**; also call outcomes Proposal sent /
  Not now. Sequences stop on them. Pipeline, Excel dropdown, filters, Sheets and MCP use `CRM_STATUSES`, so they follow.
  R8 ladder: Proposal sent = 0.8. Making a proposal moves the lead to Proposal sent (follow-up in 5 days).
- Migration v21: `crm.lost_reason`, `lost_note`, `decision_maker`, `budget`; `phones.invalid`.
- One-tap reason (Price, Already has an agency, No budget, Not the decision maker, Bad timing, Other + note) for
  Lost / Not interested / Not now; weekly report: top reasons and won vs lost by kind (90 days).
- Next step: open leads (No answer, Call back, Interested, Meeting set, Proposal sent) without a follow-up date or an
  active sequence show "Next step needed" with Tomorrow / 3 days / 1 week (Settings: required or only suggested);
  Home lists "Leads with no next step".
- Not now: date chips (1 / 3 / 6 months; default 30 days); on the date it shows on Home → Today's tasks as
  **Re-engage**, after a `recheck_lead` task re-audits the website the day before.
- Attempt limit: 6 unanswered calls in 14 days → "Move to Unreachable"; back after 60 days. **Wrong number** marks that
  phone invalid and switches to the next one (else Unreachable).
- Decision maker and budget fields. Proposal stuck (5 days, no call since) and renewal (30 days before a retainer
  ends, with services they don't have) as Today tasks. All numbers editable (Settings → Reminders & startup → Call rules).

## Step 13 — Feature 8: template / stock-photo detection (built, off by default)

- `shared/imagehash.ts` (pure, no new dependency): grayscale from raw RGBA/BGRA, box resize, 64-bit dHash (9×8),
  pHash (32×32 DCT), Hamming, similarity %, skip rules (< 150 px, almost blank, one/two-colour logos and text
  graphics), match = distance ≤ 5, or 6–10 with pHash agreement; 8×8-bit band index; Jaro-Winkler brand names;
  `related` (phone, domain, Instagram, brand ≥ 0.85, franchise words from the exclusion list); `stockPhoto` (3+
  unrelated businesses, 2+ areas, a chain counted once); `repetitiveFeed` (4+ of the last 9 near-identical). Tests on
  generated images: re-saved ≤ 3, resized / brightened ≤ 8, different > 20, band index = full comparison.
- Migration v20: `image_hashes`, `image_hash_bands`, `image_flags` (possible / confirmed), `image_pair_ignores`.
- `electron/images.ts`: `image_hash` (Instagram thumbnails) and `image_hash_web` (og:image + up to 5 large images,
  downloaded to `media/web-img/<id>/`) tasks after each audit, only when switched on (Settings → Radar). Flags
  checked through the band index.
- Problems `templateImage` / `repetitiveFeed` (editable weights 8 / 6): a possible template is "Possible template
  (please confirm)", low confidence → 0 points, never pitched; **Confirm** → high (distance ≤ 5) or medium; **Not a
  match** stores the image pairs so they are never matched again. Lead detail **Image matches** card, side by side.

## Step 12 — Feature 7: new-business radar (built)

- Migration v19: `businesses.first_seen_at`, `lead_source`; `watched_domains`; `ct_keywords` (last cert id per market +
  keyword). `radar_kind` came with v18.
- **7a Recently opened** (on by default): Maps "Opened recently / New business / Opening soon" label (texts in
  `selectors.json`, read by the place-page reader), first review < 180 days (only when every review was read), or
  ≤ 10 reviews and not found by an earlier search of the same area. Score bonus `recentlyOpened` (15, editable),
  first in Review, Leads filter **New businesses (radar)**, a one-time "Recently opened" alert in the digest.
- **7b New websites** (off for India by default, note when turned on — R7): Settings → **Radar**, one list per
  market (keywords + endings). `ct_poll` tasks (source `crtsh`, 30 s timeout, retries/backoff, circuit breaker,
  every 6 h per keyword, only cert IDs above the last seen, ≤ 500 rows). `parseCrtsh` (pure, fixture test):
  whole-token keywords (end-of-word only for ≥ 5 letters), allowed endings, no hosting/service subdomains, no ID-like
  names. `domain_audit` tasks: parked / for sale / coming soon → again in 14 days; else phones/emails, match by
  website host or E.164, or a new lead (source "New domain", country from the ending). Hit rate shown;
  < 2 % over 30 days → suggests turning it off. crt.sh was down (502) during the build; the fixture is hand-made in its
  JSON format.
- **7c Ads** (off by default; hot leads only, 14-day cache): Meta Ad Library by Facebook page handle (else name) in
  the lead's country, and Google Ads Transparency by website domain, both in the hidden `persist:web` window under the
  browser lock with caps 100/day. Texts checked live 22 Nov ("~990 results" / "No ads match…", "~2K ads" / "0 ads").
  Login/check pages pause the source. Results → `ad_checks` → three-state ads, "No ads found" confidence, snapshots
  (`adlib_active_ads`), `started_ads` / `stopped_ads` alerts, rival `rival_started_ads`. Lead detail **Check ads now**.
  Self-test adds an Ad Library check when ad checks are on.

## Step 11 — R6: start with the computer, catch up, stay awake while working (built)

- "Start NextLead in the tray when my computer starts" is **on by default for new installs** (existing settings keep
  their choice), with an explanation in Settings → Reminders & startup.
- Catch-up: schedules already run a missed run on start; background tasks whose `run_after` passed run at once; the
  morning digest is sent on the first start after its time and covers everything since the last digest.
- `electron/tasks/awake.ts`: `powerSaveBlocker('prevent-app-suspension')` held only while a search or background work
  runs, released as soon as it ends. Setting **Keep the computer awake while working** (default on).
- Wording: alerts are a daily digest, not "real-time".

## Step 10 — Feature 6: Review screen + learning score (built)

- Migration v18: `lead_decisions` (decision, score and **frozen features** at decision time, source owner/auto/migration),
  `lead_features` (frozen at the first call when there was no decision), `weight_versions`, `businesses.radar_kind`.
  Leads that existed before are marked approved (source migration) so nothing disappears from the Call Tracker.
- **Review** page (sidebar): one card at a time — score, problems with proof, pitch, screenshots, estimate, rivals.
  Keys A / S / X / Enter / U (last 20). Queue: recently opened (radar) → score → estimate; excluded / decided / closed
  left out. Settings → Scoring: Review on/off, auto-approve at score ≥ X (default 70), auto-skip without phone. With
  Review on, only approved leads reach "New leads to call"; off → everything except skipped.
- `shared/learn.ts` (pure): logistic regression with L2 **towards the current weights**, class weighting,
  standardised binary features, batch gradient descent; AUC, top-20 hit rate; time split 80/20; suggests only with
  ≥ 80 useful results (≥ 10 good, ≥ 10 not good) **and** when it beats the current weights; coefficients → points
  (same max, 0–50, never negative). R8 ladder: review 0.2, answered 0.4, Interested/Meeting 0.7, Won/Lost/Not
  interested 1.0. Features never taken from after the outcome.
- Settings → Scoring → **Learn from your results**: progress bar, current vs suggested per signal, "would have found
  N of your recent good leads in the top 20 (now: M)", Apply / Ignore, starter weights per niche (dental, salon, gym,
  restaurant, real estate), history with **Roll back**. Weights never change silently.

## Step 9 — Feature 5: "lost to a rival" alerts (built)

- Migration v17: `lead_rivals` (top 3 by strength, same category, ≤ 10 km, re-picked after 30 days or when a rival is
  excluded/deleted); `lead_changes` gains `dedupe_key` (unique), `rival_id`, `opener`, `digested_at`.
- `shared/rivals.ts` (pure): `rivalChanges` with thresholds — review surge (≥ 5 and ≥ 2× the lead within ~30 days),
  rating overtaken (+0.2), new website / started ads / Instagram active flips, own rating drop (≥ 0.2); each with a
  polite rules opener. Dedupe key `kind:lead:rival:month`.
- `electron/rivals.ts`: `rival_refresh` tasks (Maps place page under the browser lock, `maps` cap and circuit breaker,
  snapshot), only for hot leads: weekly for Call back / Interested / in a sequence, monthly for the other hot leads;
  shared rivals once. After each refresh every lead linked to that business is re-checked. Excluded, Won and Lost
  leads get no alerts. Step 3's "3 rivals" now use the pinned rivals.
- Delivery: `lead.changed` → webhooks at once; Telegram only in the **morning digest** ("Fresh reasons to call",
  grouped per lead with the opener, each alert sent once). Home card **Fresh reasons to call** sorted by score with
  **Copy opener**.

## Step 8 — Feature 4: free scan report (built)

- `electron/reports/scanHtml.ts`: pure `renderScanHtml(data)` (snapshot-tested), every scraped value escaped, only
  `data:` images we made, strict CSP, labels in English / Hindi / Malayalam / Tamil / Arabic (`dir="rtl"`), Noto fonts
  for Indian scripts and Arabic bundled (offline). Narrow layout for phones.
- `electron/reports/scanReport.ts`: `buildScanData` (score, sure + fresh problems with proof pictures, estimate —
  comparison first, money only as "at least" when allowed — 3 nearby competitors, what we'd fix first, agency contact,
  QR to the agency's WhatsApp), hidden sandboxed window with JavaScript off and its own session (network blocked):
  A4 PDF via `printToPDF`, phone PNG laid out at 540 px and drawn at 2× (1080 px wide) via `capturePage`. Verified in
  real Electron (PDF 63 KB, PNG 1080×2408, Malayalam).
- Migration v16 `scan_reports` with a data hash: unchanged data reuses the files. Saved in Documents/NextLead scan reports.
- Lead detail **Free scan report** (language, Make, Open PDF / phone image, Send on WhatsApp / SMS / Email — opens the
  chat with a message and shows the file to attach, logs "Scan report sent"), Leads bulk **Make scan reports**
  (`scan_report` background tasks, one at a time), sequence step **Send scan report**. Excluded leads get none.

## Step 7 — Feature 3: money estimate with R2 safety rules (built)

- `shared/estimate.ts` (pure): `reviewSpeed` (review dates → snapshots ≥ 30 days apart → lifetime), `estimateGap`
  (same-category rivals within 3/5/10 km, median of the top 3, customers = reviews × 100 ÷ ratio, gap clipped at 3×
  the lead's volume, 2 significant figures, every skip rule), `ratioFor` (median of 3+ client answers, owner
  too-high/too-low nudges ±10 %), `findInput`, `comparisonSentence`. Tests in `tests/unit/estimate.test.ts`.
- Confidence (R2.4): high = calibrated + dated reviews for the lead and 3 rivals; medium = default ratio + dates;
  low = lifetime only. **Money only at high**; otherwise only the comparison ("Rivals nearby get about 3× more new
  reviews a month (14 vs 4)").
- Migration v15: `lead_estimates`, `estimate_calibrations` (client answers + owner verdicts). Recomputed on every
  scoring (fast skip without inputs/review data) and for all leads when inputs or calibrations change.
- India starter inputs (dental, salon, gym, restaurant, clinic, real estate, coaching), marked "starter"; other
  countries start empty. Settings → **Estimate inputs**: rows, never-show-money switch, hidden niches, pitch-line
  switch, **Test on businesses you know** (Too high / OK / Too low).
- Lead detail panel with confidence, "Calibrated from N of your clients" and "How is this worked out?". Leads column
  **Est. monthly gap** (low end, sortable), export column, call opener line (low end only, "could", "about", offers
  the working). Marking a lead **Won** asks "about how many customers do they get per month?".

## Step 6 — Feature 2: evidence + confidence, three-state ads (built)

- `Problem` gains optional `evidence[]`, `confidence`, `checkedAt`, `source` (old rows still load).
- `electron/evidence.ts` (pure): `adsState` (running / none_found / unknown), `pixelButNoAds`, `confidenceFor` (the
  table: no website, website down = 2 failures ≥ 1 h apart via snapshots, ads, mobile = no viewport + page wider than
  the phone, Instagram dates, rating), `isStale`, `pitchable`. Tests for every row (`tests/unit/evidence.test.ts`).
- Scoring: low-confidence problems are shown but add 0 points and are never pitched; stale ones (Settings → Scoring,
  default 30 days) are left out of rules and AI pitches. "Unknown" ads are never a problem (R3): the old pixel-only
  "Not running ads" is gone (snapshot updated on purpose); "No active ads found" needs an Ad Library / Ads Transparency
  check (`ad_checks`, migration v14, filled by Step 12), and pixel + 0 active ads → "Has the Meta Pixel installed but no
  active ads right now".
- Audit captures proof: phone-view overflow, a cropped top-of-page picture (`media/evidence/<id>/mobile-top.jpg`),
  the copyright line, error text, response time, broken-link URLs, Ad Library links.
- Lead detail: confidence dot, "checked N days ago", "may be outdated — Check again", proof thumbnail (tap to enlarge),
  links/snippets, collapsed "Unsure" section. Leads filter "No ads found", export column "Ads" (three states),
  `stopped_ads` only from an ad check, never from a removed pixel.

## Step 5 — Feature 1: exclusion list (built)

- Migration v13: `exclusions(kind, value, reason, UNIQUE(kind, value))`, cached `businesses.excluded_reason`.
- `shared/exclusions.ts` (pure): phone exact E.164, domain = host without www + subdomains, keyword = whole word,
  case-insensitive, Unicode (Apollo ≠ Apollonia), CSV/list import parser.
- Cache recalculated for one business on every scoring, for all businesses (one transaction) when a rule changes.
- Enforced at: Call tracker (due + new), due sequence steps, events (→ Telegram, webhooks), Excel/CSV export
  (→ Google Sheets sync), MCP (find/details/summary), weekly report, Today plan / tray, hot-lead refresh,
  dashboard top opportunities. One test per exit point (`tests/unit/exclusions.test.ts`).
- UI: Leads bulk **Exclude**, **Show excluded** filter, lead detail **Exclude…** (this lead / mark as client / block
  phone / block website), red "Never pitch · reason" badge with **Undo**, Settings → **Exclusion list** (add, search,
  remove, import a do-not-call CSV). Marking a lead **Won** offers "Mark as client (never pitch)".
- Hides only; Undo removes every rule that matches the lead; notes and history stay.

## Step 4 — layout changes (R10, built)

- **Signed remote selectors:** all Maps / Instagram / reviews selectors live in `electron/scrapers/selectors.json`
  (version 1, built in). `remoteSelectors.ts` loads a newer `selectors.json` + `.sig` from the latest public release
  on start and every 6 h, uses it only if the Ed25519 signature matches the key in the app, the version is newer and
  `minAppVersion` fits, and keeps it on disk. Fix flow: edit the JSON, raise `version`, push, run the
  **Publish selector fix** workflow (`.github/workflows/selectors.yml`). Releases also attach the signed file.
  The private key is generated once; it must be saved as the GitHub secret `SELECTORS_SIGNING_KEY`
  (never in the repo; locally `secrets/` is git-ignored). `scripts/sign-selectors.cjs` refuses a key that doesn't match.
- **Layered place reading:** the place-page reader tries embedded data (meta tags) → accessibility labels/roles
  (`aria-label`, `data-item-id`, `role`) → CSS classes, and records `foundBy` per value. Checked live on the Taj Mahal
  page (name/rating/address/phone/website via labels) and with a fixture whose CSS classes changed.
- **Daily self-test** (`electron/selftest.ts`): a `selftest` task once a day reads the Taj Mahal place page and expects
  the name + a rating; failure → desktop + Telegram alert. Shown in Background work with **Test now**. Ad Library and
  Instagram checks are added with those features.
- **Opt-in health reports:** Settings → Data → Privacy (off by default). When a source pauses, only the source name,
  selector version, app version and time go to `website/api/health-report.js` (Vercel function, logs only;
  goes live when the website branch is updated).
- **Fail politely:** New Search shows "Google Maps paused until … — a fix is usually available within a day" while the
  Maps source is paused; everything else keeps working.

## Step 3 — scraping limits (built)

- **Hot leads** (`electron/refresh.ts`): Call back, Interested, active sequence, follow-up due/overdue, top 30 by score
  (never closed ones). Background refresh covers only them plus their 3 nearest rivals, each once.
- **Review counts, the mix chosen by the owner:** with the spare Google account signed in (`persist:reviews`),
  `review_count` tasks read counts + latest review dates for those leads, at most once a week each. Cap =
  the lower of Settings → reviews.dailyCap and tasks.caps.maps_reviews (60), spread out (one every ~13 min in
  9–20 h), daytime only. Any Google check pauses the source ≥ 6 h. Signed out, the tasks wait and the lead shows
  "rating only · sign in to Google for review data". Everyone else keeps the manual **Read reviews** button.
- **List-only refresh:** `area_refresh` re-runs a hot lead's original area search and only reads the results list
  (no place pages), updating ratings (and counts when shown), then snapshots. Once per search per ISO week, ≤ 5 a round.
- **Caches:** hot review data 7 days, Maps 7 days, Ad Library 14 days, reviews 30 days (`FRESH_DAYS`).
- **Behave like a person:** daytime hours (Background work panel, default 9–20), gap between checks of a source =
  working minutes ÷ daily cap, one browser at a time.
- **Usage meter:** every Maps page, website audit and review read is counted (searches too); amber warning at 80 %.

## Step 2 — shared foundation (built)

- **Browser lock** (`electron/tasks/lock.ts`): one user per hidden browser (`persist:maps`, `persist:web`,
  `persist:instagram`, `persist:reviews`). Searches run at high priority, so they jump ahead of waiting background
  work. Re-entrant, and always released on errors.
- **Task queue** (`electron/tasks/queue.ts`, table `tasks`): survives restarts, dedupe key, retry after 1 → 5 → 30 min
  (±20 %), then *failed*. Crash recovery puts *running* back to *queued*. Daily caps per source (`source_usage`,
  Settings `tasks.caps`); when a cap is reached the task moves to tomorrow. Global pause, and "hold while a search runs".
- **Source health** (`electron/tasks/health.ts`, table `source_health`): pause after 5 failures in a row or straight away
  on a "verify it's you" page. 6 h, doubling up to 48 h; desktop + Telegram alert; "Test now" clears it.
  Google Maps blocks during a search and Google review checks feed it.
- **Snapshots** (`electron/snapshots.ts`, table `business_snapshots`): saved after scoring in every search/re-check and
  after each review read, only when something changed; older than 12 months → one per month.
- **Country & money** (`shared/money.ts`): currency setting (Agency profile), per-country formatting, country stored on
  searches and businesses (from the map lookup), used for phone parsing. Tests forbid hard-coded ₹ / `'IN'`.
- **Jobs → Background work** panel: waiting/failed counts, Retry failed, today's use per source, paused sources with
  "Test now", browsers in use, pause switch.

## Extra — My mascot (built)

User-made animated mascots (open-bot-avatar, MIT): 16 shapes, SVG upload, AI drawing with a no-AI fallback,
name, colours, depth, pose, mood, size, several mascots, export/import; floating draggable buddy with greeting,
states from the Agent and Jobs, nod/celebrate reactions, idle life. Tested in `tests/unit/mascot.test.ts`.

## Step 1 — what is tested (`npm test`)

- `tests/unit/phone.test.ts`: E.164, display format, mobile/landline for IN, AE, GB, US; tel: and wa.me links.
- `tests/unit/scoring.test.ts`: score, problems, services and the template pitch for four saved example leads
  (snapshot), score cap, weights from settings, unknown review count.
- `tests/unit/website.test.ts`: website reading from saved pages (WordPress with Meta Pixel + Google tags,
  Wix without tags): SEO basics, tags, builder, contact options, emails, links, social profiles.
- `tests/unit/changes.test.ts`: every "what changed" kind.
- `tests/unit/migrations.test.ts`: a database from **every** older schema version (v1–v10) with sample leads,
  phones, CRM notes, follow-ups and calls upgrades to the newest without losing anything.
- `tests/unit/export.test.ts`: the real Excel file — sheets, columns, order, phone format, tel:/wa.me links,
  status dropdown, notes, dates, filters; CSV with BOM.

The GitHub build runs `npm run typecheck` and `npm test` before building installers: a failing test means no installer.
