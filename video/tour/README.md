# NextLead product tour (source)

The screen-recorded tour of **NextLead 1.3** on the download page, in three narration languages:
`website/assets/video/nextlead-tour-{en,ml,hi}.mp4` (+ `.vtt` subtitles, poster `nextlead-tour.jpg`).
About 2:51 (English), 2:58 (Malayalam) and 3:04 (Hindi): 14 scenes and an end card.

How the 1.3 tour was made (working copies in `brag-output/v2`, which is git-ignored):
1. **Narration** — ElevenLabs `eleven_v4`, the same voices as 1.2: English "Mayur – Clear Indian English Narrator",
   Malayalam "Ajay – Engaging Malayalam tone", Hindi "Prashant – Warm, Clear Hindi Explainer". Scripts in
   `scripts13.json` (15 parts); one take per language in `voice13/`, cut at the 14 longest pauses by `voice13/split13.py`.
2. **Demo data** — made-up businesses only: `seed.cjs` (profile), `prep.cjs` (1.2: prices, deals, sequences, review
   insights) and `prep13.cjs` (1.3: Review queue, radar, a rival alert, timed callbacks, a "This week" note, lead chat,
   scan reports, the default buddy). `restore13.sh` puts the clean copy back before a take.
   `fakeai13.cjs` answers the agent's demo command the way a real model would; `fakeics13.cjs` is the owner's own calendar.
3. **Screen recording** — `record13.cjs` drives the real app (Playwright + Electron), scene by scene; phone numbers and
   QR codes are blurred and a cursor is drawn (`rec-lib.cjs`). `site13-shots.cjs` takes the download-page screenshots.
4. **Edit** — `gen-comp13.py` builds one HyperFrames project per language: trims, fits each scene to its narration
   (max 1.7× speed), chapter labels, zooms, the scan-report cut-in and the end card. `render13.sh` renders
   (`hyperframes render --quality high`), `finalize13.sh` encodes for the web (loudness −16 LUFS, poster) and
   `mkvtt13.py` writes the subtitles.

The 1.2 versions (`record.cjs`, `gen-comp.py`, `scripts.json`, `voice/` …) are kept for reference.

Music: "Happy Beats / Business Moves vol. 11" by ende.app (bundled with the /brag skill) — check its licence.
