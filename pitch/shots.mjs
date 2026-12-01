// Свежие кадры прототипа для слайдов: node shots.mjs [url]. Свой headless Chrome (chrome.mjs), чужие окна не трогает.
// Пишет assets/shots/{before,cloud,plan,plan3d,m375}.png (1440x900 @2x, телефон 390x844 @3x) и rects.json (рамка карты).
import { writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
const URL = process.argv[2] || 'https://driftwise.vercel.app/app'
const { send, ev, close } = await launch()
await send('Page.enable')
const click = async (re) => {
  const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>${re}.test(b.innerText.trim())&&b.offsetParent);if(!b.length)return false;b[0].click();return b[0].innerText.trim()})()`)
  console.log('click', re, '->', ok); await sleep(3500); return ok
}
const rects = {}
const mapRect = () => ev(`(()=>{let best=null,ba=0;document.querySelectorAll('canvas,svg').forEach(e=>{const r=e.getBoundingClientRect();const a=r.width*r.height;if(a>ba){ba=a;best={x:r.x,y:r.y,w:r.width,h:r.height}}});return best})()`)
const shot = async (name, scale) => {
  const r = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`assets/shots/${name}.png`, Buffer.from(r.result.data, 'base64')); rects[name] = await mapRect(); console.log('shot', name, JSON.stringify(rects[name]))
}
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
await send('Page.navigate', { url: URL }); await sleep(7000)
await shot('before')
await click('/Анализировать/'); await sleep(4000)
await shot('analyzed')
await click('/сплошн/i'); await sleep(3000)
await shot('cloud')
await click('/предписан/i'); await sleep(5000)
await shot('plan')
console.log(await ev(`[...document.querySelectorAll('button')].map(b=>b.innerText.trim().replace(/\\s+/g,' ')).filter(Boolean).join(' | ')`))
await click('/^3D$/'); await sleep(4000)
await shot('plan3d')
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true })
await send('Page.navigate', { url: URL }); await sleep(7000)
await click('/Анализировать/'); await sleep(3000); await click('/сплошн/i'); await sleep(2000); await click('/предписан/i'); await sleep(4000)
await ev('scrollTo(0,0)'); await sleep(500)
await shot('m375')
writeFileSync('assets/shots/rects.json', JSON.stringify(rects, null, 1))
await close()
