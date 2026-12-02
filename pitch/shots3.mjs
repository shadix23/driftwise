// Кадр теплицы, шаг 4 (микроклимат для цветения): node shots3.mjs [base] -> assets/shots/gh4.png (1440x900 @2x)
import { writeFileSync } from 'node:fs'
import { launch, sleep } from './chrome.mjs'
const BASE = (process.argv[2] || 'http://localhost:5190').replace(/\/$/, '')
const { send, ev, close } = await launch()
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false })
await send('Page.navigate', { url: BASE + '/app#greenhouse/4' }); await sleep(9000)
console.log(await ev(`document.body.innerText.slice(0,700)`))
const r = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync('assets/shots/gh4.png', Buffer.from(r.result.data, 'base64'))
await close()
