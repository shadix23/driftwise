// DriftWise, питч-ролик до 2:00. Тайминг строится от длительности фраз голоса (public/voice, voice/voice.json):
// заменили голос -> python3 build_voice.py -> рендер. Клипы экрана: rec/record.mjs + rec/make_clip.py.
import React from 'react'
import { AbsoluteFill, Audio, Freeze, OffthreadVideo, Sequence, staticFile, useCurrentFrame, interpolate, Easing, delayRender, continueRender, Img } from 'remotion'
import voiceData from '../voice/voice.json'
import evApp from './events-app.json'
import evGh from './events-gh.json'

export const FPS = 60
const C = { bg: '#000412', fg: '#E6EEF2', go: '#2BF08A', miss: '#FF6B5B', dim: 'rgba(230,238,242,.55)' }
const SANS = 'Onest, sans-serif', SERIF = 'PlayfairDW, serif'

// шрифты: грузятся один раз на вкладку, с запасным таймаутом
let fontsReady: Promise<void> | null = null
const loadFonts = () => fontsReady ??= Promise.race([
  Promise.all([['Onest', 'Onest-Regular.ttf', '400'], ['Onest', 'Onest-Medium.ttf', '500'], ['Onest', 'Onest-SemiBold.ttf', '600'], ['PlayfairDW', 'PlayfairDW-Italic.ttf', '400']].map(([f, file, w]) => {
    const ff = new FontFace(f, `url(${staticFile('fonts/' + file)})`, { weight: w, style: f === 'PlayfairDW' ? 'italic' : 'normal' }); return ff.load().then(x => { (document.fonts as any).add(x) })
  })).then(() => undefined),
  new Promise<void>(r => setTimeout(r, 8000))])
const useFonts = () => { const [h] = React.useState(() => delayRender('fonts', { timeoutInMilliseconds: 20000 })); React.useEffect(() => { loadFonts().then(() => continueRender(h)) }, []) }

const ev = (list: any[], k: string) => { const e = list.find(x => x.k === 'click' && (x.label === k || String(x.label).startsWith(k + ':'))) || list.find(x => x.k === k || x.label === k); if (!e) throw new Error('no event ' + k); return e.t }
const A = (k: string) => ev(evApp as any[], k), G = (k: string) => ev(evGh as any[], k)
const segs: any[] = (voiceData as any).segs
const V = (id: string) => segs.find(s => s.id === id)

