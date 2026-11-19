const L = require('./rec-lib.cjs'); const fs = require('fs')
const only = process.argv[2] ? process.argv[2].split(',').map(Number) : null
const OUT = __dirname + '/clips'; fs.mkdirSync(OUT, { recursive: true })
;(async () => {
  const { app, w } = await L.launch()
  const m = L.mouse(w)
  const go = async (hash, wait = 1200) => { await w.evaluate((h) => { location.hash = h }, hash); await w.waitForTimeout(wait); await w.evaluate(() => document.querySelector('main') && document.querySelector('main').scrollTo(0, 0)); await w.waitForTimeout(150) }
  const T = () => (Date.now() - t0) / 1000; let t0 = 0
  const until = async (s) => { const left = s - T(); if (left > 0) await w.waitForTimeout(left * 1000) }
  const scene = async (n, len, prep, act) => {
    if (only && !only.includes(n)) return
    await prep()
    const r = await L.recorder(app, w, 's' + n); await r.start(); t0 = Date.now()
    await act(); await until(len)
    const info = await r.stop(`${OUT}/s${String(n).padStart(2, '0')}.mp4`); console.log('scene', n, JSON.stringify(info))
  }
  try {
    // 1 · Home: today's plan, changes, meetings, stats
    await scene(1, 18, async () => { await go('#/'); await w.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await m.park(1150, 760) }, async () => {
      await w.waitForTimeout(1200)
      await m.to(w.locator('text=/follow-ups? to call/').first(), 1100); await w.waitForTimeout(1400)
      await m.to(w.locator('text=Changed since last check').first(), 900); await w.waitForTimeout(500)
      await m.to(w.locator('text=Metro Dental Clinic').first(), 600); await w.waitForTimeout(1200)
      await m.to(w.locator("text=Today's meetings").first(), 900); await w.waitForTimeout(400)
      await m.to(w.locator('text=Site review').first(), 700); await w.waitForTimeout(1500)
      await m.move(1000, 600, 600); await m.scroll(480, 1400); await w.waitForTimeout(900)
      await m.to(w.locator('text=Top 10 opportunities').first(), 900); await w.waitForTimeout(800)
      await m.to(w.locator('main >> text=Pearl Dental Care').first(), 700)
    })
    // 2 · New search → Google Maps job
    await scene(2, 15, async () => { await go('#/search'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('input[placeholder="e.g. Dental clinics"]'), 700); await m.type('Dental clinics', 55)
      await m.click(w.locator('input[placeholder="e.g. Kakkanad, Kochi"]'), 600); await m.type('Kakkanad, Kochi', 55)
      await m.click(w.locator('button[type=submit]').first(), 500)
      await w.waitForSelector('text=km across', { timeout: 20000 }).catch(() => {})
      await w.waitForTimeout(1600)
      await m.to(w.locator('button:has-text("Start search")').first(), 900); await w.waitForTimeout(700)
      await go('#/jobs', 300)
      await w.waitForTimeout(400); await m.to(w.locator('text=Found on Maps').first(), 900); await w.waitForTimeout(1200)
      await m.to(w.locator('text=View 14 leads').first(), 900)
    })
    // 3 · Leads table + one-click filters
    await scene(3, 11.5, async () => { await go('#/leads'); await m.park(900, 400) }, async () => {
      await w.waitForTimeout(1100)
      await m.click(w.locator('label:has-text("No website")').first(), 900); await w.waitForTimeout(1600)
      await m.click(w.locator('label:has-text("No website")').first(), 500); await w.waitForTimeout(300)
      await m.click(w.locator('label:has-text("Not running ads")').first(), 700); await w.waitForTimeout(1500)
      await m.click(w.locator('label:has-text("Not running ads")').first(), 500); await w.waitForTimeout(300)
      await m.click(w.locator('label:has-text("Poor / no Instagram")').first(), 700); await w.waitForTimeout(1200)
    })
    // 4 · Lead detail: problems, pitch, website screenshots, Instagram
    await scene(4, 18.5, async () => { await go('#/leads'); for (const t of ['Poor / no Instagram']) { const c = w.locator(`label:has-text("${t}") input`); if (await c.isChecked().catch(() => false)) await c.uncheck() } await m.park(1000, 600) }, async () => {
      await w.waitForTimeout(500)
      await m.click(w.locator('tbody >> text=Pearl Dental Care').first(), 900); await w.waitForTimeout(1500)
      await m.to(w.locator('text=PROBLEMS FOUND').first(), 800); await w.waitForTimeout(1800)
      await m.move(1150, 600, 500); await m.scroll(420, 1200); await w.waitForTimeout(1600)
      await m.scroll(560, 1400); await w.waitForTimeout(1800)
      await m.scroll(620, 1500); await w.waitForTimeout(1700)
      await m.scroll(620, 1500); await w.waitForTimeout(1200)
    })
    // 5 · Call tracker: today's follow-ups, call, log the result
    await scene(5, 13, async () => { await go('#/calls'); await w.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(900)
      await m.to(w.locator('text=/Overdue/').first(), 1000); await w.waitForTimeout(1500)
      await m.to(w.locator('main >> text=Infopark Dental Clinic').first(), 700); await w.waitForTimeout(900)
      await m.to(w.locator('main >> text=Kochi Dental Hub').first(), 700); await w.waitForTimeout(800)
      await m.to(w.locator('text=/^Hi, am I speaking/').first(), 800, 0.3, 0.5); await w.waitForTimeout(1500)
      await m.click(w.locator('button:has-text("Call back")').first(), 900); await w.waitForTimeout(700)
      await m.click(w.locator('button:has-text("+3 days")').first(), 700); await w.waitForTimeout(800)
    })
    // 6 · Voice note → text + follow-up date
    await scene(6, 9.5, async () => { await go('#/calls'); await w.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(400)
      await m.click(w.locator('button:has-text("Voice note")').first(), 800)
      await w.waitForTimeout(4200)
      await m.click(w.locator('button:has-text("Stop")').first(), 500)
      await w.waitForFunction(() => [...document.querySelectorAll('input,textarea')].some((i) => /thursday/i.test(i.value)), null, { timeout: 60000 })
      await w.waitForTimeout(500)
      await m.to(w.locator('text=/Follow-up will be set/').first(), 700).catch(() => {})
    })
    // 7 · Ask NextLead → proposed change → Confirm
    await scene(7, 10.5, async () => { await go('#/ask'); await w.evaluate(() => sessionStorage.clear()); await go('#/'); await go('#/ask'); await m.park(1100, 500) }, async () => {
      await w.waitForTimeout(300)
      await m.click(w.locator('textarea').first(), 600); await m.type('No-website dental clinics rated 4+, set them to call back tomorrow', 32)
      await w.keyboard.press('Enter')
      await w.waitForSelector('text=/Proposed change/', { timeout: 30000 }); await w.waitForTimeout(1200)
      await m.click(w.locator('button:has-text("Confirm")').first(), 900); await w.waitForTimeout(900)
    })
    // 8 · Meetings: summary → Apply to lead
    await scene(8, 10, async () => { await go('#/meetings'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(900)
      await m.to(w.locator('text=/referrals/').first(), 1000, 0.3); await w.waitForTimeout(1800)
      await m.to(w.locator('text=Next steps').first(), 700); await w.waitForTimeout(1200)
      await m.click(w.locator('button:has-text("Apply")').first(), 900); await w.waitForTimeout(1200)
    })
    // 9 · Schedules + changes
    await scene(9, 11.5, async () => { await go('#/schedules'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(900)
      await m.to(w.locator('main >> text=Dental clinics · Kakkanad').first(), 1000); await w.waitForTimeout(1500)
      await m.to(w.locator('main >> text=Monthly re-check').first(), 800); await w.waitForTimeout(1500)
      await go('#/', 300); await w.evaluate(() => document.querySelector('main').scrollTo(0, 0)); await w.waitForTimeout(300)
      await m.to(w.locator('text=Aster Smile Clinic').first(), 1000); await w.waitForTimeout(900)
      await m.to(w.locator('text=Metro Dental Clinic').first(), 600); await w.waitForTimeout(800)
    })
    // 10 · Export
    await scene(10, 7, async () => { await go('#/export'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(800)
      await m.to(w.locator('text=Excel (.xlsx)').first(), 1000); await w.waitForTimeout(1600)
      await m.to(w.locator('button:has-text("Save file")').first(), 900)
    })
    // 11 · Settings → AI models (offline AI, any model)
    await scene(11, 13, async () => { await go('#/settings'); await m.park(1100, 300) }, async () => {
      await w.waitForTimeout(800)
      await m.to(w.locator('main >> text=/offline AI/i').first(), 1000); await w.waitForTimeout(1600)
      await m.move(1150, 600, 500); await m.scroll(500, 1300); await w.waitForTimeout(1600)
      await m.scroll(500, 1300); await w.waitForTimeout(1500)
    })
  } finally { await app.close() }
})().catch((e) => { console.error(e); process.exit(1) })
