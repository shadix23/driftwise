# Музыка (своя, синтез numpy, 120 BPM) и звуковые эффекты для DriftWise promo60.
# python3 audio/make_audio.py -> public/audio/{music,sfx}.wav  (48 кГц, стерео)
import json, numpy as np, wave, subprocess, os
R = 48000; ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL = json.load(open(f'{ROOT}/src/timeline.json')); TOTAL = TL['total']; B = 60 / TL['bpm']
N = int(R * (TOTAL + 0.5)); rng = np.random.default_rng(7)
def t_(d): return np.arange(int(R * d)) / R
def _f(x, H):  # фильтр в частотной области с АЧХ Баттерворта (scipy на этом Mac сломан)
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / R) + 1e-6; return np.fft.irfft(X * H(f), n)
def lp(x, fc, o=2): return _f(x, lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o)))
def hp(x, fc, o=2): return _f(x, lambda f: 1 / np.sqrt(1 + (fc / f) ** (2 * o)))
def bp(x, a, b, o=2): return _f(x, lambda f: 1 / np.sqrt(1 + (f / b) ** (2 * o)) / np.sqrt(1 + (a / f) ** (2 * o)))
def add(buf, x, at, g=1.0, pan=0.0, atk=.008):
    i = int(at * R); j = min(len(buf), i + len(x)); x = x[: j - i] * g
    na = min(len(x), int(atk * R))
    if na > 1: x = x.copy(); x[:na] *= np.linspace(0, 1, na) if x.ndim == 1 else np.linspace(0, 1, na)[:, None]
    if x.ndim == 1: buf[i:j, 0] += x * (1 - pan) ** .5 if pan > 0 else x; buf[i:j, 1] += x * (1 + pan) ** .5 if pan < 0 else x
    else: buf[i:j] += x
def note(m): return 440 * 2 ** ((m - 69) / 12)
# --- инструменты
def kick():
    t = t_(.42); f = 45 + 75 * np.exp(-t * 28); ph = 2 * np.pi * np.cumsum(f) / R
    return np.sin(ph) * np.exp(-t * 7.5) + lp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 300) * .15
def hat(dec=55):
    t = t_(.09); return hp(rng.standard_normal(len(t)), 7000) * np.exp(-t * dec) * .35
def clap():
    t = t_(.25); n = bp(rng.standard_normal(len(t)), 900, 4000) * np.exp(-t * 18)
    env = np.ones_like(t); env[: int(.012 * R)] = 0.6; return n * env * .45
def saw(f, d, det=0.0):
    t = t_(d); return 2 * ((t * f * (1 + det)) % 1) - 1
def pad(ch, d):
    x = sum(saw(note(m), d, dt) for m in ch for dt in (-.004, .004)) / (2 * len(ch))
    x = lp(x, 1400, 2); t = t_(d); a = np.minimum(1, t / .6) * np.minimum(1, (d - t) / .5)
    return x * a
def bass(m, d):
    t = t_(d); x = saw(note(m), d) * .6 + np.sin(2 * np.pi * note(m) * t) * .6
    return lp(x, 380, 2) * np.exp(-t * 3.2) * np.minimum(1, t / .005)
def pluck(m, d=.35):
    t = t_(d); x = (np.sin(2 * np.pi * note(m) * t) + .3 * np.sin(4 * np.pi * note(m) * t)) * np.exp(-t * 9)
    return x * np.minimum(1, t / .003)
# --- аранжировка: такт 2 с, аккорд на 2 такта (4 с). Am F C G / Dm F Am G
CH = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]]; CH2 = [[50, 57, 65], [53, 57, 60], [57, 60, 64], [55, 59, 62]]
ROOTS = [33, 29, 36, 31]; ROOTS2 = [38, 29, 33, 31]
mus = np.zeros((N, 2)); drums = np.zeros((N, 2)); side = np.ones(N)
def sec(t):  # уровень секций
    if t < 1.5: return 'intro'
    if t < 10: return 'build'
    if 23.5 <= t < 24: return 'gap'
    if 35.5 <= t < 45.5: return 'soft'
    if t >= 54: return 'outro'
    return 'full'
