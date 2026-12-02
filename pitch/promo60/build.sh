#!/bin/bash
# Пересборка DriftWise promo 60 с: звук -> рендер Remotion -> сведение и перекодирование (H.264 yuv420p tv, AAC, -15 LUFS).
set -e; cd "$(dirname "$0")"
FF=node_modules/@remotion/compositor-darwin-arm64; export DYLD_LIBRARY_PATH=$FF
OUT=..; T=$(python3 -c "import json;print(json.load(open('src/timeline.json'))['total'])")
[ "$1" = "--skip-render" ] || { python3 audio/make_audio.py; npx remotion render src/index.ts Promo60 out/video-raw.mp4 --muted --crf=14; }
V="-vf scale=out_range=tv:out_color_matrix=bt709,format=yuv420p -c:v libx264 -preset slow -crf 18 -profile:v high -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart"
enc() { $FF/ffmpeg -hide_banner -v error -y -i out/video-raw.mp4 -i public/audio/$1.wav -map 0:v -map 1:a -t $T $V \
  -af "loudnorm=I=$2:TP=-1.5:LRA=11" -ar 48000 -c:a aac -b:a 192k "$3"; }
enc mix -15 $OUT/DriftWise-promo-60.mp4
enc sfx-only -13 $OUT/DriftWise-promo-60-sfx-only.mp4
$FF/ffmpeg -hide_banner -v error -y -i $OUT/DriftWise-promo-60.mp4 -vf scale=1280:720:flags=lanczos,format=yuv420p -c:v libx264 -preset slow -crf 26 -maxrate 2.2M -bufsize 4M -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 128k -movflags +faststart $OUT/DriftWise-promo-60-phone.mp4
python3 sheet.py $OUT/DriftWise-promo-60.mp4 $OUT/DriftWise-promo-60-contact.jpg
echo done
