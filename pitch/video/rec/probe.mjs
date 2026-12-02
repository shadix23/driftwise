import { launch, sleep } from '../../chrome.mjs'
const { send, ev, close } = await launch()
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
const dump = async (tag) => {
  const r = await ev(`(()=>{const B=[...document.querySelectorAll('button,a,input,select,[role=tab]')].filter(b=>b.offsetParent).map(b=>{const r=b.getBoundingClientRect();return (b.tagName+':'+(b.innerText||b.value||b.getAttribute('aria-label')||b.type||'').trim().replace(/\\s+/g,' ').slice(0,40)+'@'+Math.round(r.x)+','+Math.round(r.y)+','+Math.round(r.width)+'x'+Math.round(r.height))});const t=document.body.innerText;return {btn:B.join(' | '),bad:(t.match(/.{0,25}(офлайн|хакатон|ошибк|error).{0,25}/gi)||[]),h:document.documentElement.scrollHeight}})()`)
  console.log('==', tag, 'h', r.h, 'BAD', JSON.stringify(r.bad)); console.log(r.btn.slice(0, 2500))
}
const click = async (re, wait) => { const ok = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].filter(b=>${re}.test(b.innerText.trim())&&b.offsetParent&&!b.disabled);if(!b.length)return false;b[0].click();return b[0].innerText.trim()})()`); console.log('click', re, ok); await sleep(wait) }
await send('Page.navigate', { url: 'https://driftwise.vercel.app/app' }); await sleep(8000)
await dump('start')
await click('/Анализировать/', 6000); await dump('analyzed')
await click('/сплошн/i', 4000); await dump('cloud')
await click('/предписан/i', 5000); await dump('plan')
const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); (await import('node:fs')).writeFileSync('probe-plan.jpg', Buffer.from(s.result.data, 'base64'))
await close()
