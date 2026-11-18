# Lead Hunter

A desktop app (Windows + Mac) that finds local businesses on Google Maps, checks their
website and Instagram, scores them as sales opportunities, and helps you manage your calls.
Everything runs on your own laptop. Running cost: **₹0**.

> **Status:** Phase 1 of 9 (skeleton) is done. See `CLAUDE.md` for the full plan.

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

## Where your data lives

Everything (leads, notes, settings) is in one database file on your computer:

- **Windows:** `C:\Users\<you>\AppData\Roaming\Lead Hunter\lead-hunter.db`
- **Mac:** `~/Library/Application Support/Lead Hunter/lead-hunter.db`

Settings → **Data** has buttons to open this folder and the logs folder.
API keys are encrypted using Windows/Mac built-in protection, never saved as plain text.

## Troubleshooting

- **Something went wrong?** Settings → Data → **Open logs folder**, and send the file
  `lead-hunter.log`.
- **`npm` is not recognised:** restart PowerShell (or the computer) after installing Node.js.

_More sections (Gemini key, Instagram login, searching, calling, exporting, backups,
installing from the .exe) are added as each phase is built._
