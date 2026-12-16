// Price helper for holidayflightfinder.com (Cloudflare Worker).
// Keeps the Travelpayouts API token secret and returns small, normalised fare lists.
// Token:  npx wrangler secret put TP_TOKEN
//
// What the data is: Travelpayouts / Aviasales Data API fares are prices other travellers found
// recently (cached), for ONE ADULT. They are indicative discovery prices, not family quotes.
//
// GET /prices?origins=FRA[,HHN]&d1=2027-01-14[&d2=2027-01-21]&cur=eur[&dest=LCA | &dests=LCA,PFO,...]
// GET /discover?origins=FRA&d1=...&d2=...&cur=eur[&dests=...]   -> cheapest + most popular destinations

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
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET' || !['/prices', '/discover'].includes(url.pathname)) return json({ error: 'not_found' }, 404, cors);
    if (!env.TP_TOKEN) return json({ error: 'not_configured' }, 503, cors);

    const q = parseQuery(url.searchParams);
    if (q.error) return json({ error: 'bad_request', detail: q.error }, 400, cors);

    const cache = (typeof caches !== 'undefined' && caches.default) || null;
    const key = new Request(url.origin + url.pathname + '?' + [q.origins.join('.'), q.dest, q.dests.join('.'), q.d1, q.d2, q.cur].join('|'));
    if (cache) { const hit = await cache.match(key); if (hit) return withCors(hit, cors); }

    let body;
    try {
      body = url.pathname === '/prices' ? await prices(env, q) : await discover(env, q);
    } catch (e) {
      // A provider failure is not "no flights": tell the page so it can show fallback searches.
      return json({ error: 'provider_unavailable', detail: e instanceof ProviderError ? e.message : 'error' }, 502, cors);
    }
    const res = json({ ...body, basis: BASIS, currency: q.cur, checkedAt: new Date().toISOString(), source: 'Travelpayouts Data API (Aviasales)' }, 200, { ...cors, 'Cache-Control': 'public, max-age=1800' });
    if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};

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
async function rowsFor(env, q, { d1, d2, sorting, dest }) {
  const all = [];
  for (const o of q.origins) {
    const rows = await search(env, { from: o, dest, d1, d2, cur: q.cur, sorting });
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

async function withMonthFallback(env, q, opts) {
  let rows = await rowsFor(env, q, { ...opts, d1: q.d1, d2: q.d2 });
  let approx = false;
  if (!rows.length) {
    approx = true;
    rows = await rowsFor(env, q, { ...opts, d1: q.d1.slice(0, 7), d2: q.d2 ? q.d2.slice(0, 7) : '' });
  }
  return { rows, approx };
}

async function prices(env, q) {
  const { rows, approx } = await withMonthFallback(env, q, { sorting: 'price', dest: q.dest });
  const names = await airlines();
  const offers = rows.sort((a, b) => a.price - b.price).slice(0, 30).map(r => toOffer(r, names, env));
  return { offers, approx };
}

async function discover(env, q) {
  const names = await airlines();
  const cheap = await withMonthFallback(env, q, { sorting: 'price' });
  let popular = { rows: [], approx: cheap.approx };
  try { popular = await withMonthFallback(env, q, { sorting: 'route' }); } catch (e) { /* popularity is optional */ }
  const best = new Map();
  for (const r of cheap.rows.sort((a, b) => a.price - b.price)) { const k = r.destination_airport || r.destination; if (!best.has(k)) best.set(k, r); }
  const seen = new Set(), pop = [];
  for (const r of popular.rows) { const k = r.destination_airport || r.destination; if (!seen.has(k)) { seen.add(k); pop.push(r); } }
  return {
    cheapest: [...best.values()].slice(0, 60).map(r => toOffer(r, names, env)),
    popular: pop.slice(0, 12).map((r, i) => ({ rank: i + 1, ...toOffer(r, names, env) })),
    approx: cheap.approx,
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
    link,
  };
}

async function search(env, { from, dest, d1, d2, cur, sorting }) {
  const q = new URLSearchParams({ origin: from, departure_at: d1, currency: cur, sorting: sorting || 'price', direct: 'false', limit: '300', page: '1', one_way: d2 ? 'false' : 'true' });
  if (dest) q.set('destination', dest); else q.set('unique', 'true');
  if (d2) q.set('return_at', d2);
  let r;
  try {
    r = await fetch(API + '?' + q, { headers: { 'X-Access-Token': env.TP_TOKEN }, signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: 900 } });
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
