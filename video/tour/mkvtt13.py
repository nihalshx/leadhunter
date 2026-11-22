# Subtitles for the 1.3 tour: each narration segment split into short lines, timed by length.
import json, re
S = json.load(open('scripts13.json'))
def ts(x):
    h = int(x // 3600); m = int(x % 3600 // 60); s = x % 60
    return f'{h:02d}:{m:02d}:{s:06.3f}'
def chunks(text, maxlen=78):
    parts = re.split(r'(?<=[.?!।:])\s+|(?<=—)\s+|\s+(?=—)', text)
    out = []
    for p in parts:
        p = p.strip()
        if not p: continue
        while len(p) > maxlen:
            cut = p.rfind(', ', 0, maxlen)
            if cut < 25: cut = p.rfind(' ', 0, maxlen)
            out.append(p[:cut + 1].strip()); p = p[cut + 1:].strip()
        out.append(p)
    # glue a lone dash piece to the next one
    merged = []
    for c in out:
        if merged and (merged[-1].endswith('—') or c.startswith('—')) and len(merged[-1]) + len(c) < maxlen: merged[-1] += ' ' + c
        else: merged.append(c)
    return merged
for lang in ['en', 'ml', 'hi']:
    t = json.load(open(f'timings13-{lang}.json'))['vo']
    cues = []
    for (start, dur), text in zip(t, S[lang]):
        cs = chunks(text); total = sum(len(c) for c in cs); at = start
        for c in cs:
            d = dur * len(c) / total
            cues.append((at, at + d - 0.02, c)); at += d
    with open(f'/home/user/leadhunter/website/assets/video/nextlead-tour-{lang}.vtt', 'w') as f:
        f.write('WEBVTT\n\n')
        for i, (a, b, c) in enumerate(cues, 1): f.write(f'{i}\n{ts(a)} --> {ts(b)}\n{c}\n\n')
    print(lang, len(cues), 'cues')
