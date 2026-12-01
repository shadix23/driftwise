# Субтитры и отдельная дорожка голоса по раскладке ролика: out/layout.json + voice/voice.json
# -> ../DriftWise-pitch-video.srt, voice/voice-track.wav
import json, os, subprocess
H = os.path.dirname(os.path.abspath(__file__)); FF = f'{H}/node_modules/@remotion/compositor-darwin-arm64'; env = {**os.environ, 'DYLD_LIBRARY_PATH': FF}
L = json.load(open(f'{H}/out/layout.json')); V = {s['id']: s for s in json.load(open(f'{H}/voice/voice.json'))['segs']}
def tc(t): ms = int(round(t * 1000)); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
rows = []; place = []
for b in L['blocks']:
    if not b.get('voice'): continue
    t0 = round((b['start'] + b['vAt']) * 30) / 30; s = V[b['voice']]; place.append((s['file'], t0))
    for x in s['subs']: rows.append((t0 + x['a'], t0 + x['b'], x['text']))
with open(f'{H}/../DriftWise-pitch-video.srt', 'w') as f:
    for i, (a, b, t) in enumerate(rows, 1): f.write(f'{i}\n{tc(a)} --> {tc(b - .04)}\n{t}\n\n')
args = []; fl = []
for i, (p, t0) in enumerate(place): args += ['-i', f'{H}/public/{p}']; fl.append(f'[{i}]adelay={int(t0 * 1000)}:all=1[a{i}]')
fl.append(''.join(f'[a{i}]' for i in range(len(place))) + f'amix=inputs={len(place)}:normalize=0,apad=whole_dur={L["total"]:.3f}[o]')
r = subprocess.run([f'{FF}/ffmpeg', '-hide_banner', '-y', *args, '-filter_complex', ';'.join(fl), '-map', '[o]', '-ar', '48000', f'{H}/voice/voice-track.wav'], capture_output=True, text=True, env=env)
print('srt', len(rows), 'строк; voice-track', 'ok' if r.returncode == 0 else r.stderr[-400:])
