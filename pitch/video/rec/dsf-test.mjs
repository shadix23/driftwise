import { launch, sleep } from '../../chrome.mjs'
for (const mode of ['flag', 'flagemu']) {
  const { send, ev, on, close } = await launch(mode === 'flag' ? ['--force-device-scale-factor=1.5', '--window-size=1536,951'] : ['--force-device-scale-factor=1.5', '--window-size=1536,951'])
  await send('Page.enable')
  if (mode !== 'flag') await send('Emulation.setDeviceMetricsOverride', { width: 1536, height: 864, deviceScaleFactor: 0, mobile: false })
  await send('Page.navigate', { url: 'https://driftwise.vercel.app/app' }); await sleep(5000)
  let got = null; on('Page.screencastFrame', async p => { send('Page.screencastFrameAck', { sessionId: p.sessionId }); if(!got){got=p.metadata;(await import('node:fs')).writeFileSync('dsf-'+mode+'.jpg',Buffer.from(p.data,'base64'))} })
  await send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: 4000, maxHeight: 3000 }); await sleep(1500)
  console.log(mode, JSON.stringify(got), await ev('innerWidth+"x"+innerHeight+" dpr "+devicePixelRatio'))
  await close()
}
