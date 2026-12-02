// Разведка нового интерфейса DriftWise: кнопки и скриншоты по шагам. node probe2.mjs <outdir>
import { writeFileSync } from 'node:fs'
import { launch, sleep } from '../../chrome.mjs'
const OUT = process.argv[2] || '.'
const { send, ev, close } = await launch(['--force-device-scale-factor=1.5', '--window-size=1536,951'])
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 0, mobile: false })
let n = 0
const dump = async tag => {
  const r = await ev(`(()=>{const B=[...document.querySelectorAll('button,a,select,[role=tab],[role=slider],input[type=range],[role=button],[data-card],article')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return (b.tagName[0]+':'+(b.innerText||b.value||b.getAttribute('aria-label')||b.type||'').trim().replace(/\\s+/g,' ').slice(0,34)+'@'+Math.round(r.x+r.width/2)+','+Math.round(r.y+r.height/2))});const t=document.body.innerText;return {btn:B.join(' | '),bad:(t.match(/.{0,25}(офлайн|хакатон|ошибк|error|offline).{0,25}/gi)||[])}})()`)
  console.log('\n==', tag, 'BAD', JSON.stringify(r.bad)); console.log(r.btn.slice(0, 1800))
  const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 60 }); writeFileSync(`${OUT}/${String(++n).padStart(2,'0')}-${tag}.jpg`, Buffer.from(s.result.data, 'base64'))
}
const click = async (re, wait) => { const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button,a,[role=button]')].filter(b=>${re}.test((b.innerText||b.getAttribute('aria-label')||'').trim())&&b.offsetParent&&!b.disabled);if(!b.length)return false;b[0].click();return (b[0].innerText||b.getAttribute('aria-label')).trim().slice(0,40)})()`); console.log('click', re, ok); await sleep(wait) }
await send('Page.navigate', { url: 'https://driftwise.vercel.app/app' }); await sleep(9000)
await dump('start')
await click('/Анализировать/', 6000); await click('/сплошн/i', 5000); await click('/предписан/i', 7000)
await click('/^Ветер/', 3000); await dump('windcard')
console.log('sliders', await ev(`JSON.stringify([...document.querySelectorAll('[role=slider],input[type=range]')].filter(e=>e.offsetParent).map(i=>{const r=i.getBoundingClientRect();return [i.getAttribute('aria-label')||i.closest('label,div')?.innerText?.slice(0,30),Math.round(r.x),Math.round(r.y),Math.round(r.width),i.min||i.getAttribute('aria-valuemin'),i.max||i.getAttribute('aria-valuemax'),i.value||i.getAttribute('aria-valuenow')]}))`))
await click('/^Расчёт$/', 3000); await dump('calc')
await click('/^Закрыть$/', 1500)
console.log('select', await ev(`(()=>{const s=document.querySelector('select');return s?[...s.options].map(o=>o.value+':'+o.text).join(','):'none'})()`))
await ev(`(()=>{const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.text==='3D'));const o=[...s.options].find(o=>o.text==='3D');s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(6000); await dump('3d')
await ev(`(()=>{const s=[...document.querySelectorAll('select')].find(s=>[...s.options].some(o=>o.text==='2D'));const o=[...s.options].find(o=>o.text==='2D');s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}))})()`); await sleep(3000)
await click('/^Сорняки/', 3000); await dump('weeds')
await click('/^Теплица$/', 5000); await dump('gh')
for (let k=0;k<5;k++){ const t=await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&b.getBoundingClientRect().y<120&&b.getBoundingClientRect().x>250&&b.getBoundingClientRect().x<600);if(!b)return null;b.click();return b.innerText.trim()})()`); console.log('gh step',k,t); await sleep(3500); if(!t)break }
await dump('gh-end')
await close()
