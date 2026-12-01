// Свой headless Chrome для снимков и записи: отдельный каталог профиля, порт отладки выбирает сам Chrome (--remote-debugging-port=0),
// поэтому скрипт не может подключиться к чужому процессу Chrome. Использование: const c = await launch(); await c.send(...); await c.close()
import { spawn } from 'node:child_process'; import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'; import { join } from 'node:path'
const CH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export async function launch(extra = []) {
  const prof = mkdtempSync(join(tmpdir(), 'ft-chrome-'))
  const proc = spawn(CH, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist', ...extra, 'about:blank'], { stdio: 'ignore' })
  const portFile = join(prof, 'DevToolsActivePort'); let port
  for (let k = 0; k < 100 && !port; k++) { if (existsSync(portFile)) port = +readFileSync(portFile, 'utf8').split('\n')[0]; else await sleep(100) }
  if (!port) { proc.kill(); throw new Error('Chrome did not start') }
  let t; for (let k = 0; k < 50; k++) { try { t = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); if (t.find(x => x.type === 'page')) break } catch {} await sleep(200) }
  const ws = new WebSocket(t.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => ws.onopen = r)
  let id = 0; const pend = new Map(); const on = new Map()
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id) } else if (m.method && on.has(m.method)) on.get(m.method)(m.params) }
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.result.value
  const key = (k, code = '') => ev(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},code:${JSON.stringify(code)},bubbles:true}))`)
  const close = async () => { ws.close(); proc.kill(); await sleep(300); rmSync(prof, { recursive: true, force: true }) }
  return { send, ev, key, on: (m, f) => on.set(m, f), close }
}