// ---------- камера SaaS (v3): пружина за курсором, быстрый зум на клик, медленный отъезд, окно на фоне с параллаксом
// Координаты: CSS-пиксели окна записи 1536x864. Курсор рисуется здесь по журналу move/drag из rec/record.mjs.
const F = (n: number) => Math.round(n * FPS / 30) // кадры, заданные для 30 fps
type Shot = { t: number; z: number; x?: number; y?: number; w?: number } // с момента t (время записи) цель зума z, фокус x,y или курсор, w - жёсткость пружины
type Punch = { z?: number; hold?: number; off?: boolean; lead?: number }
const WZ = .93 // общий план: окно чуть меньше кадра
const ease = (k: number) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const cursorAt = (list: any[] | null, t: number) => {
  if (!list) return null
  const on = list.find(e => e.k === 'cursorOn'); if (!on || t < on.t - .25) return null
  let x = on.x ?? 1100, y = on.y ?? 600
  for (const e of list) {
    if (e.t > t) break
    if (e.k === 'move') { const k = clamp01((t - e.t) / (e.ms / 1000)); const q = ease(k); const dx = e.x1 - e.x0, dy = e.y1 - e.y0, L = Math.hypot(dx, dy) || 1
      const arc = Math.sin(Math.PI * q) * Math.min(60, L * .08); x = e.x0 + dx * q - dy / L * arc; y = e.y0 + dy * q + dx / L * arc }
    if (e.k === 'dragEnd' && e.path) { const p = e.path as number[][]; y = e.y; x = p[p.length - 1][1]
      if (t < p[p.length - 1][0]) for (let i = 0; i < p.length; i++) if (p[i][0] > t) { const a = p[Math.max(0, i - 1)], b = p[i]; x = i === 0 ? b[1] : a[1] + (b[1] - a[1]) * clamp01((t - a[0]) / Math.max(1e-3, b[0] - a[0])); break } }
  }
  // drag в журнале пишется до dragEnd: подставляем путь, если t внутри перетаскивания
  const dr = list.find(e => e.k === 'drag' && e.t <= t && (list.find(q => q.k === 'dragEnd' && q.t >= e.t)?.t ?? 0) > t)
  if (dr) { const end = list.find(q => q.k === 'dragEnd' && q.t >= dr.t); const p = end.path as number[][]; y = dr.y; x = dr.x0
    for (let i = 0; i < p.length; i++) { if (p[i][0] > t) { const a = i ? p[i - 1] : [dr.t, dr.x0]; const b = p[i]; x = a[1] + (b[1] - a[1]) * clamp01((t - a[0]) / Math.max(1e-3, b[0] - a[0])); break } x = p[i][1] } }
  return { x, y }
}
type St = { lz: number; x: number; y: number; vz: number; vx: number; vy: number }
const camCache = new Map<string, { st: St[]; tx: number[]; ty: number[] }>()
const SUB = 4
const simulate = (key: string, list: any[] | null, shots: Shot[], punch: Record<string, Punch>, pz: number, from: number, rate: number, dur: number, freeze: boolean) => {
  const hit = camCache.get(key); if (hit) return hit
  const clicks = (list || []).filter(e => (e.k === 'click' || e.k === 'drag') && e.t >= from - 2 && e.t <= from + dur * rate + 2)
    .map(e => { const o = punch[e.label] || {}; const end = e.k === 'drag' ? (list!.find(q => q.k === 'dragEnd' && q.t >= e.t)?.t ?? e.t) : e.t
      return { a: e.t - (o.lead ?? .45) * rate, b: end + (o.hold ?? .95) * rate, z: o.z ?? pz, off: o.off } }).filter(c => !c.off)
  const target = (ts: number) => {
    let s = shots[0]; for (const q of shots) if (q.t <= ts) s = q
    const cur = cursorAt(list, ts)
    let z = s.z, fx = s.x, fy = s.y, w = s.w
    const pc = clicks.filter(c => ts >= c.a && ts <= c.b).reduce((m, c) => Math.max(m, c.z), 0)
    // соседние клики ближе 1,5 с: камера не отъезжает между ними
    const bridge = clicks.some((c, i) => i && ts > clicks[i - 1].b && ts < c.a && c.a - clicks[i - 1].b < 1.5 * rate) ? Math.max(...clicks.filter(c => c.b < ts).map(c => c.z).slice(-1)) : 0
    const p = Math.max(pc, bridge)
    if (p > z && cur) { z = p; fx = undefined; fy = undefined; w = undefined }
    if (fx === undefined) { const c = cur || { x: 768, y: 432 }; const k = z < 1 ? .35 : 1; fx = 768 + (c.x - 768) * k; fy = 432 + (c.y - 432) * k }
    return { lz: Math.log(z), x: fx, y: fy!, w }
  }
  const n = Math.ceil(dur * FPS * SUB) + 2, dt = 1 / (FPS * SUB); const t0 = target(from)
  let s: St = { lz: t0.lz, x: t0.x, y: t0.y, vz: 0, vx: 0, vy: 0 }; const st: St[] = []
  for (let i = 0; i < n; i++) {
    st.push({ ...s }); const ts = freeze ? from + i * dt : from + i * dt * rate; const g = target(ts)
    const wz = g.w ?? (g.lz > s.lz + .01 ? 13 : 5.5), wp = g.w ?? (g.lz > s.lz + .05 ? 10 : 6.5)
    s.vz += (wz * wz * (g.lz - s.lz) - 2 * wz * s.vz) * dt; s.lz += s.vz * dt
    s.vx += (wp * wp * (g.x - s.x) - 2 * wp * s.vx) * dt; s.x += s.vx * dt
    s.vy += (wp * wp * (g.y - s.y) - 2 * wp * s.vy) * dt; s.y += s.vy * dt
  }
  const out = { st, tx: [] as number[], ty: [] as number[] }; camCache.set(key, out); return out
}
const K = 1920 / 1536
const place = (s: St) => { const z = Math.exp(s.lz); let tx = 960 - s.x * K * z, ty = 540 - s.y * K * z
  tx = Math.min(Math.max(0, 1920 - 1920 * z), Math.max(Math.min(0, 1920 - 1920 * z), tx)); ty = Math.min(Math.max(0, 1080 - 1080 * z), Math.max(Math.min(0, 1080 - 1080 * z), ty)); return { z, tx, ty } }
