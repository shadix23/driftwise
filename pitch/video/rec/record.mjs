// Запись золотого пути DriftWise: свой headless Chrome (chrome.mjs), CDP screencast, нарисованный курсор.
// node record.mjs <имя> [url]  -> raw/<имя>/*.jpg + raw/<имя>/frames.json + events-<имя>.json
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { launch, sleep } from '../../chrome.mjs'
const NAME = process.argv[2] || 'app'
const URL = process.argv[3] || 'https://driftwise.vercel.app/app'
const W = 1536, H = 864, DSF = 1.5
const dir = `raw/${NAME}`; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true })
const { send, ev, on, close } = await launch(['--force-device-scale-factor=1.5', '--window-size=1536,951'])
await send('Page.enable')
await send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {})
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 0, mobile: false })
const CURSOR = `(()=>{if(document.getElementById('__cur'))return;const d=document.createElement('div');d.id='__cur';d.innerHTML='<svg width="26" height="30" viewBox="0 0 26 30"><path d="M3 2 L3 24 L9 18.5 L13 27 L17 25.2 L13 17 L21 17 Z" fill="#E6EEF2" stroke="#000412" stroke-width="1.6" stroke-linejoin="round"/></svg>';Object.assign(d.style,{position:'fixed',left:'0',top:'0',zIndex:2147483647,pointerEvents:'none',transform:'translate(1100px,600px)',transition:'transform 0ms',filter:'drop-shadow(0 2px 4px rgba(0,0,0,.5))',opacity:'0'});document.documentElement.appendChild(d);const r=document.createElement('div');r.id='__ring';Object.assign(r.style,{position:'fixed',left:'-18px',top:'-18px',width:'36px',height:'36px',borderRadius:'50%',border:'2px solid #2BF08A',zIndex:2147483646,pointerEvents:'none',opacity:'0',transform:'translate(0,0) scale(.4)'});document.documentElement.appendChild(r)})()`
await send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('DOMContentLoaded',()=>${CURSOR})` })
const frames = []; let n = 0; let rec = false
on('Page.screencastFrame', async p => {
  send('Page.screencastFrameAck', { sessionId: p.sessionId })
  if (!rec) return
  const f = `${String(++n).padStart(5, '0')}.jpg`; writeFileSync(`${dir}/${f}`, Buffer.from(p.data, 'base64')); frames.push({ f, t: p.metadata.timestamp })
})
const events = []; let t0 = 0
const mark = (k, extra = {}) => { const t = Date.now() / 1000 - t0; events.push({ k, t: +t.toFixed(3), ...extra }); console.log(t.toFixed(2), k, JSON.stringify(extra)) }
let cx = 1100, cy = 600
const showCursor = () => ev(`(${CURSOR})(),document.getElementById('__cur').style.opacity='1'`)
const moveTo = async (x, y, ms = 750) => {
  await ev(`(()=>{const d=document.getElementById('__cur');d.style.transition='transform ${ms}ms cubic-bezier(.45,0,.2,1)';d.style.transform='translate(${x - 3}px,${y - 2}px)'})()`)
  await sleep(ms + 60); cx = x; cy = y
}
const ring = () => ev(`(()=>{const r=document.getElementById('__ring');r.style.transition='none';r.style.opacity='.9';r.style.transform='translate(${cx}px,${cy}px) scale(.4)';r.offsetWidth;r.style.transition='transform 420ms ease-out, opacity 420ms ease-out';r.style.transform='translate(${cx}px,${cy}px) scale(1.2)';r.style.opacity='0'})()`)
const LAB = `((b.innerText||'').trim()||b.getAttribute('aria-label')||b.title||'').trim()`
const find = re => ev(`(()=>{const b=[...document.querySelectorAll('button,a,[role=tab]')].filter(b=>${re}.test(${LAB})&&b.offsetParent&&!b.disabled);if(!b.length)return null;const r=b[0].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,t:(b=>${LAB})(b[0]).slice(0,30)}})()`)
const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 })
const clickAt = async (x, y, label) => {
  await moveTo(x, y); mark('click', { label, x, y }); await ring()
  await mouse('mousePressed', x, y, 1); await sleep(70); await mouse('mouseReleased', x, y, 0)
}
const click = async (re, label) => { const b = await find(re); if (!b) { console.log('!! not found', re); return false } await clickAt(b.x, b.y, label || b.t); return true }
const bad = async tag => { const m = await ev(`document.body.innerText.match(/.{0,25}(офлайн|хакатон|ошибк|error|offline).{0,25}/gi)`); if (m) console.log('!! BAD', tag, m) }
const dump = async tag => console.log('== btn', tag, await ev(`[...document.querySelectorAll('button,[role=tab],input[type=range]')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return (b.innerText||b.getAttribute('aria-label')||b.type).trim().replace(/\\s+/g,' ').slice(0,30)+'@'+Math.round(r.x+r.width/2)+','+Math.round(r.y+r.height/2)}).join(' | ')`))
const drag = async (x0, y, x1, ms = 2200, label = 'drag') => {
  await moveTo(x0, y, 600); mark('drag', { label }); await mouse('mousePressed', x0, y, 1)
  const steps = Math.round(ms / 33)
  for (let i = 1; i <= steps; i++) { const k = i / steps; const e = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; const x = x0 + (x1 - x0) * e
    await ev(`document.getElementById('__cur').style.transition='none',document.getElementById('__cur').style.transform='translate(${x - 3}px,${y - 2}px)'`); await mouse('mouseMoved', x, y, 1); await sleep(33) }
  await mouse('mouseReleased', x1, y, 0); cx = x1; cy = y; mark('dragEnd')
}
// главная кнопка hero-карточки (правая в верхней строке, не «Назад»)
const hero = () => ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return b.offsetParent&&!b.disabled&&r.y<120&&r.x>250&&r.x<620&&!/Назад/.test(b.innerText)}).sort((a,c)=>c.getBoundingClientRect().x-a.getBoundingClientRect().x)[0];if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,t:b.innerText.trim()}})()`)
// выпадающий список 2D/3D: курсор и кольцо, значение ставится напрямую (нативный список в записи не виден)
const setView = async (v, label) => { const p = await ev(`(()=>{const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.text==='3D'));const r=s.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`)
  await moveTo(p.x, p.y); mark('click', { label }); await ring()
  await ev(`(()=>{const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.text==='3D'));const o=[...s.options].find(o=>o.text==='${v}');s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`) }
