#!/bin/sh
# Usage: tools/finish-video.sh ~/Downloads/shesh-demo.webm [start_seconds] [end_seconds]
# Produces ~/Downloads/shesh-demo.mp4: H.264 + AAC, loudness-normalised for YouTube, capped at 3:00.
set -e
IN="${1:-$HOME/Downloads/shesh-demo.webm}"; SS="${2:-0}"; TO="${3:-180}"
OUT="$HOME/Downloads/shesh-demo.mp4"
ffmpeg -hide_banner -loglevel warning -y -ss "$SS" -to "$TO" -i "$IN" \
  -vf "fps=30,scale='min(1920,iw)':-2:flags=lanczos,format=yuv420p" \
  -c:v libx264 -preset medium -crf 20 \
  -af "highpass=f=80,afftdn=nf=-25,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000" \
  -c:a aac -b:a 192k -movflags +faststart -t 180 "$OUT"
ffprobe -v error -show_entries format=duration -of csv=p=0 "$OUT" | awk '{printf "Wrote %s (%.0f s)\n", "'"$OUT"'", $1}'
