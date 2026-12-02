// DriftWise promo 60 с: музыка 120 BPM, кинетическая типографика, кропы UI. Тайминг в timeline.json (общий с audio/make_audio.py).
import React, { useEffect, useState } from 'react'
import { AbsoluteFill, Img, Sequence, staticFile, useCurrentFrame, interpolate, Easing, continueRender, delayRender } from 'remotion'
import TL from './timeline.json'
export const FPS = 60
export const TOTAL_FRAMES = Math.round(TL.total * FPS)
const BEAT = 30 // кадров на долю (120 BPM)
const C = { bg: '#14181A', light: '#F2F1EC', ink: '#14181A', white: '#FFFFFF', green: '#2BF08A', coral: '#FF6B5B', grey: '#A3ACAF' }
const F = 'InterV, Inter, sans-serif'
const OUT = Easing.bezier(0.16, 1, 0.3, 1)
const cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const
const ease = (f: number, a: number, b: number, e = OUT) => interpolate(f, [a, b], [0, 1], { ...cl, easing: e })
const s2f = (s: number) => Math.round(s * FPS)

const useFonts = () => {
  const [h] = useState(() => delayRender('fonts'))
  useEffect(() => {
    const lat = new FontFace('InterV', `url(${staticFile('fonts/inter-latin-standard-normal.woff2')}) format('woff2')`, { weight: '100 900', unicodeRange: 'U+0000-00FF,U+2000-206F,U+20AC,U+2212' })
    const cyr = new FontFace('InterV', `url(${staticFile('fonts/inter-cyrillic-standard-normal.woff2')}) format('woff2')`, { weight: '100 900', unicodeRange: 'U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116' })
    Promise.all([lat.load(), cyr.load()]).then(fs => { fs.forEach(f => (document as any).fonts.add(f)); continueRender(h) })
  }, [h])
}

