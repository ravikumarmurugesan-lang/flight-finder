// Price helper for holidayflightfinder.com (Cloudflare Worker).
// Keeps the Travelpayouts API token secret and returns small, normalised fare lists.
// Token:  npx wrangler secret put TP_TOKEN
//
// What the data is: Travelpayouts / Aviasales Data API fares are prices other travellers found
// recently (cached), for ONE ADULT. They are indicative discovery prices, not family quotes.
//
// GET /prices?origins=FRA[,HHN]&d1=2027-01-14[&d2=2027-01-21]&cur=eur[&dest=LCA | &dests=LCA,PFO,...]
// GET /discover?origins=FRA&d1=...&d2=...&cur=eur[&dests=...]   -> cheapest + most popular destinations
// GET /places?code=LCA[&kids=1]   -> things to do (Google Places), see places.js
// GET /trending                    -> destinations searched most worldwide now (8 hubs, popularity), cached 6 hours
// POST /mcp                       -> Claude connector (Model Context Protocol, read-only tools), see mcp.js
// GET /where                       -> the visitor's approximate location from Cloudflare (country, city, coordinates); nothing is stored

import { places } from './places.js';
import { trending } from './trending.js';
import { mcp, MCP_CORS } from './mcp.js';
import { forecastFor } from './weather.js';
import { liveFares } from './live.js';

const API = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const AIRLINES = 'https://api.travelpayouts.com/data/en/airlines.json';
const CODE = /^[A-Z]{3}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, CUR = /^[a-z]{3}$/;
const TIMEOUT_MS = 8000, MAX_ORIGINS = 4;
const BASIS = 'One adult, return or one-way as requested. Cached fares found by Aviasales users; not a quote for your party.';

export class ProviderError extends Error { constructor(msg, status) { super(msg); this.status = status; } }

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const allowed = (env.ALLOWED_ORIGINS || 'https://holidayflightfinder.com').split(',').map(s => s.trim());
    const origin = req.headers.get('Origin') || '';
    const cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Vary': 'Origin' };
    if (url.pathname === '/mcp') {
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: MCP_CORS });
      return mcp(req, env, ctx, { fares: (kind, q) => cachedFares(kind, q, env, ctx, url.origin), forecast: code => forecastFor(code, ctx) });
    }
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET' || !['/prices', '/discover', '/places', '/where', '/trending', '/weather', '/live'].includes(url.pathname)) return json({ error: 'not_found' }, 404, cors);
    if (url.pathname === '/where') {
      if (!allowed.includes(origin)) return json({ error: 'forbidden' }, 403, cors);
      return json(whereFrom(req.cf), 200, { ...cors, 'Cache-Control': 'private, no-store' });
    }
    if (url.pathname === '/places') {
      // Only the site itself may ask (each call costs money), and each visitor only so often.
      if (!allowed.includes(origin)) return json({ error: 'forbidden' }, 403, cors);
      if (limited(req.headers.get('CF-Connecting-IP') || '')) return json({ error: 'rate_limited' }, 429, cors);
      const r = await places(env, url.searchParams);
      return json(r.body, r.status, { ...cors, 'Cache-Control': 'private, max-age=3600' });
    }
    if (url.pathname === '/live') {
      // Each call is a paid airline search: the site only, a few per visitor per hour.
      if (!allowed.includes(origin)) return json({ error: 'forbidden' }, 403, cors);
      if (limited('live:' + (req.headers.get('CF-Connecting-IP') || ''), Date.now(), 10)) return json({ error: 'rate_limited' }, 429, cors);
      const r = await liveFares(env, url.searchParams, ctx);
      return json(r.body, r.status, { ...cors, 'Cache-Control': 'private, no-store' });
    }
    if (url.pathname === '/weather') {
      if (!allowed.includes(origin)) return json({ error: 'forbidden' }, 403, cors);
      const r = await forecastFor(url.searchParams.get('code'), ctx);
      return json(r.body, r.status, { ...cors, 'Cache-Control': r.status === 200 ? 'public, max-age=1800' : 'no-store' });
    }
    if (!env.TP_TOKEN) return json({ error: 'not_configured' }, 503, cors);

    if (url.pathname === '/trending') {
      const cache = (typeof caches !== 'undefined' && caches.default) || null;
      const key = new Request(url.origin + '/trending?' + CACHE_VER + '|' + new Date().toISOString().slice(0, 7));
      if (cache) { const hit = await cache.match(key); if (hit) return withCors(hit, cors); }
      let body = null;
      try { body = await trending(env, search); } catch (e) { body = null; }
      if (!body) return json({ error: 'provider_unavailable' }, 502, cors);
      const res = json({ ...body, basis: 'Ranked by how often Aviasales users searched routes from 8 major hubs this month and next; domestic routes left out.', checkedAt: new Date().toISOString(), source: 'Travelpayouts Data API (Aviasales)' }, 200, { ...cors, 'Cache-Control': 'public, max-age=21600' });
      if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    }
    const q = parseQuery(url.searchParams);
    if (q.error) return json({ error: 'bad_request', detail: q.error }, 400, cors);

    try {
      const body = await cachedFares(url.pathname.slice(1), q, env, ctx, url.origin);
      return json(body, 200, { ...cors, 'Cache-Control': 'public, max-age=600' });
    } catch (e) {
      // A provider failure is not "no flights": tell the page so it can show fallback searches.
      return json({ error: 'provider_unavailable', detail: e instanceof ProviderError ? e.message : 'error' }, 502, cors);
    }
  },
};

