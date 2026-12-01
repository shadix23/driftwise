# Контактный лист ролика: python3 contact.py <video> <out.jpg> [шаг_с=4] [cols=6]
import os, subprocess, sys, tempfile
from PIL import Image, ImageDraw
H = os.path.dirname(os.path.abspath(__file__)); FF = f'{H}/node_modules/@remotion/compositor-darwin-arm64'; env = {**os.environ, 'DYLD_LIBRARY_PATH': FF}
src, out = sys.argv[1], sys.argv[2]; step = float(sys.argv[3]) if len(sys.argv) > 3 else 4; cols = int(sys.argv[4]) if len(sys.argv) > 4 else 6
dur = float(subprocess.run([f'{FF}/ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], capture_output=True, text=True, env=env).stdout)
ts = [round(step / 2 + i * step, 2) for i in range(int(dur / step))]; w, h = 384, 216; tmp = tempfile.mkdtemp()
rows = (len(ts) + cols - 1) // cols; S = Image.new('RGB', (cols * w, rows * (h + 20)), (20, 20, 30)); d = ImageDraw.Draw(S)
for i, t in enumerate(ts):
    p = f'{tmp}/{i}.png'; subprocess.run([f'{FF}/ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', src, '-frames:v', '1', '-s', f'{w}x{h}', p], env=env)
    x, y = i % cols * w, i // cols * (h + 20)
    if os.path.exists(p): S.paste(Image.open(p), (x, y + 20))
    d.text((x + 4, y + 4), f'{int(t // 60)}:{t % 60:04.1f}', fill=(230, 238, 242))
S.save(out, quality=82); print(out, len(ts), 'кадров, длительность', round(dur, 2))
