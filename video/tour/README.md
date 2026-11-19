# NextLead product tour (source)

The 2-minute screen-recorded tour on the download page, in three narration languages:
`website/assets/video/nextlead-tour-{en,ml,hi}.mp4` (+ `.vtt` subtitles, poster `nextlead-tour.jpg`).

How it was made:
1. **Narration** — ElevenLabs (`eleven_v4`): English "Mayur – Clear Indian English Narrator", Malayalam "Ajay",
   Hindi "Prashant". Scripts in `scripts.json`; full takes in `voice/`, cut into 12 scenes by `voice/split.py`.
2. **Demo data** — `seed.cjs` builds a separate NextLead profile with made-up businesses only
   (`gen-media.cjs` makes the dated demo website and the Instagram posters).
3. **Screen recording** — `record.cjs` drives the real app (Playwright + Electron) and records each scene with
   the Chrome screencast; phone numbers are blurred and a cursor is drawn (`rec-lib.cjs`).
4. **Edit** — `gen-comp.py` builds one HyperFrames project per language: trims, fits each scene to its
   narration (max 1.5× speed), adds chapter labels, zooms and the end card. Render with
   `npx hyperframes@0.9.70 render --quality high`, then `finalize.sh` (loudness −16 LUFS, poster, web encode).

Music: "Happy Beats / Business Moves vol. 11" by ende.app (bundled with the /brag skill) — check its licence.
