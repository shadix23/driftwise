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

const lab = `((b.innerText||'').trim()||b.getAttribute('aria-label')||b.title||'').trim()`
const hb = `(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().y<120&&b.getBoundingClientRect().x>250&&b.getBoundingClientRect().x<620&&!/Назад/.test(b.innerText)).sort((a,c)=>c.getBoundingClientRect().x-a.getBoundingClientRect().x).find(b=>1);const st=(document.body.innerText.match(/Шаг \\d из \\d[^\\n]*/)||[''])[0];return b?{t:${lab},d:b.disabled,x:b.getBoundingClientRect().x,st}:{st}})()`
await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>/^Теплица$/.test(${lab}));b.click()})()`); await sleep(5000)
for (let k=0;k<6;k++){
  for (let j=0;j<12;j++){ const h=await ev(hb); if(j%3==0) console.log(k,j,JSON.stringify(h)); if(h.t&&!h.d) break; await sleep(700) }
  await dump('gh'+k)
  const t=await ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&b.getBoundingClientRect().y<120&&b.getBoundingClientRect().x>250&&b.getBoundingClientRect().x<620&&!/Назад/.test(b.innerText)).sort((a,c)=>c.getBoundingClientRect().x-a.getBoundingClientRect().x).find(b=>1);if(!b)return null;b.dispatchEvent(new MouseEvent('click',{bubbles:true}));return ${lab}})()`); console.log('clicked',t); await sleep(1500)
}
await close()
