#!/bin/zsh
# Кодирует frames/field/*.png в видео для лендинга (встроенный кодек Blender, ffmpeg не нужен).
# ./encode.sh  -> app/public/landing/story-1080.mp4, story-720.mp4, story-1080.webm, story-poster.jpg, story-segments.json
cd "$(dirname "$0")"
B=/Applications/Blender.app/Contents/MacOS/Blender
DST=../app/public/landing
mkdir -p out "$DST"
for V in 1080 720 webm; do
  EXT=mp4; [[ $V == webm ]] && EXT=webm
  NAME=story-$V.$EXT; [[ $V == webm ]] && NAME=story-1080.webm
  rm -f out/raw-$NAME
  VARIANT=$V OUT=$PWD/out/raw-$NAME $B -b story.blend -S Edit -P encode_setup.py -a > out/encode-$V.log 2>&1
  if [[ $EXT == mp4 ]]; then python3 faststart.py out/raw-$NAME $DST/$NAME; else cp out/raw-$NAME $DST/$NAME; fi
done
sips -s format jpeg -s formatOptions 82 frames/field/0001.png --out $DST/story-poster.jpg > /dev/null
cp segments.json $DST/story-segments.json
ls -la $DST/story-*
