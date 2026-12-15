// Price helper for holidayflightfinder.com (Cloudflare Worker).
// Keeps the Travelpayouts API token secret and returns a small list of
// fares for the page. The token is stored with:  npx wrangler secret put TP_TOKEN
//
// GET /prices?origin=NYC&d1=2027-01-14[&d2=2027-01-21][&dest=LON | &dests=LON,PAR,...]&cur=usd

const API = 'https://api.travelpayouts.com/aviasales/v3/prices_for_dates';
const AIRLINES = 'https://api.travelpayouts.com/data/en/airlines.json';
const CODE = /^[A-Z]{3}$/, DAY = /^\d{4}-\d{2}-\d{2}$/, CUR = /^[a-z]{3}$/;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const allowed = (env.ALLOWED_ORIGINS || 'https://holidayflightfinder.com').split(',').map(s => s.trim());
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Vary': 'Origin',
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'GET' || url.pathname !== '/prices') return json({ error: 'not_found' }, 404, cors);
    if (!env.TP_TOKEN) return json({ error: 'not_configured' }, 503, cors);

    // validate input
    const p = url.searchParams;
    const from = (p.get('origin') || '').toUpperCase();
    const dest = (p.get('dest') || '').toUpperCase();
    const dests = (p.get('dests') || '').toUpperCase().split(',').filter(c => CODE.test(c)).slice(0, 120);
    const d1 = p.get('d1') || '', d2 = p.get('d2') || '';
    const cur = (p.get('cur') || 'usd').toLowerCase();
    if (!CODE.test(from) || (dest && !CODE.test(dest)) || !DAY.test(d1) || (d2 && !DAY.test(d2)) || !CUR.test(cur))
      return json({ error: 'bad_request' }, 400, cors);

    // cached answer?
    const cache = caches.default;
    const key = new Request(url.origin + '/prices?' + [from, dest, dests.join('.'), d1, d2, cur].join('|'));
    const hit = await cache.match(key);
    if (hit) return withCors(hit, cors);

    // exact dates first, then the same month if nothing was saved for those days
    let approx = false;
    let rows = await search(env, { from, dest, d1, d2, cur });
    if (!dest && dests.length) rows = rows.filter(r => dests.includes(r.destination));
    if (!rows.length) {
      approx = true;
      rows = await search(env, { from, dest, d1: d1.slice(0, 7), d2: d2 ? d2.slice(0, 7) : '', cur });
      if (!dest && dests.length) rows = rows.filter(r => dests.includes(r.destination));
    }

    const names = await airlines();
    const offers = rows
      .sort((a, b) => a.price - b.price)
      .slice(0, 30)
      .map(r => {
        const al = names[r.airline] || {};
        return {
          airline: r.airline,
          airlineName: al.name || r.airline,
          lowCost: typeof al.lowcost === 'boolean' ? al.lowcost : null,
          price: r.price,
          stops: Math.max(r.transfers ?? 0, r.return_transfers ?? 0),
          durMin: r.duration_to || r.duration || null,
          dep: String(r.departure_at || '').slice(0, 10),
          ret: String(r.return_at || '').slice(0, 10),
          dest: r.destination,
          link: r.link ? 'https://www.aviasales.com' + r.link + (env.MARKER ? (r.link.includes('?') ? '&' : '?') + 'marker=' + encodeURIComponent(env.MARKER) : '') : '',
        };
      });

    const res = json({ offers, approx, currency: cur }, 200, { ...cors, 'Cache-Control': 'public, max-age=1800' });
    ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  },
};

async function search(env, { from, dest, d1, d2, cur }) {
  const q = new URLSearchParams({
    origin: from, departure_at: d1, currency: cur, sorting: 'price',
    direct: 'false', limit: '300', page: '1', one_way: d2 ? 'false' : 'true',
  });
  if (dest) q.set('destination', dest); else q.set('unique', 'true');
  if (d2) q.set('return_at', d2);
  const r = await fetch(API + '?' + q, { headers: { 'X-Access-Token': env.TP_TOKEN }, cf: { cacheTtl: 900 } });
  if (!r.ok) return [];
  const j = await r.json().catch(() => ({}));
  return Array.isArray(j.data) ? j.data.filter(x => x && x.price > 0) : [];
}

let airlineCache = null;
async function airlines() {
  if (airlineCache) return airlineCache;
  try {
    const r = await fetch(AIRLINES, { cf: { cacheTtl: 86400, cacheEverything: true } });
    const list = await r.json();
    airlineCache = {};
    for (const a of list) if (a && a.code) airlineCache[a.code] = { name: a.name || a.code, lowcost: a.is_lowcost };
  } catch { airlineCache = {}; }
  return airlineCache;
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}
function withCors(res, cors) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) r.headers.set(k, v);
  return r;
}
