# NextLead product tour (source)

The screen-recorded tour of NextLead 1.2 on the download page, in three narration languages:
`website/assets/video/nextlead-tour-{en,ml,hi}.mp4` (+ `.vtt` subtitles, poster `nextlead-tour.jpg`).
About 2:17 (English, Malayalam) and 2:27 (Hindi), 12 scenes and an end card.

How it was made (scripts here are copies of the working ones in `brag-output/v2`, which is git-ignored;
there the folders are called `clips12/`, `voice12/`, `comp12-<lang>/`):
1. **Narration** — ElevenLabs (`eleven_v4`): English "Mayur – Clear Indian English Narrator", Malayalam
   "Ajay – Engaging Malayalam tone", Hindi "Prashant – Warm, Clear Hindi Explainer". Scripts in
   `scripts.json` (13 parts); one full take per language in `voice/`, cut into the 13 parts by `voice/split.py`.
2. **Demo data** — `seed.cjs` builds a separate NextLead profile with made-up businesses only
   (`gen-media.cjs` makes the dated demo website and the Instagram posters); `prep.cjs` adds the 1.2 data
   (agency prices, won deals, follow-up sequences, review insights read from a local copy of a review page).
3. **Screen recording** — `record.cjs` drives the real app (Playwright + Electron) and records each scene with
   the Chrome screencast; phone numbers and scan-to-call QR codes are blurred and a cursor is drawn (`rec-lib.cjs`).
4. **Edit** — `gen-comp.py` builds one HyperFrames project per language: cuts, fits each scene to its
   narration (max 1.5× speed), adds chapter labels, zooms and the end card. Render with
   `npx hyperframes@0.9.70 render --quality high`, then `finalize.sh` (loudness −16 LUFS, poster, web encode)
   and `mkvtt.py` (subtitles).

Music: "Happy Beats / Business Moves vol. 11" by ende.app (bundled with the /brag skill) — check its licence.
