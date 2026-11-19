// Demo data for the 1.2 tour (made-up businesses only), on top of seed.cjs.
const L = require('./rec-lib.cjs'); const fs = require('fs'); const http = require('http')
const D = require('/home/user/leadhunter/node_modules/better-sqlite3')
const SP = '/tmp/claude-0/-home-user-leadhunter/5878fe74-6f8f-5ed0-8b32-a2064cadf64a/scratchpad'
const fixture = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(SP + '/p4/fixture/place.html')) }).listen(47411, '127.0.0.1')
;(async () => {
  const db = new D(__dirname + '/profile/NextLead/nextlead.db')
  const pearlId = db.prepare("SELECT id FROM businesses WHERE name LIKE 'Pearl%'").pluck().get()
  const mapsUrl = db.prepare('SELECT maps_url FROM businesses WHERE id = ?').pluck().get(pearlId)
  db.prepare('UPDATE businesses SET maps_url = ? WHERE id = ?').run('http://127.0.0.1:47411/place.html', pearlId)
  db.prepare("DELETE FROM settings WHERE key = 'reviews_usage'").run(); db.close()
  const { app, w } = await L.launch()
  const api = (fn, ...a) => w.evaluate(fn, ...a)
  try {
    await api(() => window.api.settings.save({ theme: 'light', onboarding: { done: true, checklistHidden: true }, reviews: { minDelaySec: 1, maxDelaySec: 1 },
      agency: { agencyName: 'Codifykit', ownerName: 'Rahul', phone: '+91 90000 00000', email: 'hello@codifykit.example', website: 'codifykit.example',
        services: [{ name: 'Website design', startingPrice: '₹18,000' }, { name: 'SEO', startingPrice: '₹6,000/month' }, { name: 'Social media management / poster design', startingPrice: '₹8,000/month' }, { name: 'Meta / Google Ads', startingPrice: '₹7,000/month' }, { name: 'WhatsApp / automation', startingPrice: '₹5,000' }] } }))
    const rows = await api(() => window.api.leads.list({})); const all = rows.rows ?? rows
    const by = (n) => all.find((r) => r.name.startsWith(n)).id
    const m = (k) => { const d = new Date(); d.setMonth(d.getMonth() - k, 5); return d.toISOString().slice(0, 10) }
    for (const [n, d] of [['Dr. Menon', { services: ['Social media management / poster design'], oneTime: 0, monthly: 8000, months: null, startDate: m(4) }], ['Aster Smile', { services: ['Website design', 'SEO'], oneTime: 22000, monthly: 6000, months: 6, startDate: m(2) }], ['Seaport', { services: ['Website design'], oneTime: 18000, monthly: 0, months: null, startDate: m(1) }]])
      await api((d) => window.api.deals.save({ notes: '', ...d }), { businessId: by(n), ...d })
    const seqs = await api(() => window.api.sequences.list())
    await api(([ids, s]) => window.api.sequences.start(ids, s), [[by('Green Valley'), by('Bright Smile')], seqs[0].id])
    await app.evaluate(async ({ session }) => { await session.fromPartition('persist:reviews').cookies.set({ url: 'https://www.google.com', name: 'SID', value: 'demo', domain: '.google.com' }) })
    await api((id) => window.api.reviews.start([id]), pearlId)
    for (let i = 0; i < 60; i++) { const s = await api(() => window.api.reviews.state()); if (!s.running) break; await w.waitForTimeout(500) }
    // Sign the demo "Google" out again so the real Google is never used from this profile.
    await app.evaluate(async ({ session }) => { await session.fromPartition('persist:reviews').cookies.remove('https://www.google.com', 'SID') })
    const r = await api((id) => window.api.reviews.get(id), pearlId)
    console.log('reviews', r.status, r.reviews.length, 'deals ok; sequences', seqs[0].name)
  } finally { await app.close(); fixture.close() }
  const db2 = new D(__dirname + '/profile/NextLead/nextlead.db'); db2.prepare('UPDATE businesses SET maps_url = ? WHERE id = ?').run(mapsUrl, pearlId); db2.close()
})().catch((e) => { console.error(e); process.exit(1) })
