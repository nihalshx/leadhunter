// ALL Google Maps selectors and data positions live in this one file.
// When Google changes its layout, this is the only file that needs fixing.
//
// Two ways of reading Google Maps are used:
//  1. Result batches: while the result list scrolls, the page downloads batches of
//     about 20 places as JSON from `/search?tbm=map`. Each place is a nested array;
//     MAPS_FIELDS gives the index path to each field. (Positions learned from
//     google-maps-scraper-kit, MIT licence — see THIRD_PARTY_NOTICES.md — and
//     re-checked live on 2026-11-18.)
//  2. The page itself (DOM): used as a backup when the batches can't be read.

export const MAPS = {
  /** URL of the result-batch requests the page makes while scrolling. */
  batchUrl: /^https:\/\/www\.google\.[a-z.]+\/search\?.*tbm=map/,
  /** Position of the result list inside a batch, and of the place inside each entry. */
  batchEntries: [64] as const,
  entryPlace: [1] as const,

  /** Results list (the scrollable column). */
  feed: 'div[role="feed"]',
  feedPlaceLinks: 'div[role="feed"] a[href*="/maps/place/"]',
  /** "You've reached the end of the list." */
  feedEndClass: 'HlvSq',
  feedEndTexts: ["You've reached the end of the list", 'reached the end'],

  /** Signs that Google is blocking us (CAPTCHA / unusual-traffic page). */
  blockedUrlPart: '/sorry/',
  blockedTexts: ['unusual traffic', 'not a robot', "I'm not a robot"],
  consentHost: 'consent.google',

  /** Place page (backup path). */
  place: {
    name: 'h1.DUwDvf, div[role="main"] h1',
    category: 'button[jsaction*="category"]',
    address: 'button[data-item-id="address"]',
    phone: 'button[data-item-id^="phone:tel:"]',
    website: 'a[data-item-id="authority"]',
    ratingBox: 'div.F7nice',
    hours: '[aria-label*="Copy open hours"]'
  }
}

/** Index paths inside one place entity from a result batch. */
export const MAPS_FIELDS = {
  title: [11],
  category: [13, 0],
  address: [18],
  website: [7, 0],
  phone: [178, 0, 0],
  rating: [4, 7],
  reviewCount: [4, 8],
  lat: [9, 2],
  lng: [9, 3],
  placeId: [78],
  dataId: [10],
  /** [[day name, 1-7, date, [[text, ...], ...]], ...] */
  hours: [203, 0],
  /** [area, street, ?, city, …] — Google uses either position, so both are tried. */
  addressParts: [183, 1],
  addressPartsAlt: [82],
  /** "Kunnumpuram, Thrikkakara, …" — neighbourhood names, used when the parts are missing. */
  areaText: [14]
} as const

/** Regexes for values inside a /maps/place/ URL. */
export const MAPS_URL = {
  dataId: /!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i,
  latLng: /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,
  placeId: /!19s(ChIJ[\w-]+)/
}

/** JavaScript run inside a place page to read its details (backup path). */
export const PLACE_DOM_SCRIPT = `(() => {
  const S = ${JSON.stringify(MAPS.place)};
  const q = (sel) => document.querySelector(sel);
  const text = (el) => (el && (el.innerText || el.textContent) || '').trim();
  const label = (el, prefix) => {
    const v = el && el.getAttribute('aria-label') || '';
    return v.replace(prefix, '').trim();
  };
  const phoneEl = q(S.phone);
  const ratingBox = q(S.ratingBox);
  let rating = null, reviews = null;
  if (ratingBox) {
    const r = ratingBox.querySelector('span[aria-hidden="true"]');
    if (r) rating = parseFloat(text(r).replace(',', '.'));
    const rv = ratingBox.querySelector('span[aria-label*="review"]');
    if (rv) reviews = parseInt((rv.getAttribute('aria-label') || '').replace(/[^0-9]/g, ''), 10);
  }
  const hours = {};
  for (const el of document.querySelectorAll(S.hours)) {
    const m = (el.getAttribute('aria-label') || '').match(/^([A-Za-z]+),\\s*(.+?),\\s*Copy open hours/);
    if (m) hours[m[1]] = m[2].split(/,\\s*/);
  }
  return {
    name: text(q(S.name)),
    category: text(q(S.category)),
    address: label(q(S.address), /^Address:\\s*/),
    phone: phoneEl ? (phoneEl.getAttribute('data-item-id') || '').replace('phone:tel:', '') : '',
    website: (q(S.website) || {}).href || '',
    rating: Number.isFinite(rating) ? rating : null,
    reviewCount: Number.isFinite(reviews) ? reviews : null,
    hours: Object.keys(hours).length ? hours : null,
    url: location.href
  };
})()`

// ---------------- Instagram ----------------
// The app opens a profile page in the logged-in `persist:instagram` window (like a person would)
// and reads the profile data that the page itself downloads. The page text is a backup.

