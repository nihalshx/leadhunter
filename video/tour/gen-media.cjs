const { chromium } = require('playwright'); const fs = require('fs'); const OUT = __dirname + '/media'
const site = (mobile) => `<!doctype html><html><head><title>Pearl Dental Care</title>
<style>body{margin:0;font-family:'Times New Roman',serif;background:#e8eef3;color:#222}
.top{background:linear-gradient(#2a6fb0,#174a7a);color:#fff;padding:18px 40px;display:flex;align-items:center;gap:20px}
.top h1{margin:0;font-size:38px;text-shadow:2px 2px 0 #0b2a48}.top small{font-size:15px}
.nav{background:#d9e4ee;border-bottom:3px solid #2a6fb0;padding:8px 40px;font-size:15px}.nav a{color:#174a7a;margin-right:22px;text-decoration:underline}
.wrap{display:grid;grid-template-columns:240px 1fr;gap:24px;padding:24px 40px}
.side{background:#fff;border:1px solid #9fb6cc;padding:14px;font-size:14px}.side h3{margin:0 0 8px;color:#b11}
.main{background:#fff;border:1px solid #9fb6cc;padding:18px 24px}
.main h2{color:#174a7a;margin-top:0}.banner{height:190px;background:repeating-linear-gradient(45deg,#cfe0ef,#cfe0ef 12px,#e2edf6 12px,#e2edf6 24px);display:grid;place-items:center;font-size:30px;color:#174a7a;font-style:italic;border:1px solid #9fb6cc;margin-bottom:14px}
.blink{color:#d00;font-weight:bold}.foot{padding:12px 40px;font-size:12px;color:#555}
p{font-size:14px;line-height:1.4}</style></head><body>
<div class="top"><div style="width:64px;height:64px;border-radius:50%;background:#fff;color:#174a7a;display:grid;place-items:center;font-size:30px">☺</div><div><h1>Pearl Dental Care</h1><small>Your Smile, Our Pride — Since 2009</small></div></div>
<div class="nav"><a>Home</a><a>About Us</a><a>Treatments</a><a>Gallery</a><a>Contact Us</a></div>
<div class="wrap"><div class="side"><h3>NEWS!!</h3><p class="blink">Clinic timings changed</p><p>Root canal, Braces, Implants, Cleaning, Whitening and more...</p><p>Call us for appointment</p></div>
<div class="main"><div class="banner">Welcome to Our Clinic</div><h2>About Pearl Dental Care</h2><p>We are a leading dental clinic providing quality dental treatment at affordable rates. Our experienced doctors use latest technology. Visit us for all your dental needs. We are open Monday to Saturday.</p><p>For appointments please call the clinic or visit us directly. Walk-ins welcome.</p></div></div>
<div class="foot">© 2016 Pearl Dental Care. All rights reserved. | Best viewed in Internet Explorer 1024x768</div></body></html>`
const posters = [
  ['#ff3b3b', '#ffe600', 'SMILE<br>MAKEOVER', '20% OFF'], ['#1b2a6b', '#ffffff', 'World Oral<br>Health Day', 'Brush twice!'], ['#00b894', '#fff', 'TEETH<br>WHITENING', 'Book now'],
  ['#8e44ad', '#f1c40f', 'Happy<br>Onam', 'from our team'], ['#ffffff', '#e84393', 'Braces?', 'Ask us!'], ['#2d3436', '#00cec9', 'IMPLANTS', 'Starting offer'],
  ['#fdcb6e', '#d63031', 'Kids Dental<br>Camp', 'Saturday only'], ['#0984e3', '#fff', 'Did you<br>know?', 'Floss daily'], ['#e17055', '#fff', 'OPEN<br>SUNDAY', '10 am – 1 pm'],
]
;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const b = await chromium.launch()
  let p = await b.newPage({ viewport: { width: 1366, height: 768 } }); await p.setContent(site(false)); await p.screenshot({ path: OUT + '/desktop.jpg', quality: 82, type: 'jpeg' })
  p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true }); await p.setContent(site(true)); await p.screenshot({ path: OUT + '/mobile.jpg', quality: 82, type: 'jpeg' })
  p = await b.newPage({ viewport: { width: 640, height: 640 } })
  for (const [i, [bg, fg, t, s]] of posters.entries()) {
    await p.setContent(`<body style="margin:0;width:640px;height:640px;background:${bg};color:${fg};font-family:Impact,Arial Black,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center">
      <div style="font-size:${i % 3 ? 76 : 88}px;line-height:1;letter-spacing:${i % 2 ? 0 : 2}px;text-shadow:${i % 4 ? '4px 4px 0 rgba(0,0,0,.25)' : 'none'}">${t}</div>
      <div style="margin-top:26px;font-family:Georgia,serif;font-size:36px;font-style:italic">${s}</div>
      <div style="position:absolute;bottom:22px;font-family:Arial;font-size:20px;opacity:.85">Pearl Dental Care · Kakkanad</div></body>`)
    await p.screenshot({ path: `${OUT}/post-${i}.jpg`, quality: 80, type: 'jpeg' })
  }
  p = await b.newPage({ viewport: { width: 960, height: 960 } })
  await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(3,320px)">${posters.map((_, i) => `<img src="file://${OUT}/post-${i}.jpg" style="width:320px;height:320px">`).join('')}</body>`)
  await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/grid.jpg', quality: 80, type: 'jpeg' })
  await b.close(); console.log(fs.readdirSync(OUT).join(' '))
})()
