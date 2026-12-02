#!/bin/bash
# Пересборка питч-ролика DriftWise. Голос: положи дубль ElevenLabs в voice/eleven-full.mp3 (иначе временный голос macOS).
# ./build.sh [--preview]  -> ../DriftWise-pitch-video.mp4 (+ .srt, контактный лист, voice/voice-track.wav)
set -e; cd "$(dirname "$0")"
FF=node_modules/@remotion/compositor-darwin-arm64; export DYLD_LIBRARY_PATH=$FF
[ -d node_modules ] || npm install
[ -f public/rec-app.mp4 ] || { (cd rec && node record.mjs app && node record.mjs gh && python3 make_clip.py app && python3 make_clip.py gh && cp events-*.json ../src/); }
python3 build_voice.py
npx esbuild src/dump-layout.ts --bundle --platform=node --format=esm --loader:.json=json --outfile=out/dump-layout.mjs --log-level=warning
node out/dump-layout.mjs > out/layout.json
python3 -c "import json;t=json.load(open('out/layout.json'))['total'];print('длительность',round(t,2),'с');assert t<=119.0,'длиннее 1:59, сократи паузы или текст'"
if [ "$1" = "--preview" ]; then OUT=out/preview.mp4; EXTRA="--scale=0.5 --crf=26"; else OUT=../DriftWise-pitch-video.mp4; EXTRA="--crf=16"; fi
npx remotion render src/index.ts Pitch out/master.mp4 $EXTRA --concurrency=3 --offthreadvideo-cache-size-in-bytes=2000000000 --pixel-format=yuv420p --audio-codec=aac --audio-bitrate=192k 2>&1 | grep -v -E "^Rendered|^Encoded|━" | tail -3
# Remotion пишет yuvj420p (full range): перекодируем в yuv420p tv range для плееров и площадок; голос уже -16 LUFS (build_voice.py)
$FF/ffmpeg -v error -y -i out/master.mp4 -vf "scale=out_range=tv:out_color_matrix=bt709,format=yuv420p" -c:v libx264 -preset slow -crf 21 -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a copy -movflags +faststart $OUT
[ "$1" = "--preview" ] || $FF/ffmpeg -v error -y -i out/master.mp4 -vf "scale=1280:720:out_range=tv:out_color_matrix=bt709,format=yuv420p" -c:v libx264 -preset slow -crf 27 -maxrate 1500k -bufsize 3000k -color_range tv -colorspace bt709 -c:a aac -b:a 128k -movflags +faststart ../DriftWise-pitch-video-phone.mp4
python3 make_srt.py
python3 contact.py $OUT ${OUT%.mp4}-contact.jpg 4 6
$FF/ffprobe -v error -show_entries format=duration,size:stream=codec_name,width,height,pix_fmt,color_range,r_frame_rate,sample_rate,channels -of compact $OUT
