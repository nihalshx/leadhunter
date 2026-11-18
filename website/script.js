// NextLead download page.
// ── EDIT HERE ─────────────────────────────────────────────────────────────
// Where the installers are downloaded from. Leave a link empty ('') and its
// button shows "Downloads are being prepared" instead of a broken link.
const VERSION = '1.0.0'
// "latest" always points at the newest release in the public downloads repo.
const RELEASES = 'https://github.com/nihalshx/nextlead-releases/releases/latest/download/'
const DOWNLOADS = {
  windows: RELEASES + 'NextLead-Setup.exe',
  macArm: RELEASES + 'NextLead-mac-arm64.dmg',
  macIntel: RELEASES + 'NextLead-mac-x64.dmg'
}
// ──────────────────────────────────────────────────────────────────────────

;(function () {
  const ua = navigator.userAgent || ''
  const os = /Windows/i.test(ua) ? 'windows' : /Macintosh|Mac OS X/i.test(ua) && !/iPhone|iPad/i.test(ua) ? 'mac' : null

  // Fill in the download links.
  let missing = false
  document.querySelectorAll('[data-link]').forEach(function (a) {
    const url = DOWNLOADS[a.getAttribute('data-link')]
    if (url) {
      a.href = url
      a.setAttribute('download', '')
    } else {
      missing = true
      a.href = '#download'
      a.addEventListener('click', function (e) {
        e.preventDefault()
        const n = document.querySelector('[data-notice]')
        if (n) {
          n.hidden = false
          n.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      })
    }
  })
  if (missing) {
    const n = document.querySelector('[data-notice]')
    if (n) n.hidden = false
  }

  // Hero buttons jump to the download card; put the visitor's own system first.
  const ctas = document.querySelector('[data-download-ctas]')
  if (ctas && os === 'mac') {
    const mac = ctas.querySelector('[data-os="mac"]')
    const win = ctas.querySelector('[data-os="windows"]')
    mac.classList.replace('btn-light', 'btn-dark')
    win.classList.replace('btn-dark', 'btn-light')
    ctas.insertBefore(mac, win)
  }
  if (os) {
    const card = document.querySelector('[data-card="' + os + '"]')
    if (card) card.classList.add('recommended')
  }

  const v = document.querySelector('[data-version]')
  if (v) v.textContent = 'Version ' + VERSION + ' · Free'
  const y = document.querySelector('[data-year]')
  if (y) y.textContent = String(new Date().getFullYear())
})()
