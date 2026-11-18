# NextLead — Project Brief for Claude Code

> **For the human (agency owner):** Put this file in an empty folder (for example `C:\Projects\nextlead`), open Claude Code in that folder and say:
> **"Read CLAUDE.md and build this project phase by phase. Stop after each phase so I can test it."**
> You do not need to write any code. Claude Code will explain each step in plain language and tell you what to click or type.
>
> Also copy the `assets` folder from the NextLead brand kit into the same project folder, next to this file.
>
> Before you start, install (all free): **Node.js LTS** (nodejs.org), **Git** (git-scm.com), and **Claude Code** (see the official guide at docs.claude.com).

---

## 0. Instructions for Claude Code (read first)

- The owner is **not a developer**. Explain what you are doing in short, plain sentences. When he needs to do something (click, type a command, log in), give exact steps. His main machine is **Windows**; the app must also work on **macOS**.
- **Build in the phases in section 12, in order.** At the end of each phase: run it, test it for real (including live Google Maps / websites / Instagram where relevant, with small numbers like 5 results), fix problems, then stop and tell the owner what to test and what he should see.
- **Total running cost must be ₹0.** Only free libraries and free tiers. Never add a paid service. Every AI feature must have a no-AI fallback.
- Use **TypeScript** everywhere. Keep code simple and well organised; prefer fewer dependencies.
- Reference repo for Google Maps techniques: https://github.com/Mahanaicoach/google-maps-scraper-kit (MIT licence). Clone it into a separate folder outside the project (for example `../reference/`) and read it for ideas: grid search, dedupe by `place_id`, homepage → contact/about crawling for emails, social-link regexes, tech/pixel detection, intent score. **Re-implement in TypeScript inside this app**. Do not bundle Python. If you copy any code or regexes, keep the MIT attribution in `THIRD_PARTY_NOTICES.md`.
- Before choosing versions, check current stable versions of Electron, electron-builder, React, Vite, the Google GenAI SDK, and the **current free-tier Gemini model name and its rate limits** (ai.google.dev). Put the default model name in settings, not hard-coded.
- Never commit API keys or the owner's database. Add a proper `.gitignore`.
- Respectful scraping: random human-like delays, daily caps, one browser at a time by default. **Never solve or bypass CAPTCHAs or login walls automatically.** If Google or Instagram shows a CAPTCHA, a "verify it's you" screen or a block, **pause the job, show that browser window to the owner** so he can handle it, then resume.

---

## 1. What the app is

**NextLead** is a desktop app for Windows and macOS for a digital-marketing agency that sells websites, automations, ads and social-media management.

The owner enters a **niche + location** (e.g. "Dental clinics" + "Kakkanad, Kochi"). The app:
1. Finds every matching business on Google Maps.
2. Collects contact details: phones, emails, website, and social links.
3. Audits their **website** (exists? mobile-friendly? fast? running ads? design quality?).
4. Audits their **Instagram** (active? followers? **poster quality**?).
5. Scores each business as a sales opportunity (0–100), lists problems, suggests which services to pitch, and writes a call/WhatsApp opening line.
6. Lets him **manage calls**: status, follow-ups, notes, call history, click-to-call, click-to-WhatsApp.
7. Exports to **Excel** (also opens in Google Sheets).

Everything runs **locally** on his laptop, with no server or hosting. Data is stored in a local SQLite database.

---

## 2. Tech stack