const ARROW = <svg viewBox="0 0 28 40" width="100%" height="100%" style={{ overflow: 'visible' }}><path d="M2 2 L2 31 L9.2 24.4 L14 35.6 L19.4 33.3 L14.7 22.4 L24.4 22.4 Z" fill="#000" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round" /></svg>
const Backdrop: React.FC<{ dx: number; dy: number }> = ({ dx, dy }) => <div style={{ position: 'absolute', left: -200 + dx, top: -150 + dy, width: 2320, height: 1380,
  background: `radial-gradient(900px 600px at 78% 22%, rgba(43,240,138,.16), transparent 70%), radial-gradient(800px 700px at 15% 85%, rgba(80,140,255,.10), transparent 70%), ${C.bg}` }}>
  <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(rgba(230,238,242,.10) 1.2px, transparent 1.3px)', backgroundSize: '34px 34px' }} /></div>
const Screen: React.FC<{ src: string; from: number; to: number; dur: number; shots: Shot[]; ev?: any[] | null; punch?: Record<string, Punch>; pz?: number; freeze?: boolean }> = ({ src, from, to, dur, shots, ev = null, punch = {}, pz = 1.75, freeze }) => {
  const f = useCurrentFrame(); const rate = (to - from) / dur; const tSrc = freeze ? from : from + (f / FPS) * rate
  const sim = simulate([src, from, to, dur, JSON.stringify(shots), JSON.stringify(punch), pz, !!freeze].join('|'), freeze ? null : ev, shots, punch, pz, from, rate, dur, !!freeze)
  const i = Math.min(sim.st.length - 1, f * SUB); const s = sim.st[i]; const P = place(s)
  const vz = Math.abs(s.vz), vp = Math.hypot(s.vx, s.vy) * K * P.z; const blur = clamp01(Math.max((vz - .9) / 2.2, (vp - 1400) / 2600))
  const rOut = 18 * clamp01((1.03 - P.z) / .08)
  const vid = (key: string) => { const v = <OffthreadVideo key={key} src={staticFile(src)} startFrom={Math.round(from * FPS)} playbackRate={freeze ? 1 : rate} muted style={{ width: 1920, height: 1080, display: 'block' }} />; return freeze ? <Freeze key={key} frame={0}>{v}</Freeze> : v }
  const layer = (q: St, op: number, key: string) => { const Q = place(q); return <div key={key} style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', opacity: op, overflow: 'hidden',
    transform: `translate(${Q.tx}px,${Q.ty}px) scale(${Q.z})`, borderRadius: rOut / Q.z, boxShadow: op === 1 && rOut > 0 ? `0 ${30 / Q.z}px ${90 / Q.z}px rgba(0,0,0,.6), 0 0 0 ${1 / Q.z}px rgba(230,238,242,.12)` : undefined }}>{vid(key)}</div> }
  const cur = freeze ? null : cursorAt(ev, tSrc)
  let press = 1, ring: any = null
  if (cur && ev) { const c = [...ev].reverse().find(e => (e.k === 'click' || e.k === 'drag') && e.t <= tSrc && tSrc - e.t < .6 * Math.max(1, rate))
    if (c) { const a = (tSrc - c.t) / Math.max(1, rate); press = 1 - .18 * Math.sin(Math.PI * clamp01(a / .16)); const r = ease(clamp01(a / .5)); const R = (10 + 46 * r) * Math.sqrt(P.z)
      ring = <div style={{ position: 'absolute', left: P.tx + c.x * K * P.z - R, top: P.ty + c.y * K * P.z - R, width: 2 * R, height: 2 * R, borderRadius: '50%', border: `${3.5 * (1 - r) + 1}px solid ${C.go}`, background: `rgba(43,240,138,${.22 * (1 - r)})`, opacity: 1 - r }} /> } }
  const cs = 50 * Math.sqrt(P.z) * press
  return <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
    <Backdrop dx={(P.tx - (1920 - 1920 * P.z) / 2) * .25} dy={(P.ty - (1080 - 1080 * P.z) / 2) * .25} />
    {layer(s, 1, 'main')}
    {blur > .05 && [1, 2, 3].map(j => layer(sim.st[Math.max(0, i - j * 2)], .3 * blur * (1.3 - .3 * j), 'h' + j))}
    {ring}
    {cur && <div style={{ position: 'absolute', left: P.tx + cur.x * K * P.z - cs * .07, top: P.ty + cur.y * K * P.z - cs * .05, width: cs * .7, height: cs, filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.45))' }}>{ARROW}</div>}
  </AbsoluteFill>
}

