// NextLead download page.
// ── EDIT HERE ─────────────────────────────────────────────────────────────
// Where the installers are downloaded from. Leave a link empty ('') and its
// button shows "Downloads are being prepared" instead of a broken link.
const VERSION = '1.1.0'
// "latest" always points at the newest release in the public downloads repo.
const RELEASES = 'https://github.com/nihalshx/nextlead-releases/releases/latest/download/'
const DOWNLOADS = {
  windows: RELEASES + 'NextLead-Setup.exe',
  macArm: RELEASES + 'NextLead-mac-arm64.dmg',
  macIntel: RELEASES + 'NextLead-mac-x64.dmg'
}
// ──────────────────────────────────────────────────────────────────────────

;(function () {
  document.documentElement.classList.add('js')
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

  // Hero buttons: put the visitor's own system first and make it the main button.
  const ctas = document.querySelector('[data-download-ctas]')
  if (ctas && os === 'mac') {
    const mac = ctas.querySelector('[data-os="mac"]')
    const win = ctas.querySelector('[data-os="windows"]')
    mac.classList.replace('btn-ghost', 'btn-primary')
    win.classList.replace('btn-primary', 'btn-ghost')
    ctas.insertBefore(mac, win)
  }
  if (os) {
    const card = document.querySelector('[data-card="' + os + '"]')
    if (card) card.classList.add('recommended')
  }

  const v = document.querySelector('[data-version]')
  if (v) v.textContent = 'Free · Version ' + VERSION + ' · Windows 10 & 11 · macOS (Apple chip & Intel)'
  const vl = document.querySelector('[data-version-long]')
  if (vl) vl.textContent = 'Version ' + VERSION + ' · Windows & macOS · No account needed'
  const y = document.querySelector('[data-year]')
  if (y) y.textContent = String(new Date().getFullYear())

  // Product tour: one video per narration language; plays with sound when the visitor asks.
  const tour = document.querySelector('[data-tour]')
  if (tour) {
    const LANGS = {
      en: { label: 'English', dur: '2:09', src: 'assets/video/nextlead-tour-en.mp4', vtt: 'assets/video/nextlead-tour-en.vtt' },
      ml: { label: 'മലയാളം', dur: '2:13', src: 'assets/video/nextlead-tour-ml.mp4', vtt: 'assets/video/nextlead-tour-ml.vtt' },
      hi: { label: 'हिन्दी', dur: '2:22', src: 'assets/video/nextlead-tour-hi.mp4', vtt: 'assets/video/nextlead-tour-hi.vtt' }
    }
    const video = tour.querySelector('video')
    const play = tour.querySelector('[data-play]')
    const dur = tour.querySelector('[data-dur]')
    let lang = 'en'
    const setLang = function (next, autoplay) {
      if (!LANGS[next]) return
      lang = next
      tour.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-lang') === lang)) })
      const L = LANGS[lang]
      video.querySelector('source').src = L.src
      const tr = video.querySelector('track'); tr.src = L.vtt; tr.srclang = lang; tr.label = L.label
      dur.textContent = L.dur + ' · ' + L.label
      video.load()
      if (autoplay) { const p = video.play(); if (p && p.catch) p.catch(function () {}) }
    }
    tour.querySelectorAll('[data-lang]').forEach(function (b) {
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang'), !play.hidden) })
    })
    play.addEventListener('click', function () {
      video.controls = true
      play.hidden = true
      const p = video.play()
      if (p && p.catch) p.catch(function () {})
    })
    video.addEventListener('ended', function () {
      video.controls = false
      play.hidden = false
      setLang(lang, false)
    })
    // Visitors whose browser prefers Malayalam or Hindi hear that first.
    const pref = (navigator.languages || [navigator.language || '']).map(function (x) { return String(x).slice(0, 2) })
    for (const p of pref) { if (p === 'en') break; if (p === 'ml' || p === 'hi') { setLang(p, false); break } }
  }

  // Nav gets a border once you scroll.
  const nav = document.querySelector('[data-nav]')
  const onScroll = function () {
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 8)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  // Fade sections in as they scroll into view.
  const items = document.querySelectorAll('.reveal')
  if (!('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('in') })
    return
  }
  const io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add('in')
          io.unobserve(e.target)
        }
      })
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
  )
  items.forEach(function (el, i) {
    // small stagger for siblings in the same row
    el.style.transitionDelay = (i % 4) * 60 + 'ms'
    io.observe(el)
  })
})()