| Part | Choice | Why |
|---|---|---|
| App shell | **Electron** | Has its own built-in Chromium browser; one codebase for Win + Mac |
| UI | **React + Vite + TypeScript**, **Tailwind CSS**, **shadcn/ui**-style components | Modern dashboard look |
| Tables | **TanStack Table** | Sort/filter thousands of leads |
| Charts | **Recharts** | Home dashboard |
| Database | **better-sqlite3** (rebuilt for Electron with `electron-builder install-app-deps`) | Fast, local, single file |
| HTML parsing | **cheerio** | Website audits without a browser when possible |
| Phone numbers | **libphonenumber-js** (use `/max` metadata for number type) | E.164 format, mobile vs landline |
| Excel | **exceljs** | Dropdowns, colours, hyperlinks |
| AI | **@google/genai** (Gemini free tier) | Vision + text, free key from Google AI Studio |
| Geocoding | **OpenStreetMap Nominatim** (free; send a proper User-Agent; max 1 req/sec) | Turn "Kakkanad, Kochi" into lat/lng + bounding box |
| Packaging | **electron-builder** → Windows **NSIS .exe**, macOS **.dmg** (x64 + arm64) | Installers |
| CI builds | **GitHub Actions** (windows-latest + macos-latest) | Free Mac build without owning a Mac |

**The app's "own browser":** all scraping uses **hidden Electron `BrowserWindow`s** with separate persistent session partitions, so the owner's Chrome is never touched and nothing extra needs installing:
- `persist:maps` for Google Maps
- `persist:web` for website audits and screenshots
- `persist:instagram` for Instagram (holds the logged-in spare account)

Any of these windows can be made visible (in the "Live browser" toggle on the job screen, or automatically when a CAPTCHA/login is needed).

---

## 3. Architecture

```
nextlead/
  electron/            # main process
    main.ts            # app start, windows, menu
    preload.ts         # contextBridge: typed safe API for the UI
    ipc.ts             # IPC handlers
    db/                # schema.sql, migrations, queries
    jobs/              # job queue: create, pause, resume, cancel, resume after crash
    scrapers/
      geocode.ts
      maps.ts          # Google Maps search + place details
      selectors.ts     # ALL Google Maps / Instagram CSS selectors in ONE file (easy to fix when sites change)
      website.ts       # website audit
      social.ts        # social link extraction
      instagram.ts     # Instagram profile + posts
    ai/
      gemini.ts        # client, rate limiter, JSON-mode calls, fallback
      prompts.ts
    scoring.ts         # rule-based opportunity score
    phone.ts           # normalisation, mobile detection, wa.me/tel links
    export/excel.ts
    settings.ts        # settings + encrypted secrets (Electron safeStorage)
  src/                 # React renderer (screens in section 9)
  build/               # icons
  .github/workflows/build.yml
  README.md            # plain-language guide for the owner
```

- Main process runs all scraping and AI work. The renderer only talks to it through a **typed preload API**. Use `contextIsolation: true`, `nodeIntegration: false`.
- **Job queue:** one search = one job with stages: `geocode → maps_search → place_details → website_audit → instagram_audit → ai_review → scoring → done`. Progress events stream to the UI. Jobs can **pause / resume / cancel**, and **resume after the app is closed or crashes**, using per-business stage flags in the DB.
- Logs: write to a rotating log file in the app data folder, with a "Open logs folder" button in Settings for troubleshooting.

---

## 4. Database (SQLite)

Design tables roughly like this (adjust as needed, use migrations):

- `searches`: id, niche, location_text, lat, lng, bbox, max_results, options_json, status, counts, created_at
- `businesses`: id, place_id (UNIQUE), name, category, address, area, city, lat, lng, maps_url, rating, review_count, hours_json, website_url, first_search_id, created_at, updated_at
- `search_results`: search_id, business_id (link table; a business can appear in many searches)
- `phones`: id, business_id, raw, e164 (UNIQUE across the app, used for **dedupe**), type (mobile/landline/unknown), source (maps/website), is_primary
- `emails`: id, business_id, email, source_url, mx_valid (bool, optional check)
- `socials`: business_id, platform (instagram/facebook/linkedin/x/youtube/tiktok/whatsapp), url, handle
- `website_audits`: business_id, all fields from section 6, screenshot paths, ai_score, ai_issues_json, audited_at
- `instagram_audits`: business_id, fields from section 7, post image paths, ai_score, ai_issues_json, audited_at
- `lead_insights`: business_id, opportunity_score, problems_json, services_json, pitch_call, pitch_whatsapp, generated_by (ai/rules)
- `crm`: business_id, status, follow_up_date, attempts, assigned_to (text, for future team use), tags, updated_at
- `call_logs`: id, business_id, at, outcome, note
- `settings`: key, value (secrets encrypted with `safeStorage`)