// --- слова по долям такта: каждое слово выезжает из-под маски
const Words: React.FC<{ text: string; start?: number; step?: number; size: number; color?: string; weight?: number; accent?: number[]; accentColor?: string; style?: React.CSSProperties }> = ({ text, start = 0, step = BEAT, size, color = C.white, weight = 800, accent = [], accentColor = C.green, style }) => {
  const f = useCurrentFrame()
  return <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: size * 0.26, rowGap: size * 0.02, fontFamily: F, fontWeight: weight, fontSize: size, lineHeight: 1.08, letterSpacing: '-0.025em', color, ...style }}>
    {text.split(' ').map((w, i) => { const p = ease(f, start + i * step, start + i * step + 14)
      return <span key={i} style={{ display: 'inline-block', overflow: 'hidden', paddingBottom: size * 0.08, marginBottom: -size * 0.08 }}>
        <span style={{ display: 'inline-block', transform: `translateY(${(1 - p) * 105}%)`, color: accent.includes(i) ? accentColor : undefined }}>{w}</span></span> })}
  </div>
}
// --- подпись на кропе или фото: низ кадра, затемнение
const Caption: React.FC<{ text: string; start?: number; sub?: string; top?: boolean }> = ({ text, start = 6, sub, top }) => {
  const f = useCurrentFrame()
  return <AbsoluteFill style={{ justifyContent: top ? 'flex-start' : 'flex-end', padding: '0 120px', paddingBottom: top ? 0 : 110, paddingTop: top ? 100 : 0,
    background: top ? 'linear-gradient(180deg, rgba(10,12,13,.78) 0%, rgba(10,12,13,0) 45%)' : 'linear-gradient(0deg, rgba(10,12,13,.86) 0%, rgba(10,12,13,.55) 30%, rgba(10,12,13,0) 55%)' }}>
    <Words text={text} start={start} step={5} size={84} />
    {sub && <div style={{ marginTop: 18, fontFamily: F, fontWeight: 600, fontSize: 40, color: C.grey, opacity: ease(f, start + 20, start + 34) }}>{sub}</div>}
  </AbsoluteFill>
}
// --- фото с медленным наездом
const Photo: React.FC<{ src: string; dim?: number; from?: number; to?: number; ox?: string; children?: React.ReactNode; dur: number }> = ({ src, dim = 0, from = 1, to = 1.06, ox = '50% 50%', children, dur }) => {
  const f = useCurrentFrame(); const s = interpolate(f, [0, dur], [from, to], cl)
  return <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
    <Img src={staticFile(src)} style={{ width: '100%', height: '100%', objectFit: 'cover', transform: `scale(${s})`, transformOrigin: ox, filter: dim ? `brightness(${1 - dim})` : undefined }} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,.45) 100%)' }} />
    {children}
  </AbsoluteFill>
}
// --- кроп снимка 2560x1440: x,y,w в пикселях исходника; оверлеи SVG в тех же координатах
const SW = 2560
const Crop: React.FC<{ src: string; x: number; y: number; w: number; dur: number; push?: number; svg?: React.ReactNode; layers?: React.ReactNode; children?: React.ReactNode }> = ({ src, x, y, w, dur, push = 0.05, svg, layers, children }) => {
  const f = useCurrentFrame(); const k = 1920 / w; const h = w * 9 / 16; const s = 1 + push * interpolate(f, [0, dur], [0, 1], cl)
  return <AbsoluteFill style={{ background: C.bg, overflow: 'hidden' }}>
    <AbsoluteFill style={{ transform: `scale(${s})` }}>
      <Img src={staticFile(`shots/${src}.png`)} style={{ position: 'absolute', left: -x * k, top: -y * k, width: SW * k }} />
      {layers}
      <svg viewBox={`${x} ${y} ${w} ${h}`} style={{ position: 'absolute', inset: 0, width: 1920, height: 1080, overflow: 'visible' }}>{svg}</svg>
    </AbsoluteFill>
    {children}
  </AbsoluteFill>
}
// линия, которая рисуется
const Draw: React.FC<{ d: string; a: number; b: number; stroke: string; w: number; dash?: string; head?: boolean; opacity?: number }> = ({ d, a, b, stroke, w, dash, head, opacity = 1 }) => {
  const f = useCurrentFrame(); const p = ease(f, a, b)
  return <g opacity={opacity * (p > 0 ? 1 : 0)}>
    <path d={d} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" pathLength={1} strokeDasharray={dash ? undefined : '1 1'} strokeDashoffset={dash ? undefined : 1 - p}
      style={dash ? { clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` } : undefined} />
    {head && p > 0.98 && <path d={d} fill="none" stroke="none" markerEnd="url(#hd)" />}
  </g>
}
// --- фирменный приём: «ветровая шторка». Коралловая линия ветра проходит через кадр, за ней раскрывается светлая плашка
const WindWipe: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const f = useCurrentFrame(); const line = ease(f, 0, 8, Easing.out(Easing.cubic)); const open = ease(f, 5, 17)
  const band = open * 62 // полувысота полосы в % кадра
  return <AbsoluteFill style={{ background: C.bg }}>
    <AbsoluteFill style={{ background: C.light, clipPath: `polygon(0% ${50 + 4 - band}%, 100% ${50 - 4 - band}%, 100% ${50 - 4 + band}%, 0% ${50 + 4 + band}%)` }}>{children}</AbsoluteFill>
    <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}><line x1={0} y1={583} x2={1920 * line} y2={583 - 86 * line} stroke={C.coral} strokeWidth={6} strokeLinecap="round" opacity={1 - ease(f, 8, 12)} /></svg>
  </AbsoluteFill>
}
const Plate: React.FC<{ text: string }> = ({ text }) => <WindWipe>
  <AbsoluteFill style={{ justifyContent: 'center', padding: '0 150px' }}><Words text={text} start={10} step={15} size={128} color={C.ink} /></AbsoluteFill>
</WindWipe>

// --- цифра на весь кадр
const fmt = (v: number, dec: number) => v.toFixed(dec).replace('.', ',')
const BigNum: React.FC<{ from: number; to: number; dec?: number; unit: string; color?: string; sub: string; sub2?: string; dur?: number; sub2At?: number }> = ({ from, to, dec = 0, unit, color = C.white, sub, sub2, dur = 18, sub2At = 30 }) => {
  const f = useCurrentFrame(); const p = ease(f, 0, dur, Easing.out(Easing.cubic)); const v = from + (to - from) * p
  return <AbsoluteFill style={{ background: C.bg, justifyContent: 'center', alignItems: 'center', fontFamily: F }}>
    <div style={{ display: 'flex', alignItems: 'baseline', color, fontWeight: 800, letterSpacing: '-0.05em', transform: `scale(${1.06 - 0.06 * ease(f, 0, 24)})` }}>
      <span style={{ fontSize: 360, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>{fmt(v, dec)}</span>
      <span style={{ fontSize: 170, marginLeft: unit === '%' ? 4 : 36 }}>{unit}</span>
    </div>
    <div style={{ fontSize: 60, fontWeight: 700, color: C.white, marginTop: 10, opacity: ease(f, 8, 20) }}>{sub}</div>
    {sub2 && <div style={{ fontSize: 44, fontWeight: 600, color: C.grey, marginTop: 18, opacity: ease(f, sub2At, sub2At + 12) }}>{sub2}</div>}
  </AbsoluteFill>
}

// --- планы
const HookPhoto = ({ dur }: { dur: number }) => <Photo src="photos/bee-bud.png" dur={dur} ox="40% 40%">
  <div style={{ position: 'absolute', left: 120, bottom: 100, fontFamily: F, fontWeight: 700, fontSize: 44, color: C.white, textShadow: '0 2px 18px rgba(0,0,0,.6)' }}>Июль. Цветёт подсолнечник.</div>
</Photo>
const DroneWind = ({ dur }: { dur: number }) => { const f = useCurrentFrame()
  return <Photo src="photos/drone-dusk.png" dur={dur} to={1.04} ox="60% 40%">
    <svg viewBox="0 0 1920 1080" style={{ position: 'absolute', inset: 0 }}>
      <defs><marker id="hd" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L6,4 L0,8 Z" fill={C.coral} /></marker></defs>
      {[0, 1, 2].map(i => <Draw key={i} d={`M ${1330 - i * 30} ${420 + i * 34} C ${1050} ${380 + i * 40}, ${820} ${470 + i * 30}, ${560 + i * 40} ${560 + i * 18}`} a={9 + i * 5} b={45 + i * 5} stroke={C.coral} w={i === 0 ? 7 : 4} opacity={i === 0 ? 1 : .55} head={i === 0} />)}
      <circle cx={430} cy={555} r={20 + 60 * ease(f, 60, 100)} fill="none" stroke={C.coral} strokeWidth={4} opacity={(1 - ease(f, 60, 100)) * (f > 60 ? 1 : 0)} />
    </svg>
    <div style={{ position: 'absolute', left: 240, top: 430, display: 'flex', alignItems: 'center', gap: 16, opacity: ease(f, 50, 62), transform: `translateY(${(1 - ease(f, 50, 62)) * 20}px)` }}>
      <Img src={staticFile('icons/hive.webp')} style={{ width: 84 }} />
      <span style={{ fontFamily: F, fontWeight: 800, fontSize: 64, color: C.white, textShadow: '0 2px 18px rgba(0,0,0,.7)' }}>Пасека</span>
    </div>
  </Photo> }
const Idea = () => { const f = useCurrentFrame()
  return <AbsoluteFill style={{ background: C.bg, justifyContent: 'center', padding: '0 150px', fontFamily: F, fontWeight: 800, fontSize: 150, letterSpacing: '-0.035em', lineHeight: 1.05 }}>
    <div style={{ color: C.white, opacity: ease(f, 0, 6), transform: `translateY(${(1 - ease(f, 0, 14)) * 40}px)` }}>Откуда брызгать,</div>
    <div style={{ color: C.green, opacity: ease(f, 60, 66), transform: `translateY(${(1 - ease(f, 60, 74)) * 40}px)` }}>решает ветер.</div>
  </AbsoluteFill> }
// очаги на снимке (исходные координаты)
const FOCI = [[1335, 900, 257, 225], [2013, 818, 305, 136], [1545, 1238, 238, 160]]
const CropFoci = ({ dur }: { dur: number }) => { const f = useCurrentFrame()
  return <Crop src="s02-analyzed" x={1250} y={800} w={1100} dur={dur} svg={<>{FOCI.map(([x, y, w, h], i) => { const p = ease(f, 15 + i * 30, 27 + i * 30); const s = 1.25 - .25 * p
    return <rect key={i} x={x - 12} y={y - 12} width={w + 24} height={h + 24} rx={8} fill="none" stroke={C.green} strokeWidth={5} opacity={p} transform={`translate(${(x + w / 2) * (1 - s)} ${(y + h / 2) * (1 - s)}) scale(${s})`} /> })}</>}>
    <Caption text="Нейросеть нашла очаги" start={4} />
  </Crop> }
const HIVES = [1019, 1105, 1187, 1263]
const CropCloud = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const p = ease(f, 20, 140, Easing.inOut(Easing.cubic)) // облако с востока на запад
  return <Crop src="s02-analyzed" x={1000} y={800} w={1000} dur={dur} push={.04}
    layers={<Img src={staticFile('shots/s05-blanket-b.png')} style={{ position: 'absolute', left: -1000 * 1.92, top: -800 * 1.92, width: SW * 1.92, WebkitMaskImage: `linear-gradient(270deg, #000 ${p * 100}%, transparent ${p * 100 + 12}%)` }} />}
    svg={<>
      <defs><marker id="hc" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L6,4 L0,8 Z" fill={C.coral} /></marker></defs>
      {[930, 1060, 1190].map((y, i) => <Draw key={i} d={`M 1980 ${y} L ${1180} ${y + 25}`} a={18 + i * 10} b={110 + i * 10} stroke={C.coral} w={4} />)}
      {HIVES.map((y, i) => { const q = ease(f, 130 + i * 6, 175 + i * 6); return <circle key={i} cx={1048} cy={y} r={14 + 34 * q} fill="none" stroke={C.coral} strokeWidth={4} opacity={(1 - q) * (q > 0 ? 1 : 0)} /> })}
    </>}>
    <Caption text="Облако идёт на ульи" start={10} />
  </Crop> }
const Tiles = () => { const f = useCurrentFrame()
  const T = [{ n: 'Сплошная', v: 35, c: C.coral }, { n: 'Точечная', v: 3, c: C.white }, { n: 'DriftWise', v: 2, c: C.green }]
  return <AbsoluteFill style={{ background: C.bg, padding: '120px 120px', fontFamily: F }}>
    <div style={{ fontSize: 48, fontWeight: 700, color: C.grey, opacity: ease(f, 0, 10) }}>Риск для пчёл, из 100</div>
    <div style={{ display: 'flex', gap: 40, marginTop: 60, flex: 1 }}>
      {T.map((t, i) => { const a = 30 + i * 30; const p = ease(f, a, a + 16); const cnt = ease(f, a, a + 24, Easing.out(Easing.cubic))
        return <div key={i} style={{ flex: 1, borderRadius: 28, background: '#1D2326', border: `3px solid ${i === 2 ? C.green : 'rgba(255,255,255,.08)'}`, padding: '48px 52px', opacity: p, transform: `translateY(${(1 - p) * 60}px)`, display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 56, fontWeight: 800, color: C.white, letterSpacing: '-0.02em' }}>{t.n}</div>
          <div style={{ fontSize: 260, fontWeight: 800, color: t.c, letterSpacing: '-0.05em', lineHeight: 1, marginTop: 'auto', fontVariantNumeric: 'tabular-nums' }}>{Math.round(t.v * cnt)}</div>
          <div style={{ height: 18, borderRadius: 9, background: 'rgba(255,255,255,.08)', marginTop: 36 }}><div style={{ height: 18, borderRadius: 9, width: `${Math.max(3, t.v / 35 * 100) * cnt}%`, background: t.c }} /></div>
        </div> })}
    </div>
  </AbsoluteFill> }
const CropPlan = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const dp = ease(f, 70, 82)
  return <Crop src="s06-plan-b" x={1215} y={790} w={800} dur={dur} push={.06} svg={<>
    {[880, 1010, 1130].map((y, i) => <Draw key={i} d={`M 1990 ${y} L 1720 ${y + 10}`} a={0 + i * 6} b={40 + i * 6} stroke={C.coral} w={2.5} opacity={.8} />)}
    <Draw d="M 1470 990 L 1660 990" a={30} b={66} stroke={C.white} w={4} />
    <g opacity={dp} transform={`translate(1660 990) scale(${.6 + .4 * dp})`}><circle r={30} fill={C.bg} stroke={C.white} strokeWidth={3} /><image href={staticFile('icons/drone.webp')} x={-24} y={-24} width={48} height={48} /></g>
    <g opacity={ease(f, 90, 102)}><rect x={1506} y={1008} width={118} height={48} rx={10} fill={C.white} /><text x={1565} y={1044} textAnchor="middle" fontFamily={F} fontWeight={800} fontSize={34} fill={C.ink}>10 м</text></g>
  </>}>
    <Caption text="Выпуск против ветра" start={92} />
  </Crop> }
const Cursor = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <svg width={52} height={60} viewBox="0 0 26 30" style={{ position: 'absolute', left: x - 6, top: y - 4, transform: `scale(${s})`, transformOrigin: '6px 4px', filter: 'drop-shadow(0 4px 8px rgba(0,0,0,.5))' }}><path d="M3 2 L3 24 L9 18.5 L13 27 L17 25.2 L13 17 L21 17 Z" fill="#fff" stroke="#000" strokeWidth={1.4} strokeLinejoin="round" /></svg>
const Chip = ({ style }: { style?: React.CSSProperties }) => <div style={{ position: 'absolute', display: 'flex', alignItems: 'center', gap: 16, padding: '18px 30px', borderRadius: 999, background: C.green, color: C.ink, fontFamily: F, fontWeight: 800, fontSize: 44, boxShadow: '0 20px 50px rgba(0,0,0,.45)', whiteSpace: 'nowrap', ...style }}>
  <svg width={38} height={38} viewBox="0 0 24 24"><path d="M6 2h8l5 5v15H6z" fill="none" stroke={C.ink} strokeWidth={2.2} strokeLinejoin="round" /><path d="M14 2v5h5" fill="none" stroke={C.ink} strokeWidth={2.2} /></svg>задание.kml</div>
const CropKml = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const k = 1920 / 1150
  const bx = (733 - 100) * k, by = 110 * k; const m = ease(f, 10, 52, Easing.inOut(Easing.cubic)); const press = f >= 60 && f < 68
  const fly = ease(f, 75, 112, Easing.in(Easing.cubic))
  return <Crop src="s09-after" x={100} y={0} w={1150} dur={dur} push={.03}>
    <div style={{ position: 'absolute', left: bx - 300, top: by - 66, width: 600, height: 132, borderRadius: 99, border: `5px solid ${C.green}`, opacity: f >= 60 ? 1 - ease(f, 64, 90) : 0, transform: `scale(${1 + .25 * ease(f, 60, 90)})` }} />
    {f >= 66 && <Chip style={{ left: bx - 170 + fly * 1300, top: by + 120 - fly * 260, opacity: ease(f, 66, 72), transform: `rotate(${fly * -8}deg)` }} />}
    <Caption text="Задание для дрона" start={8} />
    <Cursor x={1500 + (bx + 40 - 1500) * m} y={900 + (by + 10 - 900) * m} s={press ? .86 : 1} />
  </Crop> }
const IsoDrone = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const p = ease(f, 0, 36)
  return <Photo src="photos/iso-drift.png" dur={dur} to={1.05} ox="30% 30%">
    <Chip style={{ left: -500 + 1150 * p, top: 120 - 40 * p, transform: `rotate(${(1 - p) * -8}deg) scale(.9)` }} />
    <Caption text="Задание в агродрон" start={24} />
  </Photo> }
