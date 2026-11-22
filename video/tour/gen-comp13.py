import json, os, shutil, subprocess
V = os.path.dirname(os.path.abspath(__file__))
SEG = json.load(open(f'{V}/voice13/segments.json'))['durations']
import subprocess as _sp
def _dur(n): return float(_sp.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{V}/clips13/s{n:02d}.mp4'],capture_output=True,text=True).stdout)
NS = 14
ZOOM13 = {6: [(1.0, 8.6, 1.55, 72, 48)], 7: [(2.0, 15.5, 1.7, 26, 52)], 8: [(1.2, 19.0, 1.6, 26, 58)], 10: [(0.6, 8.0, 1.45, 48, 22)],
          11: [(4.5, 15.0, 1.4, 34, 34)], 12: [(7.2, 12.8, 2.1, 97, 95)]}
CUTS = {n: [(0.4, round(_dur(n) - 0.3, 2))] for n in range(1, NS + 1)}
CUTS.update(CUTS_OVERRIDE) if 'CUTS_OVERRIDE' in globals() else None
LABEL = {1: "Home · today's plan", 2: 'Find businesses on Google Maps', 3: 'Review · one key per lead', 4: 'Problems with proof', 5: 'Competitors & review insights',
         6: 'Free scan report', 7: 'Callback time from your words', 8: 'Lead chat · tap to apply', 9: 'Calendar · drag to reschedule', 10: 'Notes · to-dos on the calendar',
         11: 'AI agent · approve & undo', 12: 'Pipeline · deal won', 13: 'Your own buddy', 14: 'Free AI · automatic backups'}
# punch-in zooms: scene → list of (base-clip time from, to, scale, origin x%, origin y%)
ZOOM = ZOOM13 if 'ZOOM13' in globals() else {}
# a picture cut in over the clip: scene → (base-clip time from, file)
STILL = {6: (9.0, 'scan13-ml.jpg')}
OUTRO = 7.0
def build(lang):
    out = f'{V}/comp13-{lang}'; shutil.rmtree(out, ignore_errors=True)
    shutil.copytree('/home/user/leadhunter/brag-output/composition', out, ignore=shutil.ignore_patterns('.hyperframes', 'compositions', 'voiceover.mp3', 'transcript.json', 'index.html'))
    os.makedirs(f'{out}/assets/clips'); os.makedirs(f'{out}/assets/vo'); os.makedirs(f'{out}/compositions')
    shutil.copy('/home/user/leadhunter/brag-output/composition/compositions/s9.html', f'{out}/compositions/outro.html')
    t = 0.0; clips = []; labels = []; vos = []; zooms = []; stills = []
    for n in range(1, NS + 1):
        base = sum(b - a for a, b in CUTS[n]); seg = SEG[lang][n - 1]
        slot = round(max(seg + 0.6, base / 1.7), 2); rate = base / slot
        shutil.copy(f'{V}/clips13/s{n:02d}.mp4', f'{out}/assets/clips/s{n:02d}.mp4')
        shutil.copy(f'{V}/voice13/{lang}-{n:02d}.wav', f'{out}/assets/vo/{n:02d}.wav')
        start = t
        for k, (a, b) in enumerate(CUTS[n]):
            d = round((b - a) / rate, 3)
            clips.append(dict(id=f'v{n}{"abc"[k]}', n=n, start=round(start, 3), dur=d, mstart=a, rate=round(rate, 4)))
            start += d
        labels.append(dict(n=n, start=round(t, 3), dur=slot, text=LABEL[n]))
        vos.append(dict(n=n, start=round(t + 0.25, 3), dur=seg))
        for (za, zb, s, ox, oy) in ZOOM.get(n, []):
            # base-clip time → film time (cuts are contiguous in base time)
            def film(x):
                acc = 0.0
                for a, b in CUTS[n]:
                    if x <= acc + (b - a): return t + x / rate
                    acc += b - a
                return t + slot
            zooms.append(dict(n=n, a=round(film(za), 3), b=round(film(zb), 3), s=s, ox=ox, oy=oy))
        if n in STILL:
            x, f = STILL[n]; a0 = CUTS[n][0][0]
            st = round(t + (x - a0) / rate, 3)
            shutil.copy(f'{V}/{f}', f'{out}/assets/{f}')
            stills.append(dict(n=n, start=st, dur=round(t + slot - st, 3), f=f))
        t += slot
    total = round(t + OUTRO, 2)
    vids = '\n'.join(f'''      <div class="vw" id="w{c['id']}"><video id="{c['id']}" class="clip" data-start="{c['start']}" data-duration="{c['dur']}" data-media-start="{c['mstart']}" data-playback-rate="{c['rate']}" data-track-index="1" muted playsinline src="assets/clips/s{c['n']:02d}.mp4"></video></div>''' for c in clips)
    stl = '\n'.join(f'''      <div class="still clip" id="st{x['n']}" data-start="{x['start']}" data-duration="{x['dur']}" data-track-index="5"><div class="still-card"><img src="assets/{x['f']}" /></div></div>''' for x in stills)
    labs = '\n'.join(f'''      <div class="lab clip" id="lab{l['n']}" data-start="{l['start']}" data-duration="{l['dur']}" data-track-index="2"><span class="lab-in"><i></i>{l['text']}</span></div>''' for l in labels)
    aud = '\n'.join(f'''      <audio id="vo{v['n']}" class="clip" data-start="{v['start']}" data-duration="{v['dur']}" data-track-index="3" data-volume="1" src="assets/vo/{v['n']:02d}.wav"></audio>''' for v in vos)
    tw = []
    for l in labels:
        tw.append(f"tl.fromTo('#lab{l['n']} .lab-in', {{ opacity: 0, y: 16 }}, {{ opacity: 1, y: 0, duration: 0.45, ease: 'expo.out' }}, {l['start'] + 0.35});")
        tw.append(f"tl.to('#lab{l['n']} .lab-in', {{ opacity: 0, duration: 0.25, ease: 'power2.in' }}, {round(l['start'] + l['dur'] - 0.4, 3)});")
    for x in stills:
        tw.append(f"tl.fromTo('#st{x['n']}', {{ opacity: 0 }}, {{ opacity: 1, duration: 0.4, ease: 'power2.out' }}, {x['start']});")
        tw.append(f"tl.fromTo('#st{x['n']} .still-card', {{ y: 260, scale: 0.92 }}, {{ y: 0, scale: 1, duration: 0.7, ease: 'expo.out' }}, {x['start']});")
        tw.append(f"tl.to('#st{x['n']} img', {{ y: -84, duration: {max(1.0, x['dur'] - 1.6)}, ease: 'power1.inOut' }}, {round(x['start'] + 1.0, 3)});")
    for z in zooms:
        for c in clips:
            if c['n'] != z['n']: continue
            sel = f"#w{c['id']}"
            tw.append(f"tl.set('{sel}', {{ transformOrigin: '{z['ox']}% {z['oy']}%' }}, 0);")
            tw.append(f"tl.fromTo('{sel}', {{ scale: 1 }}, {{ scale: {z['s']}, duration: 0.9, ease: 'power2.inOut' }}, {z['a']});")
            tw.append(f"tl.to('{sel}', {{ scale: 1, duration: 0.8, ease: 'power2.inOut' }}, {round(max(z['a'] + 1.0, z['b'] - 0.8), 3)});")
    html = f'''<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="assets/gsap.min.js"></script>
    <style>
      @font-face {{ font-family: 'Plus Jakarta Sans'; src: url('assets/fonts/pjs-500.woff2') format('woff2'); font-weight: 500; }}
      @font-face {{ font-family: 'Plus Jakarta Sans'; src: url('assets/fonts/pjs-600.woff2') format('woff2'); font-weight: 600; }}
      @font-face {{ font-family: 'Plus Jakarta Sans'; src: url('assets/fonts/pjs-700.woff2') format('woff2'); font-weight: 700; }}
      @font-face {{ font-family: 'Plus Jakarta Sans'; src: url('assets/fonts/pjs-800.woff2') format('woff2'); font-weight: 800; }}
      :root {{ --ground: #f6f6f7; --ink: #0b0b0c; --ink-2: #2a2a2e; --muted: #5f5f67; --line: #e6e6ea; }}
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1920px; height: 1080px; overflow: hidden; background: #fff; font-family: 'Plus Jakarta Sans', sans-serif; }}
      #bg {{ position: absolute; inset: 0; background: #fff; }}
      .vw {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; overflow: hidden; }}
      .vw video {{ position: absolute; left: 0; top: 0; width: 1920px; height: 1080px; object-fit: contain; }}
      .still {{ position: absolute; inset: 0; z-index: 15; background: rgba(11,11,12,.55); display: flex; justify-content: center; align-items: flex-start; padding-top: 60px; }}
      .still-card {{ width: 640px; height: 900px; overflow: hidden; border-radius: 22px; background: #fff; box-shadow: 0 40px 100px -30px rgba(0,0,0,.7); }}
      .still-card img {{ width: 640px; display: block; }}
      .lab {{ position: absolute; left: 0; right: 0; bottom: 56px; display: flex; justify-content: center; z-index: 20; }}
      .lab-in {{ display: inline-flex; align-items: center; gap: 14px; padding: 16px 30px; border-radius: 999px; background: rgba(11,11,12,.92); color: #fff; font-size: 32px; font-weight: 700; letter-spacing: -0.01em; box-shadow: 0 20px 50px -18px rgba(0,0,0,.55); }}
      .lab-in i {{ width: 12px; height: 12px; border-radius: 50%; background: #34d399; display: inline-block; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{total}" data-width="1920" data-height="1080">
      <div id="bg"></div>
{vids}
{stl}
{labs}
      <div id="s9" data-composition-id="s9" data-composition-src="compositions/outro.html" data-start="{round(t, 3)}" data-duration="{OUTRO}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>
{aud}
      <audio id="vo15" class="clip" data-start="{round(t + 0.15, 3)}" data-duration="{SEG[lang][14]}" data-track-index="3" data-volume="1" src="assets/vo/15.wav"></audio>
      <audio id="music" class="clip" data-start="0" data-duration="{total}" data-track-index="4" data-volume="0.09" data-fade-in="1.5" data-fade-out="3" src="assets/music/bed.mp3"></audio>
    </div>
    <script>
      window.__timelines = window.__timelines || {{}};
      const tl = gsap.timeline({{ paused: true }});
      {chr(10).join('      ' + x for x in tw)}
      window.__timelines["main"] = tl;
    </script>
  </body>
</html>
'''
    shutil.copy(f'{V}/voice13/{lang}-15.wav', f'{out}/assets/vo/15.wav')
    open(f'{out}/index.html', 'w').write(html)
    # the outro scene's timings were for 7.7 s; keep its own slot
    s = open(f'{out}/compositions/outro.html').read().replace('data-duration="7.7"', f'data-duration="{OUTRO}"')
    open(f'{out}/compositions/outro.html', 'w').write(s)
    json.dump({'vo': [[v['start'], v['dur']] for v in vos] + [[round(t + 0.15, 3), SEG[lang][14]]], 'total': total}, open(f'{V}/timings13-{lang}.json', 'w'))
    print(lang, 'total', total, 'slots', [l['dur'] for l in labels])
for lang in ['en', 'ml', 'hi']: build(lang)