Screenshots and Instagram images go in the app data folder (`app.getPath('userData')/media/...`), not inside the DB.

---

## 5. Stage: Google Maps collection

1. **Geocode** the location with Nominatim → centre + bounding box. Show the resolved place name so the owner can confirm. Allow manual lat/lng too.
2. **Search** in a hidden window: `https://www.google.com/maps/search/<niche>/@<lat>,<lng>,<zoom>z?hl=en`. Scroll the results feed until the end or `max_results`. Collect place links and `place_id`s.
3. **Grid mode for big areas:** Google stops at roughly 120 results per search. If the bounding box is large or a search returns ~120, split the box into an N×N grid of tiles and search each tile, deduping by `place_id`. Option in UI: "Search area: Normal / Wide (grid)". Use the reference repo's approach.
4. **Place details:** open each place and extract name, category, address, phone, website, rating, review count, hours, maps URL, coordinates, place_id.
5. Selectors live in `selectors.ts`. If extraction returns empty for several places in a row, pause the job and show a clear message ("Google Maps layout may have changed — selectors need updating").
6. Delays: random 2–5 s between place pages; configurable in Settings.
7. **Filters** applied after collection (UI checkboxes): only without website, rating below X, review count below Y, exclude keywords (e.g. "hospital"), has phone only.

---

## 6. Stage: Website audit

For each business with a website:

**Fast pass (HTTP + cheerio, no browser):**
- Reachable? Status code, redirects, final URL. **HTTPS** valid? **Response time** (ms).
- `<meta name="viewport">` present (basic mobile-friendly signal).
- `<title>`, meta description, H1 present (basic SEO).
- **Tracking / ads detection:** Meta Pixel (`fbq(`, `connect.facebook.net`), Google Ads (`AW-`, `googleadservices`), Google Analytics/GTM (`gtag(`, `googletagmanager`), Bing UET, LinkedIn Insight, TikTok pixel.
- **CMS:** WordPress (`wp-content`), Wix, Shopify, Squarespace, Webflow, GoDaddy builder, custom/unknown.
- Contact form present? WhatsApp button (`wa.me`, `api.whatsapp.com`)? Click-to-call link?
- Copyright year in footer (staleness hint).
- **Emails:** from homepage; if none, also `/contact`, `/contact-us`, `/about`, and links containing "contact". Regex + `mailto:`. Filter junk (image filenames like `@2x.png`, `example.com`, sentry/wix system addresses).
- **Social links** from all fetched pages (Instagram, Facebook, LinkedIn, X/Twitter, YouTube, TikTok, WhatsApp).
- Up to 20 internal links HEAD-checked for **broken links**.

**Render pass (hidden BrowserWindow):**
- If the fast pass got little content (JS-heavy site) or was blocked, load in the browser and re-run extraction on the rendered HTML.
- **Screenshots:** desktop (1366×768) and mobile (390×844 with a mobile user-agent), saved as JPEG.
- Optional: Google PageSpeed Insights API (free; key optional) for a performance score. Off by default and toggled in Settings.

**AI design review (if Gemini key set):** send the desktop + mobile screenshots + key facts → JSON `{ "design_score": 1-10, "issues": [..], "summary": "one line" }`. Judge: modern vs outdated, clear call-to-action/booking, readability on mobile, trust signals, image quality.

No website at all → record "No website" (biggest opportunity).

---

## 7. Stage: Instagram audit

