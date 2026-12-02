// DriftWise, питч-ролик до 2:00. Тайминг строится от длительности фраз голоса (public/voice, voice/voice.json):
// заменили голос -> python3 build_voice.py -> рендер. Клипы экрана: rec/record.mjs + rec/make_clip.py.
import React from 'react'
import { AbsoluteFill, Audio, Freeze, OffthreadVideo, Sequence, staticFile, useCurrentFrame, interpolate, Easing, delayRender, continueRender, Img } from 'remotion'
import voiceData from '../voice/voice.json'
import evApp from './events-app.json'
import evGh from './events-gh.json'

export const FPS = 30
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

// ---------- камера по записи экрана: CSS-координаты окна 1536x864, ключи по времени записи
type K = { t: number; z: number; x: number; y: number }
const ease = (k: number) => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
const cam = (keys: K[], t: number) => {
  if (t <= keys[0].t) return keys[0]
  for (let i = 0; i < keys.length - 1; i++) { const a = keys[i], b = keys[i + 1]; if (t <= b.t) { const k = ease((t - a.t) / Math.max(1e-6, b.t - a.t)); return { t, z: a.z + (b.z - a.z) * k, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k } } }
  return keys[keys.length - 1]
}
const Screen: React.FC<{ src: string; from: number; to: number; dur: number; keys: K[]; freeze?: boolean }> = ({ src, from, to, dur, keys, freeze }) => {
  const f = useCurrentFrame(); const rate = (to - from) / dur; const tSrc = from + (f / FPS) * rate
  const c = cam(keys, freeze ? from + f / FPS : tSrc); const k = 1920 / 1536
  let tx = 960 - c.x * k * c.z, ty = 540 - c.y * k * c.z
  tx = Math.min(0, Math.max(1920 - 1920 * c.z, tx)); ty = Math.min(0, Math.max(1080 - 1080 * c.z, ty))
  const vid = <OffthreadVideo src={staticFile(src)} startFrom={Math.round(from * FPS)} playbackRate={freeze ? 1 : rate} muted style={{ width: 1920, height: 1080 }} />
  return <AbsoluteFill style={{ backgroundColor: C.bg, overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0', transform: `translate(${tx}px,${ty}px) scale(${c.z})` }}>
      {freeze ? <Freeze frame={0}>{vid}</Freeze> : vid}
    </div>
  </AbsoluteFill>
}

// ---------- фирменный приём: ветровая шторка (штрихи ветра с востока на запад закрывают и открывают кадр)
const WindWipe: React.FC<{ len?: number }> = ({ len = 18 }) => {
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
// 1. боль: снимок поля -> крупно ульи -> облако Blender уходит к пасеке
{
  const pre = p(.5), dur = pre + d('pain') + p(.35), cut = pre + sub('pain', 2) - .15
  blocks.push({ id: 'pain', dur, voice: 'pain', vAt: pre, el: () => <>
    <Sequence durationInFrames={Math.round(cut * FPS)}><Screen src="rec-app.mp4" from={1.0} to={1.0 + cut} dur={cut} freeze keys={[{ t: 1, z: 1.0, x: 768, y: 432 }, { t: 1 + Math.min(2.2, cut * .35), z: 1.0, x: 768, y: 432 }, { t: 1 + cut - .2, z: 1.6, x: 1000, y: 660 }]} /></Sequence>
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
// 3. анализ снимка: 2,2 с hero лендинга («Это DriftWise»), затем приложение двумя кусками:
// до слоя сорняков (анализ в браузере ускорен) и после (сорняки на «нейросеть», «Диагноз» на «агроном»)
{
  const dur = d('analyze') + p(.6), L = 2.2, W1 = 6.85, aT = A('analyze'), wT = A('weeds'), r2 = 1.3
  const s1From = aT - .6, s2To = wT + (dur - W1) * r2
  const k1: K[] = [{ t: s1From, z: 1, x: 768, y: 432 }, { t: aT + .5, z: 1, x: 768, y: 432 }, { t: aT + 3, z: 1.4, ...mapC }, { t: wT - .9, z: 1.4, ...mapC }, { t: wT, z: 1.6, x: 780, y: 560 }]
  const k2: K[] = [{ t: wT, z: 1.6, x: 780, y: 560 }, { t: A('diagBtn') - .3, z: 1.6, x: 780, y: 560 }, { t: A('diag') + .5, z: 1.9, x: 1300, y: 200 }]
  blocks.push({ id: 'analyze', dur, voice: 'analyze', vAt: .25, wipeIn: true, el: dd => <>
    <Sequence durationInFrames={Math.round(L * FPS)}><Screen src="rec-land.mp4" from={.4} to={.4 + L} dur={L} keys={[{ t: .4, z: 1, x: 768, y: 432 }, { t: .4 + L, z: 1.06, x: 700, y: 432 }]} /></Sequence>
    <Sequence from={Math.round(L * FPS)} durationInFrames={Math.round((W1 - L) * FPS)}><Screen src="rec-app.mp4" from={s1From} to={wT} dur={W1 - L} keys={k1} /></Sequence>
    <Sequence from={Math.round(W1 * FPS)}><Screen src="rec-app.mp4" from={wT} to={s2To} dur={dd - W1} keys={k2} /></Sequence>
  </> })
}
// 4. сплошная: сначала 101 л в hero, на «облако доходит до ульев» наезд на карту
{
  const from = A('blanket') - .9, to = A('plan') - .7, dur = d('blanket') + p(.5)
  const keys: K[] = [{ t: from, z: 1, x: 768, y: 432 }, { t: A('blanket') + 3.6, z: 1, x: 768, y: 432 }, { t: A('blanket') + 5.2, z: 1.5, x: 900, y: 650 }]
  blocks.push({ id: 'blanket', dur, voice: 'blanket', vAt: .2, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} keys={keys} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 5. предписание, запись в реальном темпе: карта -> «выпуск на 10 м против ветра» -> 12,6 л и 94 % -> карточка «Без учёта ветра» (83 %)
{
  const dur = d('plan') + p(.6), from = A('plan') - .9, to = from + dur, b = (x: number) => from + x
  const keys: K[] = [{ t: from, z: 1, x: 768, y: 432 }, { t: b(2.0), z: 1, x: 768, y: 432 }, { t: b(3.4), z: 1.5, ...mapC }, { t: b(4.4), z: 1.5, ...mapC }, { t: b(5.3), z: 2.0, x: 800, y: 520 },
    { t: b(7.4), z: 2.0, x: 800, y: 520 }, { t: b(8.4), z: 1.3, x: 650, y: 260 }, { t: b(11.8), z: 1.3, x: 650, y: 260 }, { t: b(12.7), z: 1.3, x: 1100, y: 300 }]
  blocks.push({ id: 'plan', dur, voice: 'plan', vAt: .25, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} keys={keys} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 6. расчёт: вкладка «Расчёт» боковой панели, три столбца (сплошная, точечная, DriftWise)
{
  const dur = d('calc') + p(.4), from = A('calc') - .4, to = from + dur
  const keys: K[] = [{ t: from, z: 1.3, x: 1100, y: 300 }, { t: A('calc') + .6, z: 1.9, x: 1300, y: 235 }]
  blocks.push({ id: 'calc', dur, voice: 'calc', vAt: .2, el: dd => <><Screen src="rec-app.mp4" from={from} to={to} dur={dd} keys={keys} /><Note>Расчёт модели на демо-снимке, не полевое измерение</Note></> })
}
// 7. 3D, голос «Ветер усилился» заходит на WOV с: карточка «Ветер» и ползунок прямо в 3D
{
  const from = A('windcard') - 1.8, to = A('dragEnd') + .2, dur = D3
  const keys: K[] = [{ t: from, z: 1.2, x: 1060, y: 520 }]
  blocks.push({ id: '3d', dur, voice: 'wind', vAt: dur - WOV, el: dd => <Screen src="rec-app.mp4" from={from} to={to} dur={dd} keys={keys} /> })
}
// 8. пересчитанное предписание (13,4 л при 6,8 м/с), «Скачать задание KML»
{
  const dur = d('wind') - WOV + p(1.0), from = A('dragEnd') + .2, to = from + dur
  const keys: K[] = [{ t: from, z: 1.2, x: 1060, y: 520 }, { t: A('kml') - 1.1, z: 1.2, x: 1060, y: 520 }, { t: A('kml') - .2, z: 1.6, x: 520, y: 200 }]
  blocks.push({ id: 'wind', dur, el: dd => <Screen src="rec-app.mp4" from={from} to={to} dur={dd} keys={keys} /> })
}
// 9. теплица, 5 шагов, затем слой «Сорняки (нейросеть)» на чистом снимке поля
{
  const dur = d('gh') + p(.6), cut = .25 + sub('gh', 2) - .1
  const gFrom = G('step0') - .5, gTo = G('step3') + 2.3
  const wFrom = G('weeds2') - .2, wTo = wFrom + (dur - cut) * .9
  blocks.push({ id: 'gh', dur, voice: 'gh', vAt: .25, el: dd => <>
    <Sequence durationInFrames={Math.round(cut * FPS)}><Screen src="rec-gh.mp4" from={gFrom} to={gTo} dur={cut} keys={[{ t: gFrom, z: 1.05, x: 768, y: 432 }]} /></Sequence>
    <Sequence from={Math.round(cut * FPS)}><Screen src="rec-gh.mp4" from={wFrom} to={wTo} dur={dd - cut} keys={[{ t: wFrom, z: 1.5, x: 880, y: 600 }, { t: wTo, z: 1.65, x: 840, y: 580 }]} />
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
  const f = useCurrentFrame(); const o = fadeIn(f, at * FPS, 8)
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
  const f = useCurrentFrame(); const k = ease(Math.min(1, f / 24)); const k2 = ease(Math.min(1, Math.max(0, (f - 30) / 20)))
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
    {b.wipeIn && <Sequence durationInFrames={18}><WindWipeOut /></Sequence>}
    {blocks[i + 1]?.wipeIn && <Sequence from={Math.round(b.dur * FPS) - 14}><WindWipe len={14} /></Sequence>}
  </Sequence>)}
  {blocks.map((b, i) => b.voice ? <Sequence key={'v' + b.id} from={Math.round((starts[i] + (b.vAt || 0)) * FPS)}><Audio src={staticFile(V(b.voice).file.replace('voice/', 'voice/'))} /></Sequence> : null)}
</AbsoluteFill> }
// шторка на входе блока: штрихи уходят на запад и открывают новый план
function WindWipeOut() {
  const f = useCurrentFrame(); const p = f / 18
  return <AbsoluteFill style={{ pointerEvents: 'none' }}>
    {Array.from({ length: 22 }, (_, i) => { const dl = ((i * 37) % 11) / 11 * .35; const e = ease(Math.min(1, Math.max(0, (p - dl) / .65))); const h = 1080 / 22 + 1
      return <div key={i} style={{ position: 'absolute', top: i * (1080 / 22), left: -e * 2100, width: 1920, height: h, background: C.bg, borderLeft: `3px solid ${i % 4 === 0 ? C.go : 'rgba(230,238,242,.35)'}` }} /> })}
  </AbsoluteFill>
}
