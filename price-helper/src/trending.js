// GET /trending -> destinations searched most often worldwide right now, from Aviasales popularity data.
// Method: for each hub below, ask Travelpayouts for the most popular routes (sorting=route) this month
// and next, drop domestic routes, score by rank (1st = 25 points ... 25th = 1), add up across hubs,
// and keep destinations the site knows. Prices are left out: they would be from other cities.
import DATA from '../../js/data.js';

export const HUBS = [['LON', 'London', 'GB'], ['NYC', 'New York', 'US'], ['PAR', 'Paris', 'FR'], ['FRA', 'Frankfurt', 'DE'],
  ['DXB', 'Dubai', 'AE'], ['DEL', 'Delhi', 'IN'], ['SIN', 'Singapore', 'SG'], ['SYD', 'Sydney', 'AU']];
const TOP = 25;
const cityToAirport = (() => { const m = {}; for (const [a, c] of Object.entries(DATA.CITY)) if (!m[c]) m[c] = a; return m; })();
export const known = code => DATA.byCode[code] || DATA.byCode[cityToAirport[code]] || null;

// rowsByHub: { LON: [rows sorted by popularity], ... }  (pure, for tests)
export function rankTrending(rowsByHub, max = 12) {
  const score = new Map();
  for (const [hub, , iso] of HUBS) {
    const seen = new Set(); let i = 0;
    for (const r of rowsByHub[hub] || []) {
      const a = known(r.destination_airport) || known(r.destination);
      if (!a || a.iso === iso || seen.has(a.c)) continue;
      seen.add(a.c);
      const s = score.get(a.c) || { a, score: 0, hubs: [] };
      s.score += TOP - i; s.hubs.push(hub); score.set(a.c, s);
      if (++i >= TOP) break;
    }
  }
  return [...score.values()].sort((x, y) => y.score - x.score || y.hubs.length - x.hubs.length).slice(0, max)
    .map((s, k) => ({ rank: k + 1, code: s.a.c, city: s.a.city, country: s.a.country, iso: s.a.iso, lat: s.a.la, lon: s.a.lo, score: s.score, hubs: s.hubs }));
}

export async function trending(env, search) {
  const now = new Date(), m0 = now.toISOString().slice(0, 7), m1 = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString().slice(0, 7);
  const jobs = HUBS.flatMap(([hub]) => [m0, m1].map(m => search(env, { from: hub, d1: m, d2: '', cur: 'usd', sorting: 'route' }).then(rows => [hub, rows], () => [hub, null])));
  const res = await Promise.all(jobs);
  const byHub = {}; let ok = 0;
  for (const [hub, rows] of res) { if (rows) { ok++; (byHub[hub] = byHub[hub] || []).push(...rows); } }
  if (!ok) return null;
  return { trending: rankTrending(byHub), hubs: HUBS.map(([c, city]) => { const a = known(c); return { code: c, city, lat: a ? a.la : null, lon: a ? a.lo : null }; }), months: [m0, m1] };
}
