#!/bin/bash
set -e
cd /home/user/leadhunter/brag-output/v2
W=/home/user/leadhunter/website/assets/video
ffmpeg -y -v error -ss 0.1 -i out13-en.raw.mp4 -frames:v 1 -q:v 3 -vf scale=1600:-1 $W/nextlead-tour.jpg
for l in en ml hi; do
  ffmpeg -y -v error -i out13-$l.raw.mp4 -c:v libx264 -crf 24 -preset slow -pix_fmt yuv420p -tune stillimage \
    -af loudnorm=I=-16:TP=-1.5:LRA=11 -c:a aac -b:a 128k -ar 48000 -movflags +faststart $W/nextlead-tour-$l.mp4
  echo "$l $(ffprobe -v error -show_entries format=duration -of csv=p=0 $W/nextlead-tour-$l.mp4)s $(du -h $W/nextlead-tour-$l.mp4 | cut -f1)"
done