// Fares for the site and the Claude connector, cached 30 minutes (same key for both, so they share answers).
export async function cachedFares(kind, q, env, ctx, base) {
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  const key = new Request((base || 'https://cache.local') + '/' + kind + '?' + [CACHE_VER, q.origins.join('.'), q.dest || '', (q.dests || []).join('.'), q.d1, q.d2 || '', q.cur].join('|'));
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  if (!env.TP_TOKEN) throw new ProviderError('not_configured', 503);
  const body = kind === 'prices' ? await prices(env, { dests: [], dest: '', d2: '', ...q }) : await discover(env, { dests: [], dest: '', d2: '', ...q });
  const out = { ...body, basis: BASIS, currency: q.cur, checkedAt: new Date().toISOString(), source: 'Travelpayouts Data API (Aviasales)' };
  if (cache) { const put = cache.put(key, new Response(JSON.stringify(out), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=600' } })); if (ctx && ctx.waitUntil) ctx.waitUntil(put); }
  return out;
}

// Bump when the response format changes, so cached answers in the old format are not served.
const CACHE_VER = 'v4';

// A simple per-visitor limit for the paid places endpoint (per Worker instance; best effort).
const hits = new Map();
export function limited(ip, now = Date.now(), max = 20) {
  const h = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return h.length > max;
}

// Approximate location Cloudflare derives from the connection (city level at best). Coordinates are
// rounded to about 10 km; nothing about the visitor is logged or kept.
export function whereFrom(cf) {
  const c = cf || {}, num = v => { const n = +v; return Number.isFinite(n) ? Math.round(n * 10) / 10 : null; };
  const country = /^[A-Z]{2}$/.test(c.country || '') ? c.country : null;
  return { country, city: typeof c.city === 'string' ? c.city.slice(0, 60) : null, lat: num(c.latitude), lon: num(c.longitude) };
}

export function parseQuery(p) {
  const list = s => (s || '').toUpperCase().split(',').map(x => x.trim()).filter(Boolean);
  const origins = list(p.get('origins') || p.get('origin'));
  const dest = (p.get('dest') || '').toUpperCase();
  const dests = list(p.get('dests'));
  const d1 = p.get('d1') || '', d2 = p.get('d2') || '';
  const cur = (p.get('cur') || 'eur').toLowerCase();
  if (!origins.length || origins.length > MAX_ORIGINS || !origins.every(c => CODE.test(c))) return { error: 'origins' };
  if (dest && !CODE.test(dest)) return { error: 'dest' };
  if (dests.length > 150 || !dests.every(c => CODE.test(c))) return { error: 'dests' };
  if (!DAY.test(d1) || (d2 && (!DAY.test(d2) || d2 < d1))) return { error: 'dates' };
  if (!CUR.test(cur)) return { error: 'cur' };
  return { origins, dest, dests, d1, d2, cur };
}

// Rows for the requested origin airports only (an origin city code can include other airports, e.g. FRA/HHN).
async function rowsFor(env, q, { d1, d2, sorting, dest, wide }) {
  const all = [];
  for (const o of q.origins) {
    const rows = await search(env, { from: o, dest, d1, d2, cur: q.cur, sorting, wide });
    for (const r of rows) {
      const oa = r.origin_airport || r.origin;
      if (q.origins.includes(oa)) all.push(r);
    }
  }
  const destOk = r => !q.dests.length || q.dests.includes(r.destination_airport) || q.dests.includes(r.destination);
  // A city-code query (FRA) can return the same fares as an airport query (HHN): keep each fare once.
  const seen = new Set();
  return all.filter(destOk).filter(r => {
    const k = [r.origin_airport || r.origin, r.destination_airport || r.destination, r.departure_at, r.return_at, r.airline, r.flight_number, r.price].join('|');
    if (seen.has(k)) return false; seen.add(k); return true;
  });
}

// Days between two YYYY-MM-DD dates (absolute).
const dayGap = (a, b) => Math.abs(Date.parse(String(a).slice(0, 10)) - Date.parse(String(b).slice(0, 10))) / 864e5;
// How far a fare's dates are from the visitor's: the larger of the two legs, in days.
export function shiftOf(r, q) {
  const out = dayGap(r.departure_at, q.d1);
  const back = q.d2 && r.return_at ? dayGap(r.return_at, q.d2) : 0;
  return Math.max(out, back);
}
export const NEAR_DAYS = 3;
// Exact dates first; if none were saved, the same month, keeping only fares within NEAR_DAYS of each date.
async function withMonthFallback(env, q, opts) {
  let rows = await rowsFor(env, q, { ...opts, d1: q.d1, d2: q.d2 });
  let approx = false;
  if (!rows.length) {
    approx = true;
    const months = [...new Set([q.d1.slice(0, 7), shiftMonth(q.d1, -NEAR_DAYS), shiftMonth(q.d1, NEAR_DAYS)])];
    rows = [];
    for (const m of months) rows.push(...await rowsFor(env, q, { ...opts, d1: m, d2: q.d2 ? q.d2.slice(0, 7) : '' }));
    rows = rows.filter(r => shiftOf(r, q) <= NEAR_DAYS);
  }
  return { rows, approx };
}
// Discovery: fares for the exact dates plus every saved fare within NEAR_DAYS from a month search,
// so a destination is not lost just because its cheapest fare of the month is on other dates.
async function nearbyFares(env, q) {
  const exact = await rowsFor(env, q, { sorting: 'price', d1: q.d1, d2: q.d2 });
  const months = [...new Set([q.d1.slice(0, 7), shiftMonth(q.d1, -NEAR_DAYS), shiftMonth(q.d1, NEAR_DAYS)])];
  let near = [];
  for (const m of months) {
    const mq = { sorting: 'price', d1: m, d2: q.d2 ? q.d2.slice(0, 7) : '' };
    try { near.push(...await rowsFor(env, q, { ...mq, wide: true }), ...await rowsFor(env, q, mq)); } catch (e) { if (!exact.length && !near.length && m === months[months.length - 1]) throw e; }
  }
  near = near.filter(r => shiftOf(r, q) <= NEAR_DAYS);
  // Closest dates first, then price, so each destination keeps its best-matching fare.
  const rows = [...exact, ...near].sort((a, b) => shiftOf(a, q) - shiftOf(b, q) || a.price - b.price);
  return { rows, approx: !exact.length };
}
const shiftMonth = (d, n) => { const t = new Date(Date.parse(d) + n * 864e5); return t.toISOString().slice(0, 7); };

async function prices(env, q) {
  const { rows, approx } = await withMonthFallback(env, q, { sorting: 'price', dest: q.dest });
  const names = await airlines();
  const offers = rows.sort((a, b) => shiftOf(a, q) - shiftOf(b, q) || a.price - b.price).slice(0, 30).map(r => ({ ...toOffer(r, names, env), shiftDays: shiftOf(r, q) }));
  return { offers, approx, nearDays: NEAR_DAYS };
}

async function discover(env, q) {
  const names = await airlines();
  const cheap = await nearbyFares(env, q);
  let popular = { rows: [], approx: cheap.approx };
  try { popular = await withMonthFallback(env, q, { sorting: 'route' }); } catch (e) { /* popularity is optional */ }
  const best = new Map();
  for (const r of cheap.rows) { const k = r.destination_airport || r.destination; if (!best.has(k)) best.set(k, r); }
  const seen = new Set(), pop = [];
  for (const r of popular.rows) { const k = r.destination_airport || r.destination; if (!seen.has(k)) { seen.add(k); pop.push(r); } }
  return {
    cheapest: [...best.values()].slice(0, 160).map(r => ({ ...toOffer(r, names, env), shiftDays: shiftOf(r, q) })),
    popular: pop.slice(0, 12).map((r, i) => ({ rank: i + 1, ...toOffer(r, names, env), shiftDays: shiftOf(r, q) })),
    approx: cheap.approx, nearDays: NEAR_DAYS,
  };
}

export function toOffer(r, names, env) {
  const al = names[r.airline] || {};
  const link = typeof r.link === 'string' && r.link.startsWith('/') ? 'https://www.aviasales.com' + r.link + (env && env.MARKER ? (r.link.includes('?') ? '&' : '?') + 'marker=' + encodeURIComponent(env.MARKER) : '') : '';
  return {
    airline: r.airline, airlineName: al.name || r.airline, lowCost: typeof al.lowcost === 'boolean' ? al.lowcost : null,
    price: r.price,
    stops: Math.max(r.transfers ?? 0, r.return_transfers ?? 0),
    durMin: r.duration_to || null,
    dep: String(r.departure_at || '').slice(0, 10), ret: String(r.return_at || '').slice(0, 10),
    dest: r.destination, destAirport: r.destination_airport || r.destination, originAirport: r.origin_airport || r.origin,
    flightNumber: r.flight_number ? String(r.airline || '') + r.flight_number : '',
    foundAt: foundAt(r.link),
    link,
  };
}

// The day an Aviasales user's search last saw this fare: the cached feed carries it only inside the link.
export function foundAt(link) {
  const m = /[?&]search_date=(\d{2})(\d{2})(\d{4})/.exec(typeof link === 'string' ? link : '');
  if (!m) return '';
  const d = m[3] + '-' + m[2] + '-' + m[1];
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d) ? d : '';
}

async function search(env, { from, dest, d1, d2, cur, sorting, wide }) {
  // wide: every fare in the period (up to 1000), not just the cheapest per destination; used for
  // month searches, where the cheapest fare of the month is often far from the visitor's dates.
  const q = new URLSearchParams({ origin: from, departure_at: d1, currency: cur, sorting: sorting || 'price', direct: 'false', limit: wide ? '1000' : '300', page: '1', one_way: d2 ? 'false' : 'true' });
  if (dest) q.set('destination', dest); else if (!wide) q.set('unique', 'true');
  if (d2) q.set('return_at', d2);
  let r;
  try {
    r = await fetch(API + '?' + q, { headers: { 'X-Access-Token': env.TP_TOKEN }, signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: 300 } });
  } catch (e) { throw new ProviderError(e && e.name === 'TimeoutError' ? 'timeout' : 'network'); }
  if (r.status === 429) throw new ProviderError('rate_limited', 429);
  if (!r.ok) throw new ProviderError('http_' + r.status, r.status);
  const j = await r.json().catch(() => null);
  if (!j || j.success === false) throw new ProviderError('bad_response');
  return Array.isArray(j.data) ? j.data.filter(x => x && x.price > 0) : [];
}

let airlineCache = null;
async function airlines() {
  if (airlineCache) return airlineCache;
  try {
    const r = await fetch(AIRLINES, { signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: 86400, cacheEverything: true } });
    const list = await r.json();
    airlineCache = {};
    for (const a of list) if (a && a.code) airlineCache[a.code] = { name: a.name || a.code, lowcost: a.is_lowcost };
  } catch { airlineCache = {}; }
  return airlineCache;
}
export function _resetAirlines() { airlineCache = null; }

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}
function withCors(res, cors) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) r.headers.set(k, v);
  return r;
}
