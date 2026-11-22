// Screenshots of NextLead 1.3 for the download page (light + dark). Made-up businesses only.
// Needs fakeai13.cjs (agent) and fakeics13.cjs (own calendar) running; run on a fresh restore13.sh.
const L = require('./rec-lib.cjs'); const fs = require('fs')
const SP = '/tmp/claude-0/-home-user-leadhunter/5878fe74-6f8f-5ed0-8b32-a2064cadf64a/scratchpad'
const OUT = SP + '/site13'; fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const { app, w } = await L.launch({ HOME: SP + '/site-home' })
  const api = (fn, ...a) => w.evaluate(fn, ...a)
  const shot = async (name) => {
    // Hide phone digits (demo numbers could belong to someone real), no cursor.
    await w.evaluate(() => {
      const RX = /(\+91[\s-]?\d{4,5})[\s-]?\d{5}/g
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      for (let n = tw.nextNode(); n; n = tw.nextNode()) if (RX.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(RX, '$1 •••••')
      document.querySelectorAll('.rec-blur').forEach((e) => e.classList.remove('rec-blur'))
      const c = document.getElementById('rec-cursor'); if (c) c.style.display = 'none'
    })
    await w.waitForTimeout(200)
    const png = await app.evaluate(async ({ BrowserWindow }) => {
      const b = BrowserWindow.getAllWindows().find((x) => x.isVisible()) || BrowserWindow.getAllWindows()[0]
      return (await b.webContents.capturePage()).toPNG().toString('base64')
    })
    fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(png, 'base64'))
  }
  const go = async (hash, wait = 1800) => { await api((h) => { location.hash = h }, hash); await w.waitForTimeout(wait); await api(() => document.querySelector('main') && document.querySelector('main').scrollTo(0, 0)) }
  const scrollToText = async (re, off = 30) => { await api(([s, off]) => { const rx = new RegExp(s); const el = [...document.querySelectorAll('main h2,main h3,main div,main p,main span')].find((e) => e.children.length === 0 && rx.test(e.textContent)); if (!el) return; const card = el.closest('.rounded-2xl') || el; card.scrollIntoView({ block: 'start' }); document.querySelector('main').scrollBy(0, -off) }, [re.source, off]); await w.waitForTimeout(700) }
  const idOf = (n) => api((n) => window.api.leads.list({}).then((r) => (r.rows ?? r).find((x) => x.name.startsWith(n)).id), n)
  try {
    await api(() => window.api.settings.get().then((s) => window.api.settings.save({ mascot: { ...s.mascot, list: s.mascot.list.map((x) => ({ ...x, show: { ...x.show, greeting: false } })) } })))
    const pearl = await idOf('Pearl')
    await api(() => { try { localStorage.removeItem('nextlead-agent-chat') } catch {} })
    // Agent: a plan waiting for approval (stand-in AI answers like a real model would).
    await go('#/ask', 1200)
    await w.locator('textarea').first().fill('Set follow-up for Pearl Dental Care tomorrow 4 pm and add a note: send price list')
    await w.keyboard.press('Enter'); await w.waitForSelector('button:has-text("Approve all")', { timeout: 30000 }); await w.waitForTimeout(800)
    const scan = await api((p) => window.api.scan.latest(p), pearl)
    if (scan && scan.pngFile) fs.copyFileSync(scan.pngFile, OUT + '/scan.png')
    for (const theme of ['light', 'dark']) {
      await api((t) => window.api.settings.save({ theme: t }), theme); await w.reload(); await w.waitForSelector('nav'); await w.waitForTimeout(1500)
      await go('#/', 2500); await shot(`home-${theme}`)
      await go('#/leads'); await shot(`leads-${theme}`)
      await go('#/review'); await shot(`review-${theme}`)
      await go('#/leads/' + pearl, 2200); await scrollToText(/^PROBLEMS FOUND$/, 140); await shot(`detail-${theme}`)
      await scrollToText(/^Competitors nearby$/, 30); await shot(`compare-${theme}`)
      await go('#/calls'); await shot(`calls-${theme}`)
      await go('#/calendar', 2200); await shot(`calendar-${theme}`)
      await go('#/notes', 1200); await w.locator('text="This week"').first().click(); await w.waitForTimeout(900); await shot(`notes-${theme}`)
      await go('#/ask', 1500); await shot(`agent-${theme}`)
      await go('#/pipeline'); await shot(`pipeline-${theme}`)
      await go('#/', 2000); await scrollToText(/compared with the week before/, 28); await w.locator('button:has-text("Last week")').first().click().catch(() => {}); await w.waitForTimeout(900); await shot(`week-${theme}`)
    }
    await api(() => window.api.settings.save({ theme: 'light' }))
  } finally { await app.close() }
})().catch((e) => { console.error(e); process.exit(1) })
