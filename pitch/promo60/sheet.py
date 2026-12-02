# Контактный лист: кадр каждого плана в момент t+0.8*d. python3 sheet.py video.mp4 out.jpg [frac]
import json, subprocess, sys, os
from PIL import Image, ImageDraw
FF = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'node_modules/@remotion/compositor-darwin-arm64')
env = dict(os.environ, DYLD_LIBRARY_PATH=FF)
src, out = sys.argv[1], sys.argv[2]; frac = float(sys.argv[3]) if len(sys.argv) > 3 else .8
TL = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src/timeline.json')))
W, H, cols = 480, 270, 4; shots = TL['shots']; rows = (len(shots) + cols - 1) // cols
S = Image.new('RGB', (cols * W, rows * (H + 22)), 'black'); d = ImageDraw.Draw(S)
for i, s in enumerate(shots):
    t = s['t'] + s['d'] * frac; tmp = f'/tmp/_sh{i}.png'
    subprocess.run([f'{FF}/ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', src, '-frames:v', '1', '-vf', f'scale={W}:{H}', tmp], env=env, check=True)
    x, y = (i % cols) * W, (i // cols) * (H + 22); S.paste(Image.open(tmp), (x, y + 22)); d.text((x + 4, y + 5), f"{i+1}. {s['id']} {s['t']:.1f}s +{s['d']}", fill='white')
S.save(out, quality=82); print(out)