- Only runs if an Instagram link was found (from Maps, website or socials) **and** the owner has logged in via Settings → "Log in to Instagram". Without login: store the link only and mark "Not checked (no login)".
- Use the `persist:instagram` hidden window. For each profile collect: username, display name, followers, following, post count, bio, external link, business category (if shown), last post date, posts in the last 30/90 days, and image URLs of the latest **9** posts (download thumbnails locally).
- Derived flags: **Inactive** (no post in 90 days), **Low activity** (<4 posts/month), **Low followers** (<500, configurable).
- **AI poster review (if key set):** combine the 9 thumbnails into one 3×3 grid image (smaller and one request) → JSON `{ "poster_score": 1-10, "issues": [..], "summary": "one line" }`. Judge: design quality, consistent branding/colours, text readability, professional photos vs low-quality templates, variety (offers, reels, testimonials).
- Safety: random 10–25 s delays, **daily cap (default 120 profiles/day, editable)**, stop immediately and alert the owner on any "suspicious activity", login or challenge screen.
- Facebook, LinkedIn, X, YouTube, TikTok: **link + handle only** (no logged-in scraping).

---

## 8. Stage: Scoring, AI pitch, phone handling

**Rule-based Opportunity Score (always runs, 0–100, capped):**

| Signal | Points |
|---|---|
| No website | +35 |
| Website not HTTPS | +8 |
| No viewport / not mobile-friendly | +10 |
| Slow (>3 s response) | +6 |
| Missing title or meta description | +5 |
| Broken links found | +4 |
| No Meta Pixel and no Google Ads tag (not running ads) | +10 |
| No contact form / WhatsApp button | +5 |
| AI website design score ≤ 4 | +12 (5–6: +6) |
| No Instagram | +12 |
| Instagram inactive 90+ days | +10 |
| AI poster score ≤ 4 | +12 (5–6: +6) |
| Rating < 4.0 or < 20 reviews | +5 (reputation/ads opportunity) |
| Has a phone number | required for "callable"; no phone → mark "Not callable" |

Make the weights editable in Settings (with a "Reset to defaults" button).

**Problems & services mapping:** each triggered signal adds a plain-English problem ("No website", "Instagram not active since March") and maps to services: **Website**, **SEO**, **Social media management / poster design**, **Meta/Google Ads**, **WhatsApp / automation**.

**AI pitch (if key set):** given business facts + problems + the agency profile from Settings → JSON `{ "pitch_call": "2–3 sentence phone opener", "pitch_whatsapp": "short WhatsApp message", "services": [..] }`. Language selectable in Settings (default English; also Hindi, Malayalam, Tamil, etc.). Friendly, specific, honest, never insulting about their business. **Rules fallback:** template-based openers using the problems list.

**Phone numbers:**
- Normalise every number to E.164 with libphonenumber-js, default region from Settings (default **IN**). Display as `+91 98xxx xxxxx`.
- Detect **mobile vs landline** (`getNumberType`). Only mobiles get a WhatsApp button.
- Links: `tel:+91…` and `https://wa.me/91…?text=<url-encoded pitch_whatsapp>`.
- **Dedupe:** if a phone's E.164 already exists in the DB (from any earlier search), attach to the existing business and **do not reset its CRM status or notes**. Mark it in the new search as "Already in your list".

**Gemini usage rules:**
- API key in Settings, stored encrypted. "Test key" button.
- Built-in **rate limiter** set below the current free-tier limits (configurable requests/minute and /day). Queue AI calls; show "AI queue: 34 waiting" in job progress.
- On quota errors (HTTP 429 or daily limit): back off; if the daily quota is exhausted, **switch the rest of the job to rules-only** and mark those leads "AI pending". Add a "Run pending AI reviews" button for the next day.
- All AI responses in JSON mode with validation (zod). Retry once on bad JSON, then fall back.

---

## 9. Screens (React)

Design: clean, modern SaaS dashboard; sidebar navigation; light + dark mode; responsive to window size. App name **NextLead**. Follow the brand rules in section 9a.

### 9a. Brand (NextLead by Codifykit)

The brand files are already made, in `assets/brand/` (the owner copies this folder into the project). **Use these files; do not redraw or change the logo.**

