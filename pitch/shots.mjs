// Свежие кадры прода для слайдов: node shots.mjs [base]. Свой headless Chrome (chrome.mjs), чужие окна не трогает.
// Пишет assets/shots/{hero,cloud,plan,planmap,drawer,plan3d,greenhouse,m375}.png (1440x900 @2x, телефон 390x844 @3x)
// и rects.json (рамка самого большого canvas/svg на кадре). Путь /app: Анализировать -> Смоделировать сплошную -> Построить предписание.
import { writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
const BASE = (process.argv[2] || 'https://driftwise.vercel.app').replace(/\/$/, '')
const APP = BASE + '/app'
const { send, ev, close } = await launch()
await send('Page.enable')
const click = async (re, wait = 3500) => {
  const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].filter(b=>${re}.test(b.innerText.trim())&&b.offsetParent&&!b.disabled);if(!b.length)return false;b[0].click();return b[0].innerText.trim()})()`)
  console.log('click', re, '->', ok); await sleep(wait); return ok
}
const rects = {}
const mapRect = () => ev(`(()=>{let best=null,ba=0;document.querySelectorAll('canvas,svg').forEach(e=>{const r=e.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;const a=r.width*r.height;if(a>ba){ba=a;best={x:r.x,y:r.y,w:r.width,h:r.height}}});return best})()`)
const offline = async (name) => { const m = await ev(`document.body.innerText.match(/.{0,30}офлайн.{0,30}/gi)`); if (m) console.log('!! офлайн на', name, m) }
const shot = async (name) => {
  await offline(name)
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`assets/shots/${name}.png`, Buffer.from(r.result.data, 'base64')); rects[name] = await mapRect(); console.log('shot', name, JSON.stringify(rects[name]))
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
// лендинг: hero (фото дрона в сумерках + окно «План вылета»)
await send('Page.navigate', { url: BASE + '/' }); await sleep(9000)
await shot('hero')
// приложение (тема «Графит», сетка Weathry): Анализировать -> сплошная -> предписание
const byLabel = async (lab, wait = 3500) => { const ok = await ev(`(()=>{const b=document.querySelector('button[aria-label="${lab}"]');if(!b)return false;b.click();return true})()`); console.log('label', lab, ok); await sleep(wait) }
// карта крупно для слайда сравнения: высокий вьюпорт, без полосы выбора снимка
const tall = async (on) => { await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: on ? 1500 : 900, deviceScaleFactor: 2, mobile: false }); await sleep(1500); await ev(`(()=>{const g=document.querySelector('[aria-label="Снимок поля"]');if(g)g.style.visibility='${on ? 'hidden' : ''}'})()`); await sleep(500) }
const mapView = async () => { await ev(`(()=>{let best=null,ba=0;document.querySelectorAll('canvas,svg').forEach(e=>{const r=e.getBoundingClientRect();const a=r.width*r.height;if(a>ba){ba=a;best=e}});best&&best.scrollIntoView({block:'center'})})()`); await sleep(1200) }
await send('Page.navigate', { url: APP }); await sleep(7000)
await click('/Анализировать/', 6000)
await click('/сплошн/i', 4000)
await tall(true); await shot('cloud'); await tall(false)
await ev('scrollTo(0,0)')
await click('/предписан/i', 5000)
await ev('scrollTo(0,0)'); await sleep(800)
await shot('plan')
await tall(true); await shot('planmap'); await tall(false)
await ev('scrollTo(0,0)'); await sleep(500)
// боковая панель «Расчёт»: карточка «Риск для пчёл» открывает её
console.log('drawer', await ev(`(()=>{const b=[...document.querySelectorAll('button,[role=button]')].find(b=>/Риск для пчёл/.test(b.innerText));if(!b)return false;b.click();return true})()`)); await sleep(2500)
await shot('drawer')
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(1200)
await byLabel('3D-вид', 7000)
await shot('plan3d')
// теплица: 5 шагов кнопкой «дальше» (залитая пилюля)
await byLabel('Поле', 1500)
await byLabel('Теплица', 4000)
for (let k = 0; k < 4; k++) { console.log('gh step', await ev(`(()=>{const b=document.querySelector('button.bg-btn');if(!b)return false;const t=b.innerText.trim();b.click();return t})()`)); await sleep(2500) }
await ev('scrollTo(0,0)'); await sleep(500)
await shot('greenhouse')
// телефон
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true })
await send('Page.navigate', { url: APP }); await sleep(7000)
await click('/Анализировать/'); await click('/сплошн/i', 2000); await click('/предписан/i', 4000)
await ev('scrollTo(0,0)'); await sleep(500)
await shot('m375')
writeFileSync('assets/shots/rects.json', JSON.stringify(rects, null, 1))
await close()