// ---------- фирменный приём: ветровая шторка (штрихи ветра с востока на запад закрывают и открывают кадр)
const WindWipe: React.FC<{ len?: number }> = ({ len = F(18) }) => {
  const f = useCurrentFrame(); const p = f / len
  const lines = Array.from({ length: 22 }, (_, i) => i)
  return <AbsoluteFill style={{ pointerEvents: 'none' }}>
    {lines.map(i => {
      const d = ((i * 37) % 11) / 11 * .35; const k = Math.min(1, Math.max(0, (p - d) / .65)); const e = ease(k)
      const h = 1080 / 22 + 1; const x = 1920 - e * 1920
      return <div key={i} style={{ position: 'absolute', top: i * (1080 / 22), left: x, width: 1920, height: h, background: C.bg, borderLeft: `3px solid ${i % 4 === 0 ? C.go : 'rgba(230,238,242,.35)'}` }} />
    })}
  </AbsoluteFill>
}

const fadeIn = (f: number, at: number, len = 10) => interpolate(f, [at, at + len], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
const Note: React.FC<{ children: React.ReactNode; op?: number }> = ({ children, op = 1 }) => <>
  <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 120, opacity: op, background: 'linear-gradient(to top, rgba(0,4,18,.85), rgba(0,4,18,0))' }} />
  <div style={{ position: 'absolute', left: 64, bottom: 40, fontFamily: SANS, fontSize: 20, color: C.dim, opacity: op, letterSpacing: .2 }}>{children}</div></>

// ---------- блоки
type B = { id: string; dur: number; voice?: string; vAt?: number; el: (dur: number) => React.ReactNode; wipeIn?: boolean }
const d = (id: string) => V(id).dur
const sub = (id: string, i: number) => V(id).subs[i].a

