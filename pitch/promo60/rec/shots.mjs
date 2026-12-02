// Снимки /app DriftWise в 2560x1440 (вьюпорт 1600x900, DSF 1.6) для кроп-планов промо 60 с.
// node shots.mjs  -> ../public/shots/*.png + log
import { writeFileSync, mkdirSync } from 'node:fs'
import { launch, sleep } from '../../chrome.mjs'
const OUT = new URL('../public/shots/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true })
const W = 1600, H = 900, DSF = 1.6
const { send, ev, close } = await launch([`--force-device-scale-factor=${DSF}`, `--window-size=${W},${H + 87}`])
await send('Page.enable')
await send('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {})
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DSF, mobile: false })
const LAB = `((b.innerText||'').trim()||b.getAttribute('aria-label')||b.title||'').trim()`
const find = re => ev(`(()=>{const b=[...document.querySelectorAll('button,a,[role=tab]')].filter(b=>${re}.test(${LAB})&&b.offsetParent&&!b.disabled);if(!b.length)return null;const r=b[0].getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,t:(b=>${LAB})(b[0]).slice(0,30),r:[r.x,r.y,r.width,r.height].map(Math.round)}})()`)
const mouse = (type, x, y, buttons = 0) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 })
const clickAt = async (x, y) => { await mouse('mouseMoved', x, y); await sleep(80); await mouse('mousePressed', x, y, 1); await sleep(70); await mouse('mouseReleased', x, y, 0) }
const log = []
const click = async re => { const b = await find(re); log.push(['click', re, b]); if (!b) return false; await clickAt(b.x, b.y); return b }
const shot = async name => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(OUT + name + '.png', Buffer.from(r.result.data, 'base64'))
  const btn = await ev(`[...document.querySelectorAll('button,[role=tab],input[type=range]')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return (b.innerText||b.getAttribute('aria-label')||b.type).trim().replace(/\\s+/g,' ').slice(0,26)+'@'+Math.round(r.x)+','+Math.round(r.y)+','+Math.round(r.width)+'x'+Math.round(r.height)}).join(' | ')`)
  log.push(['shot', name, btn]); console.log('shot', name)
  if (/^s0[2356]/.test(name)) { // чистая карта: прячем легенду «Куда ляжет препарат» и ряд чипов полей (для кропов)
    await ev(`(()=>{const all=[...document.querySelectorAll('div,section,aside,nav')];const area=e=>{const r=e.getBoundingClientRect();return r.width*r.height};const pick=f=>all.filter(f).sort((a,b)=>area(a)-area(b))[0];
      const a=pick(e=>/^Куда ляжет препарат/.test((e.innerText||'').trim()));const b=pick(e=>{const t=e.innerText||'';return /Сад,/.test(t)&&/Своё фото/.test(t)&&/Акмолинская/.test(t)});window.__hid=[a,b].filter(Boolean);window.__hid.forEach(e=>e.style.visibility='hidden')})()`)
    await sleep(150); const c = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(OUT + name + '-clean.png', Buffer.from(c.result.data, 'base64'))
    await ev(`(window.__hid||[]).forEach(e=>e.style.visibility='')`) } }
await send('Page.navigate', { url: 'https://driftwise.vercel.app/app' }); await sleep(10000)
await shot('s01-start')
await click('/Анализировать/'); for (let k = 0; k < 60 && !(await find('/^Сорняки/')); k++) await sleep(150); await sleep(1200)
await shot('s02-analyzed')
await click('/^Сорняки/'); await sleep(1800); await shot('s03-weeds'); await click('/^Сорняки/'); await sleep(400)
await click('/^Диагноз и расчёт/'); await sleep(700); await click('/^Диагноз$/'); await sleep(4500); await shot('s04-diag')
await click('/^Закрыть$/'); await sleep(1000)
await click('/сплошн/i'); await sleep(3000); await shot('s05-blanket-a'); await sleep(5000); await shot('s05-blanket-b')
await click('/предписан/i'); await sleep(4000); await shot('s06-plan-a'); await sleep(6000); await shot('s06-plan-b')
await click('/^Без учёта ветра/'); await sleep(3000); await shot('s07-nowind')
await click('/^Расчёт$/'); await sleep(4000); await shot('s08-calc')
await click('/^Закрыть$/'); await sleep(1000); await shot('s09-after')
await click('/^Ветер/'); await sleep(900)
const s = await ev(`(()=>{const i=[...document.querySelectorAll('[role=slider],input[type=range]')].filter(e=>e.offsetParent)[0];if(!i)return null;let el=i;while(el.parentElement&&el.getBoundingClientRect().width<40)el=el.parentElement;const tr=el.getBoundingClientRect();const th=i.getBoundingClientRect();return {x:tr.x,y:th.y+th.height/2,w:tr.width,tx:th.x+th.width/2,min:+(i.getAttribute('aria-valuemin')??i.min),max:+(i.getAttribute('aria-valuemax')??i.max),v:+(i.getAttribute('aria-valuenow')??i.value)}})()`)
log.push(['slider', s]); console.log('slider', JSON.stringify(s))
if (s) {
  const xs = v => Math.min(s.x + s.w - 4, Math.max(s.x + 4, s.tx + (v - s.v) / (s.max - s.min) * s.w))
  let cx = s.tx; await mouse('mouseMoved', cx, s.y); await mouse('mousePressed', cx, s.y, 1)
  for (const [i, v] of [[0, 1.5], [1, 3], [2, 4.5], [3, 6], [4, 7.5]].map(([i, v]) => [i, v])) {
    const tx = xs(v); for (let k = 1; k <= 10; k++) { await mouse('mouseMoved', cx + (tx - cx) * k / 10, s.y, 1); await sleep(25) } cx = tx
    await sleep(900); await shot('s10-wind-' + i)
  }
  await mouse('mouseReleased', cx, s.y, 0)
}
await sleep(800); const k = await find('/KML/'); log.push(['kml', k]); if (k) { await mouse('mouseMoved', k.x, k.y); await sleep(600) } await shot('s11-kml')
await click('/KML/'); await sleep(1500); await shot('s11-kml-after')
await click('/^Теплица$/'); await sleep(3500); await shot('s12-gh-0')
for (let j = 1; j <= 3; j++) { const b = await ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>{const r=b.getBoundingClientRect();return b.offsetParent&&!b.disabled&&r.y<140&&r.x>250&&r.x<800&&!/Назад/.test(b.innerText)}).sort((a,c)=>c.getBoundingClientRect().x-a.getBoundingClientRect().x)[0];if(!b)return null;const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,t:b.innerText.trim()}})()`); log.push(['hero', b]); if (!b) break; await clickAt(b.x, b.y); await sleep(2200); await shot('s12-gh-' + j) }
writeFileSync(new URL('./shots-log.json', import.meta.url).pathname, JSON.stringify(log, null, 1))
await close()
