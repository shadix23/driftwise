# Настройка кодирования сцены Edit (вызывает encode.sh). Переменные окружения: VARIANT=1080|720|webm, OUT=путь
import bpy, os
sc = bpy.context.scene
v = os.environ.get('VARIANT', '1080'); out = os.environ['OUT']
w, h = (1280, 720) if v == '720' else (1920, 1080)
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
seq = sc.sequence_editor
for s in (seq.strips if hasattr(seq, 'strips') else seq.sequences):
    try: s.transform.filter = 'BILINEAR'
    except Exception: pass
    try: s.fit_method = 'FIT'
    except Exception: pass
ims = sc.render.image_settings
try: ims.media_type = 'VIDEO'
except Exception: pass
ims.file_format = 'FFMPEG'
ff = sc.render.ffmpeg
if v == 'webm':
    ff.format = 'WEBM'; ff.codec = 'WEBM'
else:
    ff.format = 'MPEG4'; ff.codec = 'H264'
ff.constant_rate_factor = 'NONE'
# частые ключевые кадры для плавного scroll-scrub
ff.gopsize = 4 if v != 'webm' else 6
ff.use_max_b_frames = True; ff.max_b_frames = 0
ff.video_bitrate = {'1080': 5200, '720': 2600, 'webm': 3600}[v]
ff.maxrate = int(ff.video_bitrate * 1.6); ff.minrate = 0; ff.buffersize = 2 * ff.video_bitrate
ff.ffmpeg_preset = 'BEST'
ff.audio_codec = 'NONE'
sc.render.filepath = out
sc.render.use_file_extension = False
print('ENCODE', v, w, h, out)
