# NextLead — full project handover

Written on 2 December 2026, at version **1.3.1**, for continuing this project in a new Claude Code account.
Everything here is also in the git history; this file is the map.

**If you are Claude Code reading this in a new session:** read `CLAUDE.md` (the original brief and rules),
then this file, then `README.md` (the owner's guide, which describes every feature as it works today).
The owner is not a developer: explain in short, plain sentences and give exact click-by-click steps.

---

## 1. What NextLead is

A free desktop app (Windows + macOS, Electron) for a digital-marketing agency (Codifykit). It finds local
businesses on Google Maps, audits their website, Instagram and Google reviews, scores each one as a sales
opportunity (0–100), writes call / WhatsApp openers, and runs the whole calling workflow (CRM, follow-ups,
calendar, notes, proposals, revenue). Everything runs locally in SQLite; running cost ₹0.

- **Brand:** "NextLead by Codifykit". Monochrome brand, Plus Jakarta Sans. Logo files in `assets/brand/`.
- **Public download page:** https://nextlead-sand.vercel.app (folder `website/`).
- **Current version:** 1.4.0 (released 17 Dec 2026). 1.5.0 (big companies) is built on the work branch, not released yet.

## 2. Where everything lives

| Thing | Where |
|---|---|
| Source code | GitHub `nihalshx/leadhunter` (owner switches it public only while building — see §7) |
| Installers (public) | GitHub `nihalshx/nextlead-releases` → Releases v1.0.0, v1.1.0, v1.2.0, v1.3.0, v1.3.1. **Keep this repo public**: the website and the apps download from it |
| Website hosting | Vercel project **"nextlead"** (team "nihalshxs-projects"), deploys automatically from branch `claude/new-session-5zt1e2`, folder `website/`. Public URL nextlead-sand.vercel.app |
| Website serverless function | `website/api/health-report.js` — opt-in anonymous "a source is broken" reports (source name, versions, time only), visible in Vercel logs |
| Branches | `claude/new-session-5zt1e2` = main / website branch (Vercel deploys it). `claude/ai-models` = working branch. **Both are identical at the time of writing.** Work on `claude/ai-models`, then merge into `claude/new-session-5zt1e2` when the owner approves |
| Owner's data (when the app runs) | Electron userData folder: `nextlead.db` (SQLite), `media/`, logs. Backups: Documents → NextLead backups |

## 3. Version history (what each release added)

- **1.0.0 (18 Nov):** Phases 1–9 of `CLAUDE.md`: skeleton, Google Maps collection (geocode, grid search,
  dedupe by place_id + phone), website audit (fast pass + render pass + screenshots, emails, socials, tracking/ads,
  CMS), rule scoring + problems + services + rules pitch, CRM + call tracker + dashboard, Excel/CSV export,
  Gemini AI (design review, pitches, rate limiter, fallback), Instagram audit (spare account, 3×3 grid, AI poster
  review), polish (filters, saved views, bulk actions, backup/restore, dark mode), installers + GitHub Actions.
  Plus: AI mode switch, rebrand to NextLead, live Google Sheets sync, download website.
- **1.1.0 (19 Nov):** any AI provider (OpenAI, Claude, OpenRouter, Groq, Ollama, DeepSeek, Mistral, xAI, …),
  prompt protection, dates read from call notes, today's plan, tray, reminders, schedules + change tracking,
  Telegram alerts + webhooks (n8n/Make/Zapier), AI usage/budget/pitch rules, automatic updates (Windows),
  **NextLead offline AI** (local model, free, private), voice call notes (offline Whisper or Gemini),
  Ask NextLead chat, calendar link (Google/Outlook/iCloud ICS), read-only MCP for Claude/Cursor,
  meeting recording with summaries, live browser take-over panel.
- **1.2.0 (19 Nov):** design refresh + GitHub-style activity chart and streaks, proposal PDF, deals + revenue,
  pipeline board, follow-up sequences, competitor comparison, Google review insights, weekly report,
  scan-to-call QR, automatic backups, first-run guide + Getting started checklist.
- **1.3.0 (22 Nov):** the 19-step plan in `NEW-FEATURES.md` (details in `docs/roadmap-v4.md`):
  tests + CI gate; shared foundation (task queue, browser lock, circuit breaker, snapshots, country/money helpers);
  scraping limits; **signed remote selectors** (Google Maps layout fixes without a reinstall) + daily self-test;
  exclusion list / never-pitch + do-not-call import; proof + confidence for every problem, three-state ads;
  money estimate ("customers going to rivals"); free scan report (PDF + phone image, en/ml/hi/ta/ar);
  rival alerts; Review screen (A/S/X/U) + learning score; start with computer; new-business radar;
  template/stock-photo detection (off by default); CRM upgrade (Proposal sent, Not now, Unreachable, reasons);
  callback date + time from words ("after Christmas, evening"), festivals, reminders 10 min before;
  Calendar page; Notes with to-dos; lead chat (one timeline, Apply chips, WhatsApp chat import);
  **AI agent** (plan → approve → undo, risk levels, eval set of 50 commands); **My mascot** (user-made animated
  buddy, open-bot-avatar, MIT). Website "New in 1.3" + new tour video.
- **1.3.1 (23 Nov):** Notes saves immediately when leaving the page (bug fix: text typed in the last 2 s was lost);
  buddy celebrates a Won drop on the pipeline; setup guide gets a "Meet your buddy" step, checklist items
  "Approve your first leads on Review" and "Make the buddy yours", and an **Open guide** button
  (Home checklist + Settings → About & updates).
- **After 1.3.1 (27 Nov, not a release):** sample CSVs in `docs/samples/` (do-not-call import + an export).
- **1.4.0 (17 Dec):** Redesign (app frame, collapsible sidebar, signal-arc score badges, Ctrl/⌘+K quick search);
  **lead quality** High/Good/Low (`shared/quality.ts`: mobile, open, reviews, not a chain); closed businesses
  skipped (migration v26 `business_status`); New Search **Best leads only** (phone + 3 reviews); Quality column,
  High quality tab, export option; screens lazy-loaded; scroll/chat/Call-tracker fixes. Build workflow can
  build one platform only (Run workflow → "Which installers").
- **1.5.0 (not released yet):** **Company size** Big / Mid-size / Small (`shared/size.ts`, migration v27 columns on
  `lead_insights`, computed in `scoreBusiness`); website audit saves `size` hints (careers page, branches page,
  internal pages); New Search "Looking for: Local businesses / Big companies"; Leads **Big companies** tab; size
  in lead page, Home, Call tracker, export, Agent/MCP (`bigCompaniesOnly`, sort `size`); quality no longer
  penalises big companies for landlines or branches.

The complete list of commits with messages is in `CHANGELOG-FULL.md` in the handover zip (`git log` shows the same).

## 4. Tech stack and code map

Electron 45 + electron-vite · React 19 (HashRouter) · Tailwind 4 · TypeScript everywhere · better-sqlite3
(append-only migrations, schema v25) · zod · cheerio · libphonenumber-js/max · exceljs · chrono-node ·
qrcode-generator · open-bot-avatar 0.3.0 · Vitest 5 (electron stub `tests/stubs/electron.ts`).

```
electron/            main process (all scraping, AI, DB)
  main.ts preload.ts ipc.ts     app start, typed preload API (contextIsolation on), IPC handlers
  db/                 schema, migrations (append only!), queries
  jobs/               search job queue (pause/resume/cancel/resume-after-crash)
  tasks/              background task queue, browser lock, health/circuit breaker, stay-awake
  scrapers/           maps, website, instagram, reviews, ads, social, selectors.json (+ signed remote copy)
  ai/                 client (all providers, budget, JSON mode), agent, ask, prompts, speech, mascotDraw, evals
  reports/            scan report HTML/PDF/PNG
  export/             Excel/CSV
  …one file per feature: scoring, evidence, estimate, radar, rivals, review, notes, agenda, leadChat,
   reminders, sequences, deals, proposal, meetings, calendar, telegram, webhooks, mcp, updates, autoBackup …
shared/              types + pure logic shared by both sides (settings, mascot, followup dates, money, …)
src/                 React renderer: pages/ (screens), components/, lib/ (api, theme, mascotBus, useMascot)
tests/unit/          255 tests (npm test); tests/agent-evals.json (npm run eval, needs an AI key)
website/             download page (index.html, styles.css, script.js, assets/, api/health-report.js)
video/tour/          sources of the narrated tour video (see its README)
scripts/             sign-selectors.cjs
.github/workflows/   build.yml (installers + release), selectors.yml (publish a Maps layout fix)
docs/                roadmaps v2–v4, owner test list, analyses, samples, this handover
```

Rule: the renderer only talks to the main process through the typed preload API (`shared/api.ts` ↔
`electron/preload.ts` ↔ `electron/ipc.ts`). Every AI feature has a no-AI fallback.

## 5. Run, test, build (developer)

```
npm install                 # Node 22+
npm run dev                 # run the app from source
npm run typecheck && npm test    # must pass; CI runs both before building
npm run eval                # agent eval set (needs an AI model)
npm run dist                # installer for the current OS (local)
```

Gotcha: **better-sqlite3 is a native module.** For `npm run dev`/the app it must be built for Electron
(`npx @electron/rebuild -f -w better-sqlite3`); for `npm test` (Vitest under Node) it must be the Node build
(`npm rebuild better-sqlite3`). Switch as needed.

## 6. Releases (how to ship a new version)

1. Raise the version: `npm version X.Y.Z --no-git-tag-version`, commit, push to `claude/ai-models`, merge into
   `claude/new-session-5zt1e2`, push.
2. GitHub → Actions → **Build installers** → Run workflow on `claude/new-session-5zt1e2`, **Release version**
   `vX.Y.Z` (must equal package.json). Builds Windows (NSIS .exe) + macOS (.dmg x64 + arm64), runs typecheck +
   tests first, publishes a release in `nextlead-releases` (needs secret `RELEASES_TOKEN`) with the signed
   `selectors.json`. Leave Release version empty to only build artifacts (kept 5 days).
3. Website: update `VERSION` in `website/script.js` and "Version X.Y.Z" in `website/index.html`, push the main
   branch (Vercel deploys). Download buttons use fixed file names under `releases/latest/download/`, so they
   switch to the new version automatically once the release exists.
4. Installed apps show "Version X is available" in Settings → About & updates (Windows updates itself).

## 7. GitHub Actions minutes (important)

The account's free Actions minutes run out when the repo is **private** (Mac builds count 10×). Symptom: a run
fails in 2–4 seconds with "The job was not started because recent account payments have failed or your
spending limit needs to be increased". Fix used so far: the owner makes `nihalshx/leadhunter` **public** while
building, then private again. Never raise the spending limit (₹0 rule) unless the owner decides to.

## 8. Secrets and keys (none of them are in git or in this zip)

| Name | What | Where |
|---|---|---|
| `RELEASES_TOKEN` | GitHub token that can publish to `nextlead-releases` | GitHub secret on `leadhunter` (set by the owner) |
| `SELECTORS_SIGNING_KEY` | Ed25519 **private** key that signs Google Maps layout fixes | GitHub secret (added 22 Nov, tested OK). The owner keeps a copy of `selectors-signing-key.pem`. Never commit it (`secrets/` is git-ignored) |
| Public half of that key | lets apps verify fixes | in `electron/scrapers/remoteSelectors.ts` (`SELECTORS_PUBLIC_KEY`) |
| AI keys, Telegram token, Google/Instagram logins | the owner's own | stored encrypted on the owner's laptop only (Electron safeStorage) |

Publishing a Maps layout fix: edit `electron/scrapers/selectors.json`, raise its `version`, push, then Actions →
**Publish selector fix** with "Test only" **unticked** (ticked = only checks the key, publishes nothing).

## 9. Rules for whoever continues (owner's standing instructions)

- Total running cost **₹0**: free libraries and free tiers only; every AI feature needs a no-AI fallback.
- **Never** solve or bypass CAPTCHAs or login walls; pause and show the window to the owner.
- **Never send anything to a lead automatically** (WhatsApp, SMS, email): only open it ready; the owner presses Send.
- Never commit API keys, the private signing key, or the owner's database.
- Work on `claude/ai-models`; update `claude/new-session-5zt1e2` (website / main) only with the owner's go-ahead.
- No pull requests unless the owner asks.
- Use **"Rahul"** (not the owner's real name) in public content (website, videos, demo data).
- Demo data and screenshots use **made-up businesses**; hide or fake phone numbers in anything public.
- Do not use the owner's cloned ElevenLabs voice ("Nihal mal") without asking. Tour narration used library voices:
  Mayur (English), Ajay (Malayalam), Prashant (Hindi).
- Explain in plain language; stop after each step so the owner can test.

## 10. Open items / owner to-dos

- [ ] **Music licence:** the tour video's background music ("Business Moves", ende.app, bundled with the /brag skill) — licence not confirmed.
- [ ] Owner test list: `docs/owner-tests-v4.md` (all 19 steps + mascot + setup guide).
- [ ] Run `npm run eval` once with an AI key (50 agent commands).
- [ ] Repo visibility: switch `leadhunter` back to private after builds if wanted; keep `nextlead-releases` public.
- [ ] Optional: trim the English tour video's ~7 s music-only gap in the agent scene (re-render all three, ~45 min).
- [ ] Optional: sample of the Excel (.xlsx) export (CSV samples exist in `docs/samples/`).
- Not testable in the cloud and so only lightly tested: Instagram audit, Google reviews login, Telegram, real
  AI answers, the money estimate with real data, desktop notifications, start-at-login. Mac installers are
  unsigned (first open: right-click → Open).

## 11. Where to find more detail

- `CLAUDE.md` — original brief, architecture, phases, rules.
- `NEW-FEATURES.md` — the 1.3 plan (8 features + risk fixes R1–R10 + Parts C/D).
- `docs/roadmap-v2.md`, `roadmap-v3.md`, `roadmap-v4.md` — plans and "built" notes per version.
- `README.md` — owner's guide to every feature, install, updating, troubleshooting, developer notes.
- `docs/owner-tests-v4.md` — what the owner should click to test.
- `video/tour/README.md` — how the tour video and website screenshots are made (demo data, stand-in AI and
  calendar servers, recording, editing with HyperFrames, narration).
- `THIRD_PARTY_NOTICES.md` — licences (MIT credits incl. google-maps-scraper-kit ideas and open-bot-avatar).
