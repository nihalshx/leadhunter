// 1.3 tour: records each scene of the real app (demo profile, made-up businesses only).
// Needs fakeai13.cjs (agent answers) and fakeics13.cjs (own calendar) running.
const L = require('./rec-lib.cjs'); const fs = require('fs')
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null
const OUT = __dirname + '/clips13'; fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const { app, w } = await L.launch()
  const hideQr = () => w.evaluate(() => { if (document.getElementById('qr-blur')) return; const s = document.createElement('style'); s.id = 'qr-blur'; s.textContent = 'svg[aria-label^="QR code"]{filter:blur(7px)}'; document.head.appendChild(s) })
  const m = L.mouse(w)
  const go = async (hash, wait = 1200) => { await w.evaluate((h) => { location.hash = h }, hash); await w.waitForTimeout(wait); await w.evaluate(() => document.querySelector('main') && document.querySelector('main').scrollTo(0, 0)); await hideQr(); await w.waitForTimeout(150) }
  const T = () => (Date.now() - t0) / 1000; let t0 = 0
  const until = async (s) => { const left = s - T(); if (left > 0) await w.waitForTimeout(left * 1000) }
  const scrollTo = async (loc, ms = 1300, top = 110) => { const b = await loc.boundingBox(); if (!b) return; await m.scroll(b.y - top, ms); await w.waitForTimeout(150) }
  const scrollMainTo = async (loc, ms, top) => { const y = await loc.evaluate((e) => e.getBoundingClientRect().top); await m.scroll(y - top, ms); await w.waitForTimeout(200) }
  const card = (t) => w.locator('div.rounded-2xl', { has: w.locator(`text="${t}"`) }).last()
  const scene = async (n, len, prep, act) => {
    if (only && !only.includes(n)) return
    await prep(); await hideQr()
    const r = await L.recorder(app, w, 'n' + n); await r.start(); t0 = Date.now()
    await act(); await until(len)
    const info = await r.stop(`${OUT}/s${String(n).padStart(2, '0')}.mp4`); console.log('scene', n, JSON.stringify(info))
  }
  const idOf = (n) => w.evaluate((n) => window.api.leads.list({}).then((r) => (r.rows ?? r).find((x) => x.name.startsWith(n)).id), n)
  // The floating buddy a bit bigger, so it reads in the video.
  await w.evaluate(() => window.api.settings.get().then((s) => window.api.settings.save({ mascot: { ...s.mascot, list: s.mascot.list.map((x) => ({ ...x, size: 'lg' })) } })))
  await w.evaluate(() => { try { localStorage.removeItem('nextlead-mascot-pos') } catch {} })
  const greet = !only || only.includes(1)
  await w.evaluate((g) => window.api.settings.get().then((s) => window.api.settings.save({ mascot: { ...s.mascot, list: s.mascot.list.map((x) => ({ ...x, show: { ...x.show, greeting: g } })) } })), greet)
  try {
    const pearl = await idOf('Pearl'); const infopark = await idOf('Infopark')
    // 1 · Home: hello from the buddy, today's plan, fresh reasons (a rival started ads), tasks
    await scene(1, 17, async () => { await go('#/', 300); await w.reload(); await w.waitForSelector('nav'); await w.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await m.park(1150, 700) }, async () => {
      await w.waitForTimeout(1200)
      await m.to(w.locator('text=/Good (morning|afternoon|evening)/').first(), 900); await w.waitForTimeout(800)
      await m.to(w.locator('text=/follow-ups? to call/').first(), 900); await w.waitForTimeout(1200)
      await m.to(w.locator('text=/started running ads/').first(), 900); await w.waitForTimeout(1200)
      await m.to(w.locator('text=Copy opener').first(), 700); await w.waitForTimeout(900)
      await m.to(w.locator("text=Today's tasks").first(), 900).catch(() => {}); await w.waitForTimeout(1200)
      await m.move(1700, 900, 900); await w.waitForTimeout(1500)
    })
    // 2 · New search → Google Maps job
    await scene(2, 16, async () => { await go('#/search'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('input[placeholder="e.g. Dental clinics"]'), 700); await m.type('Dental clinics', 55)
      await m.click(w.locator('input[placeholder="e.g. Kakkanad, Kochi"]'), 600); await m.type('Kakkanad, Kochi', 55)
      await m.click(w.locator('button[type=submit]').first(), 500)
      await w.waitForSelector('text=km across', { timeout: 20000 }).catch(() => {})
      await w.waitForTimeout(1500)
      await m.to(w.locator('button:has-text("Start search")').first(), 900); await w.waitForTimeout(700)
      await go('#/jobs', 300)
      await w.waitForTimeout(400); await m.to(w.locator('text=Found on Maps').first(), 900); await w.waitForTimeout(1200)
      await m.to(w.locator('text=/View \\d+ leads/').first(), 900)
    })
    // 3 · Review: approve / skip with one key
    await scene(3, 13, async () => { await go('#/review', 1500); await m.park(1100, 600) }, async () => {
      await w.waitForTimeout(700)
      await m.to(w.locator('text=Recently opened').first(), 800); await w.waitForTimeout(900)
      await m.to(w.locator('button:has-text("Approve (A)")').first(), 800); await w.waitForTimeout(400)
      await w.keyboard.press('a'); await w.waitForTimeout(1800)
      await m.to(w.locator('button:has-text("Skip (S)")').first(), 700); await w.waitForTimeout(400)
      await w.keyboard.press('s'); await w.waitForTimeout(1600)
      await m.to(w.locator('button:has-text("Approve (A)")').first(), 700); await w.waitForTimeout(400)
      await w.keyboard.press('a'); await w.waitForTimeout(1200)
    })
    // 4 · Lead detail: problems with proof, services, opener
    await scene(4, 15, async () => { await go('#/leads/' + pearl, 1800); await m.park(1100, 600) }, async () => {
      await w.waitForTimeout(600)
      await m.to(w.locator('text=PROBLEMS FOUND').first(), 800); await w.waitForTimeout(1200)
      await m.to(w.locator('text=/checked|screenshot|Sure|proof/i').first(), 800).catch(() => {}); await w.waitForTimeout(1200)
      await m.to(w.locator('text=SERVICES TO PITCH').first(), 900); await w.waitForTimeout(1000)
      await m.move(1150, 600, 500); await scrollTo(w.locator('text=CALL OPENER').first(), 1100, 160); await w.waitForTimeout(400)
      await m.to(w.locator('text=/^Hi, am I speaking/').first(), 800, 0.3, 0.5); await w.waitForTimeout(1500)
    })
    // 5 · Competitors nearby + what reviews say
    await scene(5, 15, async () => { await go('#/leads/' + pearl, 1600); await m.park(1150, 600) }, async () => {
      await w.waitForTimeout(500)
      const comp = card('Competitors nearby')
      await scrollMainTo(comp, 1500, 40); await w.waitForTimeout(400)
      await m.to(comp.locator('td:has-text("Mobile-friendly")'), 800); await w.waitForTimeout(600)
      await m.to(comp.locator('td:has-text("Running ads")'), 500); await w.waitForTimeout(600)
      await m.to(comp.locator('td:has-text("Online strength")'), 500); await w.waitForTimeout(900)
      const rev = card('What reviews say')
      await m.move(1150, 600, 300); await scrollMainTo(rev, 1300, 40); await w.waitForTimeout(400)
      await m.to(rev.locator('div.font-medium', { hasText: 'Long waiting time' }).first(), 800); await w.waitForTimeout(900)
      await m.to(rev.locator('div.font-medium', { hasText: 'Hard to reach by phone' }).first(), 600).catch(() => {}); await w.waitForTimeout(900)
    })
    // 6 · Free scan report (Malayalam), then the report itself (cut in during the edit)
    await scene(6, 12, async () => { await go('#/leads/' + pearl, 1600); await scrollMainTo(card('Free scan report'), 10, 120); await m.park(1150, 500) }, async () => {
      await w.waitForTimeout(500)
      const c = card('Free scan report'); const sel = c.locator('select').first()
      await m.to(sel, 800); await sel.selectOption({ label: 'Malayalam' }).catch(() => sel.selectOption('ml')); await w.waitForTimeout(700)
      await m.click(c.locator('button:has-text("Make")').first(), 800); await w.waitForTimeout(2500)
      await m.to(c.locator('button:has-text("Open phone image")').first(), 800); await w.waitForTimeout(900)
      await m.to(c.locator('button:has-text("Send on WhatsApp")').first(), 700); await w.waitForTimeout(1200)
    })
    // 7 · Log a call: "after Christmas, evening" → understood date + time
    await scene(7, 13, async () => { await go('#/leads/' + infopark, 1600); await scrollMainTo(w.locator('text=Log a call').first(), 10, 160); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(400)
      const box = card('Call log')
      const sel = box.locator('select').first()
      await m.to(sel, 700); await sel.selectOption('Call back').catch(() => {}); await w.waitForTimeout(500)
      await m.click(box.locator('textarea').first(), 700); await m.type('Busy with patients. Call after Christmas, evening', 45)
      await w.waitForTimeout(600)
      await m.to(w.locator('text=/Call back:/').first(), 800, 0.3); await w.waitForTimeout(1800)
      await m.click(box.locator('button:has-text("Save call")').first(), 800); await w.waitForTimeout(1500)
    })
    // 8 · Lead chat: type what happened → suggestions → tap to apply
    await scene(8, 14, async () => { await go('#/leads/' + pearl, 1600); await scrollMainTo(card('Chat'), 10, 30); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(400)
      const c = card('Chat')
      await m.click(c.locator('textarea').first(), 700); await m.type('Spoke to Dr Ravi, wants a website, budget around 40k, call next Monday 11am', 30)
      await m.click(c.locator('button:has-text("Save note")').first(), 700)
      await w.waitForSelector('text=/Apply ·/', { timeout: 20000 }); await w.waitForTimeout(900)
      await m.to(c.locator('button:has-text("Apply ·")').first(), 700); await w.waitForTimeout(500)
      await m.click(c.locator('button:has-text("Apply ·")').first(), 500); await w.waitForTimeout(900)
      await m.click(c.locator('button:has-text("Apply ·")').first(), 700).catch(() => {}); await w.waitForTimeout(1200)
    })
    // 9 · Calendar: drag a callback to another day
    await scene(9, 13, async () => { await go('#/calendar', 1800); await m.park(1100, 600) }, async () => {
      await w.waitForTimeout(600)
      await m.to(w.locator('text=/Team check-in/').first(), 800); await w.waitForTimeout(700)
      await m.to(w.locator('text=/Send price list/').first(), 700); await w.waitForTimeout(700)
      const ev = w.locator('[draggable="true"]', { hasText: 'Kochi Dental' }).first()
      await m.to(ev, 800, 0.4, 0.5); await w.waitForTimeout(300)
      const from = await ev.boundingBox()
      await w.mouse.down(); await w.waitForTimeout(150)
      await m.move(from.x + from.width * 0.4 + 416, from.y + from.height / 2, 1200); await w.waitForTimeout(250)
      await w.mouse.up(); await w.waitForTimeout(1400)
      await m.to(w.locator('text=/Undo/').first(), 700).catch(() => {}); await w.waitForTimeout(1200)
    })
    // 10 · Notes: a to-do with "@friday" shows up on Friday in the calendar
    await scene(10, 13, async () => { await go('#/notes', 1300); await w.locator('text="This week"').first().click(); await w.waitForTimeout(900); await m.park(1100, 600) }, async () => {
      await w.waitForTimeout(500)
      const last = w.locator('textarea').filter({ hasText: '' }).locator('xpath=.').nth(0)
      const t = w.locator('textarea', { hasText: 'Prepare the website demo' }).first()
      await m.click(t, 800); await w.keyboard.press('End'); await w.keyboard.press('Enter'); await w.waitForTimeout(300)
      await m.type('Call Seaport about their new website @friday 11am', 40); await w.waitForTimeout(1600)
      await go('#/calendar', 1500)
      await m.to(w.locator('text=/Call Seaport/').first(), 1000); await w.waitForTimeout(1600)
    })
    // 11 · Agent: plan → approve → undo
    await scene(11, 17, async () => { await go('#/ask', 1200); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(400)
      await m.click(w.locator('textarea').first(), 700); await m.type('Set follow-up for Pearl Dental Care tomorrow 4 pm and add a note: send price list', 24)
      await w.keyboard.press('Enter')
      await w.waitForSelector('button:has-text("Approve all")', { timeout: 30000 }); await w.waitForTimeout(1200)
      await m.to(w.locator('text=/Set follow-up for/').first(), 700); await w.waitForTimeout(800)
      await m.click(w.locator('button:has-text("Approve all")').first(), 800); await w.waitForTimeout(1500)
      await m.click(w.locator('text=Recent actions').first(), 800); await w.waitForTimeout(900)
      await m.to(w.locator('button:has-text("Undo")').first(), 700); await w.waitForTimeout(1200)
    })
    // 12 · Pipeline: drag to Won → the buddy celebrates
    await scene(12, 13, async () => { await go('#/pipeline', 1500); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(700)
      await w.evaluate(() => document.querySelector('[data-status="Won"]').scrollIntoView({ inline: 'end', block: 'nearest', behavior: 'smooth' })); await w.waitForTimeout(900)
      const c = w.locator('[draggable="true"]', { hasText: 'Smile Line' }).first()
      await m.to(c, 900, 0.5, 0.3); await w.waitForTimeout(300)
      await w.mouse.down(); await w.waitForTimeout(150)
      const tb = await w.locator('[data-status="Won"]').boundingBox()
      await m.move(tb.x + tb.width / 2, tb.y + 260, 1400); await w.waitForTimeout(250)
      await w.mouse.up(); await w.waitForTimeout(800)
      await m.move(1650, 880, 900); await w.waitForTimeout(4200)
    })
    // 13 · My mascot: shape, colour, name; poke and drag it
    await scene(13, 15, async () => { await go('#/settings?tab=Appearance', 1500); await scrollMainTo(w.locator('text=My mascot').first(), 10, 40); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('button[title="Tooth"]').first(), 900); await w.waitForTimeout(700)
      await m.click(w.locator('button[title="#2563eb"]').first(), 800); await w.waitForTimeout(600)
      const name = w.locator('input[maxlength="24"]').first()
      await m.click(name, 700); await w.keyboard.press('Control+A'); await m.type('Kuttan', 80); await w.waitForTimeout(500)
      const prev = w.locator('div.h-64').first()
      await m.to(prev, 800)
      for (let k = 0; k < 3; k++) { await w.mouse.down(); await w.waitForTimeout(70); await w.mouse.up(); await w.waitForTimeout(220) }
      await w.waitForTimeout(1500)
      const b = await prev.boundingBox(); await m.move(b.x + b.width * 0.35, b.y + b.height / 2, 300)
      await w.mouse.down(); await m.move(b.x + b.width * 0.75, b.y + b.height * 0.45, 900); await w.mouse.up(); await w.waitForTimeout(1300)
    })
    // 14 · Free AI (offline / any model) + automatic backups
    await scene(14, 12, async () => { await w.evaluate(() => window.api.settings.save({ ai: { provider: 'local', model: '' } })); await go('#/settings?tab=AI models', 1200); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(700)
      await m.to(w.locator('main >> text=/offline AI/i').first(), 900); await w.waitForTimeout(1200)
      await m.to(w.locator('main >> text=Google Gemini').first(), 700); await w.waitForTimeout(800)
      await m.click(w.locator('button:has-text("Data")').first(), 900); await w.waitForTimeout(1000)
      await m.to(w.locator('text=Automatic backups').first(), 800); await w.waitForTimeout(900)
      await m.to(w.locator('button:has-text("Back up now")').first(), 800); await w.waitForTimeout(900)
    })
  } finally { await app.close() }
})().catch((e) => { console.error(e); process.exit(1) })