const CropGh = ({ dur }: { dur: number }) => { const f = useCurrentFrame()
  return <Crop src="s12-gh-3" x={1230} y={790} w={1060} dur={dur} push={.05} svg={<>
    {[935, 1022, 1108, 1197].map((y, i) => <path key={i} d={`M 1240 ${y - 22} L 2290 ${y - 22}`} stroke={C.white} strokeWidth={3} strokeDasharray="18 34" strokeDashoffset={-f * 2.2 * (i % 2 ? -1 : 1)} opacity={.35 * ease(f, 0, 20)} />)}
  </>}>
    <Caption text="Ветра нет. Есть вентиляция." start={6} />
  </Crop> }
const CropWeeds = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const k = 1920 / 760
  const bars = [{ n: 'Нейросеть', v: .28, c: C.green, a: 60 }, { n: 'Цветовой метод', v: .05, c: C.grey, a: 90 }]
  return <Crop src="s02-analyzed" x={1215} y={830} w={760} dur={dur} push={.04}
    layers={<Img src={staticFile('shots/s03-weeds.png')} style={{ position: 'absolute', left: -1215 * k, top: -830 * k, width: SW * k, opacity: ease(f, 18, 40) }} />}>
    <div style={{ position: 'absolute', right: 90, top: 250, width: 720, padding: '44px 48px', borderRadius: 28, background: 'rgba(20,24,26,.94)', fontFamily: F, opacity: ease(f, 30, 44), transform: `translateX(${(1 - ease(f, 30, 48)) * 60}px)` }}>
      <div style={{ fontSize: 44, fontWeight: 800, color: C.white }}>Сорняки на снимке</div>
      <div style={{ fontSize: 36, fontWeight: 600, color: C.grey, marginTop: 6 }}>точность, IoU</div>
      {bars.map((b, i) => { const p = ease(f, b.a, b.a + 24, Easing.out(Easing.cubic))
        return <div key={i} style={{ marginTop: 36 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 40, fontWeight: 700, color: C.white }}><span>{b.n}</span><span style={{ color: b.c, fontVariantNumeric: 'tabular-nums' }}>{fmt(b.v * p, 2)}</span></div>
          <div style={{ height: 16, borderRadius: 8, background: 'rgba(255,255,255,.08)', marginTop: 12 }}><div style={{ height: 16, borderRadius: 8, width: `${b.v / .3 * 100 * p}%`, background: b.c }} /></div>
        </div> })}
    </div>
  </Crop> }
