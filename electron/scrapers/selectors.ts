// ALL Google Maps / Instagram / reviews selectors and data positions live in `selectors.json`
// (built in) and are turned into typed objects here. When Google changes its layout, fix
// `selectors.json`, raise its "version", sign it (scripts/sign-selectors.cjs) and publish it:
// every installed app picks it up within hours (remoteSelectors.ts), no new release needed.
// Regexes are written in JSON as { "re": "...", "flags": "i" }.
//
// Two ways of reading Google Maps are used:
//  1. Result batches: while the result list scrolls, the page downloads batches of
//     about 20 places as JSON from `/search?tbm=map`. Each place is a nested array;
//     MAPS_FIELDS gives the index path to each field. (Positions learned from
//     google-maps-scraper-kit, MIT licence — see THIRD_PARTY_NOTICES.md — and
//     re-checked live on 2026-11-18.)
//  2. The page itself (DOM): used as a backup when the batches can't be read.

import builtin from './selectors.json'
import { CLOSED_TEXTS } from '@shared/quality'

export type SelectorPack = typeof builtin
interface Re {
  re: string
  flags: string
}
const re = (r: Re) => new RegExp(r.re, r.flags)

function build(p: SelectorPack) {
  return {
    MAPS: { ...p.maps, batchUrl: re(p.maps.batchUrl), place: { ...p.maps.place } },
    MAPS_FIELDS: { ...p.mapsFields },
    MAPS_URL: { dataId: re(p.mapsUrl.dataId), latLng: re(p.mapsUrl.latLng), placeId: re(p.mapsUrl.placeId) },
    INSTAGRAM: { ...p.instagram, dataResponse: re(p.instagram.dataResponse), challengeUrl: re(p.instagram.challengeUrl), loginUrl: re(p.instagram.loginUrl) },
    REVIEWS: { ...p.reviews, tabText: re(p.reviews.tabText), newestText: re(p.reviews.newestText), ownerReplyText: re(p.reviews.ownerReplyText) },
    ADS: { ...p.ads }
  }
}

const initial = build(builtin)
/** Version of the selectors in use (built-in, or a newer signed remote file). */
export let selectorsVersion = builtin.version
export const builtinSelectorsVersion = builtin.version

export const MAPS = initial.MAPS
/** Index paths inside one place entity from a result batch. */
export const MAPS_FIELDS = initial.MAPS_FIELDS
/** Regexes for values inside a /maps/place/ URL. */
export const MAPS_URL = initial.MAPS_URL

/**
 * Use a (verified) selector file. Objects are updated in place, so code that imported them sees the
 * new values on its next read. Throws, changing nothing, if the file is missing a part.
 */
export function applySelectorPack(p: SelectorPack): void {
  const next = build(p) // throws on a malformed file before anything changes
  for (const key of ['place'] as const) if (!next.MAPS[key]) throw new Error('selector file has no maps.place')
  Object.assign(MAPS, next.MAPS)
  Object.assign(MAPS_FIELDS, next.MAPS_FIELDS)
  Object.assign(MAPS_URL, next.MAPS_URL)
  Object.assign(INSTAGRAM, next.INSTAGRAM, { base: INSTAGRAM.base })
  Object.assign(REVIEWS, next.REVIEWS)
  Object.assign(ADS, next.ADS)
  selectorsVersion = p.version
}

/**
 * JavaScript run inside a place page to read its details (backup path). Reads in layers:
 * 1. data embedded in the page (meta tags), 2. accessibility labels and roles, 3. CSS classes.
 * `foundBy` records which layer found each value, for debugging.
 */
