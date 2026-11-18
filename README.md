# Lead Hunter

A desktop app (Windows + Mac) that finds local businesses on Google Maps, checks their
website and Instagram, scores them as sales opportunities, and helps you manage your calls.
Everything runs on your own laptop. Running cost: **₹0**.

> **Status:** Phases 1–8 of 9 are done. Next: installers (phase 9). See `CLAUDE.md` for the full plan.

---

## 1. One-time setup on your computer

Install these (all free), using the default options:

1. **Node.js LTS** — https://nodejs.org (the big green “LTS” button)
2. **Git** — https://git-scm.com

To check they worked, open **PowerShell** (Windows key → type `PowerShell` → Enter) and type:

```
node -v
git -v
```

Both should print a version number.

## 2. Get the code

In PowerShell:

```
cd $HOME\Documents
git clone https://github.com/nihalshx/leadhunter.git
cd leadhunter
git checkout claude/new-session-5zt1e2
npm install
```

`npm install` downloads everything the app needs (a few minutes the first time).
No Visual Studio or other build tools are required.

## 3. Start the app

```
npm run dev
```

The Lead Hunter window opens. To stop it, close the window (or press `Ctrl + C` in PowerShell).

To get the latest version later: `git pull` then `npm install`, then `npm run dev` again.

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

**Show live browser** (on the Jobs screen) lets you watch the app's own browser at work.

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

**Get a free key (2 minutes):**
1. Go to **aistudio.google.com** and sign in with any Google account.
2. Click **Get API key** → **Create API key**. Copy it.
3. In Lead Hunter: **Settings → API keys** → paste it in **Gemini API key** → **Save key** →
   **Test key**. You should see “The key works…”. If it says the model was not found, click one
   of the model names shown under the message, then **Save changes**.

**Free limits:** Google's free tier allows a limited number of AI requests per day (the exact
number changes; check aistudio.google.com). Each lead uses about 2 requests (design review +
pitch). The app counts requests and stays under the limits you set in Settings (default 8 per
minute, 200 per day). If Google says the daily quota is used up, the search carries on with
templates and those leads are marked **AI pending**. The next day (quota resets at midnight US
Pacific time, ≈ 12:30–1:30 pm India) click **Run pending AI reviews** (Home, Jobs or Settings).
On a lead's page, **Write with AI** / **Rewrite with AI** does one lead at once.

## Instagram audit (spare account)

Lead Hunter checks the Instagram profiles it finds on businesses' websites: followers, posts,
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

## Exporting to Excel / Google Sheets

- **Export** screen: choose **All leads** or **One search**, optional filters (only with phone,
  leave out Won/Lost/Not interested, minimum score), then **Excel** or **CSV** → **Save file…**.
- **Leads** screen: filter the table, then **Export these** saves exactly the rows you see.
- The file is called like `LeadHunter_Dental-clinics_Kakkanad-Kochi_2026-11-18.xlsx`.

The Excel file has three sheets:
- **Call List** — best leads first: phone, **Call** and **WhatsApp** links (WhatsApp opens with
  your message typed in), problems, services, opening line, a **Status** dropdown, follow-up date,
  attempts and notes. Overdue follow-ups are **red**, *Interested* is **green**, score 70+ is **bold**.
- **Full Details** — everything collected: emails, all social links, website audit, Instagram,
  Maps link, rating, reviews, opening hours.
- **Summary** — totals, how many leads have each problem, and how many are in each status.

**Google Sheets:** open sheets.google.com → **File → Import → Upload** → pick the file.
Note: changes you make in Excel or Sheets are not copied back into the app. In Google Sheets the
WhatsApp and website links work; “Call” (tel:) links may not be clickable on a computer — use the
phone number instead.

---

## Where your data lives

Everything (leads, notes, settings) is in one database file on your computer:

- **Windows:** `C:\Users\<you>\AppData\Roaming\Lead Hunter\lead-hunter.db`
- **Mac:** `~/Library/Application Support/Lead Hunter/lead-hunter.db`

Settings → **Data** has buttons to open this folder and the logs folder.

**Backups:** Settings → Data → **Back up now…** saves a copy of all your data as one `.db` file.
Do it every week and keep the file somewhere safe (Google Drive, a pen drive). **Restore from a
backup…** puts a backup back (the app restarts; your current data is kept as a safety copy in the
data folder). On a new computer, enter your API keys and Instagram login again after restoring.
**Clear screenshots & images** frees disk space; leads and results stay.
API keys are encrypted using Windows/Mac built-in protection, never saved as plain text.

## Troubleshooting

- **Something went wrong?** Settings → Data → **Open logs folder**, and send the file
  `lead-hunter.log`.
- **“Google is asking to confirm you are not a robot”:** the search pauses and the Google Maps
  window opens. Complete the check in that window, then press **Resume**. If it keeps happening,
  wait an hour and use smaller searches.
- **“Google sent its newer data format…”** in the activity log: normal. Google tests a new format
  on some browsers; the app starts a fresh Google Maps session or reads each place's page instead
  (a bit slower). Nothing to do.
- **Instagram “confirm it's you” / logged out:** open the Instagram window from the Jobs screen
  (**Open window**), sort it out there, then **Resume**. If it happens often, lower the daily
  limit and raise the waiting time in Settings → Instagram.
- **AI says “Gemini rejected the API key”:** copy the key again from aistudio.google.com and
  press **Test key**. **“daily AI limit”:** wait until the next day, then *Run pending AI reviews*.
- **“The file is open in another program”** when exporting: close the file in Excel, or save
  with a new name.
- **“Google Maps layout may have changed — selectors need updating”:** Google changed its page.
  Send the logs file; the fix is usually a small change in `electron/scrapers/selectors.ts`.
- **`npm` is not recognised:** restart PowerShell (or the computer) after installing Node.js.

_More sections (Gemini key, Instagram login, searching, calling, exporting, backups,
installing from the .exe) are added as each phase is built._
