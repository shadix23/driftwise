# Голос: voice/eleven-full.(mp3|wav) режется на 10 фраз из voice/script.json по тексту: границы абзацев
# подбираются среди пауз под длину текста (DP), паузы внутри абзаца привязываются к концам предложений (субтитры).
# Если файла нет, временный голос macOS Milena (только для тайминга). Выход: voice/segNN.wav, voice/voice.json
import json, re, subprocess, glob, os, sys
H = os.path.dirname(os.path.abspath(__file__)); V = f'{H}/voice'; P = f'{H}/public/voice'; os.makedirs(P, exist_ok=True)
FF = f'{H}/node_modules/@remotion/compositor-darwin-arm64'
def ff(*a): return subprocess.run([f'{FF}/ffmpeg', '-hide_banner', '-y', *a], capture_output=True, text=True, env={**os.environ, 'DYLD_LIBRARY_PATH': FF})
def dur(p):
    r = subprocess.run([f'{FF}/ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p], capture_output=True, text=True, env={**os.environ, 'DYLD_LIBRARY_PATH': FF}); return float(r.stdout.strip())
S = json.load(open(f'{V}/script.json'))
src = (glob.glob(f'{V}/eleven-full.*') or [None])[0]
for f in glob.glob(f'{P}/seg*.wav'): os.remove(f)
TEMPO = 1.025  # ускорение дубля без смены высоты (atempo), не больше 1.04
def n(t): return len(re.sub(r'[^\wё]', '', t.lower()))
def align(sil, total):
    """Разметка по тексту: 9 границ абзацев выбираются среди пауз так, чтобы темп речи каждого абзаца
    совпадал с длиной его текста (DP). Затем паузы внутри абзаца привязываются к концам предложений."""
    import math
    C = [n(x['tts']) for x in S]; K = len(S)
    st = sil[0][1] if sil and sil[0][0] < 0.05 else 0.0
    en = sil[-1][0] if sil and sil[-1][1] > total - 0.05 else total
    P = [x for x in sil if st + .3 < x[0] and x[1] < en - .3]; N = len(P); rate = sum(C) / (en - st)
    cost = lambda a, b, k: math.log(max(b - a, .1) / (C[k] / rate)) ** 2
    INF = 1e9; dp = [[INF] * N for _ in range(K)]; bk = [[0] * N for _ in range(K)]
    for j in range(N): dp[0][j] = cost(st, P[j][0], 0)
    for k in range(1, K - 1):
        for j in range(N):
            for i in range(j):
                c = dp[k - 1][i] + cost(P[i][1], P[j][0], k)
                if c < dp[k][j]: dp[k][j], bk[k][j] = c, i
    j = min(range(N), key=lambda j: dp[K - 2][j] + cost(P[j][1], en, K - 1)); ch = [j]
    for k in range(K - 2, 0, -1): ch.append(bk[k][ch[-1]])
    ch = ch[::-1]; b = [st] + [x for j in ch for x in P[j]] + [en]
    res = []
    for k in range(K):
        a, e = b[2 * k], b[2 * k + 1]; txt = S[k]['tts']
        ends = []; cum = 0
        for m in re.finditer(r'[.:?,!]\s', txt): ends.append(n(txt[:m.start() + 1]))
        anchors = [(0, a)]; last = 0
        for q in [x for x in P if a + .2 < x[0] < e - .2]:
            exp = (q[0] - a) / (e - a) * C[k]
            cand = [c for c in ends if c > last]
            if not cand: continue
            c = min(cand, key=lambda c: abs(c - exp)); last = c; anchors += [(c, q[0]), (c, q[1])]
        anchors.append((C[k], e)); res.append((a, e, anchors))
    return res
def at(anchors, c):
    for (c0, t0), (c1, t1) in zip(anchors, anchors[1:]):
        if c0 <= c <= c1: return t0 if c1 == c0 else t0 + (c - c0) / (c1 - c0) * (t1 - t0)
    return anchors[-1][1]
LEAD, TAIL = .06, .12
if src:
    ff('-i', src, '-ac', '1', '-ar', '48000', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=9', f'{V}/full.wav')
    r = ff('-i', f'{V}/full.wav', '-af', 'silencedetect=noise=-40dB:d=0.12', '-f', 'null', '-')
    st = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r.stderr)]; en = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r.stderr)]
    total = dur(f'{V}/full.wav'); sil = list(zip(st, en + [total] * (len(st) - len(en))))
    AL = align(sil, total); SUBT = []
    for i, (a, b, anc) in enumerate(AL):
        a0 = max(0, a - LEAD)
        ff('-i', f'{V}/full.wav', '-af', f'atrim={a0:.3f}:{b + TAIL:.3f},asetpts=PTS-STARTPTS,atempo={TEMPO}', '-ar', '48000', f'{P}/seg{i + 1:02d}.wav')
        txt = S[i]['tts']; print(f"{S[i]['id']:8s} {a:7.2f}-{b:7.2f} ({b - a:5.2f} c) якоря {[(c, round(t - a, 2)) for c, t in anc[1:-1:2]]} из {len(txt)}")
        # субтитры: начало и конец каждой строки по якорям (паузы на концах предложений)
        # конец строки = последнее слово строки, найденное в тексте озвучки (цифры строки -> слова диктора)
        W = {'driftwise': 'дрифтвайз', '94%': 'процента', '101': 'одного', '83': 'трёх', 'kml': 'кей-эм-эл', '0,05': 'пять'}
        low = txt.lower(); ends_c = []; pos = 0
        for line in S[i]['sub'][:-1]:
            w = re.sub(r'[.,:;!?]+$', '', line.split()[-1].lower()); w = W.get(w, w)
            k = low.find(w, pos); assert k >= 0, (S[i]['id'], w); pos = k + len(w); ends_c.append(n(txt[:pos]))
        subs = []; bnd = [0] + ends_c + [n(txt)]
        for line, c0, c1 in zip(S[i]['sub'], bnd, bnd[1:]):
            subs.append({'text': line, 'a': round((at(anc, c0) - a0) / TEMPO, 3), 'b': round((at(anc, c1) - a0) / TEMPO, 3)})
        SUBT.append(subs)
    kind = 'eleven'
else:
    for i, s in enumerate(S):
        subprocess.run(['say', '-v', 'Milena', '-r', '200', '--file-format=WAVE', '--data-format=LEI16@48000', '-o', f'{P}/seg{i + 1:02d}.wav', s['tts']])
    kind = 'placeholder-milena'
out = []
for i, s in enumerate(S):
    p = f'{P}/seg{i + 1:02d}.wav'; d = dur(p)
    if kind == 'eleven': subs = SUBT[i]
    else:
        L = [len(x) + 6 for x in s['sub']]; T = sum(L); t = 0; subs = []
        for x, l in zip(s['sub'], L): subs.append({'text': x, 'a': round(t / T * d, 3), 'b': round((t + l) / T * d, 3)}); t += l
    out.append({'id': s['id'], 'file': f'voice/seg{i + 1:02d}.wav', 'dur': round(d, 3), 'subs': subs})
tot = sum(o['dur'] for o in out); ch = sum(len(x['tts']) for x in S)
for o, x in zip(out, S):
    r = (o['dur'] / tot) / (len(x['tts']) / ch)
    if not .65 < r < 1.5: print('!! проверь нарезку фразы', o['id'], 'отношение', round(r, 2))
json.dump({'kind': kind, 'segs': out}, open(f'{V}/voice.json', 'w'), ensure_ascii=False, indent=1)
print(kind, [(o['id'], o['dur']) for o in out], 'sum', round(sum(o['dur'] for o in out), 1))
