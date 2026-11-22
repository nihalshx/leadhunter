// Demo data for the 1.3 tour (made-up businesses only), on top of seed.cjs + prep12.cjs.
const L = require('./rec-lib.cjs')
const D = require(__dirname + '/node_modules/better-sqlite3')
;(async () => {
  const db = new D(__dirname + '/profile/NextLead/nextlead.db')
  const id = (n) => db.prepare('SELECT id FROM businesses WHERE name LIKE ?').pluck().get(n + '%')
  // Review screen: three new leads wait for a yes/no; the rest are approved.
  const review = ['Happy Teeth', 'Lotus Dental', 'Pristine Dental'].map(id)
  db.prepare('DELETE FROM lead_decisions').run()
  for (const b of db.prepare('SELECT id FROM businesses').pluck().all())
    if (!review.includes(b)) db.prepare("INSERT INTO lead_decisions (business_id, decision, features_json, source) VALUES (?, 'approve', '[]', 'owner')").run(b)
  // Radar: one business that just opened, and new websites seen this month.
  db.prepare("UPDATE businesses SET radar_kind = 'recently_opened', first_seen_at = datetime('now','-2 days') WHERE id = ?").run(id('Pristine Dental'))
  db.prepare('DELETE FROM watched_domains').run()
  for (const [d, k, s, b] of [['pristinedentalstudio.in', 'dental', 'lead', id('Pristine Dental')], ['smilecraftclinic.in', 'dental', 'checked', null], ['kakkanadphysio.in', 'physio', 'parked', null], ['brightbitesdental.in', 'dental', 'new', null]])
    db.prepare("INSERT INTO watched_domains (domain, keyword, market, status, business_id, first_seen_at) VALUES (?, ?, 'IN', ?, ?, datetime('now', ?))").run(d, k, s, b, `-${d.length % 9} days`)
  // A rival moved: alert with a ready opener.
  db.prepare("DELETE FROM lead_changes WHERE kind LIKE 'rival_%'").run()
  db.prepare("INSERT INTO lead_changes (business_id, at, kind, text, good_for_us, seen, dedupe_key, rival_id, opener) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now','-3 hours'), 'rival_started_ads', ?, 1, 0, 'demo-rival', ?, ?)")
    .run(id('Pearl'), 'Dr. Menon’s Dental Care started running ads', id('Dr. Menon'), 'Dr. Menon’s Dental Care nearby has started running online ads — happy to show you what that means for you.')
  db.close()

  const { app, w } = await L.launch()
  const api = (fn, ...a) => w.evaluate(fn, ...a)
  try {
    const ymd = (o) => { const x = new Date(); x.setDate(x.getDate() + o); return x.toISOString().slice(0, 10) }
    // Callbacks with times (Calendar + reminders)
    const ids4 = [await getId(w, 'Pearl'), await getId(w, 'Infopark'), await getId(w, 'Aster'), await getId(w, 'Kochi Dental')]
    const days = [0, 1, 3, 1], times = ['17:00', '11:00', '16:30', '15:00']
    for (let k = 0; k < 4; k++) await api(([i, d, t]) => window.api.crm.update(i, { followUpDate: d, followUpTime: t }), [ids4[k], ymd(days[k]), times[k]])
    // Notes: a weekly plan with to-dos that show on the Calendar
    for (const n of await api(() => window.api.notes.list())) await api((x) => window.api.notes.remove(x), n.id)
    const note = await api(() => window.api.notes.create({ title: 'This week' }))
    const B = (type, text, extra = {}) => ({ id: Math.random().toString(36).slice(2, 10), type, text, ...extra })
    await api(([nid, doc]) => window.api.notes.save(nid, 'This week', doc), [note.id, { blocks: [
      B('h2', 'Goals'), B('bullet', '25 calls · 3 meetings · 1 new client'),
      B('h2', 'To-dos'),
      B('todo', 'Send price list to Pearl Dental Care @tomorrow 4pm', { due: ymd(1) + 'T16:00', checked: false }),
      B('todo', 'Prepare the website demo for Smile Line @friday', { due: ymd((5 - new Date().getDay() + 7) % 7 || 7), checked: false }),
      B('todo', 'Invoice Dr. Menon’s Dental Care', { checked: true }),
      B('h2', 'Ideas'), B('p', 'Offer a “Google profile + booking page” starter pack for clinics with no website.')
    ] }])
    // Lead chat for Pearl: a spoken note and an earlier one
    const pearl = await getId(w, 'Pearl')
    await api((p) => window.api.chat.add(p, 'Called, receptionist said doctor is busy, call after 5 pm.'), pearl)
    // Free scan reports (English + Malayalam)
    for (const lang of ['en', 'ml']) { const r = await api(([p, l]) => window.api.scan.make(p, l), [pearl, lang]); console.log('scan', lang, r && r.pdfFile) }
    // Mascot: the default buddy, greeting on
    await api(() => window.api.settings.get().then((s) => window.api.settings.save({ mascot: { enabled: true, activeId: 'default', list: [{ ...s.mascot.list[0], id: 'default', name: 'Nexi', shapeId: 'sprout', color: 'theme', eyeColor: 'auto', mood: 'neutral', yaw: 0, pitch: 0, size: 'md', show: { agent: true, jobs: true, greeting: true }, play: { poke: true, drag: true, idleLife: true, reactions: true } }] } })))
    console.log('review queue', (await api(() => window.api.review.queue())).total, 'notes ok')
  } finally { await app.close() }
})().catch((e) => { console.error(e); process.exit(1) })
async function getId(w, n) { return w.evaluate((n) => window.api.leads.list({}).then((r) => (r.rows ?? r).find((x) => x.name.startsWith(n)).id), n) }
