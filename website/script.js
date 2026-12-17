// NextLead download page.
// ── EDIT HERE ─────────────────────────────────────────────────────────────
// Where the installers are downloaded from. Leave a link empty ('') and its
// button shows "Downloads are being prepared" instead of a broken link.
const VERSION = '1.5.0'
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
  if (v) v.textContent = 'Free, version ' + VERSION + '. Windows 10 and 11, macOS on Apple chip or Intel.'
  const vl = document.querySelector('[data-version-long]')
  if (vl) vl.textContent = 'Version ' + VERSION + ' for Windows and macOS. No account needed.'
  const y = document.querySelector('[data-year]')
  if (y) y.textContent = String(new Date().getFullYear())

  // Product tour: one video per narration language; plays with sound when the visitor asks.
  const tour = document.querySelector('[data-tour]')
  if (tour) {
    const LANGS = {
      en: { label: 'English', dur: '2:17', src: 'assets/video/nextlead-tour-en.mp4', vtt: 'assets/video/nextlead-tour-en.vtt' },
      ml: { label: 'മലയാളം', dur: '2:17', src: 'assets/video/nextlead-tour-ml.mp4', vtt: 'assets/video/nextlead-tour-ml.vtt' },
      hi: { label: 'हिन्दी', dur: '2:27', src: 'assets/video/nextlead-tour-hi.mp4', vtt: 'assets/video/nextlead-tour-hi.vtt' }
    }
    const video = tour.querySelector('video')
    let lang = 'en'
    const setLang = function (next, autoplay) {
      if (!LANGS[next]) return
      lang = next
      tour.querySelectorAll('[data-lang]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-lang') === lang)) })
      const L = LANGS[lang]
      video.querySelector('source').src = L.src
      const tr = video.querySelector('track'); tr.src = L.vtt; tr.srclang = lang; tr.label = L.label
      video.load()
      if (autoplay) { const p = video.play(); if (p && p.catch) p.catch(function () {}) }
    }
    tour.querySelectorAll('[data-lang]').forEach(function (b) {
      // Switching language while it plays keeps playing (in the new language).
      b.addEventListener('click', function () { setLang(b.getAttribute('data-lang'), !video.paused) })
    })
    // Visitors whose browser prefers Malayalam or Hindi hear that first.
    const pref = (navigator.languages || [navigator.language || '']).map(function (x) { return String(x).slice(0, 2) })
    for (const p of pref) { if (p === 'en') break; if (p === 'ml' || p === 'hi') { setLang(p, false); break } }
  }

  // App screens: one screenshot at a time, chosen from the list (arrow keys move between them).
  const screens = document.querySelector('[data-screens]')
  if (screens) {
    const tabs = Array.prototype.slice.call(screens.querySelectorAll('[role="tab"]'))
    const show = function (tab, focus) {
      tabs.forEach(function (t) {
        const on = t === tab
        t.setAttribute('aria-selected', String(on))
        t.tabIndex = on ? 0 : -1
        document.getElementById(t.getAttribute('aria-controls')).hidden = !on
      })
      if (focus) tab.focus()
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(t, false) })
      t.addEventListener('keydown', function (e) {
        const step = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0
        if (!step) return
        e.preventDefault()
        show(tabs[(i + step + tabs.length) % tabs.length], true)
      })
    })
    show(tabs[0], false)
  }
  // Nav gets a dark background once you scroll.
  const nav = document.querySelector('[data-nav]')
  const onScroll = function () {
    if (nav) nav.classList.toggle('scrolled', window.scrollY > 8)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()

  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  // Hero: type a few example searches, one after another.
  const typer = document.querySelector('[data-typer]')
  if (typer && !still) {
    const words = (typer.getAttribute('data-words') || '').split('|').filter(Boolean)
    let w = 0
    let n = words[0].length
    let deleting = true
    const tick = function () {
      const word = words[w]
      if (deleting) {
        n--
        if (n <= 0) { deleting = false; w = (w + 1) % words.length }
      } else {
        n++
        if (n >= words[w].length) { deleting = true; typer.textContent = words[w]; return setTimeout(tick, 2200) }
      }
      typer.textContent = (deleting ? word : words[w]).slice(0, Math.max(n, 0))
      setTimeout(tick, deleting ? 35 : 70)
    }
    setTimeout(tick, 2600)
  }

  // Things that react when they scroll into view.
  const counters = document.querySelectorAll('[data-count]')
  const countUp = function (el) {
    const to = Number(el.getAttribute('data-count'))
    if (!to || still) return
    const t0 = performance.now()
    const step = function (t) {
      const p = Math.min(1, (t - t0) / 1200)
      el.textContent = String(Math.round(to * (1 - Math.pow(1 - p, 3))))
      if (p < 1) requestAnimationFrame(step)
    }
    el.textContent = '0'
    requestAnimationFrame(step)
  }
  const demo = document.querySelector('[data-demo]')
  const reveals = document.querySelectorAll('.reveal')

  if (!('IntersectionObserver' in window)) {
    if (demo) demo.classList.add('go')
    return
  }
  const io = new IntersectionObserver(
    function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return
        const el = e.target
        el.classList.remove('pre')
        if (el.hasAttribute('data-count')) countUp(el)
        if (el === demo) demo.classList.add('go')
        io.unobserve(el)
      })
    },
    { rootMargin: '0px 0px -10% 0px', threshold: 0.12 }
  )
  // Only hide what starts below the fold, so nothing on screen ever blinks out.
  const fold = window.innerHeight
  reveals.forEach(function (el, i) {
    if (still || el.getBoundingClientRect().top < fold) return
    el.classList.add('pre')
    el.style.transitionDelay = (i % 3) * 70 + 'ms'
    io.observe(el)
  })
  counters.forEach(function (el) { io.observe(el) })
  if (demo) io.observe(demo)
  // Safety net: show everything after a while even if the observer never fires.
  setTimeout(function () { document.querySelectorAll('.reveal.pre').forEach(function (el) { el.classList.remove('pre') }) }, 8000)
})()
