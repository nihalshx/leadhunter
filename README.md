<img src="assets/brand/nextlead-logo-black.svg" alt="NextLead" height="48">

# NextLead — by Codifykit

A desktop app (Windows + Mac) that finds local businesses on Google Maps, checks their
website and Instagram, scores them as sales opportunities, and helps you manage your calls.
Everything runs on your own laptop. Running cost: **₹0**.

---

## Contents

1. [Install the app](#1-install-the-app) — Windows and Mac
2. [First-time setup](#2-first-time-setup) — agency profile, free AI key, Instagram
3. [Running a search](#running-a-search) → [Leads](#finding-the-right-leads-leads-screen) →
   [Score & pitch](#opportunity-score-and-pitch) → [Calling](#calling-workflow) → [Export](#exporting-to-excel--google-sheets)
   · [Ask NextLead](#ask-nextlead-chat-with-your-leads) · [Calendar](#calendar-todays-meetings) · [AI apps (MCP)](#let-claude--chatgpt-apps-read-your-leads-mcp-optional)
4. [Your data and backups](#where-your-data-lives) · [Updating](#updating-to-a-new-version) · [Troubleshooting](#troubleshooting)
5. [For developers](#for-developers) — run from source, build installers

---

## 1. Install the app

The installers are built for free on GitHub (see [Building the installers](#building-the-installers)).

**Download:** open your GitHub repository → **Releases** (right side) → the newest version →
under **Assets** download:
- **Windows:** `NextLead-Setup.exe`
- **Mac with Apple chip (M1/M2/M3/M4):** `NextLead-mac-arm64.dmg`
- **Mac with Intel chip:** `NextLead-mac-x64.dmg`
  (Not sure? Apple menu → **About This Mac** → “Chip: Apple…” = arm64, “Processor: Intel…” = x64.)

(No release yet? Repository → **Actions** → the latest green **Build installers** run → scroll
down to **Artifacts** → download `NextLead-Windows` or `NextLead-macOS` and unzip it.)

### Windows

1. Double-click `NextLead-Setup.exe`.
2. Windows will show **“Windows protected your PC”** (because the app isn't signed with a paid
   certificate). Click **More info** → **Run anyway**.
3. Click through the installer (no admin rights needed). It creates a **desktop shortcut** and a
   Start-menu entry, and opens NextLead at the end.

To uninstall: Settings → Apps → NextLead → Uninstall. Your data is kept (see
[Where your data lives](#where-your-data-lives)) unless you delete that folder yourself.

### Mac

1. Open the `.dmg` and drag **NextLead** into **Applications**.
2. The first time, **right-click** (or Control-click) NextLead in Applications → **Open** →
   **Open**. (A normal double-click shows “cannot be opened because the developer cannot be
   verified”.)
3. If macOS still refuses: **System Settings → Privacy & Security** → scroll down →
   **Open Anyway** next to NextLead.
4. If it ever says the app **“is damaged and can't be opened”**, open **Terminal** and run
   `xattr -cr "/Applications/NextLead.app"`, then open it again. (This only removes the
   “downloaded from the internet” mark; it's safe.)

---

## 2. First-time setup

1. **Settings → Agency profile:** your agency name, your name, the services you sell (optional
   starting prices) and the **pitch language**. → **Save changes**. These go into every call opener.
2. **Free AI (optional):** Settings → API keys → paste a free Gemini key → **Test key**.
   See [Free AI](#free-ai-google-gemini--optional).
3. **Instagram (optional):** Settings → Instagram → **Log in to Instagram** with a *spare*
   account. See [Instagram audit](#instagram-audit-spare-account).
4. **New Search** → try `Dental clinics` + your area with **10** results.

---

## Running a search

1. Click **New Search**.
2. Type the kind of business (e.g. `Dental clinics`) and the area (e.g. `Kakkanad, Kochi`), then
   click **Find**. Check the map: the blue box is the area that will be searched. If the wrong
   place was picked, choose another under “Did you mean…”.
3. Set **Maximum results** (start with 10–20). For a whole city or more than ~100 results,
   choose **Wide (grid)**.
4. Optional filters: only businesses without a website, only with a phone number, rating or
   reviews below a number, or skip names containing words like “hospital”.
5. Click **Start search**. The **Jobs** screen shows live progress. You can **Pause**, **Resume**
   or **Cancel** at any time. If you close the app mid-search, press **Resume** next time.
6. Click **View leads** (or **Leads** in the sidebar) to see the businesses with their phone
   numbers. Tap the phone number to call, or **Chat** to open WhatsApp (mobiles only).

If a business was already found in an earlier search, it is marked “already in your list” and
its status and notes are never reset.

**Show live browser** (on the Jobs screen) shows the app's own browser at work, inside NextLead.
If Google or Instagram asks for a check, the search pauses and this panel opens by itself: click
**Take control**, do the check in the picture (click and type as normal), then **I'm done —
continue**. NextLead never solves these checks itself. The arrow button opens the same browser
as a separate window if you prefer.

### Website audit

Leave **Website audit** ticked on the New Search screen (it is on by default). For every business
with a website, the app takes a desktop and a mobile screenshot and checks: does it load, is it
secure (HTTPS), how fast, is it mobile-friendly, title/description/heading, which ads and
tracking tags it has (Meta Pixel, Google Ads, Analytics…), what it's built with (WordPress, Wix…),
contact form / WhatsApp button / click-to-call, the copyright year, broken links, and it collects
**emails** and **social media links** (Instagram, Facebook, LinkedIn, YouTube…).
It takes about 10–40 seconds per website.

Click a business name in **Leads** to open its detail page with all of this. **Check again**
re-checks the website at any time (also works for leads found before the website audit existed).

Optional: Settings → API keys → turn on **PageSpeed Insights** for Google's speed score (slower).

---

## New in 1.5: big companies, bigger projects

- **Looking for: Local businesses / Big companies** (New Search, at the top). Pick **Big companies**
  to hunt hospitals, colleges, builders, hotels, showrooms, jewellers, manufacturers and similar
  businesses with bigger budgets. The type-of-business ideas change to big-budget types, the search
  covers the whole area (Wide), and **Well-known companies only** keeps places with a phone number
  and at least 50 Google reviews.
- **Company size: Big company / Mid-size / Small** for every lead, worked out for free from what
  NextLead already collects: number of Google reviews, branches in your list, "Pvt Ltd / Ltd" in the
  name, big-budget business type, a careers page (hiring), a branches page, a LinkedIn page, ads
  already running, a large website and many Instagram followers. Hover the **Big** / **Mid** badge to
  see why. Old leads get a size when the app starts; website hints (careers, branches, size of the
  website) appear after the next website check.
- **Big companies tab** on the Leads screen (biggest first), a **Why this looks like a big company**
  strip on the lead page with a tip for the call, the badge on Home and the Call tracker, **Company
  size** columns in the Excel file and an **Only big and mid-size companies** tick on Export.
- Lead quality now counts size: a big company with a landline or several branches is no longer
  marked down, because one big project is worth many small ones.
- The Agent understands it too: *"show big companies with an old website"*.

## New in 1.4

- **New look.** The app sits in a calm frame with a sidebar you can shrink to icons (the arrow button
  at the bottom of the sidebar). Scores show as small signal arcs: more arcs = bigger opportunity.
- **Lead quality: High / Good / Low.** Score says how much a business *needs* you. Quality says
  whether the lead is *worth calling*: it has a mobile number, the business is open, it has real
  Google reviews, and it is not a big chain with many branches. Hover the quality bars to see why.
- **Closed businesses are skipped.** If Google Maps says "Permanently closed" or "Temporarily
  closed", the app no longer saves it as a lead.
- **Best leads only** (New Search, on by default): keeps only businesses with a phone number and at
  least 3 Google reviews. Turn it off to collect everything.
- **High quality tab** on the Leads screen, a **Quality** column in the Excel file, and an
  **Only high-quality leads** tick on the Export screen. The Call tracker and Home list the best
  leads first.
- **Quick search:** press **Ctrl + K** (Mac: **⌘ + K**) anywhere to jump to a lead by name or
  phone number, or to any screen.
- **Fixes:** screens now open at the top instead of where you left the last one; the lead chat no
  longer jumps the whole page; the Call tracker explains when new leads are waiting in Review; the
  app starts faster.

## Finding the right leads (Leads screen)

- **Filters:** search text, which search, business type, city, status, score range, and ticks for
  *No website*, *Website not working*, *Not running ads*, *Poor / no Instagram*, *Has email*,
  *Mobile only*, *Callable only*.
- **Saved views:** set filters, click **Save view**, give it a name (e.g. “Hot – no website”).
  Click the name later to bring the same filters back.
- **Select rows** (tick boxes, or the top box for all) to **set the status**, **export** just those,
  or **delete** them for good.

## Opportunity score and pitch

Every lead gets an **Opportunity score (0–100)**: the more problems you can help with, the
higher the score. Each problem adds points — e.g. *No website* +35, *No Instagram* +12,
*Not running ads* +10. Change the points in **Settings → Scoring** (and **Reset to defaults**).

On a lead's page you see the **problems found**, the **services to pitch**, and a ready-made
**call opener** and **WhatsApp message** (with Copy buttons). They use your name and agency
name from **Settings → Agency profile**, so fill that in first. The WhatsApp button opens
WhatsApp with the message already typed — you still press Send yourself.

## Free AI (Google Gemini) — optional

Without a key everything works with built-in templates. With a free key, the AI also:
- rates each website's design from its screenshots (score 1–10, issues, one-line summary) —
  a low score adds points to the Opportunity score;
- writes the call opener and WhatsApp message for each lead, **in your pitch language**
  (Settings → Agency profile → Pitch language: English, Malayalam, Hindi, Tamil…).

**AI mode switch:** the **AI mode** switch at the bottom of the sidebar (also in Settings → API
keys) turns AI on or off at any time. **Off** = rules and templates only: no AI requests, so none of
your free quota is used; the AI buttons are hidden and your key stays saved. **On** = AI is used
(when a key is saved). Searches started while it's off use templates; switch it on later and use
**Write with AI** on a lead's page if you want an AI pitch for it.

**Get a free key (2 minutes):**
1. Go to **aistudio.google.com** and sign in with any Google account.
2. Click **Get API key** → **Create API key**. Copy it.
3. In NextLead: **Settings → API keys** → paste it in **Gemini API key** → **Save key** →
   **Test key**. You should see “The key works…”. If it says the model was not found, click one
   of the model names shown under the message, then **Save changes**.

**Free limits:** Google's free tier allows a limited number of AI requests per day (the exact
number changes; check aistudio.google.com). Each lead uses about 2 requests (design review +
pitch). The app counts requests and stays under the limits you set in Settings (default 8 per
minute, 200 per day). If Google says the daily quota is used up, the search carries on with
templates and those leads are marked **AI pending**. The next day (quota resets at midnight US
Pacific time, ≈ 12:30–1:30 pm India) click **Run pending AI reviews** (Home, Jobs or Settings).
On a lead's page, **Write with AI** / **Rewrite with AI** does one lead at once.

### Other AI models (OpenAI, Claude, OpenRouter, Groq, local…)

**Settings → AI models** lets you pick which AI NextLead uses: Google Gemini (free, the default),
OpenRouter (one key for hundreds of models, some free), Groq (free tier), Ollama (free, runs on your
own laptop), OpenAI, Anthropic Claude, DeepSeek, Mistral, xAI Grok, Together, or any other
OpenAI-compatible service. Click a provider, paste its key (NextLead warns you if the key belongs to
a different provider), click **Test connection** and pick a model from the list. Paid providers charge
per use; the "Max AI requests per day" setting also caps your spend. Providers marked *Text only*
still write pitches, but skip the website-design and Instagram-poster picture reviews.

### NextLead offline AI (free, private, no key)

**Settings → AI models → NextLead offline AI.** NextLead shows your computer's memory, free disk
and graphics card, and suggests a model:

| Model | Download | For computers with |
|---|---|---|
| Qwen3 1.7B | 1.8 GB | less than 8 GB memory |
| Gemma 4 E2B | 3.4 GB | 8 GB memory |
| Gemma 4 E4B | 5.2 GB | 16 GB memory (best balance, better Malayalam/Hindi/Tamil) |
| Gemma 4 26B | 14.4 GB | 32 GB memory or a strong graphics card |

Click **Download** (you can pause and resume; the file is checked so a damaged download is never
used), then **Use this model**. After that, pitches are written on your laptop: free, no daily
limit, nothing leaves the computer, works without internet. Without a graphics card a pitch takes
about 10–40 seconds, fine during a search. The offline models read text only: for website and
Instagram picture reviews choose a picture-capable provider (e.g. free Gemini) under *Picture
reviews*. The model frees its memory after 10 idle minutes. Some Intel Xeon server/workstation
processors aren't supported; NextLead says so and you can use Gemini or Ollama instead.

### Pitch rules, picture-review model, AI usage and budget

- **Settings → Agency profile:** *Rules for every AI pitch* (one per line, e.g. "Never mention price
  on the first call") and *Your tone* (paste 1–3 of your own best messages). Every AI pitch follows
  them.
- **Settings → AI models → Picture reviews:** use a different AI for looking at website screenshots
  and Instagram posts than for writing pitches (e.g. a cheap text model for pitches + free Gemini for
  pictures).
- **Settings → AI usage & budget:** every AI request this month with its tokens, an estimated cost
  in ₹ (enter your provider's prices per million tokens; free providers count as ₹0), a daily chart,
  a CSV export, and a **monthly budget**: when it's reached, paid AI pauses until next month and new
  leads get template pitches marked "AI pending". Free models keep working.

## Instagram audit (spare account)

NextLead checks the Instagram profiles it finds on businesses' websites: followers, posts,
last post date, posts in the last 30/90 days, and the latest 9 posts (saved as a 3×3 grid). With
a Gemini key, the AI also rates the posters (score 1–10 + issues). An inactive Instagram (no post
in 90 days) or weak posters add points to the Opportunity score.

**Use a spare Instagram account, never your main one.**
1. **Settings → Instagram → Log in to Instagram.** A window opens; log in with the spare account
   (complete any check Instagram shows yourself). It closes by itself once you're logged in.
2. Keep **Instagram audit** ticked on New Search. Without logging in, Instagram links are saved
   but marked “Not checked (no login)”.

Safety: the app opens one profile at a time, waits 10–25 seconds between profiles, and stops at
**120 profiles a day** (change both in Settings → Instagram). It only looks at profiles — it never
posts, likes, follows or messages. If Instagram shows a login, “confirm it's you” or
“suspicious activity” screen, the search **pauses straight away** and shows you the Instagram
window. Deal with it yourself (the app never answers these), then press **Resume** — or untick
Instagram for a few days. A single lead can be checked with **Check Instagram now** on its page.
**Log out** in Settings clears the Instagram login from the app.

## Calling workflow

1. Open **Call Tracker**. At the top: follow-ups due today (overdue ones have a red edge).
   Below: new leads to call, best opportunities first.
2. Click a row (or use ↑/↓). Its call opener appears. Click the phone number (or press
   **Enter**) to call, or the green button (**w**) for WhatsApp.
3. After the call, click what happened (or press **1–5**): No answer, Call back, Interested,
   Not interested, Meeting set. Type a note first if you like (press **n**).
   - *No answer* → follow-up set for tomorrow. *Call back* → in 2 days.
   - Use the **Tomorrow / +3 days / +1 week** buttons to choose another follow-up date.
4. Each call is added to the lead's **call log** and counts as an attempt. On the lead's page
   you can also change the status, pick any follow-up date, add tags and notes.

The **Home** screen shows totals, leads by status, today's calls, top 10 opportunities and
recent searches.

### Your activity and streaks

Home shows a chart like GitHub's contribution graph: one square per day for the last year, darker
green for more calls logged and meetings recorded (hover a square for that day). Next to it:
your **current streak** (days in a row with at least one call), your **longest streak** and your
**best day**. The streak also sits at the bottom of the sidebar and at the top of the Call Tracker,
and it stays alive until the end of today, so one call today keeps it going. The red number on
**Call Tracker** in the sidebar is how many follow-ups are due (red when some are overdue).

### Automatic tests (for whoever changes the code)

`npm test` runs about 80 quick checks that lock in how NextLead behaves today: phone numbers, the
opportunity score and pitch, reading websites, "what changed" alerts, database upgrades from every older
version (no lead, note or call may be lost) and the Excel export. The GitHub build runs them before making
installers, so a change that breaks something never reaches a download. `docs/roadmap-v4.md` lists what
is being built next.

### New-business radar

**Settings → Radar** finds businesses just as they open or start spending:

- **Recently opened**: businesses that Google Maps marks as new, whose first review is recent, or that newly appear
  in a repeated search. They get extra points, go first in Review, and you get a note in the morning message.
- **Ad checks** (switch it on): for your hot leads, NextLead looks in the Meta Ad Library and Google Ads Transparency,
  a few a day. Only then can it honestly say "No ads found". Any lead: **Check ads now** on its page.
- **New websites**: add words (your kind of business and place names) and NextLead watches public certificate logs for
  new websites, checks each one and turns real ones into leads. It is off for India by default because few small
  businesses there buy a website; turn it on any time.

### Agent (talk or type)

Open **Agent** in the sidebar, or the round button at the bottom right of any page. Type or talk (mic or **F8**):
*"Set follow-up for Smile Dental tomorrow 4 pm and add a note: send price list"*, *"Find 20 dental clinics in
Kakkanad"*, *"Prepare WhatsApp messages for my hot leads"*.

- Questions are answered straight away. Anything that changes your data shows a **plan** first: press
  **Approve all**, approve one step, or **Cancel**. Changes to more than 20 leads need you to type **yes**.
- If a name matches more than one lead ("call Ravi tomorrow"), it asks which one.
- It never sends WhatsApp, SMS or email: it prepares the messages and you press Send.
- **Recent actions → Undo** reverses any of the last 20 changes.
- Optional: hear the answers (Settings → Voice notes → Agent voice replies).

### Lead chat

Each lead's page has a **Chat**: your notes, calls, status changes, meetings, proposals and WhatsApp messages in one
timeline. Type a note, or press the mic (or **F9**) and just talk — in any language. NextLead then suggests things like
*Follow-up Mon 11:00*, *Interested* or *Budget ₹40,000* as **Apply** buttons; nothing changes until you tap one.
To bring in a WhatsApp conversation: in WhatsApp open the chat → More → **Export chat** → *Without media*, then press
**WhatsApp** in the lead's Chat and pick the file.

### Calendar

**Calendar** (sidebar) shows your week: callbacks, meetings, "not now" dates, sequence steps, renewals, your to-dos and
your own Google / Outlook calendar. Drag a callback or to-do to another day or time to move it (**Undo move** if you
slip), click to open, double-click an empty spot to add a to-do. Switch between Day, Week, Month and Agenda.

### Notes and to-dos

**Notes** (sidebar) is for your own plans: "Monday plan", "Diwali campaign ideas". Type `/` for headings, lists,
to-dos, quotes and dividers; paste pictures; press the mic to speak. On a to-do, add a date like `@tomorrow 4pm` and it
appears on the Calendar and on Home. Type `@` and a lead's name to link the lead. Notes save themselves every 2 seconds,
and the clock button brings back earlier versions. Start from a template (Daily plan, Meeting notes, Campaign plan) —
the templates are pages you can edit.

### Callback times

When you log a call, tap **Today evening**, **Tomorrow 11 am**, **3 days**, **1 week**, or pick a date and time — or
just type or say it: *"call him after Diwali evening"* or *"15 January at 4 pm"*. NextLead always shows what it
understood (for example *Thu, 14 Jan 2027, 4:00 pm*) before saving. A reminder pops up 10 minutes before, with
**Call**, **WhatsApp**, **Snooze 1 h** and **Tomorrow** (optional Telegram reminder). Festival dates for "after …"
live in Settings → Reminders & startup — check them once a year.

### Simpler sales steps

- New statuses: **Proposal sent** (set automatically when you make a proposal), **Not now** (pick when to come back —
  the lead returns on that date as *Re-engage*), and **Unreachable** (offered after 6 unanswered calls in 2 weeks; it
  comes back after 60 days for one more try).
- When a lead says no or "not now", tap the reason (price, already has an agency, …). The weekly report shows the top
  reasons.
- Every open lead should have a next step: if it has no follow-up date, the lead page asks *Tomorrow / 3 days / 1 week*,
  and Home lists leads with no next step.
- **Wrong number** switches to the lead's next phone number automatically.
- Home → **Today's tasks** also reminds you to follow up on proposals with no reply and to call clients whose retainer
  ends soon.

### Stock photos and templates (optional)

Switch on **Settings → Radar → Spot stock photos and templates** to compare Instagram and website images between
businesses. If the same picture is used by 3 or more unrelated businesses in different areas, the lead shows an
**Image matches** card side by side. A business's own branches never count. Nothing is pitched until you press
**Confirm**; **Not a match** makes NextLead ignore those images from then on.

### Review new leads (and a score that learns)

New leads from a search wait on the **Review** page, one at a time, with their problems, screenshots and pitch.
Press **A** to approve (it goes to *New leads to call*), **S** to skip, **X** to never pitch, **Enter** to open the
lead, **U** to undo. Leads with a score of 70+ are approved automatically, and leads without a phone are skipped
(change this in Settings → Scoring).

NextLead learns from what happens next (approved/skipped, answered, Interested, Won, Lost). After about 80 results,
**Settings → Scoring → Learn from your results** may suggest better weights and shows how much better they would have
done. Press **Apply** or **Ignore**; every change can be rolled back. You can also start with weights made for your
kind of business (dental, salon, gym, restaurant, real estate).

### Fresh reasons to call (rival alerts)

For your hot leads, NextLead keeps an eye on their 3 closest competitors and tells you when something changes, for
example *"Smile Dental got 14 new reviews recently; Pearl Dental got 1"* or *"their Google rating dropped from 4.4 to
4.2"*. Each alert comes with a friendly opening line you can copy.

- Alerts appear on **Home → Fresh reasons to call** and in the **morning Telegram message** (one message a day, grouped
  by lead). Each alert is sent only once.
- Leads marked Won or Lost, and excluded leads, never get alerts.

### Free scan report

A one-page report you can send a lead: their score, the problems with proof, how nearby competitors compare, and what
you'd fix first, with your contact details and a QR code to your WhatsApp.

- On a lead's page, **Free scan report** → pick a language (English, Malayalam, Hindi, Tamil, Arabic) → **Make report**.
  You get a PDF (for email) and a phone image (for WhatsApp), saved in *Documents → NextLead scan reports*.
- **Send on WhatsApp / SMS / Email** opens the chat with a short message ready and shows the file. Attach it and press
  Send yourself; NextLead never sends anything on its own.
- In **Leads**, select several and press **Make scan reports** (made one by one in the background). A follow-up sequence
  can include a **Send scan report** step.

### Customers going to rivals (estimate)

On a lead's page, **Customers going to rivals** compares how fast the lead gets new Google reviews with the busiest
similar businesses nearby, for example *"Rivals nearby get about 3× more new reviews a month (14 vs 4)"*.

- Money (for example *about ₹40,000–₹90,000 a month*) is shown only when NextLead is confident. That needs reviews read
  for the lead and 3 rivals, **and** 3 of your own clients' real numbers. When you mark a lead **Won**, NextLead asks
  "about how many customers do they get per month?". Answering makes every estimate more honest.
- Pitches only ever use the low end ("could be at least ₹40,000 a month") and offer to show the working. Press
  **How is this worked out?** to see every number.
- **Settings → Estimate inputs**: the value of one customer for each kind of business, switches to hide money, and
  **Test on businesses you know** to say whether estimates feel too high or too low.

### Proof for every problem

Each problem on a lead's page now shows **how sure** NextLead is (green = sure, amber = fairly sure, grey = unsure),
**when** it was checked, and the **proof**: a small picture of the page on a phone, a link, or the exact text found.

- **Unsure** problems are listed separately and are never used in call or WhatsApp openers.
- Facts older than 30 days (change it in Settings → Scoring) show *may be outdated — Check again*.
- **Ads** have three states: *Running ads*, *No ads found* (only after the Meta Ad Library or Google Ads Transparency
  was checked) and *unknown*. A missing pixel on the website alone is never pitched as "not running ads".

### Never pitch (exclusion list)

Some businesses should never get a sales call: your current clients, big chains, or numbers on a do-not-call list.

- On a lead's page, use **Exclude…** → *Never pitch this lead*, *Mark as client*, *Block this phone number* or
  *Block this website*. In **Leads**, select several and press **Exclude**.
- When you set a lead to **Won**, NextLead offers to mark it as a client so it is never pitched again.
- **Settings → Exclusion list**: add a word (for example *Apollo* hides "Apollo Dental" but not "Apollonia"), a phone
  number or a website, or **Import do-not-call list…** (a CSV or text file with phone numbers and/or websites).
- Excluded leads disappear from Leads, the Call tracker, sequences, Telegram/webhook alerts, exports, Google Sheets and
  AI apps. Nothing is deleted: tick **Show excluded** in Leads, or press **Undo** on the lead, to bring them back.

### Background work (Jobs page)

Some small checks run slowly in the background between searches (for example, refreshing a rival's rating).
Open **Jobs** and scroll to **Background work** to see them:

- **Waiting / done today / failed**: press **Retry failed** to try failed ones again.
- **Today's use of outside sources**: NextLead keeps a daily limit for each site so it never asks too much.
  When a limit is reached, the rest waits until tomorrow.
- **Paused sources**: if a site keeps failing or shows a "verify it's you" page, NextLead leaves it alone for
  6 hours (longer if it happens again) and tells you. Press **Test now** to try straight away.
- Searches always go first. Turn the switch off to stop background work completely.

### Proposals (PDF)

First fill in **Settings → Agency profile**: agency name, phone, email, website, your logo, and a
starting price for each service (write monthly ones like `₹8,000/month`). Then on any lead press
**Make proposal**. NextLead fills in a short intro, **what we found** (the lead's problems, in
plain words) and the services this lead needs with your prices; untick, edit or add lines, then
press **Make PDF**. The PDF opens at once and is saved in **Documents → NextLead proposals**. To
send it on WhatsApp, open the chat, attach the PDF and paste the message from **Copy WhatsApp
message**. Old proposals stay listed on the lead.

### Deals and revenue

When a client says yes, set the lead to **Won**: a **Record the deal** box opens on the lead. Tick
what you sold, enter the one-time amount and/or the monthly retainer (and for how many months;
empty = ongoing), and save. Home then shows a **Revenue** card: money this month, **monthly
recurring** (retainers running now), total earned so far, a 6-month chart, and which business
types and areas convert best for you.

### Pipeline board

**Pipeline** (sidebar) shows every lead in a column per status: New, No answer, Call back,
Interested, Meeting set, Won (**Show closed** adds Not interested and Lost). Drag a card to
another column to change its status, or hover a card and use its **Move to…** menu. Cards show the
score, the follow-up date (red when overdue), the deal or proposal value, and whether the lead is on
a follow-up sequence. Column headers show how many leads and how much money sit in each stage.

### Follow-up sequences

A sequence is a short plan of touches, e.g. **Day 1 WhatsApp → Day 3 call → Day 7 WhatsApp**.
Start one from a lead's page (**Follow-up sequence → Start**) or for many leads at once (select
them in **Leads → Start follow-up sequence…**). Each day the due steps appear at the top of the
**Call Tracker**: press **Open WhatsApp** (the message is filled in, you press Send), then **I sent
it**; or call and log the call (that ticks off a call step). **Skip** moves on. NextLead never sends
anything by itself. A sequence stops on its own when the lead becomes Interested, Meeting set, Won,
Not interested or Lost. Edit or add sequences in **Settings → Follow-up sequences**; messages can
use {name}, {area}, {owner}, {agency} and {pitch} (the lead's own opening message).

### Competitors nearby

Each lead's page has a **Competitors nearby** card. It compares the lead with similar businesses
near it from your own searches (same type, within 3–20 km): Google rating and reviews, website,
mobile-friendly, running ads, active on Instagram, and an **online strength** score (0–100). It
names the strongest one nearby, shows the area average, and writes a line for your pitch (one
without names, one that names the competitor; copy either). Search the same niche in nearby areas
to make the comparison richer. Proposals can include an anonymous **How you compare** table (tick
it in the proposal box).

### What reviews say (Google reviews)

Google now shows reviews only to people who are signed in. Once, go to **Settings → Google
reviews → Log in to Google** and sign in with a **spare** Google account (not your main one).
This uses its own separate browser, so your Maps searches stay signed out. Then on a lead press
**What reviews say → Read reviews**, or select many leads in **Leads → Read Google reviews**
(runs in the background, with pauses and a daily limit). NextLead reads the latest ~20 reviews
and shows the common **complaints** (long waiting time, hard to reach by phone, hard to book…),
what customers like, the average stars and how often the owner replies. Complaints you can fix
(phone, booking, waiting, slow replies) raise the opportunity score and appear in the pitch.
With AI on, the AI groups the reviews (any language); without AI, keyword rules do it. Reviewer
names are never saved. If Google asks you to verify, the window opens for you.

### Weekly report

Home has a **This week** card: calls, meetings recorded, leads that became Interested, meetings
set, won and new leads, each next to the week before (green up, red down), plus highlights such as
your best day and money won. Switch to **Last week**, or press **Copy** to paste the report into
WhatsApp. Every Monday morning (at your reminder time) NextLead shows last week's report as a
desktop note and, if Telegram is connected, sends it there (Settings → Reminders / Telegram).

### Scan to call

Prefer calling from your own phone? On a lead press **Scan to call** (in the Call Tracker press
**q** or the QR button): point your phone's camera at the code and tap the number to dial. The
**WhatsApp** tab opens the chat on your phone with the message already written.

### Automatic backups

Once a day NextLead saves a copy of all your data to **Documents → NextLead backups** and keeps
the newest 14 (Settings → Data → Automatic backups: on/off, folder, how many to keep, Back up
now). Choose a folder that syncs to Google Drive or OneDrive to keep a copy off the laptop. To go
back to a backup, use **Restore** and pick a file from that folder.

### First-run guide

A fresh install opens a short setup: your name and agency, service prices, AI (optional),
Instagram and Google logins (optional), **your buddy** (name, shape and colour) and your first search.
Home then shows a **Getting started** checklist until everything is set up — including approving your
first leads on **Review** — (hide it any time). To walk through the guide again, press **Open guide**
on the checklist or in **Settings → About & updates**.

### Voice call notes

After a call, press **Voice note** (lead page) or **V** (Call Tracker), speak, then press **Stop**. The
words go into the call note; a date you say ("call back next Thursday at 4") sets the follow-up.
**Settings → Voice notes:**

- **Offline (free, private, default):** OpenAI's Whisper runs on your laptop — one-time download
  (Base ≈ 80 MB, fast; Small ≈ 250 MB, more accurate), works without internet, nothing leaves the
  computer. Best in English, fair in Hindi, weaker in Malayalam/Tamil.
- **Google Gemini:** better for Malayalam, Tamil and mixed languages; uses your free Gemini key
  and sends the recording to Google.

The first time, Windows/Mac asks to allow the microphone. Notes can be up to 5 minutes.

## Exporting to Excel / Google Sheets

- **Export** screen: choose **All leads** or **One search**, optional filters (only with phone,
  leave out Won/Lost/Not interested, minimum score), then **Excel** or **CSV** → **Save file…**.
- **Leads** screen: filter the table, then **Export these** saves exactly the rows you see.
- The file is called like `NextLead_Dental-clinics_Kakkanad-Kochi_2026-11-18.xlsx`.

The Excel file has three sheets:
- **Call List** — best leads first: phone, **Call** and **WhatsApp** links (WhatsApp opens with
  your message typed in), problems, services, opening line, a **Status** dropdown, follow-up date,
  attempts and notes. Overdue follow-ups are **red**, *Interested* is **green**, score 70+ is **bold**.
- **Full Details** — everything collected: emails, all social links, website audit, Instagram,
  Maps link, rating, reviews, opening hours.
- **Summary** — totals, how many leads have each problem, and how many are in each status.

**One-off upload to Google Sheets:** open sheets.google.com → **File → Import → Upload** → pick
the file. Changes made in an uploaded file are not copied back into the app.

### Live Google Sheet (connect once, stays up to date)

NextLead can keep a Google Sheet updated for you, free. Setup takes about 3 minutes, once:

1. **Settings → Google Sheets.** Click **Open a new Sheet** and give the Sheet a name.
2. In the Sheet: **Extensions → Apps Script**. Delete the code there, click **Copy script** in
   NextLead, paste it, and click the save icon.
3. **Deploy → New deployment** → gear ⚙ → **Web app**. *Execute as:* **Me**. *Who has access:*
   **Anyone**. Click **Deploy**.
4. Google asks for permission → **Authorize access** → your account. If it says “Google hasn't
   verified this app”, click **Advanced → Go to … (unsafe) → Allow**. This is normal: it's your own
   script in your own account.
5. Copy the **Web app URL** (ends in `/exec`), paste it in NextLead and click **Connect**, then
   **Sync now**.

After that the Sheet updates by itself after every search and every 30 minutes while NextLead is
open (or click **Sync now** on the Export screen). It has a **Call List** tab (Status dropdown,
WhatsApp and map links, colours) and a **Full Details** tab.

**Working from the Sheet:** you or a teammate can change **Status**, **Follow-up date** and
**Notes** in the Call List tab — NextLead picks those up on the next sync. Other columns are
rewritten by NextLead each time. If the same lead was changed in both places, the Sheet's change
wins. The script holds a secret code, so only your NextLead can write to that Sheet.

---

## Telegram alerts and webhooks (n8n, Make, Zapier)

**Settings → Telegram & webhooks.**

**Telegram (free):** in Telegram open **@BotFather**, send `/newbot`, pick a name and a username
ending in `bot`. Paste the key it gives you into NextLead → **Connect bot**, then open the link
NextLead shows and press **Start** (or send the 6-digit code to your bot). Only your Telegram
account can use the bot. You get the morning plan, schedule results and "Google needs you"
alerts; send `/today` or `/calls` to the bot for today's list with numbers and WhatsApp links.
NextLead must be running (it can stay in the tray) for the bot to answer.

**Webhooks:** NextLead sends events as JSON to an address you choose — new leads after a search,
status changes, logged calls, and changes found by re-checks. In n8n: add a **Webhook** node
(POST), activate the workflow, copy its **Production URL**, then **Add webhook** in NextLead,
paste it, tick the events and **Save webhooks**. **Send test** sends a sample lead; **Send all
leads once** fills a new CRM or sheet. Each request carries `X-NextLead-Signature: sha256=…`
(HMAC of the body with the webhook's signing secret) if you want to check it.

## Ask NextLead (chat with your leads)

Click **Ask NextLead** in the sidebar and type a question in plain words, for example
*"Dental clinics in Kakkanad with no website and a rating above 4"*, *"Who is interested but has no
follow-up date?"* or *"How is my pipeline looking?"*. NextLead looks the leads up itself and shows
them as a list — click a lead to open it. It works with any AI in **Settings → AI models**, including
the free offline AI.

You can also ask for changes: *"Set these to call back tomorrow"*. NextLead only **prepares** the
change and shows **Proposed change … Confirm / Cancel** — nothing changes until you click Confirm.

## My mascot (your own animated buddy)

NextLead has a small animated character that lives in the bottom-right corner. **You choose it.**

- **Settings → Appearance → My mascot.** Give it a name (for example "Kuttan"), pick one of 16 shapes
  (tooth, ghost, heart, cat, rocket, shop, phone, plant…), or **upload your own SVG outline**, or type a
  description and press **Draw with AI** (needs an AI model; without one, pick a shape or upload).
- Change everything: body colour, eye colour, thickness, turn and tilt, calm or happy mood, size.
  Make several and press **Use this one** on your favourite. Save one to a file to share with your team.
- **Play with it:** poke it and it bounces (three quick pokes and it spins), drag it to move it around
  the screen, drag it in the Agent or the studio to turn it round. Leave the computer and it looks
  around, then dozes off; it wakes up with a hop.
- **It shows what is happening:** thinking while the Agent plans, a badge when a plan waits for your
  approval, working while a search runs (Jobs page), a nod when you log a call, a celebration when a
  lead is **Won**, and a little bob while the Agent talks. Desktop reminders use its name.
- Click it to chat with the Agent. Do not want it? Switch **Show my mascot** off.

## Recording client meetings

For Zoom / Google Meet / WhatsApp Desktop calls on this laptop. Open the lead → **Record meeting**
(or **Meetings** in the sidebar → **Record a meeting**, or **Record** next to a meeting on Home).
Tick that you have told everyone you are recording, and press **Start recording**. A red bar
stays at the top while you use the rest of NextLead; press **Stop** at the end.

NextLead records your microphone and, on Windows and Macs with macOS 14.2 or newer, the call's
sound too — no bot joins the call. (On a Mac, allow *Screen & System Audio Recording* the first
time.) The recording is saved every few seconds, so even a crash keeps what was recorded.

After Stop, NextLead writes the transcript — on this laptop (free, private), or with your free
Gemini key if **Settings → Voice notes** is set to Gemini (better for Malayalam/Tamil and long
meetings). The AI then writes a summary, what the client wants, next steps and a follow-up date.
**Apply** puts the status, follow-up date and a line in the notes on the lead — nothing changes
before you click it. Recordings stay in NextLead's data folder; **Delete audio** keeps only the
text. Calls on your mobile phone can't be recorded from the laptop.

## Calendar (today's meetings)

**Settings → Calendar & AI apps → Calendar.** Paste your calendar's private iCal address
(Google Calendar on a computer: ⚙ Settings → your calendar → *Integrate calendar* →
**Secret address in iCal format**). Home then shows today's meetings, with a **Join** link for
Meet/Zoom/Teams, and links each meeting to the lead when the meeting has the lead's phone number,
email or business name. NextLead only reads the calendar (every 10 minutes); it never changes it.
On a lead, **Add to Google Calendar** (under the follow-up date) puts the follow-up in your calendar.

## Let Claude / ChatGPT apps read your leads (MCP, optional)

**Settings → Calendar & AI apps → AI apps on this laptop.** Off by default. When you turn it on,
AI apps on this same laptop (Claude Desktop, Claude Code, Cursor, …) can **search and read** your
leads — never change, delete or export them. Copy the ready-made setup for your app from that
screen. Only this computer can connect, and every request needs the secret key shown there
(**New key** cuts off old setups). NextLead must be open or in the tray.

## Where your data lives

Everything (leads, notes, settings) is in one database file on your computer:

- **Windows:** `C:\Users\<you>\AppData\Roaming\NextLead\nextlead.db`
- **Mac:** `~/Library/Application Support/NextLead/nextlead.db`

Settings → **Data** has buttons to open this folder and the logs folder.

**Used the older "Lead Hunter" version?** The first time NextLead starts, it copies your old
leads, notes and settings across automatically. On a Mac you may need to paste your Gemini key
into Settings again.

**Backups:** Settings → Data → **Back up now…** saves a copy of all your data as one `.db` file.
Do it every week and keep the file somewhere safe (Google Drive, a pen drive). **Restore from a
backup…** puts a backup back (the app restarts; your current data is kept as a safety copy in the
data folder). On a new computer, enter your API keys and Instagram login again after restoring.
**Clear screenshots & images** frees disk space; leads and results stay.
API keys are encrypted using Windows/Mac built-in protection, never saved as plain text.

## Updating to a new version

**From the version with automatic updates onward (after 1.0.0):**

- **Windows:** NextLead checks for new versions every few hours and downloads them in the
  background. A black bar at the top says **"NextLead x.y is ready — Restart to update"**. Click it
  when you're not in the middle of a search (it refuses while one runs), or just quit NextLead
  later — it installs then. Your leads, notes and settings stay.
- **Mac:** the bar says **"NextLead x.y is available — Download"**. Download the new .dmg and drag
  NextLead into Applications again (replace). Apple only lets apps from a paid developer account
  update themselves.
- **Settings → About & updates** shows your version, **Check now**, and the automatic switch.

**Updating from 1.0.0** (which can't update itself yet): back up first (Settings → Data → **Back
up now…**), download the new installer from the website, and install it over the old one — no need
to uninstall. Your data stays and upgrades automatically the first time it starts.

---

## Troubleshooting

- **Something went wrong?** Settings → Data → **Open logs folder**, and send the file
  `nextlead.log`.
- **“Google is asking to confirm you are not a robot”:** the search pauses and the live browser
  panel opens on the Jobs screen. **Take control**, complete the check, then **I'm done —
  continue**. If it keeps happening,
  wait an hour and use smaller searches.
- **“Google sent its newer data format…”** in the activity log: normal. Google tests a new format
  on some browsers; the app starts a fresh Google Maps session or reads each place's page instead
  (a bit slower). Nothing to do.
- **Instagram “confirm it's you” / logged out:** on the Jobs screen, **Take control** in the live
  browser panel (Instagram tab), sort it out there, then **I'm done — continue**. If it happens often, lower the daily
  limit and raise the waiting time in Settings → Instagram.
- **AI says “Gemini rejected the API key”:** copy the key again from aistudio.google.com and
  press **Test key**. **“daily AI limit”:** wait until the next day, then *Run pending AI reviews*.
- **“The file is open in another program”** when exporting: close the file in Excel, or save
  with a new name.
- **“Google Maps layout may have changed — selectors need updating”:** Google changed its page.
  Send the logs file; the fix is usually a small change in `electron/scrapers/selectors.ts`.
- **Windows: “Windows protected your PC”** when installing: click **More info → Run anyway**
  (normal for apps without a paid certificate).
- **Mac: “cannot be opened because the developer cannot be verified”:** right-click the app →
  **Open**. **“is damaged”:** run `xattr -cr "/Applications/NextLead.app"` in Terminal.
- **Google Sheets says “asked for a sign-in”:** in Apps Script, **Deploy → Manage deployments →
  ✏️ Edit**, set *Who has access* to **Anyone**, choose **Version: New version**, **Deploy**.
- **Google Sheets says “different secret code”:** copy the script from NextLead again, paste it over
  the old one, then **Deploy → Manage deployments → ✏️ Edit → Version: New version → Deploy**.

---

## For developers

### Run from source

Needs **Node.js 22 LTS** (nodejs.org) and **Git** (git-scm.com).

```
git clone https://github.com/nihalshx/leadhunter.git
cd leadhunter
npm install
npm run dev          # start the app with live reload
npm run typecheck    # TypeScript check
```

No Visual Studio / Xcode tools are needed: the database library (better-sqlite3) ships ready-made
binaries for Windows, macOS and Linux.

### Building the installers

- **On your own computer:** `npm run dist` builds for the system you're on
  (`npm run dist:win` → `release/NextLead-Setup.exe`, `npm run dist:mac` → `.dmg`
  for Intel and Apple chips). A Mac installer can only be built on a Mac (or on GitHub, below).
- **On GitHub (free, Windows + Mac at once):** repository → **Actions** → **Build installers** →
  **Run workflow**. After ~10–15 minutes the run shows **Artifacts** to download.
  To publish a proper **Release** with the files attached: **Run workflow**, type the version in
  **Release version** (e.g. `v1.0.0` — it must match `"version"` in `package.json`), then **Run workflow**.
  Or push a version tag:
  ```
  git tag v1.0.0
  git push origin v1.0.0
  ```
  (Change `"version"` in `package.json` first for later versions, e.g. 1.1.0 → tag `v1.1.0`.)

GitHub's free plan includes build minutes every month; one Windows + Mac build uses only a small
part of them (Mac minutes count extra on private repositories).

### Project layout

```
electron/            main process (all scraping, AI, database)
  main.ts preload.ts ipc.ts settings.ts logger.ts media.ts data.ts phone.ts scoring.ts
  db/                SQLite schema (migrations.ts) and queries
  jobs/runner.ts     search job queue: stages, pause / resume / cancel / resume after crash
  scrapers/          geocode, Google Maps, website audit, social links, Instagram
                     selectors.ts = every Google Maps / Instagram selector in one place
  ai/                Gemini client, rate limiter, prompts, reviews, 3×3 grid
  export/excel.ts    Excel / CSV export
shared/              types shared by main process and screens
src/                 React screens (pages/) and components
build/               app icons
.github/workflows/   installer builds
```

No paid services are used. Third-party credits: `THIRD_PARTY_NOTICES.md`.