| File | Use |
|---|---|
| `nextlead-logo-black.svg` / `nextlead-logo-white.svg` | Full logo (icon + "NextLead"). Sidebar header (black in light mode, white in dark mode), splash/loading screen, About dialog, README header |
| `nextlead-icon-black.svg` / `nextlead-icon-white.svg` | Icon only. Collapsed sidebar, empty states, small headers |
| `nextlead-app-icon.svg` + `png/nextlead-app-icon-{16…1024}.png` | App/window icon, favicon in the renderer |
| `nextlead.ico` | Windows installer + app icon → copy to `build/icon.ico` |
| `nextlead.icns` | macOS app icon → copy to `build/icon.icns` |
| `png/nextlead-app-icon-1024.png` | → copy to `build/icon.png` (Linux / fallback) |

- The NextLead mark is built from the parent brand **Codifykit**: the Codifykit half-ring and "K" arms, plus one outer signal arc. Show "by Codifykit" in small muted text under the sidebar logo and in the About dialog.
- **Colours:** monochrome brand. Primary black `#111111`, white `#FFFFFF`, greys for surfaces/borders. Use black (light mode) / white (dark mode) for primary buttons. Use colour only for meaning: green = Interested/Won, amber = Call back/follow-up due, red = overdue/Not interested, blue = links. Score badges: grey < 40, amber 40–69, black/white bold ≥ 70.
- **Font:** **Plus Jakarta Sans** (the wordmark font, free, Google Fonts / `@fontsource/plus-jakarta-sans`). Bundle it locally so the app works offline. Weights 400/500/600.
- Rounded corners 10–12 px on cards, 8 px on buttons and inputs, matching the app-icon shape.

1. **Home dashboard:** cards (total leads, callable leads, follow-ups due today, meetings set, won), chart of leads by status, top 10 opportunities, recent searches.
2. **New Search:** niche (with suggestions), location (with geocode preview on a small OpenStreetMap map, e.g. Leaflet), max results, search area Normal/Wide, checkboxes for which stages to run (Website / Instagram / AI), filters. **Start** button.
3. **Job progress:** live stage-by-stage progress bars, counts (found / details / websites / Instagram / AI), live log lines, **Pause / Resume / Cancel**, "Show live browser" toggle, CAPTCHA/login alert banner with "Open window" button. List of past jobs with status.
4. **Leads table:** all businesses with columns: score, name, category, area, phone, WhatsApp button, website status, Instagram status, status, follow-up. Filters: niche, city, search, score range, no website, poor Instagram, not running ads, status, has email, mobile only. Bulk actions: set status, export selected, delete. Saved filter views.
5. **Lead detail:** header (name, score badge, call + WhatsApp buttons, copy number), contact info, problems list, suggested services, pitch (copy buttons), website panel (desktop + mobile screenshots, all audit results, AI review), Instagram panel (stats + 3×3 post grid + AI review), social links, CRM panel (status, follow-up date picker, tags, notes), **call log timeline** with "Log a call" (outcome + note → increments attempts).
6. **Call tracker:** "Today" (due/overdue follow-ups, red when overdue), "New leads to call" (sorted by score), quick status buttons per row, keyboard-friendly for fast calling sessions.
7. **Settings:**
   - **API keys:** Gemini key (Test button), model name, requests/min and /day limits; optional PageSpeed key. (Leave room to add OpenAI/Claude providers later, but not required now.)
   - **Instagram:** "Log in to Instagram" (opens the visible `persist:instagram` window), login status, "Log out", daily cap, delays.
   - **Agency profile:** agency name, owner name, services offered + optional starting prices, pitch language, used in AI pitches.
   - **Scraping:** delays, default region (IN), proxy (optional, http/socks), user-agent, concurrency (default 1).
   - **Scoring weights** (editable, reset to defaults).
   - **Data:** backup database to file, restore, open data folder, open logs folder, clear media cache.
8. **Export:** choose all / filtered / one search → Excel (.xlsx) or CSV.

---

## 10. Excel export (exceljs)

