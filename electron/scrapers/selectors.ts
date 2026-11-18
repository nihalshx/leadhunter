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