// если голос длинный, паузы и немой 3D-план ужимаются, чтобы ролик уложился в 1:58 (117,7 с)
// WOV: фраза «Ветер усилился» начинается ещё на 3D-плане (без мёртвой тишины), заходит на него на WOV с
const VSUM = segs.reduce((a, x) => a + x.dur, 0), PADS = 7.65, WOV = 2.4, OVER = Math.max(0, VSUM - WOV + PADS + 6 - 117.7)
const D3 = Math.max(3.5, 6 - OVER), PK = Math.max(.45, 1 - Math.max(0, OVER - 2.5) / PADS), p = (x: number) => x * PK
const mapC = { x: 1058, y: 655 } // новая сетка (12.2026): карта поля внизу справа
const blocks: B[] = []
const EA = evApp as any[], EG = evGh as any[]
// 1. боль: снимок поля -> медленный наезд на ульи -> облако Blender уходит к пасеке
{
  const pre = p(.5), dur = pre + d('pain') + p(.35), cut = pre + sub('pain', 2) - .15
  blocks.push({ id: 'pain', dur, voice: 'pain', vAt: pre, el: () => <>
    <Sequence durationInFrames={Math.round(cut * FPS)}><Screen src="rec-app.mp4" from={1.0} to={1.0 + cut} dur={cut} freeze shots={[{ t: 1, z: 1.0, x: 768, y: 432 }, { t: 1 + Math.min(2.2, cut * .35), z: 1.6, x: 1000, y: 660, w: 1.5 }]} /></Sequence>
    <Sequence from={Math.round(cut * FPS)}><OffthreadVideo src={staticFile('story-1080.mp4')} playbackRate={5.5 / (dur - cut)} muted style={{ width: 1920, height: 1080 }} /></Sequence>
  </> })
}
// 2. идея: продолжение сюжета, первый титр курсивом
{
  const dur = d('idea') + p(.9)
  blocks.push({ id: 'idea', dur, voice: 'idea', vAt: p(.3), el: () => <>
    <OffthreadVideo src={staticFile('story-1080.mp4')} startFrom={Math.round(5.5 * FPS)} playbackRate={Math.max(.5, 6.5 / dur)} muted style={{ width: 1920, height: 1080 }} />
    <IdeaTitle at={p(.3) + sub('idea', 2) - .1} />
  </> })
}
// 3. анализ снимка: 2,2 с hero лендинга, затем приложение: клик «Анализировать» (зум), наезд на карту, «Сорняки», «Диагноз» (акцент)
{
  const dur = d('analyze') + p(.6), L = 2.2, W1 = 6.85, aT = A('analyze'), wT = A('weeds'), r2 = 1.3
  const s1From = aT - .6, s2To = wT + (dur - W1) * r2
  const k1: Shot[] = [{ t: s1From, z: WZ }, { t: aT + 2.4, z: 1.4, ...mapC, w: 4 }]
  const k2: Shot[] = [{ t: wT, z: 1.75 }, { t: A('diag') + .35, z: 1.95, x: 1300, y: 210 }]
  blocks.push({ id: 'analyze', dur, voice: 'analyze', vAt: .25, wipeIn: true, el: dd => <>
    <Sequence durationInFrames={Math.round(L * FPS)}><Screen src="rec-land.mp4" from={.4} to={.4 + L} dur={L} shots={[{ t: .4, z: 1, x: 768, y: 432 }, { t: .5, z: 1.07, x: 700, y: 432, w: 1.2 }]} /></Sequence>
    <Sequence from={Math.round(L * FPS)} durationInFrames={Math.round((W1 - L) * FPS)}><Screen src="rec-app.mp4" from={s1From} to={wT} dur={W1 - L} ev={EA} shots={k1} punch={{ analyze: { z: 1.85, hold: .7 } }} /></Sequence>
    <Sequence from={Math.round(W1 * FPS)}><Screen src="rec-app.mp4" from={wT} to={s2To} dur={dd - W1} ev={EA} shots={k2} pz={1.75} /></Sequence>
  </> })
}
// 4. сплошная: клик и 101 л в hero крупно, общий план, на «облако доходит до ульев» наезд на карту
{
  const from = A('blanket') - .9, to = A('plan') - .7, dur = d('blanket') + p(.5)
  const shots: Shot[] = [{ t: from, z: WZ }, { t: A('blanket') + 4.4, z: 1.6, x: 900, y: 650, w: 4.5 }]
  blocks.push({ id: 'blanket', dur, voice: 'blanket', vAt: .2, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} ev={EA} shots={shots} punch={{ blanket: { z: 1.9, hold: 2.2 } }} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 5. предписание в реальном темпе: карта -> «выпуск на 10 м против ветра» (крупно) -> 12,6 л и 94 % (акцент) -> «Без учёта ветра» (83 %)
{
  const dur = d('plan') + p(.6), from = A('plan') - .9, to = from + dur, b = (x: number) => from + x
  const shots: Shot[] = [{ t: from, z: 1.6, x: 900, y: 650 }, { t: from + .05, z: WZ }, { t: b(2.6), z: 1.45, ...mapC, w: 4.5 }, { t: b(4.9), z: 2.0, x: 800, y: 520 }, { t: b(7.3), z: WZ },
    { t: b(7.9), z: 1.5, x: 560, y: 260 }, { t: b(10.9), z: WZ }]
  blocks.push({ id: 'plan', dur, voice: 'plan', vAt: .25, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} ev={EA} shots={shots} punch={{ plan: { z: 1.7, hold: .6 }, noWind: { z: 1.4, hold: 6 } }} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 6. расчёт: вкладка «Расчёт», три столбца крупно (акцент)
{
  const dur = d('calc') + p(.4), from = A('calc') - .4, to = from + dur
  const shots: Shot[] = [{ t: from, z: 1.7 }, { t: A('calc') + .45, z: 1.95, x: 1300, y: 235 }]
  blocks.push({ id: 'calc', dur, voice: 'calc', vAt: .2, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} ev={EA} shots={shots} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 7. 3D, голос «Ветер усилился» заходит на WOV с: карточка «Ветер» (зум) и ползунок прямо в 3D (камера ведёт курсор, облако видно)
{
  const from = A('windcard') - 1.8, to = A('dragEnd') + .2, dur = D3
  const shots: Shot[] = [{ t: from, z: WZ }]
  blocks.push({ id: '3d', dur, voice: 'wind', vAt: dur - WOV, el: dd => <Screen src="rec-app.mp4" from={from} to={to} dur={dd} ev={EA} shots={shots} punch={{ windcard: { z: 1.7, hold: .5 }, wind: { z: 1.3, hold: .4 } }} /> })
}
// 8. пересчитанное предписание, «Скачать задание KML» (зум)
{
  const dur = d('wind') - WOV + p(1.0), from = A('dragEnd') + .2, to = from + dur
  const shots: Shot[] = [{ t: from, z: 1.3, x: 877, y: 356 }, { t: from + .05, z: WZ, w: 4 }]
  blocks.push({ id: 'wind', dur, el: dd => <Screen src="rec-app.mp4" from={from} to={to} dur={dd} ev={EA} shots={shots} punch={{ kml: { z: 1.9, hold: 3 } }} /> })
}
// 9. теплица, 5 шагов (камера ведёт курсор), затем слой «Сорняки (нейросеть)» на чистом снимке поля
{
  const dur = d('gh') + p(.6), cut = .25 + sub('gh', 2) - .1
  const gFrom = G('step0') - .5, gTo = G('step3') + 2.3
  const wFrom = G('weeds2') - .2, wTo = wFrom + (dur - cut) * .9
  blocks.push({ id: 'gh', dur, voice: 'gh', vAt: .25, el: dd => <>
    <Sequence durationInFrames={Math.round(cut * FPS)}><Screen src="rec-gh.mp4" from={gFrom} to={gTo} dur={cut} ev={EG} shots={[{ t: gFrom, z: WZ }]} pz={1.5} /></Sequence>
    <Sequence from={Math.round(cut * FPS)}><Screen src="rec-gh.mp4" from={wFrom} to={wTo} dur={dd - cut} ev={EG} shots={[{ t: wFrom, z: 1.5, x: 880, y: 600 }, { t: wFrom + .1, z: 1.68, x: 840, y: 580, w: .9 }]} punch={{ weeds2: { off: true } }} />
      <IoU at={sub('gh', 4) - sub('gh', 2) + .1} /></Sequence>
  </> })
}
// 10. итог: числа
{
  const dur = d('result') + p(.8)
  blocks.push({ id: 'result', dur, voice: 'result', vAt: .3, wipeIn: true, el: () => <Result t0={.3} /> })
}
// 11. финал
{
  const dur = Math.max(3.8, d('final') + p(1.4))
  blocks.push({ id: 'final', dur, voice: 'final', vAt: .35, el: () => <Final /> })
}
let acc = 0; const starts = blocks.map(b => { const s = acc; acc += b.dur; return s })
export const TOTAL = acc
export const LAYOUT = blocks.map((b, i) => ({ id: b.id, start: +starts[i].toFixed(3), dur: +b.dur.toFixed(3), voice: b.voice, vAt: b.vAt }))

// ---------- элементы
function IdeaTitle({ at }: { at: number }) {
  const f = useCurrentFrame(); const t = f / FPS; const k = ease(Math.min(1, Math.max(0, (t - at) / .9)))
  return <AbsoluteFill style={{ justifyContent: 'flex-end', padding: '0 0 150px 120px' }}>
    <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 92, lineHeight: 1.05, color: C.fg, opacity: k, transform: `translateX(${(1 - k) * 40}px)`, textShadow: '0 4px 40px rgba(0,4,18,.85)' }}>
      Не где болеет,<br /><span style={{ color: C.go }}>а откуда брызгать</span>
    </div>
  </AbsoluteFill>
}
function IoU({ at }: { at: number }) {
  const f = useCurrentFrame(); const o = fadeIn(f, at * FPS, F(8))
  return <div style={{ position: 'absolute', right: 80, bottom: 90, padding: '26px 34px', background: 'rgba(0,4,18,.82)', borderRadius: 18, opacity: o, fontFamily: SANS, color: C.fg }}>
    <div style={{ fontSize: 22, color: C.dim, marginBottom: 6 }}>Своя нейросеть, сорняки. IoU</div>
    <div style={{ fontSize: 76, fontWeight: 600, lineHeight: 1 }}><span style={{ color: C.go }}>0,28</span> <span style={{ fontSize: 34, color: C.dim, fontWeight: 400 }}>против</span> <span style={{ color: C.miss }}>0,05</span></div>
  </div>
}
function Result({ t0 }: { t0: number }) {
  const f = useCurrentFrame(); const t = f / FPS
  const a1 = t0, a2 = t0 + sub('result', 1), a3 = t0 + sub('result', 2)
  const k1 = ease(Math.min(1, Math.max(0, (t - a1) / .6)))
  const drift = ease(Math.min(1, Math.max(0, (t - a2 + .7) / 1.2))) // 101 л уносит ветром после слов «вместо ста одного»
  const k2 = ease(Math.min(1, Math.max(0, (t - a2) / .6)))
  const k3 = ease(Math.min(1, Math.max(0, (t - a3) / .6)))
  const row = { display: 'flex', alignItems: 'baseline', gap: 36 } as const
  return <AbsoluteFill style={{ background: C.bg, fontFamily: SANS, color: C.fg, padding: '150px 160px', gap: 70 }}>
    <div style={{ ...row, opacity: k1 }}>
      <div style={{ fontSize: 210, fontWeight: 600, color: C.go, lineHeight: .9, letterSpacing: -4, transform: `translateX(${-24 * drift}px)` }}>12,6 л</div>
      <div style={{ fontSize: 96, fontWeight: 500, color: C.miss, opacity: 1 - .82 * drift, transform: `translateX(${drift * 260}px)`, filter: `blur(${drift * 6}px)` }}>101,0 л</div>
      <div style={{ fontSize: 30, color: C.dim, alignSelf: 'center', opacity: 1 - drift }}>сплошная</div>
    </div>
    <div style={{ ...row, opacity: k2, transform: `translateY(${(1 - k2) * 20}px)` }}>
      <div style={{ fontSize: 150, fontWeight: 600, color: C.go, lineHeight: .9, letterSpacing: -3 }}>94%</div>
      <div style={{ fontSize: 72, fontWeight: 500, color: C.miss }}>83%</div>
      <div style={{ fontSize: 30, color: C.dim, lineHeight: 1.3 }}>очаги закрыты<br />с учётом ветра и без</div>
    </div>
    <div style={{ ...row, opacity: k3, transform: `translateY(${(1 - k3) * 20}px)` }}>
      <div style={{ fontSize: 64, fontWeight: 500 }}>-43-59%</div>
      <div style={{ fontSize: 30, color: C.dim, lineHeight: 1.3 }}>гербицида при точечном распылении<br />в полевых испытаниях, UAEX 2025</div>
    </div>
    <Note op={k1}>12,6 л и 94% - расчёт модели на демо-снимке</Note>
  </AbsoluteFill>
}
function Final() {
  const f = useCurrentFrame(); const k = ease(Math.min(1, f / F(24))); const k2 = ease(Math.min(1, Math.max(0, (f - F(30)) / F(20))))
  return <AbsoluteFill style={{ background: C.bg, justifyContent: 'center', alignItems: 'center', fontFamily: SANS, color: C.fg }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 34, opacity: k, transform: `translateX(${(1 - k) * 30}px)` }}>
      <Img src={staticFile('logo.png')} style={{ width: 120, height: 120 }} />
      <div style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 150, lineHeight: 1 }}>DriftWise</div>
    </div>
    <div style={{ marginTop: 56, fontSize: 44, fontWeight: 500, color: C.go, opacity: k2, letterSpacing: .5 }}>driftwise.vercel.app</div>
    <div style={{ position: 'absolute', bottom: 48, fontSize: 22, color: C.dim, opacity: k2 }}>Кейс 2 Smart Bloom</div>
  </AbsoluteFill>
}

export const Pitch: React.FC = () => { useFonts(); return <AbsoluteFill style={{ background: C.bg }}>
  {blocks.map((b, i) => <Sequence key={b.id} from={Math.round(starts[i] * FPS)} durationInFrames={Math.round(b.dur * FPS)}>
    {b.el(b.dur)}
    {b.wipeIn && <Sequence durationInFrames={F(18)}><WindWipeOut /></Sequence>}
    {blocks[i + 1]?.wipeIn && <Sequence from={Math.round(b.dur * FPS) - F(14)}><WindWipe len={F(14)} /></Sequence>}
  </Sequence>)}
  {blocks.map((b, i) => b.voice ? <Sequence key={'v' + b.id} from={Math.round((starts[i] + (b.vAt || 0)) * FPS)}><Audio src={staticFile(V(b.voice).file.replace('voice/', 'voice/'))} /></Sequence> : null)}
</AbsoluteFill> }
// шторка на входе блока: штрихи уходят на запад и открывают новый план
function WindWipeOut() {
  const f = useCurrentFrame(); const p = f / F(18)
  return <AbsoluteFill style={{ pointerEvents: 'none' }}>
    {Array.from({ length: 22 }, (_, i) => { const dl = ((i * 37) % 11) / 11 * .35; const e = ease(Math.min(1, Math.max(0, (p - dl) / .65))); const h = 1080 / 22 + 1
      return <div key={i} style={{ position: 'absolute', top: i * (1080 / 22), left: -e * 2100, width: 1920, height: h, background: C.bg, borderLeft: `3px solid ${i % 4 === 0 ? C.go : 'rgba(230,238,242,.35)'}` }} /> })}
  </AbsoluteFill>
}
