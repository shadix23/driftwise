// Безголовый экспорт: pitch.html -> DriftWise-pitch.pdf (вектор, ссылки кликабельны), preview/slide-NN.png, preview/contact-sheet.jpg
// Свой headless Chrome с временным профилем (chrome.mjs), окна пользователя не трогает. Использование: node export.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'; import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { launch, sleep } from './chrome.mjs'
const HERE = dirname(fileURLToPath(import.meta.url))
const { send, ev, close } = await launch(['--allow-file-access-from-files'])
await send('Page.enable')
const W = 1920, H = 1080
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: 'file://' + join(HERE, 'pitch.html') }); await sleep(2500)
await ev('document.fonts.ready.then(()=>1)'); await sleep(500)
console.log('overflow:', await ev('document.body.dataset.overflow'))
mkdirSync(join(HERE, 'preview'), { recursive: true })
const n = await ev("document.querySelectorAll('section').length")
for (let i = 0; i < n; i++) {
  const y = await ev(`document.querySelectorAll('section')[${i}].getBoundingClientRect().top + scrollY`)
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y, width: W, height: H, scale: 1 } })
  writeFileSync(join(HERE, 'preview', `slide-${String(i + 1).padStart(2, '0')}.png`), Buffer.from(r.result.data, 'base64'))
}
const pdf = await send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true })
writeFileSync(join(HERE, 'DriftWise-pitch.pdf'), Buffer.from(pdf.result.data, 'base64'))
console.log('slides:', n); await close()
execFileSync('python3', [join(HERE, 'sheet.py')], { stdio: 'inherit' })
