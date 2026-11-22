// Stand-in "Google Calendar" feed for the 1.3 tour (the owner's own calendar, made-up events).
const http = require('http')
const pad = (n) => String(n).padStart(2, '0')
const day = (o) => { const x = new Date(Date.now() + 5.5 * 3600e3); x.setUTCDate(x.getUTCDate() + o); return `${x.getUTCFullYear()}${pad(x.getUTCMonth() + 1)}${pad(x.getUTCDate())}` }
const ev = (uid, o, from, to, title) => `BEGIN:VEVENT\nUID:${uid}\nDTSTART;TZID=Asia/Kolkata:${day(o)}T${from}00\nDTEND;TZID=Asia/Kolkata:${day(o)}T${to}00\nSUMMARY:${title}\nEND:VEVENT`
const ics = () => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Demo//EN',
  'BEGIN:VTIMEZONE\nTZID:Asia/Kolkata\nBEGIN:STANDARD\nTZOFFSETFROM:+0530\nTZOFFSETTO:+0530\nTZNAME:IST\nDTSTART:19700101T000000\nEND:STANDARD\nEND:VTIMEZONE',
  ev('t1', 0, '0930', '1000', 'Team check-in'), ev('t2', 1, '1400', '1500', 'Website handover – Dr. Menon'), ev('t3', 2, '1000', '1030', 'Team check-in'),
  ev('t4', 3, '1800', '1900', 'Design review with Anu'), ev('t5', 4, '0930', '1000', 'Team check-in'),
  'END:VCALENDAR'].join('\n').replace(/\n/g, '\r\n')
http.createServer((req, res) => {
  if (req.url === '/cal.ics') { res.writeHead(200, { 'content-type': 'text/calendar' }); return res.end(ics()) }
  res.writeHead(404); res.end('nope')
}).listen(47300, '127.0.0.1', () => console.log('fake calendar 1.3 up'))
