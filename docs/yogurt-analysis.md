# Yogurt (Frigade) — analysis and suggestions for NextLead

*Prepared 19 Nov 2026 from github.com/FrigadeHQ/yogurt (commit 3baa117). Licence: **MIT**, so we
may reuse code if we keep Frigade's copyright notice.*

## 1. What Yogurt is

A **private AI meeting-notes app**, a free alternative to Granola. It records your microphone and
the call audio on your computer (no bot joins the meeting), writes a live transcript, then writes a
summary with next steps per person. Everything, including the AI, runs **on the laptop**, with no account
and no API key. You can ask questions across all your meetings and get answers with links to the
source.

## 2. How it is built

| Part | Yogurt | NextLead |
|---|---|---|
| App | **Electron + electron-vite + React + Tailwind** (same as NextLead) | same |
| Built-in AI | **node-llama-cpp** runs open models (Gemma 4, Qwen3, gpt-oss) **inside the app**; no Ollama install | Online providers + optional Ollama |
| Model choice | `@yogurt/picker`: reads RAM, graphics card, disk, then picks the best model the laptop can run | — |
| Downloads | Model catalog with exact file sizes + **SHA-256 checks**, resumable downloads | — |
| Speech-to-text | **whisper.cpp** (tiny → large-v3-turbo, 99 languages), Apple SpeechAnalyzer on Mac | — |
| Search inside notes | Small local "embedding" model (EmbeddingGemma 300M) for meaning-based search | Filters / text search |
| Audio capture | Small native helper programs per OS for mic + system sound | — |
| Calendar | Mac Calendar access, or a **private iCal calendar link** on Windows/Linux (`ical.js`) | — |
| Dates from text | **chrono-node** ("next Thursday at 4" → a real date) | — |
| Updates | **electron-updater** from GitHub Releases, checks every 4 hours, never while recording | Manual download |
| Other apps | **Local MCP server**, read-only, **off by default**, private socket / named pipe | — |
| Security | **Electron fuses** (locks risky Electron features in the installed app), signed Mac builds | Standard Electron |
| Languages | 32 app languages | English |
| Size | ~27,000 lines | ~12,400 lines |

Hardware note: Yogurt asks for **8 GB of memory**. Its recommended model is a 5 GB download; the
smallest is 1.8 GB.

## 3. What fits NextLead (best first)

★★★ = strong fit · ★★ = good later · ★ = small value. S = ≤ 1 day · M = 2–4 days · L = a week+.

| # | Idea from Yogurt | What it would do in NextLead | Fit | Effort | Cost |
|---|---|---|---|---|---|
| Y1 | **Built-in offline AI** (node-llama-cpp + hardware picker + checked downloads) | A new AI option **"NextLead offline AI — free, no key"**. NextLead checks the laptop, suggests a model (e.g. Gemma 4 E2B, 3.3 GB, or E4B, 5 GB), downloads it once, and then writes **unlimited pitches with no quota, no internet, no data leaving the laptop**. Picture reviews still use Gemini (these small models read text only in Yogurt's set-up). Slower on laptops without a graphics card: roughly 10–40 s per pitch, fine inside a background job. | ★★★ | M–L | ₹0 |
| Y2 | **Auto-update** (electron-updater, "Restart to update", not during recording) | NextLead updates itself from the public `nextlead-releases` repo; checks every few hours; never restarts in the middle of a search. **Windows: fully automatic.** Mac: Apple only lets signed apps update themselves (paid Apple account ≈ ₹8,500/yr), so Mac shows "New version — Download". | ★★★ | M | ₹0 |
| Y3 | **chrono-node** — dates from normal words | Type a call note like *"call back next Thursday 4 pm"* or *"try again after Onam on 2 Dec"* and NextLead **sets the follow-up date for you**. Works offline, no AI. | ★★★ | S | ₹0 |
| Y4 | **Tray icon, start at login, desktop notifications** | A morning notification **"5 follow-ups due today (2 overdue)"**, click → Call Tracker; tray menu with Start calling / New search; "a search finished" / "Google needs you" notifications even when the window is hidden. | ★★★ | S | ₹0 |
| Y5 | **Electron fuses** (security hardening) | Turns off Electron features attackers misuse (e.g. running the app as a plain Node program) in the installed app. No visible change; safer. | ★★★ | S | ₹0 |
| Y6 | **Voice call notes** (local Whisper) | After a call, hold a button and speak; NextLead types the note (Malayalam, Hindi, English… 99 languages) and, with Y3, sets the follow-up. Whisper *small* is a one-time 190 MB download. | ★★ | M | ₹0 |
| Y7 | **Record & summarise client meetings** (mic + system audio, transcript, summary, next steps) | For leads at **Meeting set**: record the Zoom / Meet / WhatsApp Desktop call, and NextLead saves the transcript, a summary, what the client wants, and next steps **on that lead's timeline**, plus follow-up dates. Needs Yogurt's small native audio helpers for each OS. You must tell the other person you're recording. Phone calls on your mobile can't be recorded from the laptop. | ★★ | L | ₹0 |
| Y8 | **Private calendar link** (iCal) | Paste your Google Calendar "secret address": Home shows today's meetings, and meetings whose attendee email or name matches a lead are linked to that lead. Plus **"Add to calendar"** for follow-ups. | ★★ | S–M | ₹0 |
| Y9 | **Local MCP server** (read-only, off by default, private socket) | Turn on in Settings → AI apps, and Claude / ChatGPT / other assistants on your laptop can read your leads and notes (never change them). Same idea as in the Nod analysis, with Yogurt's safer design. | ★★ | M | ₹0 |
| Y10 | **Ask with sources** + local meaning-based search | "Which clinics said they'd decide after Diwali?" → answer with links to the leads and notes it came from. Works offline with Y1. Joins the "Ask NextLead" idea from Nod. | ★★ | L | ₹0 |
| Y11 | **Copy / export as Markdown** | "Copy lead brief": one tidy text (contact, problems, pitch, notes, call history) to paste into WhatsApp, Notion or an email to a teammate. | ★ | S | ₹0 |
| Y12 | **App in other languages** (Yogurt has 32) | NextLead screens in Malayalam / Hindi for team callers. Big job (every text in the app). | ★ | L | ₹0 |

**Don't take:** Mac-only parts (Apple SpeechAnalyzer, reading speaker names via Mac Accessibility),
the very large models (gpt-oss-120b needs a powerful computer), and Yogurt's website (we have ours).

## 4. Suggested order

1. **Quick wins (≈ 2 days):** Y3 dates from notes, Y4 notifications + tray, Y5 security fuses.
2. **Updates (≈ 2–3 days):** Y2 auto-update (Windows automatic, Mac "new version" banner).
3. **Free offline AI (≈ 4–6 days):** Y1, as another option on the AI models screen.
4. **Voice (≈ 3 days):** Y6 voice call notes.
5. **Later:** Y8 calendar link, Y9 MCP, Y7 meeting recording, Y10 Ask, Y11, Y12.

This fits with the Nod plan (`docs/nod-analysis.md`): Y4 + Nod's schedules/nudges make a
"what to do today" system; Y1 makes Nod-style "Ask NextLead" free and private.

## 5. Licence

MIT: we can copy code (for example `packages/picker`, the downloader, `calendarLink`, `updates.ts`)
if we keep "Copyright 2026 Frigade" and the MIT text in `THIRD_PARTY_NOTICES.md`. The models have
their own licences (Gemma: Gemma terms; Qwen3 / gpt-oss: Apache-2.0); NextLead would download
them from Hugging Face at the owner's request, not ship them inside the installer.
