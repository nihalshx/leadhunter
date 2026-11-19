// 1.2 tour: records each scene of the real app (demo profile, made-up businesses only).
const L = require('./rec-lib.cjs'); const fs = require('fs')
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null
const OUT = __dirname + '/clips12'; fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const { app, w } = await L.launch()
  // Blur QR codes too (they hold a demo phone number that could be someone's real one).
  const hideQr = () => w.evaluate(() => { if (document.getElementById('qr-blur')) return; const s = document.createElement('style'); s.id = 'qr-blur'; s.textContent = 'svg[aria-label^="QR code"]{filter:blur(7px)}'; document.head.appendChild(s) })
  const m = L.mouse(w)
  const go = async (hash, wait = 1200) => { await w.evaluate((h) => { location.hash = h }, hash); await w.waitForTimeout(wait); await w.evaluate(() => document.querySelector('main') && document.querySelector('main').scrollTo(0, 0)); await hideQr(); await w.waitForTimeout(150) }
  const T = () => (Date.now() - t0) / 1000; let t0 = 0
  const until = async (s) => { const left = s - T(); if (left > 0) await w.waitForTimeout(left * 1000) }
  // Smoothly scroll the page until `loc` is near the top.
  const scrollTo = async (loc, ms = 1300, top = 110) => { const b = await loc.boundingBox(); if (!b) return; await m.scroll(b.y - top, ms); await w.waitForTimeout(150) }
  const scene = async (n, len, prep, act) => {
    if (only && !only.includes(n)) return
    await prep(); await hideQr()
    const r = await L.recorder(app, w, 'n' + n); await r.start(); t0 = Date.now()
    await act(); await until(len)
    const info = await r.stop(`${OUT}/s${String(n).padStart(2, '0')}.mp4`); console.log('scene', n, JSON.stringify(info))
  }
  const ids = async () => { const r = await w.evaluate(() => window.api.leads.list({})); const all = r.rows ?? r; return (n) => all.find((x) => x.name.startsWith(n)).id }
  try {
    const id = await ids()
    // 1 · Home: greeting, today's plan, activity chart and streak
    await scene(1, 14, async () => { await go('#/', 1800); await m.park(1150, 700) }, async () => {
      await w.waitForTimeout(900)
      await m.to(w.locator('text=/Good (morning|afternoon|evening)/').first(), 900); await w.waitForTimeout(900)
      await m.to(w.locator('text=/follow-ups? to call/').first(), 900); await w.waitForTimeout(1300)
      await m.to(w.locator('text=Changed since last check').first(), 800); await w.waitForTimeout(900)
      await m.move(1000, 640, 500); await m.scroll(430, 1300); await w.waitForTimeout(700)
      await m.to(w.locator('text=Your activity').first(), 800); await w.waitForTimeout(500)
      await m.to(w.locator('main svg rect[rx="3"]').nth(340), 900).catch(() => {}); await w.waitForTimeout(1100)
      await m.to(w.locator('text=Current streak').first(), 800); await w.waitForTimeout(900)
    })
    // 2 · New search → Google Maps job
    await scene(2, 15, async () => { await go('#/search'); await m.park(1100, 300) }, async () => {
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
    // 3 · Leads table + one-click filters
    await scene(3, 11, async () => { await go('#/leads'); await m.park(900, 400) }, async () => {
      await w.waitForTimeout(1000)
      await m.click(w.locator('label:has-text("No website")').first(), 900); await w.waitForTimeout(1500)
      await m.click(w.locator('label:has-text("No website")').first(), 500); await w.waitForTimeout(300)
      await m.click(w.locator('label:has-text("Not running ads")').first(), 700); await w.waitForTimeout(1400)
      await m.click(w.locator('label:has-text("Not running ads")').first(), 500); await w.waitForTimeout(300)
      await m.click(w.locator('label:has-text("Poor / no Instagram")').first(), 700); await w.waitForTimeout(1100)
    })
    // 4 · Lead detail: problems, services, opener
    await scene(4, 13, async () => { await go('#/leads'); const c = w.locator('label:has-text("Poor / no Instagram") input'); if (await c.isChecked().catch(() => false)) await c.uncheck(); await m.park(1000, 600) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('tbody >> text=Pearl Dental Care').first(), 900); await w.waitForTimeout(1400)
      await m.to(w.locator('text=PROBLEMS FOUND').first(), 800); await w.waitForTimeout(1600)
      await m.to(w.locator('text=SERVICES TO PITCH').first(), 900); await w.waitForTimeout(1000)
      await m.move(1150, 600, 500); await scrollTo(w.locator('text=CALL OPENER').first(), 1100, 160); await w.waitForTimeout(400)
      await m.to(w.locator('text=/^Hi, am I speaking/').first(), 800, 0.3, 0.5); await w.waitForTimeout(1500)
    })
    // 5 · Competitors nearby + what reviews say
    await scene(5, 15, async () => { await go('#/leads/' + id('Pearl'), 1600); await m.park(1150, 600) }, async () => {
      const card = (t) => w.locator('div.rounded-2xl', { has: w.locator(`text="${t}"`) }).last()
      const scrollMainTo = async (loc, ms, top) => { const y = await loc.evaluate((e) => e.getBoundingClientRect().top); await m.scroll(y - top, ms); await w.waitForTimeout(200) }
      await w.waitForTimeout(500)
      const comp = card('Competitors nearby')
      await scrollMainTo(comp, 1500, 40); await w.waitForTimeout(400)
      await m.to(comp.locator('td:has-text("Mobile-friendly")'), 800); await w.waitForTimeout(600)
      await m.to(comp.locator('td:has-text("Running ads")'), 500); await w.waitForTimeout(600)
      await m.to(comp.locator('td:has-text("Online strength")'), 500); await w.waitForTimeout(700)
      await m.to(comp.locator('p', { hasText: 'One of the busiest' }), 800, 0.3); await w.waitForTimeout(1300)
      const rev = card('What reviews say')
      await m.move(1150, 600, 300); await scrollMainTo(rev, 1300, 40); await w.waitForTimeout(400)
      await m.to(rev.locator('div.font-medium', { hasText: 'Long waiting time' }).first(), 800); await w.waitForTimeout(900)
      await m.to(rev.locator('div.font-medium', { hasText: 'Hard to reach by phone' }).first(), 600); await w.waitForTimeout(900)
      await m.to(rev.locator('div.font-medium', { hasText: 'Friendly' }).first(), 700); await w.waitForTimeout(800)
    })
    // 6 · Call tracker: sequence steps, follow-ups, scan-to-call QR
    await scene(6, 14, async () => { await go('#/calls'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(800)
      await m.to(w.locator('text=/Follow-up sequence steps/').first(), 900); await w.waitForTimeout(700)
      await m.to(w.locator('button:has-text("Open WhatsApp")').first(), 900); await w.waitForTimeout(1300)
      await m.to(w.locator('text=/WhatsApp · step 1 of 3/').first(), 700); await w.waitForTimeout(800)
      await m.move(1150, 650, 400); await scrollTo(w.locator('text=/Today — follow-ups due/').first(), 1200, 130); await w.waitForTimeout(500)
      const qr = w.locator('button[title^="Show a QR code"]').first()
      await m.click(qr, 900); await hideQr(); await w.waitForTimeout(2600)
      await w.keyboard.press('Escape'); await w.waitForTimeout(300)
    })
    // 7 · Voice note → text + follow-up date
    await scene(7, 9.5, async () => { await go('#/calls'); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(300)
      await m.click(w.locator('button:has-text("Voice note")').first(), 800)
      await w.waitForTimeout(4200)
      await m.click(w.locator('button:has-text("Stop")').first(), 500)
      await w.waitForFunction(() => [...document.querySelectorAll('input,textarea')].some((i) => /thursday/i.test(i.value)), null, { timeout: 90000 })
      await w.waitForTimeout(500)
      await m.to(w.locator('text=/Follow-up will be set/').first(), 700).catch(() => {})
    })
    // 8 · Pipeline: drag a lead forward
    await scene(8, 8, async () => { await go('#/pipeline', 1500); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(700)
      const card = w.locator('[draggable="true"]', { hasText: 'Crown & Care Dental' }).first()
      await m.to(card, 900, 0.5, 0.3); await w.waitForTimeout(300)
      await w.mouse.down(); await w.waitForTimeout(150)
      const tb = await w.locator('[data-status="Interested"]').boundingBox()
      await m.move(tb.x + tb.width / 2, tb.y + 260, 1300); await w.waitForTimeout(250)
      await w.mouse.up(); await w.waitForTimeout(1600)
      await m.to(w.locator('[data-status="Interested"] >> text=Crown & Care Dental').first(), 600).catch(() => {}); await w.waitForTimeout(800)
    })
    // 9 · Proposal PDF
    await scene(9, 11, async () => { await go('#/leads/' + id('Pearl'), 1600); await scrollTo(w.locator('text=Proposals').first(), 10, 110); await m.park(1150, 500) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('button:has-text("Make proposal")').first(), 900); await w.waitForSelector('text=Services and prices'); await w.waitForTimeout(900)
      await m.to(w.locator('text=What we found').first(), 700); await w.waitForTimeout(800)
      await m.to(w.locator('input[value="18000"]').first(), 800).catch(() => {}); await w.waitForTimeout(800)
      await m.click(w.locator('button:has-text("Make PDF")').first(), 900)
      await w.waitForSelector('text=Proposal ready', { timeout: 30000 }); await w.waitForTimeout(700)
      await m.to(w.locator('button:has-text("Copy WhatsApp message")').first(), 800); await w.waitForTimeout(900)
    })
    // 10 · Won → deal → revenue & weekly report on Home
    await scene(10, 16, async () => { await go('#/leads/' + id('Smile Line'), 1600); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(400)
      const sel = w.locator('select').first()
      await m.to(sel, 800); await w.waitForTimeout(200); await sel.selectOption('Won'); await w.waitForTimeout(1500)
      await m.click(w.locator('button:has-text("Website design")').first(), 900).catch(() => {})
      await m.click(w.locator('input[placeholder="0"]').first(), 700); await m.type('25000', 60)
      await m.click(w.locator('input[placeholder="0"]').nth(1), 600); await m.type('8000', 60)
      await m.click(w.locator('button:has-text("Save deal")').first(), 700); await w.waitForTimeout(900)
      await go('#/', 1200); await m.park(1100, 600)
      await scrollTo(w.locator('text=/compared with the week before/').first(), 1300, 150); await w.waitForTimeout(400)
      await m.to(w.locator('text=/Leads moved forward/').first(), 800); await w.waitForTimeout(900)
      await m.move(1150, 650, 300); await scrollTo(w.locator('text=Monthly recurring').first(), 900, 330); await w.waitForTimeout(300)
      await m.to(w.locator('text=Monthly recurring').first(), 700); await w.waitForTimeout(1200)
    })
    // 11 · Ask NextLead → Confirm, then a meeting summary
    await scene(11, 16, async () => { await go('#/ask'); await w.evaluate(() => sessionStorage.clear()); await go('#/'); await go('#/ask'); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(300)
      await m.click(w.locator('textarea').first(), 600); await m.type('No-website dental clinics rated 4+, set them to call back tomorrow', 24)
      await w.keyboard.press('Enter')
      await w.waitForSelector('text=/Proposed change/', { timeout: 30000 }); await w.waitForTimeout(1000)
      await m.click(w.locator('button:has-text("Confirm")').first(), 800); await w.waitForTimeout(700)
      await go('#/meetings', 500)
      await m.to(w.locator('text=/referrals/').first(), 900, 0.3); await w.waitForTimeout(1300)
      await m.to(w.locator('text=Next steps').first(), 600); await w.waitForTimeout(800)
      await m.click(w.locator('button:has-text("Apply")').first(), 800); await w.waitForTimeout(900)
    })
    // 12 · Free AI (offline / any model) + automatic backups
    await scene(12, 13, async () => { await w.evaluate(() => window.api.settings.save({ ai: { provider: 'local', model: '' } })); await go('#/settings'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(700)
      await m.to(w.locator('main >> text=/offline AI/i').first(), 900); await w.waitForTimeout(1300)
      await m.to(w.locator('main >> text=Google Gemini').first(), 700); await w.waitForTimeout(800)
      await m.to(w.locator('main >> text=Anthropic Claude').first(), 700); await w.waitForTimeout(700)
      await m.click(w.locator('button:has-text("Data")').first(), 900); await w.waitForTimeout(1000)
      await m.to(w.locator('text=Automatic backups').first(), 800); await w.waitForTimeout(900)
      await m.to(w.locator('button:has-text("Back up now")').first(), 800); await w.waitForTimeout(900)
    })
  } finally { await app.close() }
})().catch((e) => { console.error(e); process.exit(1) })