- **Sheet "Call List":** sorted by score: Score, Business, Category, Area, Phone (+91 format), Phone type, **Call** (hyperlink `tel:`), **WhatsApp** (hyperlink `wa.me`), Problems, Services to pitch, Opening line, **Status** (data-validation dropdown: New / No answer / Call back / Interested / Not interested / Meeting set / Won / Lost), Follow-up date, Attempts, Notes. Conditional formatting: follow-up date ≤ today → red row; Interested → green; score ≥ 70 → bold. Freeze header, auto-filter, sensible column widths.
- **Sheet "Full Details":** every collected field (emails, all socials, website audit fields, Instagram stats, AI scores and summaries, Maps link, rating, reviews, hours).
- **Sheet "Summary":** search info, totals, counts per problem, counts per status.
- File name: `NextLead_<niche>_<location>_<date>.xlsx`. Must open correctly in Excel and Google Sheets (upload).

---

## 11. Packaging & builds

- `electron-builder` config: appId `com.codifykit.nextlead`, productName **NextLead**, Windows **NSIS** installer (per-user, desktop shortcut), macOS **dmg** for **x64 and arm64**. No code signing (free). Icons come from `assets/brand/` (see 9a): `build/icon.ico`, `build/icon.icns`, `build/icon.png`. Installer and app show "NextLead", publisher "Codifykit".
- `npm run dev` for development, `npm run dist` to build on the current OS.
- **GitHub Actions** `.github/workflows/build.yml`: on tag `v*` or manual dispatch, build on `windows-latest` and `macos-latest`, upload the .exe and .dmg as artifacts / a GitHub Release.
- README sections for the owner: install, first-time warnings (Windows: "More info → Run anyway"; Mac: right-click → Open, or System Settings → Privacy & Security → Open Anyway), get a free Gemini key (aistudio.google.com), Instagram spare-account login, running a search, calling workflow, exporting, backing up, updating, troubleshooting (Maps layout changed, Instagram challenge, AI quota).
- Help the owner create a free GitHub account and push the repo when Phase 9 arrives, then trigger the Mac build.

---

## 12. Build phases (stop and let the owner test after each)

1. **Skeleton:** Electron + React + Tailwind app opens on Windows; sidebar with empty screens; SQLite created; Settings save/load with encrypted secrets. *Owner test: app opens, settings persist after restart.*
2. **Google Maps collection:** geocode, search, place details, phone normalisation, dedupe, job queue with progress/pause/resume/cancel. *Owner test: "Dental clinics" + his area, 10 results, appear in Leads table with correct phones.*
3. **Website audit:** fast pass, render pass, screenshots, emails, socials. *Owner test: lead detail shows screenshots + audit for 10 leads.*
4. **Rule scoring + CRM:** opportunity score, problems, services, rules-based pitch, statuses, follow-ups, notes, call logs, Call tracker screen, Home dashboard. *Owner test: log calls, set follow-ups, see dashboard update.*
5. **Excel export.** *Owner test: open the file in Excel and upload to Google Sheets; dropdowns and links work.*
6. **Gemini AI:** key test, rate limiter, website design review, pitch generation, fallback, "Run pending AI reviews". *Owner test: with and without key.*
7. **Instagram:** login window, profile audit, post grid, AI poster review, caps, challenge handling. *Owner test: spare account login, 10 profiles.*
8. **Polish:** grid/wide search, filters, saved views, bulk actions, backup/restore, dark mode, empty states, error messages in plain English.
9. **Packaging:** Windows installer built locally; GitHub repo + Actions for Mac and Windows installers; README finished. *Owner test: install from the .exe like a normal app.*

---

## 13. Out of scope (for now)
- Sending WhatsApp messages or emails automatically (only links/buttons the owner clicks himself).
- Logged-in scraping of Facebook, LinkedIn, X.
- Cloud sync / multi-user / hosted website. (Keep `assigned_to` field for a possible future team version.)
- Paid APIs of any kind.