// ---- сценарий
await send('Page.navigate', { url: URL }); await sleep(9000)
await send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W * DSF, maxHeight: H * DSF, everyNthFrame: 1 })
await sleep(500); rec = true; t0 = Date.now() / 1000; mark('start')
await bad('start')
if (NAME === 'land') { await sleep(5000) } else { await sleep(1500); await showCursor(); await sleep(3500) }
if (NAME === 'app') {
  // анализ: курсор к кнопке, слой сорняков на словах «нейросеть», панель «Диагноз» на «агроном»
  await click('/Анализировать/', 'analyze'); await sleep(2500)
  for (let k = 0; k < 40 && !(await find('/^Сорняки/')); k++) await sleep(150)
  await sleep(300); await bad('analyzed')
  await click('/^Сорняки/', 'weeds'); await sleep(1700)
  await click('/^Сорняки/', 'weedsOff'); await sleep(100)
  await click('/^Диагноз и расчёт/', 'diagBtn'); await sleep(700)
  await click('/^Диагноз$/', 'diag'); await sleep(5200); await bad('diag')
  await click('/^Закрыть$/', 'close1'); await sleep(1200)
  await click('/сплошн/i', 'blanket'); await sleep(8200); await bad('cloud')
  // предписание: «Без учёта ветра» открывает «Снос» на словах «было бы 83», потом вкладка «Расчёт»
  await click('/предписан/i', 'plan'); await sleep(10850); await bad('plan')
  await click('/^Без учёта ветра/', 'noWind'); await sleep(3100)
  await click('/^Расчёт$/', 'calc'); await sleep(8200); await bad('calc')
  await click('/^Закрыть$/', 'close2'); await sleep(1000)
  await setView('3D', '3d'); await sleep(5000); await bad('3d')
  // кнопки ракурсов 3D лежат под чипами полей: остаёмся в ракурсе «Обзор»
  // ветер усиливается прямо в 3D: карточка «Ветер» -> ползунок «Скорость»
  await click('/^Ветер/', 'windcard'); await sleep(700)
  const s = await ev(`(()=>{const i=[...document.querySelectorAll('[role=slider],input[type=range]')].filter(e=>e.offsetParent)[0];if(!i)return null;let el=i;while(el.parentElement&&el.getBoundingClientRect().width<40)el=el.parentElement;const tr=el.getBoundingClientRect();const th=i.getBoundingClientRect();return {x:tr.x,y:th.y+th.height/2,w:tr.width,tx:th.x+th.width/2,min:+(i.getAttribute('aria-valuemin')??i.min),max:+(i.getAttribute('aria-valuemax')??i.max),v:+(i.getAttribute('aria-valuenow')??i.value)}})()`)
  console.log('slider', JSON.stringify(s))
  if (s) { const tgt = Math.min(s.x + s.w - 4, s.tx + (6.5 - s.v) / (s.max - s.min) * s.w); await drag(s.tx, s.y, tgt, 2000, 'wind') }
  console.log('wind now', await ev(`[...document.querySelectorAll('[role=slider],input[type=range]')].filter(e=>e.offsetParent).map(i=>i.getAttribute('aria-valuenow')??i.value).join(',')`))
  await sleep(1200); await bad('wind')
  await click('/KML/', 'kml'); await sleep(4000); await bad('kml')
} else if (NAME === 'gh') {
  await click('/^Теплица$/', 'gh'); await sleep(3000); await bad('gh')
  for (let k = 0; k < 4; k++) { const b = await hero(); if (!b) break; await clickAt(b.x, b.y, 'step' + k + ':' + b.t); await sleep(k === 3 ? 2500 : 1300); await bad('gh' + k) }
  // слой нейросети на чистом снимке поля
  await click('/^Поле$/', 'field'); await sleep(3000)
  await click('/Анализировать/', 'analyze2'); await sleep(4500)
  await click('/^Сорняки/', 'weeds2'); await sleep(10000); await bad('weeds2')
}
mark('end'); rec = false; await send('Page.stopScreencast')
writeFileSync(`${dir}/frames.json`, JSON.stringify(frames)); writeFileSync(`events-${NAME}.json`, JSON.stringify(events, null, 1))
const span = frames.at(-1).t - frames[0].t; console.log('frames', frames.length, 'span', span.toFixed(1), 'fps', (frames.length / span).toFixed(1), 'firstTs', frames[0].t, 't0', t0)
await close()
