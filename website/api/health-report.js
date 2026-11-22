// Opt-in, anonymous health reports from NextLead apps (R10.4). When a source keeps failing
// (for example Google Maps changed its layout), apps whose owner switched this on send only:
// source name, selector version, app version and time. No leads, no personal data.
// Reports appear in this project's Vercel logs, so a broken source is noticed early.
const SOURCES = new Set(['maps', 'maps_reviews', 'adlibrary', 'adstransparency', 'crtsh', 'website', 'instagram'])

module.exports = (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false })
    return
  }
  const b = typeof req.body === 'object' && req.body ? req.body : {}
  const clean = {
    source: SOURCES.has(b.source) ? b.source : 'other',
    selectorsVersion: Number.isFinite(Number(b.selectorsVersion)) ? Number(b.selectorsVersion) : null,
    appVersion: /^\d+\.\d+\.\d+$/.test(String(b.appVersion)) ? String(b.appVersion) : null,
    at: new Date().toISOString()
  }
  console.log('nextlead-health', JSON.stringify(clean))
  res.status(200).json({ ok: true })
}
