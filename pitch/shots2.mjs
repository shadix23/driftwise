// Доп. кадры для цепочки шагов (слайд 4) и слоя нейросети (слайд 7): raw, lesions, nn.
// node shots2.mjs [base]. Свой headless Chrome (chrome.mjs). Дописывает рамки в assets/shots/rects.json.
import { writeFileSync, readFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
const BASE = (process.argv[2] || 'https://driftwise.vercel.app').replace(/\/$/, '')
const { send, ev, close } = await launch()
await send('Page.enable')
const rects = JSON.parse(readFileSync('assets/shots/rects.json', 'utf8'))
const mapRect = () => ev(`(()=>{let best=null,ba=0;document.querySelectorAll('canvas,svg,img').forEach(e=>{const r=e.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;const a=r.width*r.height;if(a>ba){ba=a;best=r}});return best&&{x:best.x,y:best.y,w:best.width,h:best.height}})()`)
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); writeFileSync(`assets/shots/${name}.png`, Buffer.from(r.result.data, 'base64')); rects[name] = await mapRect(); console.log('shot', name, JSON.stringify(rects[name])) }
const click = async (re, wait = 4000) => { const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].filter(b=>${re}.test((b.innerText+' '+(b.getAttribute('aria-label')||'')).trim())&&b.offsetParent&&!b.disabled);if(!b.length)return false;b[0].click();return b[0].innerText.trim()||b[0].getAttribute('aria-label')})()`); console.log('click', re, '->', ok); await sleep(wait); return ok }
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1500, deviceScaleFactor: 2, mobile: false })
await send('Page.navigate', { url: BASE + '/app' }); await sleep(8000)
await shot('raw')
await click('/Анализировать/', 7000)
await shot('lesions')
for (let k = 0; k < 10; k++) { if (await click('/Сорняки \\(нейросеть\\)/', 2500)) break; await sleep(2000) }
await sleep(3000)
await shot('nn')
writeFileSync('assets/shots/rects.json', JSON.stringify(rects, null, 1))
await close()
