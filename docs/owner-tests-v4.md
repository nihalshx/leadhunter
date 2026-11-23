# NextLead 1.3 — what to test (all 19 steps)

Install the new build, open it, and go through these. Use small numbers (5–10 leads). Nothing is ever sent to a lead
automatically — every WhatsApp / SMS / email opens for you to press Send.

## Before you start (one-time, GitHub)
1. **Selector signing key** (for fixing Google layout changes without a new release): in GitHub → `leadhunter` →
   Settings → Secrets and variables → Actions → **New repository secret**, name `SELECTORS_SIGNING_KEY`, value = the
   whole contents of the key file Claude gives you (`secrets/selectors-signing-key.pem`). Keep a copy somewhere safe;
   never share it.

## Foundation (steps 1–4)
- [ ] **Jobs → Background work**: shows waiting/done counts, today's use per site, the daily self-test ("passed"),
      "Reading rules v1". Press **Test now** on the self-test: it should pass within a minute.
- [ ] Turn the **Background work** switch off and on. Pick working hours (e.g. 9 am–8 pm).
- [ ] **Settings → Agency profile → Currency**: change to AED and back to INR; deals and Home revenue follow.
- [ ] Sign in to Google (Settings → Google reviews) with your spare account. Next day, hot leads show review counts.
      Signed out, a lead shows "rating only · sign in to Google for review data".

## Features 1–8 (steps 5–13)
- [ ] **Never pitch**: on a lead, Exclude… → Block this phone number; on another, Settings → Exclusion list → add a word
      in its name. Both disappear from Leads, Call Tracker, exports. **Undo** brings them back with notes.
      Import a small CSV of phone numbers.
- [ ] **Proof**: open 5 leads — each problem has a coloured dot, "checked … ago" and proof (picture / link / text).
      "Unsure" problems are folded away and are not in the pitch.
- [ ] **Estimate**: on a lead with reviews read (and 2+ rivals with reviews), "Customers going to rivals" shows the
      comparison. Mark a lead **Won** → it asks customers per month. Settings → Estimate inputs → **Test on businesses
      you know**.
- [ ] **Scan report**: make one in English and one in **Malayalam** → open the PDF and the phone image on your phone:
      readable without zooming, nothing cut off. **Send on WhatsApp** opens WhatsApp and shows the file.
- [ ] **Rival alerts**: after a few days, Home → "Fresh reasons to call", and the morning Telegram message lists them
      once (no repeats).
- [ ] **Review**: review 20 leads with the keyboard only (A / S / X / Enter / U including one undo).
      Settings → Scoring → "Learn from your results" shows the progress bar.
- [ ] **Start with the computer**: restart your PC — NextLead starts in the tray.
- [ ] **Radar**: Settings → Radar → turn on **Ad checks**; on a lead press **Check ads now**; after a minute the ads line
      changes. For the UAE/UK, add words in New websites and press **Check now**.
- [ ] **Stock photos** (optional): turn it on; after Instagram audits of one niche, matches show side by side; your own
      branches are never flagged; nothing is pitched until **Confirm**.

## Daily work (steps 14–19)
- [ ] **CRM**: take one lead New → No answer ×2 → Interested → Meeting set → make a proposal (status becomes
      **Proposal sent**) → Won. Put another on **Not now** with a date; check it returns on that date as "Re-engage".
      Pick a reason when you mark someone Not interested.
- [ ] **Callback time**: in a call note type "call him after Diwali evening" — it shows the understood date and 6:00 pm
      before you save. Set a callback 15 minutes from now: a reminder pops up 10 minutes before (Snooze works).
- [ ] **Calendar**: Week view shows callbacks, to-dos and your Google calendar. Drag a callback to Friday →
      the lead's follow-up changes; **Undo move** works. Double-click an empty slot to add a to-do.
- [ ] **Notes**: make a "This week" page with 3 to-dos, two with `@tomorrow 4pm` / `@friday`. Both show on the
      Calendar; ticking one on the Calendar ticks it in the note. Type `@` + a lead name to link it.
- [ ] **Lead chat**: hold the mic (or F9) and say "Spoke to Dr Ravi, wants website, budget around 40k, call next
      Monday 11am" → chips Follow-up Mon 11:00, Interested, Budget ₹40,000 → tap Apply. Import a WhatsApp chat
      (Export chat → Without media).
- [ ] **Agent**: "Show me Interested leads I haven't called this week" (answers at once). "Set follow-up for <lead>
      tomorrow 4 pm and add a note: send price list" → approval card → Approve → then Recent actions → **Undo**.
      With two leads of the same name, it asks which one. "Send WhatsApp to all hot leads" → it prepares messages,
      you press Send.

## My mascot
- [ ] Settings → Appearance → **My mascot**: rename it, pick another shape and colour, move the sliders — the
      big preview changes at once. Try the state buttons (Thinking, Working, Done…), Nod and Celebrate.
- [ ] Poke it once (bounce), three times quickly (spin). Drag it to turn it round.
- [ ] Press **New**, make a second one, press **Use this one**. The corner buddy changes. Save it to a file with
      the download button and load it back with the upload button.
- [ ] Upload any simple SVG (an icon or logo outline) as a shape and move the eyes onto it.
- [ ] With an AI key: type "a smiling tooth with a crown" → **Draw with AI**. Without a key you get a plain message.
- [ ] Restart NextLead: it says hello with your follow-up count. Drag the corner buddy somewhere else; click it to chat.
- [ ] Ask the Agent something: it thinks, then shows a badge if a plan waits for you. Log a call (it nods), mark a
      lead Won (it celebrates). Start a search: on the Jobs page it is working.
- [ ] Switch **Show my mascot** off: the plain Agent button comes back.

## Setup guide (1.3.1)
- [ ] Settings → About & updates → **Open guide**: the setup opens again. On "Meet your buddy" type a name, pick
      a shape and a colour → **Keep this buddy** — the corner buddy changes.
- [ ] Home → Getting started shows "Approve your first leads on Review" and "Make the buddy yours", and an
      **Open guide** button.

## If something goes wrong
Settings → Data → **Open logs folder**, and send the newest log file.
