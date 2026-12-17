// Live fares for one exact trip and party, from Duffel (airlines' own NDC/GDS content).
// Unlike the Travelpayouts feed these are priced now, for the whole party with children's ages.
// Each call is a real airline search (Duffel bills searches beyond 1,500 per booking), so the page
// only asks when a visitor clicks, answers are cached for 15 minutes per trip, and only the site may call.
const API = 'https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=15000';
const TTL = 900;
const CABINS = { economy: 'economy', premiumeconomy: 'premium_economy', premium_economy: 'premium_economy', business: 'business', first: 'first' };
const IATA = /^[A-Z]{3}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseLive(sp, today = new Date().toISOString().slice(0, 10)) {
  const origin = String(sp.get('origin') || '').toUpperCase(), dest = String(sp.get('dest') || '').toUpperCase();
  const d1 = sp.get('d1') || '', d2 = sp.get('d2') || '';
  if (!IATA.test(origin) || !IATA.test(dest) || origin === dest) return { error: 'airports' };
  if (!DAY.test(d1) || d1 < today || (d2 && (!DAY.test(d2) || d2 < d1))) return { error: 'dates' };
  const adults = Math.trunc(+sp.get('adults') || 1);
  if (adults < 1 || adults > 9) return { error: 'adults' };
  const ages = String(sp.get('ages') || '').split(',').filter(Boolean).map(Number);
  if (ages.length > 8 || ages.some(a => !Number.isInteger(a) || a < 0 || a > 17)) return { error: 'ages' };
  if (adults + ages.length > 9) return { error: 'party' };
  if (ages.filter(a => a < 2).length > adults) return { error: 'infants' };
  const cabin = CABINS[sp.get('cabin') || 'economy'];
  if (!cabin) return { error: 'cabin' };
  return { origin, dest, d1, d2, adults, ages: ages.sort((a, b) => a - b), cabin };
}

const minutes = iso => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(iso || ''); return m ? (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) : null; };
const bagsOf = seg => {
  const ps = (seg && seg.passengers) || [];
  const count = t => ps.length ? Math.min(...ps.map(p => (p.baggages || []).filter(b => b.type === t).reduce((s, b) => s + (+b.quantity || 0), 0))) : null;
  return { checked: count('checked'), carryOn: count('carry_on') };
};

export function slim(o) {
  const slices = (o.slices || []).map(s => {
    const seg = s.segments || [], first = seg[0] || {}, last = seg[seg.length - 1] || {};
    return {
      from: first.origin && first.origin.iata_code, to: last.destination && last.destination.iata_code,
      dep: first.departing_at || '', arr: last.arriving_at || '', stops: Math.max(0, seg.length - 1),
      durMin: minutes(s.duration), flights: seg.map(x => (x.marketing_carrier ? x.marketing_carrier.iata_code : '') + (x.marketing_carrier_flight_number || '')),
      via: seg.slice(0, -1).map(x => x.destination && x.destination.iata_code).filter(Boolean), fareBrand: s.fare_brand_name || '', bags: bagsOf(first)
    };
  });
  const c = o.conditions || {}, rf = c.refund_before_departure, ch = c.change_before_departure;
  return {
    id: o.id, total: o.total_amount, currency: o.total_currency, tax: o.tax_amount,
    airline: o.owner ? o.owner.name : '', airlineCode: o.owner ? o.owner.iata_code : '', logo: o.owner ? o.owner.logo_symbol_url || '' : '',
    slices, expiresAt: o.expires_at || '',
    refundable: rf ? !!rf.allowed : null, changeable: ch ? !!ch.allowed : null
  };
}

// Cheapest few, plus the cheapest nonstop and the fastest if they are not already among them.
export function pick(offers, n = 6) {
  const all = offers.map(slim).filter(o => +o.total > 0).sort((a, b) => +a.total - +b.total);
  const out = all.slice(0, n);
  const add = o => { if (o && !out.some(x => x.id === o.id)) out.push(o); };
  add(all.find(o => o.slices.every(s => s.stops === 0)));
  add([...all].sort((a, b) => a.slices.reduce((t, s) => t + (s.durMin || 1e4), 0) - b.slices.reduce((t, s) => t + (s.durMin || 1e4), 0))[0]);
  return { offers: out, count: all.length };
}

export async function liveFares(env, sp, ctx) {
  if (!env.DUFFEL_TOKEN) return { status: 503, body: { error: 'not_configured' } };
  const q = parseLive(sp);
  if (q.error) return { status: 400, body: { error: 'bad_request', detail: q.error } };
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  const key = new Request('https://live.cache/v1?' + [q.origin, q.dest, q.d1, q.d2, q.adults, q.ages.join('.'), q.cabin].join('|'));
  if (cache) { const hit = await cache.match(key); if (hit) return { status: 200, body: { ...(await hit.json()), cached: true } }; }
  const slices = [{ origin: q.origin, destination: q.dest, departure_date: q.d1 }];
  if (q.d2) slices.push({ origin: q.dest, destination: q.origin, departure_date: q.d2 });
  const passengers = [...Array(q.adults)].map(() => ({ type: 'adult' })).concat(q.ages.map(age => ({ age })));
  let r;
  try {
    r = await fetch(API, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.DUFFEL_TOKEN, 'Duffel-Version': 'v2', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ data: { slices, passengers, cabin_class: q.cabin, max_connections: 1 } }),
      signal: AbortSignal.timeout(25000)
    });
  } catch (e) { return { status: 502, body: { error: 'provider_unavailable' } }; }
  if (r.status === 429) return { status: 429, body: { error: 'rate_limited' } };
  if (!r.ok) return { status: 502, body: { error: 'provider_unavailable', status: r.status } };
  const j = await r.json();
  const d = (j && j.data) || {};
  const { offers, count } = pick(d.offers || []);
  const body = {
    route: { origin: q.origin, dest: q.dest, d1: q.d1, d2: q.d2 || null }, party: { adults: q.adults, childAges: q.ages }, cabin: q.cabin,
    offers, count, testMode: d.live_mode === false, checkedAt: new Date().toISOString(),
    basis: 'Live fares from the airlines via Duffel for your whole party, including taxes; bags as listed. Prices can change until booked.', source: 'Duffel'
  };
  if (cache) { const put = cache.put(key, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + TTL } })); if (ctx && ctx.waitUntil) ctx.waitUntil(put); }
  return { status: 200, body };
}
