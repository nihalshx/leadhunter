#!/bin/bash
HF=/tmp/claude-0/-home-user-leadhunter/5878fe74-6f8f-5ed0-8b32-a2064cadf64a/scratchpad/hf/node_modules/.bin/hyperframes
cd /home/user/leadhunter/brag-output/v2
for l in en ml hi; do
  (cd comp13-$l && timeout 2400 $HF render --quality high --output ../out13-$l.raw.mp4 > ../render13-$l.log 2>&1) && echo "rendered $l" || echo "FAILED $l"
done
echo ALLDONE