nb = int(TOTAL / B)
for b in range(nb):
    t = b * B; s = sec(t); ci = (b // 8) % 4; useB = 35.5 <= t < 45.5
    ch = (CH2 if useB else CH)[ci]; rt = (ROOTS2 if useB else ROOTS)[ci]
    if b % 8 == 0 and s != 'gap' and t < 56: add(mus, pad(ch, 6.6 if abs(t - 52) < 1e-6 else 4.2), t, .55 if s != 'intro' else .35)
    if s in ('full', 'soft') or (s == 'build' and t >= 3):
        if s == 'full' or (s == 'build' and t >= 8) or s == 'soft' and b % 2 == 0:
            add(drums, kick(), t, .9, atk=.002); i0 = int(t * R); duck = .35 + .65 * (t_(.3) / .3) ** .7; side[i0:i0 + len(duck)] = np.minimum(side[i0:i0 + len(duck)], duck[:len(side[i0:i0 + len(duck)])])
        add(drums, hat(), t + B / 2, .5 if s != 'soft' else .35, .3)
        if s == 'full': add(drums, hat(80), t + B / 4, .18, -.3); add(drums, hat(80), t + 3 * B / 4, .18, -.3)
        if b % 2 == 1 and s == 'full': add(drums, clap(), t, .55)
    if s in ('full', 'build') and t >= 3:
        for k in (0, 1): add(mus, bass(rt + (12 if (b + k) % 4 == 3 else 0), B / 2), t + k * B / 2, .75 if s == 'full' else .45)
    if s in ('full', 'soft') or (s == 'build' and t >= 5.5):
        arp = [ch[0] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 24]
        for k in range(2): add(mus, pluck(arp[(b * 2 + k) % 4]), t + k * B / 2, .16, .4 if k else -.4)
mus[:, 0] *= side[: N]; mus[:, 1] *= side[: N]
# ветер-шум в интро и на облаке
wn = lp(rng.standard_normal(N), 700) * .5; wenv = np.zeros(N)
for a, b2, g in [(0, 3.0, .5), (3.0, 8.0, .25), (12, 15, .35)]:
    i, j = int(a * R), int(b2 * R); wenv[i:j] = g * np.sin(np.linspace(0, np.pi, j - i))
mus[:, 0] += wn * wenv; mus[:, 1] += np.roll(wn, 900) * wenv
music = mus + drums
# тишина 0,5 с перед главной цифрой (23,5-24 с)
gap = np.ones(N); g0, g1 = int(23.5 * R), int(24 * R); r = int(.03 * R)
gap[g0:g1] = .04; gap[g0 - r:g0] = np.linspace(1, .04, r); ru = int(.015 * R); gap[g1:g1 + ru] = np.linspace(.04, 1, ru); music *= gap[:, None]
# мягкий спад в конце
fade = np.zeros(N); fi = int(55.0 * R); fe = int((TOTAL - .1) * R); fade[:fi] = 1; fade[fi:fe] = np.linspace(1, 0, fe - fi) ** 1.5; music *= fade[:, None]
# --- эффекты
def click(g=1, f=2400):
    t = t_(.03); return (np.sin(2 * np.pi * f * t) * np.exp(-t * 260) + hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 500) * .5) * g
def tick(): return click(.5, 1800)
def whoosh(d=.55, up=True):
    t = t_(d); n = rng.standard_normal(len(t)); out = np.zeros_like(t); seg = 256
    for i in range(0, len(t), seg):
        k = i / len(t); fc = 300 + (3500 if up else 2500) * (k if up else 1 - k)
        out[i:i + seg] = bp(n[max(0, i - 2048):i + seg], fc * .6, fc * 1.4)[-len(n[i:i + seg]):]
    env = np.sin(np.pi * np.minimum(1, t / d)) ** 2; return out * env * .8
def thud():
    t = t_(.5); f = 38 + 50 * np.exp(-t * 18); return (np.sin(2 * np.pi * np.cumsum(f) / R) * np.exp(-t * 6) + lp(rng.standard_normal(len(t)), 500) * np.exp(-t * 30) * .3) * 1.1
def tone(m, d=.4):
    t = t_(d); return np.sin(2 * np.pi * note(m) * t) * np.exp(-t * 7) * np.minimum(1, t / .004) * .5
sfx = np.zeros((N, 2)); S = {s['id']: s['t'] for s in TL['shots']}
E = []  # (время, звук, громкость)
E += [(S['n101'], thud(), 1.0), (S['drone-wind'] + .15, whoosh(.7), .55)]
E += [(S['plate-cloud'] + .17 + i * .25, tick(), .8) for i in range(5)]
E += [(S['idea'], thud(), .6), (S['idea'] + 1.0, thud(), .8)]
E += [(S['crop-foci'] + .25 + i * .5, click(), .9) for i in range(3)]
E += [(S['crop-cloud'] + .5, whoosh(1.4), .45)]
E += [(S['tiles'] + i * .5, tone(m), 1) for i, m in enumerate([72, 76, 79])]
E += [(S['plate-three'] + .17 + i * .25, tick(), .8) for i in range(4)]
E += [(S['crop-plan'] + .5, whoosh(.6), .6), (S['crop-plan'] + 1.5, click(), .8)]
E += [(S['n126'], thud(), 1.0), (S['n94'], click(1, 2000), 1.0), (S['n94'] + .5, tone(84, .6), .7)]
E += [(S['crop-kml'] + 1.0, click(), 1.0), (S['crop-kml'] + 1.25, whoosh(.5), .55)]
E += [(S['iso-drone'] + .5, tone(79, .8), .4), (S['gh-photo'], click(), .7), (S['crop-gh'] + .5, whoosh(1.6, False), .25)]
E += [(S['crop-weeds'] + 1.0, tone(76), .8), (S['crop-weeds'] + 1.5, tone(71), .8), (S['steppe'], click(), .6)]
E += [(S['plate-drone'] + .17 + i * .25, tick(), .8) for i in range(4)]
E += [(S['beekeeper'], click(), .5), (S['cta'] + .5, click(1, 1600), .9), (S['cta'] + .5, tone(81, 1.5), .35)]
for at, x, g in E: add(sfx, x, at, g, atk=.015 if len(x) == int(R * .5) else .008)  # удары (thud, 0,5 с) с атакой 15 мс
def write(name, x):
    x = x / max(1e-9, np.abs(x).max()) * .89
    with wave.open(f'{ROOT}/public/audio/{name}.wav', 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(R); w.writeframes((x * 32767).astype('<i2').tobytes())
write('music-only', music); write('sfx-only', sfx * 1.0)
write('mix', music * .8 + sfx * .9 * (np.abs(music).max() / max(1e-9, np.abs(sfx).max())) * .55)
print('ok', N / R)
