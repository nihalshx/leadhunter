// Screen-recording helpers: launch the demo app, draw a cursor, blur phone numbers, record with CDP screencast.
const { _electron } = require('playwright'); const fs = require('fs'); const path = require('path')
const PROFILE = __dirname + '/profile'
const INIT = `(() => {
  if (window.__recInit) return; window.__recInit = true
  const css = document.createElement('style')
  css.textContent = '.rec-blur{filter:blur(6px)!important} #rec-cursor{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transform:translate(-100px,-100px);transition:transform .02s linear} #rec-cursor.down svg{transform:scale(.86)} #rec-cursor svg{transform-origin:4px 2px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))} [class*="UpdateBanner"]{display:none}'
  const cur = document.createElement('div'); cur.id = 'rec-cursor'
  cur.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 11-6.5 1.2 3.8 7.3-2.6 1.3-3.8-7.3L5 20z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>'
  const add = () => { if (!document.head || !document.body) return setTimeout(add, 50); document.head.appendChild(css); document.body.appendChild(cur) }
  add()
  addEventListener('mousemove', (e) => { cur.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)' }, true)
  addEventListener('mousedown', () => cur.classList.add('down'), true); addEventListener('mouseup', () => cur.classList.remove('down'), true)
  // blur anything that looks like a phone number (privacy), on every change
  const RX = /(\\+91[\\s\\d-]{8,}|\\b9[0-9]{4}\\s?[0-9]{5}\\b|\\b0?484[\\s-]?\\d{3}[\\s-]?\\d{4}\\b)/
  const scan = () => {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeValue.includes('127.0.0.1')) n.nodeValue = n.nodeValue.replace('127.0.0.1', 'Google Calendar'); if (RX.test(n.nodeValue) && n.parentElement && !n.parentElement.closest('textarea')) n.parentElement.classList.add('rec-blur') }
    document.querySelectorAll('input').forEach((i) => { if (RX.test(i.value)) i.classList.add('rec-blur') })
  }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  setInterval(scan, 150)
})()`
exports.launch = async (extra = {}) => {
  const app = await _electron.launch({
    executablePath: require('/home/user/leadhunter/node_modules/electron'),
    args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${__dirname}/note.wav`, '/home/user/leadhunter'],
    env: { ...process.env, NODE_OPTIONS: '', TZ: 'Asia/Kolkata', XDG_CONFIG_HOME: PROFILE, ...extra }
  })
  await app.context().addInitScript(INIT)
  const w = await app.firstWindow(); await w.waitForSelector('nav')
  await w.evaluate(INIT)
  await app.evaluate(({ BrowserWindow }) => { const b = BrowserWindow.getAllWindows().find((x) => x.isVisible()) || BrowserWindow.getAllWindows()[0]; b.setContentSize(1920, 1080); b.setPosition(0, 0); b.webContents.setZoomFactor(1.25) })
  await w.waitForTimeout(800)
  return { app, w }
}
// smooth human-ish mouse moves (CSS px of the zoomed page)
exports.mouse = (w) => {
  let pos = { x: 1200, y: 700 }
  const move = async (x, y, ms = 700) => { const steps = Math.max(8, Math.round(ms / 16)); for (let i = 1; i <= steps; i++) { const t = i / steps, e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; await w.mouse.move(pos.x + (x - pos.x) * e, pos.y + (y - pos.y) * e); await w.waitForTimeout(ms / steps) } pos = { x, y } }
  const to = async (loc, ms = 700, dx = 0.5, dy = 0.5) => { await loc.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {}); await w.waitForTimeout(80); const b = await loc.boundingBox(); if (!b) throw new Error('no box'); await move(b.x + b.width * dx, b.y + b.height * dy, ms) }
  const click = async (loc, ms = 700) => { await to(loc, ms); await w.waitForTimeout(120); await w.mouse.down(); await w.waitForTimeout(90); await w.mouse.up(); await w.waitForTimeout(150) }
  const type = async (text, delay = 70) => { for (const ch of text) { await w.keyboard.type(ch); await w.waitForTimeout(delay + ((ch.charCodeAt(0) * 7) % 40)) } }
  const scroll = async (dy, ms = 900) => { const steps = Math.round(ms / 30); for (let i = 0; i < steps; i++) { await w.mouse.wheel(0, dy / steps); await w.waitForTimeout(30) } }
  return { move, to, click, type, scroll, park: (x, y) => move(x, y, 500) }
}
// CDP screencast → JPEG frames with timestamps → constant 30 fps MP4
exports.recorder = async (app, w, name) => {
  const cdp = await w.context().newCDPSession(w)
  const dir = __dirname + '/frames/' + name; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true })
  const frames = []
  cdp.on('Page.screencastFrame', async (f) => { const i = frames.length; const file = `${dir}/${String(i).padStart(5, '0')}.jpg`; frames.push({ file, t: f.metadata.timestamp }); fs.writeFileSync(file, Buffer.from(f.data, 'base64')); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}) })
  return {
    async start() { await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 }); this.t0 = Date.now() / 1000 },
    async stop(out) {
      const end = Date.now() / 1000; await cdp.send('Page.stopScreencast')
      if (!frames.length) throw new Error('no frames')
      let list = ''
      for (let i = 0; i < frames.length; i++) { const next = i + 1 < frames.length ? frames[i + 1].t : end; list += `file '${frames[i].file}'\nduration ${Math.max(0.001, next - frames[i].t).toFixed(4)}\n` }
      list += `file '${frames[frames.length - 1].file}'\n`
      fs.writeFileSync(dir + '/list.txt', list)
      require('child_process').execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', dir + '/list.txt', '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', out])
      return { frames: frames.length, seconds: +(end - frames[0].t).toFixed(2) }
    }
  }
}