export const INSTAGRAM = {
  /** Only for automated tests (a local fake site). Never set in normal use. */
  base: (process.env.LH_INSTAGRAM_BASE_URL || 'https://www.instagram.com').replace(/\/$/, ''),
  /** Responses the profile page loads that contain profile / post data. */
  dataResponse: /\/api\/v1\/users\/web_profile_info|\/graphql\/query|\/api\/graphql|\/api\/v1\/feed\/user\//,
  /** Cookie that exists only while logged in. */
  sessionCookie: 'sessionid',
  /** Addresses that mean "stop and let the owner look". */
  challengeUrl: /\/challenge\/|\/accounts\/suspended|\/accounts\/disabled|\/checkpoint\//,
  loginUrl: /\/accounts\/login/,
  /** Page text that means "stop now". */
  challengeTexts: [
    'suspicious activity',
    "confirm it's you",
    'confirm it’s you',
    'we suspect automated behavior',
    'try again later',
    'help us confirm',
    'your account has been suspended',
    'please wait a few minutes'
  ],
  notFoundTexts: ["sorry, this page isn't available", 'sorry, this page isn’t available', 'page not found'],
  /** Backup readers (page HTML). */
  metaDescription: 'meta[property="og:description"], meta[name="description"]',
  postImages: 'a[href*="/p/"] img, a[href*="/reel/"] img'
}

// ---------------- Google reviews ----------------
// Google shows reviews only to signed-in visitors ("limited view" otherwise). NextLead opens the
// place page in its own `persist:reviews` window (signed in with the owner's spare Google account),
// opens the Reviews tab, sorts by Newest and reads the review cards. No reviewer names are kept.

export const REVIEWS = {
  loginUrl: 'https://accounts.google.com/ServiceLogin?hl=en&continue=https%3A%2F%2Fwww.google.com%2Fmaps%3Fhl%3Den',
  /** Cookies that exist only while signed in to Google. */
  sessionCookies: ['SID', '__Secure-1PSID', '__Secure-3PSID'],
  /** "Reviews" tab on the place page (aria-label starts with "Reviews"). */
  tab: 'button[role="tab"]',
  tabText: /^reviews\b/i,
  sortButton: 'button[aria-label="Sort reviews"], button[aria-label*="Sort"], button[data-value="Sort"]',
  sortMenuItem: 'div[role="menuitemradio"], li[role="menuitemradio"]',
  newestText: /newest/i,
  /** One review card (the outer one carries the reviewer's name as aria-label). */
  card: 'div[data-review-id]',
  stars: 'span[role="img"][aria-label*="star"], span[aria-label*="star"]',
  text: '.wiI7pd, span[jsname="bN97Pc"], div[jsname="fbQN7e"]',
  date: '.rsqaWe, .xRkPPb',
  more: 'button.w8nwRe, button[aria-label="See more"], button[jsaction*="expandReview"]',
  ownerReply: '.CDe7pd',
  ownerReplyText: /response from the owner/i,
  /** Header with total stars and count, e.g. "4.6  (230)". */
  headerCount: 'div.F7nice'
}

/** Runs in the place page after the Reviews tab is open: reads the review cards. */
export const REVIEWS_DOM_SCRIPT = `(() => {
  const R = window.__nlReviewSel;
  const seen = new Set(); const out = [];
  for (const el of document.querySelectorAll(R.card)) {
    const id = el.getAttribute('data-review-id');
    if (!id || seen.has(id)) continue;
    // Use the outermost card with this id.
    if (el.parentElement && el.parentElement.closest('[data-review-id="' + id + '"]')) continue;
    seen.add(id);
    const starEl = el.querySelector(R.stars);
    const m = starEl ? (starEl.getAttribute('aria-label') || '').match(/([0-9.,]+)/) : null;
    const rating = m ? parseFloat(m[1].replace(',', '.')) : null;
    let text = '';
    const t = el.querySelector(R.text);
    if (t) text = t.innerText;
    const dateEl = el.querySelector(R.date);
    let when = dateEl ? dateEl.innerText : '';
    if (!when) { const d = [...el.querySelectorAll('span')].map((s) => s.innerText).find((x) => /\\b(ago|yesterday|today)\\b/i.test(x || '')); when = d || ''; }
    const ownerReplied = !!el.querySelector(R.ownerReply) || new RegExp(R.ownerReplyText, 'i').test(el.innerText);
    out.push({ id, rating: Number.isFinite(rating) ? rating : null, text: (text || '').trim(), when: (when || '').trim(), ownerReplied });
  }
  const hdr = document.querySelector(R.headerCount);
  let total = null, avg = null;
  if (hdr) {
    const h = hdr.innerText.replace(/\\s+/g, ' ');
    const a = h.match(/([0-9][.,][0-9])/); if (a) avg = parseFloat(a[1].replace(',', '.'));
    const c = h.match(/\\(([0-9.,\\s]+)\\)/); if (c) total = parseInt(c[1].replace(/[^0-9]/g, ''), 10);
  }
  return { reviews: out, total: Number.isFinite(total) ? total : null, avg };
})()`
