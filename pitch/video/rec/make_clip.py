# Сырые кадры screencast (переменная частота) -> клип CFR 60 fps: python3 make_clip.py <имя> -> ../public/rec-<имя>.mp4
import json, os, sys, shutil, subprocess
name = sys.argv[1]; H = os.path.dirname(os.path.abspath(__file__)); FF = f'{H}/../node_modules/@remotion/compositor-darwin-arm64'
fr = json.load(open(f'{H}/raw/{name}/frames.json')); t0 = fr[0]['t']; fps = 60
seq = f'{H}/raw/{name}-seq'; shutil.rmtree(seq, ignore_errors=True); os.makedirs(seq)
n = int((fr[-1]['t'] - t0) * fps) + 1; j = 0
for i in range(n):
    t = t0 + i / fps
    while j + 1 < len(fr) and fr[j + 1]['t'] <= t: j += 1
    os.link(f"{H}/raw/{name}/{fr[j]['f']}", f'{seq}/{i:05d}.jpg')
os.makedirs(f'{H}/../public', exist_ok=True)
r = subprocess.run([f'{FF}/ffmpeg', '-hide_banner', '-y', '-framerate', str(fps), '-i', f'{seq}/%05d.jpg', '-c:v', 'libx264', '-crf', '15', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-g', '15', f'{H}/../public/rec-{name}.mp4'], capture_output=True, text=True, env={**os.environ, 'DYLD_LIBRARY_PATH': FF})
print(r.stderr[-300:]); shutil.rmtree(seq)
