// Demo profile for the explainer: made-up businesses only. XDG_CONFIG_HOME → profile/NextLead
const { _electron } = require('playwright'); const fs = require('fs'); const path = require('path')
const D = require('/home/user/leadhunter/node_modules/better-sqlite3')
const PROFILE = __dirname + '/profile'; const UD = PROFILE + '/NextLead'
const env = { ...process.env, NODE_OPTIONS: '', XDG_CONFIG_HOME: PROFILE }
;(async () => {
  // keep the browser profile (downloaded speech model); reset only the data
  for (const f of ['nextlead.db', 'nextlead.db-wal', 'nextlead.db-shm', 'media', 'meetings']) fs.rmSync(UD + '/' + f, { recursive: true, force: true })
  let app = await _electron.launch({ executablePath: require('/home/user/leadhunter/node_modules/electron'), args: ['--no-sandbox', '/home/user/leadhunter'], env })
  let w = await app.firstWindow(); await w.waitForSelector('nav'); console.log('userData', await app.evaluate(({ app }) => app.getPath('userData'))); await w.waitForTimeout(1500); await app.close()
  const d = new D(UD + '/nextlead.db')
  const today = new Date(); const ymd = (o) => { const x = new Date(today); x.setDate(x.getDate() + o); return x.toISOString().slice(0, 10) }
  const iso = (o) => { const x = new Date(today); x.setDate(x.getDate() + o); return x.toISOString() }
  const sid = d.prepare("INSERT INTO searches (niche,location_text,resolved_name,lat,lng,max_results,status,stage,counts_json,created_at) VALUES ('Dental clinics','Kakkanad, Kochi','Kakkanad, Kochi, Kerala',10.0159,76.3419,20,'done','done',?,datetime('now','-3 days'))").run(JSON.stringify({ found: 14, kept: 14, duplicates: 0, skipped: 0, details: 14, websites: 9, instagram: 7, ai: 0, aiPending: 0 })).lastInsertRowid
  const T = (o) => Object.assign({ metaPixel: false, googleAds: false, googleAnalytics: true, googleTagManager: false, bingAds: false, linkedinInsight: false, tiktokPixel: false }, o)
  const audit = (o) => Object.assign({ hasWebsite: true, inputUrl: o.url, finalUrl: o.url, reachable: true, statusCode: 200, redirected: false, https: true, httpsValid: true, responseMs: 900, error: null, blocked: false, viewport: true, title: 'Home', metaDescription: 'Dental care', h1: 'Welcome', tracking: T({}), runningAds: false, cms: 'WordPress', contactForm: true, whatsappButton: false, clickToCall: true, copyrightYear: 2021, emails: [], socials: [], phonesFound: [], linksChecked: 12, brokenLinks: [], pagesFetched: [o.url], renderUsed: false, pageSpeedScore: null, desktopShot: null, mobileShot: null, auditedAt: new Date().toISOString() }, o)
  const rows = [
    ['Bright Smile Dental Studio', 'Dental clinic', 'Kakkanad', 4.6, 212, '+919847011201', 'mobile', null, null, 'New'],
    ['Pearl Dental Care', 'Dentist', 'Kakkanad', 3.9, 14, '+919847011202', 'mobile', { url: 'http://pearldentalcare.example', https: false, viewport: false, responseMs: 4300, copyrightYear: 2016, title: 'Pearl Dental Care', metaDescription: null, contactForm: false, cms: 'Custom / unknown', brokenLinks: [{ url: 'http://pearldentalcare.example/gallery', status: 404 }], emails: ['info@pearldentalcare.example'] }, 'inactive', 'Call back', ymd(0), 1, 'Asked to call after 5 pm'],
    ['Infopark Dental Clinic', 'Dental clinic', 'Infopark', 4.2, 38, '+919847011203', 'mobile', null, 'link', 'Interested', ymd(-1), 2, 'Wants website + Google profile quote'],
    ['Seaport Family Dentistry', 'Dentist', 'Thrikkakara', 4.8, 156, '+914842421204', 'landline', { url: 'https://seaportdental.example', cms: 'Wix', tracking: T({ googleAnalytics: false }), contactForm: false }, 'link', 'New'],
    ['Smile Line Orthodontics', 'Orthodontist', 'Kakkanad', 4.4, 61, '+919847011205', 'mobile', { url: 'https://smileline.example', tracking: T({ metaPixel: true, googleAds: true, googleTagManager: true }), runningAds: true, whatsappButton: true, copyrightYear: 2026 }, 'active', 'Meeting set', ymd(2), 3, 'Meeting Friday 11 am at clinic'],
    ['Kochi Dental Hub', 'Dental clinic', 'Edachira', 4.1, 27, '+919847011206', 'mobile', null, null, 'No answer', ymd(-2), 2, ''],
    ['Green Valley Dental', 'Dentist', 'Chittethukara', 3.7, 9, '+919847011207', 'mobile', { url: 'http://greenvalleydental.example', https: false, responseMs: 3600, viewport: false, copyrightYear: 2018 }, null, 'New'],
    ['Dr. Menon’s Dental Care', 'Dentist', 'Kakkanad', 4.9, 302, '+919847011208', 'mobile', { url: 'https://drmenondental.example', tracking: T({ metaPixel: true, googleTagManager: true }), runningAds: true, whatsappButton: true, copyrightYear: 2025 }, 'active', 'Won', null, 4, 'Signed: social media package'],
    ['Lotus Dental & Implant Centre', 'Dental clinic', 'Vazhakkala', 4.3, 44, '+919847011209', 'mobile', null, 'link', 'New'],
    ['Metro Dental Clinic', 'Dentist', 'Palarivattom', 4.0, 19, '+914842421210', 'landline', { url: 'https://metrodental.example', cms: 'GoDaddy builder', metaDescription: null, copyrightYear: 2019 }, null, 'Not interested', null, 1, 'Has an agency already'],
    ['Happy Teeth Kids Dental', 'Paediatric dentist', 'Kakkanad', 4.5, 33, '+919847011211', 'mobile', null, null, 'New'],
    ['Crown & Care Dental', 'Dental clinic', 'Thrikkakara', 3.8, 12, '+919847011212', 'mobile', { url: 'http://crowncare.example', https: false, viewport: false, responseMs: 5100, title: null, copyrightYear: 2015, contactForm: false }, null, 'New'],
    ['Aster Smile Clinic', 'Dentist', 'Kakkanad', 4.7, 88, '+919847011213', 'mobile', { url: 'https://astersmile.example', cms: 'Shopify', whatsappButton: true, copyrightYear: 2024 }, 'link', 'Call back', ymd(3), 1, ''],
    ['Pristine Dental Studio', 'Cosmetic dentist', 'Infopark', 4.6, 51, '+919847011214', 'mobile', null, 'link', 'New'],
  ]
  const ins = d.prepare('INSERT INTO businesses (place_id,name,category,address,area,city,lat,lng,maps_url,rating,review_count,website_url,first_search_id,hours_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  const ids = {}
  const hours = JSON.stringify({ Monday: ['9 am–8 pm'], Tuesday: ['9 am–8 pm'], Wednesday: ['9 am–8 pm'], Thursday: ['9 am–8 pm'], Friday: ['9 am–8 pm'], Saturday: ['9 am–2 pm'], Sunday: [] })
  rows.forEach((r, i) => {
    const [name, cat, area, rating, rev, phone, type, wa, ig, status, follow, attempts, notes] = r
    const id = Number(ins.run('demo' + i, name, cat, `${area}, Kochi, Kerala`, area, 'Kochi', 10.01 + i / 500, 76.34 + i / 600, 'https://maps.google.com/?q=' + encodeURIComponent(name), rating, rev, wa ? wa.url : null, sid, hours).lastInsertRowid)
    ids[name] = id
    d.prepare('INSERT INTO search_results (search_id,business_id,details_done,website_done,instagram_done,ai_done,scoring_done) VALUES (?,?,1,1,1,1,1)').run(sid, id)
    d.prepare('INSERT INTO phones (business_id,raw,e164,type,source,is_primary) VALUES (?,?,?,?,?,1)').run(id, phone, phone, type, 'maps')
    if (wa) {
      const a = audit(wa)
      let shots = [null, null]
      if (name === 'Pearl Dental Care') {
        const dir = UD + '/media/business/' + id; fs.mkdirSync(dir, { recursive: true })
        fs.copyFileSync(__dirname + '/media/desktop.jpg', dir + '/desktop.jpg'); fs.copyFileSync(__dirname + '/media/mobile.jpg', dir + '/mobile.jpg')
        shots = [`business/${id}/desktop.jpg`, `business/${id}/mobile.jpg`]; a.desktopShot = shots[0]; a.mobileShot = shots[1]
      }
      d.prepare('INSERT INTO website_audits (business_id,data_json,desktop_shot,mobile_shot,ai_score,ai_issues_json,ai_summary) VALUES (?,?,?,?,?,?,?)').run(id, JSON.stringify(a), shots[0], shots[1],
        name === 'Pearl Dental Care' ? 3 : null, name === 'Pearl Dental Care' ? JSON.stringify(['Looks outdated (2016 design)', 'Not readable on phones — no mobile layout', 'No clear “Book appointment” button', 'Plain stock banner, no real clinic photos']) : null,
        name === 'Pearl Dental Care' ? 'Dated, desktop-only site with no clear way to book.' : null)
    }
    if (ig) {
      const handle = name.toLowerCase().replace(/[^a-z]/g, '')
      d.prepare('INSERT INTO socials (business_id,platform,url,handle) VALUES (?,?,?,?)').run(id, 'instagram', 'https://instagram.com/' + handle, handle)
      if (ig === 'inactive' || ig === 'active') {
        let images = []
        if (name === 'Pearl Dental Care') {
          const dir = UD + '/media/business/' + id; fs.mkdirSync(dir, { recursive: true })
          for (let k = 0; k < 9; k++) { fs.copyFileSync(`${__dirname}/media/post-${k}.jpg`, `${dir}/ig-${k}.jpg`); images.push(`business/${id}/ig-${k}.jpg`) }
          fs.copyFileSync(__dirname + '/media/grid.jpg', dir + '/ig-grid.jpg')
        }
        const inactive = ig === 'inactive'
        const prof = { username: handle, fullName: name, followers: inactive ? 412 : 3870, following: 210, posts: inactive ? 64 : 318, bio: 'Dental care · Kakkanad', externalUrl: wa ? wa.url : null, category: 'Dentist', isPrivate: false, verified: false,
          lastPostAt: inactive ? iso(-245) : iso(-2), postsLast30: inactive ? 0 : 11, postsLast90: inactive ? 0 : 29, inactive, lowActivity: inactive, lowFollowers: inactive, images, gridImage: images.length ? `business/${id}/ig-grid.jpg` : null, checkedAt: new Date().toISOString(), message: null }
        d.prepare("INSERT INTO instagram_audits (business_id,status,data_json,post_images_json,ai_score,ai_issues_json,ai_summary) VALUES (?, 'checked', ?, ?, ?, ?, ?)").run(id, JSON.stringify(prof), JSON.stringify(images),
          inactive ? 3 : null, inactive ? JSON.stringify(['No post since March', 'Every poster uses a different style and colours', 'Template look, no real photos of the clinic or team']) : null, inactive ? 'Inactive feed with inconsistent template posters.' : null)
      }
    }
    d.prepare('INSERT INTO crm (business_id,status,follow_up_date,attempts,notes) VALUES (?,?,?,?,?)').run(id, status, follow || null, attempts || 0, notes || '')
    for (let k = 0; k < (attempts || 0); k++) d.prepare("INSERT INTO call_logs (business_id,at,outcome,note) VALUES (?, datetime('now', ?), ?, ?)").run(id, `-${(attempts - k) * 2} days`, k === attempts - 1 ? (status === 'Won' ? 'Won' : status) : 'No answer', k === attempts - 1 ? notes || '' : '')
  })
  // a year of calling history for the activity chart (deterministic pattern; weekends quieter; a 12-day streak up to today)
  {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const ins = d.prepare("INSERT INTO call_logs (business_id,at,outcome,note) VALUES (?, ?, ?, '')")
    const outcomes = ['No answer', 'No answer', 'Call back', 'Interested', 'Not interested', 'No answer', 'Meeting set']
    const idList = Object.values(ids)
    for (let back = 364; back >= 0; back--) {
      const day = new Date(today); day.setDate(day.getDate() - back)
      const wd = day.getDay(); const ramp = 0.35 + 0.65 * (1 - back / 365)
      let n = wd === 0 ? (rnd() < 0.15 ? 1 : 0) : wd === 6 ? Math.floor(rnd() * 3 * ramp) : Math.floor(rnd() * 11 * ramp)
      if (back > 12 && rnd() < 0.18) n = 0
      if (back <= 12) n = Math.max(n, back === 0 ? 3 : 2)
      if (back === 13) n = 0
      for (let k = 0; k < n; k++) {
        const t = new Date(day); t.setHours(10 + Math.floor(rnd() * 8), Math.floor(rnd() * 60), 0, 0)
        ins.run(idList[Math.floor(rnd() * idList.length)], t.toISOString().replace('T', ' ').slice(0, 19), outcomes[Math.floor(rnd() * outcomes.length)])
      }
    }
  }
  // changes found by the monthly re-check
  const ch = d.prepare("INSERT INTO lead_changes (business_id,at,kind,text,good_for_us,seen) VALUES (?, strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 days'), ?, ?, 1, 0)")
  ch.run(ids['Aster Smile Clinic'], 'website_down', 'Website stopped working'); ch.run(ids['Metro Dental Clinic'], 'stopped_ads', 'Stopped running ads'); ch.run(ids['Seaport Family Dentistry'], 'instagram_quiet', 'Instagram went quiet')
  // schedules
  const nextMon = (() => { const x = new Date(today); x.setDate(x.getDate() + ((8 - x.getDay()) % 7 || 7)); x.setHours(9, 0, 0, 0); return x.toISOString() })()
  d.prepare("INSERT INTO schedules (kind,name,input_json,freq,weekday,time,enabled,next_run_at,last_run_at) VALUES ('search','Dental clinics · Kakkanad',?, 'weekly', 1, '09:00', 1, ?, datetime('now','-4 days'))").run(JSON.stringify({ niche: 'Dental clinics', locationText: 'Kakkanad, Kochi', maxResults: 20 }), nextMon)
  d.prepare("INSERT INTO schedules (kind,name,input_json,freq,monthday,time,enabled,next_run_at,last_run_at) VALUES ('recheck','Monthly re-check · all leads',?, 'monthly', 1, '08:30', 1, ?, datetime('now','-1 days'))").run(JSON.stringify({ all: true }), iso(12))
  // a recorded meeting with its summary
  d.prepare("INSERT INTO meetings (business_id,title,started_at,duration_s,sources,status,transcript,transcribed_by,summary_json,summarised_by,applied) VALUES (?,?,?,?, 'mic+system','done',?, 'offline', ?, 'ai', 0)").run(ids['Smile Line Orthodontics'], 'Website & ads demo', iso(-1), 1452,
    'Me: Thanks for making time today. How do patients find you now?\nClient: Mostly referrals. Our website is slow and we don\'t get bookings from it.\nMe: We can build a fast site with online booking, and run Google ads for braces.\nClient: That sounds good. Can you send a quote by Monday?\nMe: Yes. Shall I call you next Thursday to go through it?\nClient: Thursday works.',
    JSON.stringify({ summary: 'The clinic gets most patients from referrals; their website is slow and brings no bookings. They want online booking and Google ads for braces. We agreed to send a quote by Monday.', clientWants: ['A faster website with online booking', 'More braces patients from Google'], nextSteps: ['Send the quote by Monday', 'Call back next Thursday to discuss it'], services: ['Website', 'Meta/Google Ads'], followUpDate: (() => { const x = new Date(today); x.setDate(x.getDate() + ((11 - x.getDay()) % 7 || 7)); return x.toISOString().slice(0, 10) })(), followUpText: 'next Thursday', suggestedStatus: 'Interested' }))
  d.close()
  // settings + rescore + calendar
  app = await _electron.launch({ executablePath: require('/home/user/leadhunter/node_modules/electron'), args: ['--no-sandbox', `--proxy-server=${process.env.HTTPS_PROXY}`, '/home/user/leadhunter'], env })
  w = await app.firstWindow(); await w.waitForSelector('nav')
  await w.evaluate(() => window.api.settings.save({ theme: 'light', agency: { agencyName: 'Codifykit', ownerName: 'Rahul', pitchLanguage: 'English' }, ai: { enabled: true, provider: 'compatible', customUrl: 'http://127.0.0.1:47211/v1', model: 'demo' }, voice: { engine: 'offline', model: 'base', language: 'english' }, desktop: { closeToTray: false } }))
  console.log('calendar', JSON.stringify(await w.evaluate(() => window.api.calendar.connect('http://127.0.0.1:47300/cal.ics').catch((e) => String(e)))))
  await w.waitForTimeout(1500); await app.close()
  console.log('ids', JSON.stringify(ids))
})().catch((e) => { console.error(e); process.exit(1) })