const Steppe = ({ dur }: { dur: number }) => { const f = useCurrentFrame()
  return <Photo src="photos/steppe-fields.png" dur={dur} dim={.25} to={1.05}>
    <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(10,12,13,.85) 0%, rgba(10,12,13,.5) 50%, rgba(10,12,13,0) 80%)', justifyContent: 'center', padding: '0 120px', fontFamily: F }}>
      <div style={{ fontSize: 240, fontWeight: 800, color: C.green, letterSpacing: '-0.05em', lineHeight: 1, opacity: ease(f, 0, 8), transform: `translateY(${(1 - ease(f, 0, 16)) * 40}px)` }}>43-59%</div>
      <div style={{ fontSize: 72, fontWeight: 800, color: C.white, marginTop: 16, opacity: ease(f, 12, 24) }}>экономия гербицида</div>
      <div style={{ fontSize: 40, fontWeight: 600, color: C.grey, marginTop: 18, opacity: ease(f, 30, 42) }}>полевые испытания UAEX</div>
    </AbsoluteFill>
  </Photo> }
const Cta = ({ dur }: { dur: number }) => { const f = useCurrentFrame(); const p = ease(f, 0, 30, Easing.out(Easing.quad))
  return <AbsoluteFill style={{ background: C.bg, justifyContent: 'center', alignItems: 'center', fontFamily: F }}>
    <div style={{ opacity: p * (1 - ease(f, dur - 30, dur, Easing.linear)), display: 'flex', flexDirection: 'column', alignItems: 'center', transform: `translateY(${(1 - p) * 24}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 36 }}>
        <Img src={staticFile('logo.png')} style={{ width: 170, height: 170 }} />
        <div style={{ fontSize: 160, fontWeight: 800, color: C.white, letterSpacing: '-0.04em' }}>DriftWise</div>
      </div>
      <div style={{ fontSize: 52, fontWeight: 600, color: C.grey, marginTop: 30, opacity: ease(f, 30, 50) }}>driftwise.vercel.app</div>
    </div>
  </AbsoluteFill> }

const SCENES: Record<string, (dur: number) => React.ReactNode> = {
  'hook-photo': d => <HookPhoto dur={d} />,
  'n101': () => <BigNum from={0} to={101} unit="л" sub="уходит на всё поле" dur={15} />,
  'drone-wind': d => <DroneWind dur={d} />,
  'plate-cloud': () => <Plate text="Ветер несёт облако на пасеку." />,
  'idea': () => <Idea />,
  'crop-foci': d => <CropFoci dur={d} />,
  'crop-cloud': d => <CropCloud dur={d} />,
  'tiles': () => <Tiles />,
  'plate-three': () => <Plate text="Один расчёт. Три варианта." />,
  'crop-plan': d => <CropPlan dur={d} />,
  'n126': () => <BigNum from={101} to={12.6} dec={1} unit="л" color={C.green} sub="только на очаги" sub2="вместо 101 л" dur={30} sub2At={36} />,
  'n94': () => <BigNum from={0} to={94} unit="%" color={C.green} sub="очагов закрыто" sub2="83% без учёта ветра" dur={18} sub2At={30} />,
  'crop-kml': d => <CropKml dur={d} />,
  'iso-drone': d => <IsoDrone dur={d} />,
  'gh-photo': d => <Photo src="photos/greenhouse.png" dur={d} dim={.1}><Caption text="Теплица и шмели" sub="тот же расчёт" start={6} /></Photo>,
  'crop-gh': d => <CropGh dur={d} />,
  'crop-weeds': d => <CropWeeds dur={d} />,
  'steppe': d => <Steppe dur={d} />,
  'plate-drone': () => <Plate text="Подсказываем дрону, откуда брызгать." />,
  'beekeeper': d => <Photo src="photos/beekeeper.png" dur={d} dim={.35} to={1.05} ox="40% 35%"><Caption text="Поле цветёт. Пчёлы живы." start={8} /></Photo>,
  'cta': d => <Cta dur={d} />,
}
export const Promo60: React.FC = () => {
  useFonts()
  return <AbsoluteFill style={{ background: C.bg }}>
    {TL.shots.map(s => { const from = s2f(s.t), d = s2f(s.d)
      return <Sequence key={s.id} from={from} durationInFrames={d} name={s.id}>{SCENES[s.id](d)}</Sequence> })}
  </AbsoluteFill>
}
