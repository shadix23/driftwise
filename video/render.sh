#!/bin/zsh
# render.sh <Globe|Field> <out_dir> <frames: 1,50,90 | 1..345> [pct] [samples]
# Пример превью: ./render.sh Field /tmp/f 1,55,105 40 8 ; финал: ./render.sh Field frames/field 1..345 100 32
cd "$(dirname "$0")"
B=/Applications/Blender.app/Contents/MacOS/Blender
SC=$1; OUT=$2; FR=$3; PCT=${4:-100}; SMP=${5:-32}
EXPR="import bpy;s=bpy.context.scene;s.render.resolution_percentage=$PCT;s.eevee.taa_render_samples=$SMP;s.render.use_overwrite=False"
if [[ $FR == *..* ]]; then A=${FR%..*}; E=${FR#*..}; $B -b story.blend -S $SC --python-expr "$EXPR" -o "$OUT/####" -F PNG -s $A -e $E -a
else $B -b story.blend -S $SC --python-expr "$EXPR" -o "$OUT/####" -F PNG -f $FR; fi