export function placeDomScript(): string {
  return `(() => {
  const S = ${JSON.stringify(MAPS.place)};
  const q = (sel) => { try { return sel ? document.querySelector(sel) : null } catch (e) { return null } };
  const text = (el) => (el && (el.innerText || el.textContent) || '').trim();
  const label = (el, prefix) => {
    const v = el && el.getAttribute('aria-label') || '';
    return v.replace(prefix, '').trim();
  };
  const foundBy = {};
  const pick = (field, tries) => {
    for (const [layer, fn] of tries) {
      let v = null;
      try { v = fn(); } catch (e) { v = null; }
      if (v !== null && v !== undefined && v !== '' && !(typeof v === 'number' && !Number.isFinite(v))) { foundBy[field] = layer; return v; }
    }
    return null;
  };
  const num = (s) => { const m = (s || '').match(/([0-9]+[.,][0-9])/); return m ? parseFloat(m[1].replace(',', '.')) : null; };
  const int = (s) => { const d = (s || '').replace(/[^0-9]/g, ''); return d ? parseInt(d, 10) : null; };
  const ratingBox = q(S.ratingBox);
  const name = pick('name', [
    ['data', () => { const m = q(S.nameMeta); const c = m && m.getAttribute('content') || ''; const n = c.split(/\\s+[·|-]\\s+/)[0].trim(); return /^google maps$/i.test(n) ? null : n; }],
    ['aria', () => (q(S.nameAria) || { getAttribute: () => '' }).getAttribute('aria-label').trim()],
    ['css', () => text(q(S.name))]
  ]);
  const rating = pick('rating', [
    ['aria', () => num((q(S.ratingAria) || { getAttribute: () => '' }).getAttribute('aria-label'))],
    ['css', () => ratingBox ? num(text(ratingBox.querySelector('span[aria-hidden="true"]'))) : null]
  ]);
  const reviewCount = pick('reviewCount', [
    ['aria', () => int((q(S.reviewsAria) || { getAttribute: () => '' }).getAttribute('aria-label'))],
    ['css', () => { const rv = ratingBox && ratingBox.querySelector('span[aria-label*="review"]'); return rv ? int(rv.getAttribute('aria-label')) : null; }]
  ]);
  const phoneEl = q(S.phone);
  const hours = {};
  for (const el of document.querySelectorAll(S.hours)) {
    const m = (el.getAttribute('aria-label') || '').match(/^([A-Za-z]+),\\s*(.+?),\\s*Copy open hours/);
    if (m) hours[m[1]] = m[2].split(/,\\s*/);
  }
  return {
    name: name || '',
    category: pick('category', [['css', () => text(q(S.category))]]) || '',
    address: pick('address', [['aria', () => label(q(S.address), /^Address:\\s*/)]]) || '',
    phone: pick('phone', [['aria', () => phoneEl ? (phoneEl.getAttribute('data-item-id') || '').replace('phone:tel:', '') : '']]) || '',
    website: pick('website', [['aria', () => (q(S.website) || {}).href || '']]) || '',
    rating,
    reviewCount,
    hours: Object.keys(hours).length ? hours : null,
    url: location.href,
    newLabel: (() => { const m = q('div[role="main"]'); const t = m ? m.innerText : ''; return (${JSON.stringify(MAPS.newTexts)}).some((x) => t.includes(x)); })(),
    closed: (() => {
      const m = q('div[role="main"]');
      if (!m) return null;
      const C = ${JSON.stringify(CLOSED_TEXTS)};
      const own = [...m.querySelectorAll('span, div')].slice(0, 400).map((el) => (el.childElementCount === 0 ? (el.textContent || '').trim().toLowerCase() : '')).filter((t) => t && t.length < 30);
      for (const state of Object.keys(C)) if (C[state].some((w) => own.includes(w.toLowerCase()))) return state;
      return null;
    })(),
    foundBy
  };
})()`
}

// ---------------- Instagram ----------------
// The app opens a profile page in the logged-in `persist:instagram` window (like a person would)
// and reads the profile data that the page itself downloads. The page text is a backup.

export const INSTAGRAM = {
  ...initial.INSTAGRAM,
  /** Only for automated tests (a local fake site). Never set in normal use. */
  base: (process.env.LH_INSTAGRAM_BASE_URL || 'https://www.instagram.com').replace(/\/$/, '')
}

// ---------------- Google reviews ----------------
// Google shows reviews only to signed-in visitors ("limited view" otherwise). NextLead opens the
// place page in its own `persist:reviews` window (signed in with the owner's spare Google account),
// opens the Reviews tab, sorts by Newest and reads the review cards. No reviewer names are kept.

export const REVIEWS = initial.REVIEWS
/** Meta Ad Library / Google Ads Transparency pages (Feature 7c). */
export const ADS = initial.ADS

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
