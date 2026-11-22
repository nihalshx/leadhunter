# Cut each narration take into its 15 parts at the 14 longest silences.
import subprocess, re, json
N = 15
out = {}
for lang in ['en', 'ml', 'hi']:
    r = subprocess.run(['ffmpeg','-i',f'{lang}.mp3','-af','silencedetect=noise=-40dB:d=0.3','-f','null','-'],capture_output=True,text=True).stderr
    st=[float(x) for x in re.findall(r'silence_start: ([0-9.]+)', r)]; en=[float(x) for x in re.findall(r'silence_end: ([0-9.]+)', r)]
    dur=float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f'{lang}.mp3'],capture_output=True,text=True).stdout)
    pairs=[(s,e) for s,e in zip(st,en) if s>0.5 and e<dur-0.3]
    pairs=sorted(sorted(pairs,key=lambda p:p[1]-p[0],reverse=True)[:N-1])
    print(lang, 'shortest cut gap', round(min(e-s for s,e in pairs),2))
    bounds=[0.0]+[x for p in pairs for x in p]+[dur]
    segs=[(bounds[i],bounds[i+1]) for i in range(0,len(bounds),2)]
    out[lang]=[]
    for i,(a,b) in enumerate(segs):
        a=max(0,a-0.05); b=min(dur,b+0.12)
        subprocess.run(['ffmpeg','-y','-v','error','-ss',str(a),'-to',str(b),'-i',f'{lang}.mp3','-ac','1','-ar','44100',f'{lang}-{i+1:02d}.wav'],check=True)
        out[lang].append(round(b-a,2))
slots=[round(max(out[l][i] for l in out)+0.9,1) for i in range(N)]
json.dump({'durations':out,'slots':slots,'total':round(sum(slots),1)},open('segments.json','w'),indent=1)
print(json.dumps(out)); print('total', round(sum(slots),1))
