// Live weather forecast for a destination airport, from MET Norway's Locationforecast API
// (free, including commercial use, with attribution: https://api.met.no/doc/TermsOfService).
// MET asks for an identifying User-Agent and for clients to cache: each airport is fetched at most
// about once an hour, and visitors are served from the Worker cache in between.
import D from '../../js/data.js';

const API = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
const UA = 'holidayflightfinder.com/1.0 https://holidayflightfinder.com/claude.html';
export const WEATHER_SOURCE = 'Forecast: MET Norway (api.met.no), CC BY 4.0';
const TTL = 3600;

const WORDS = {
  clearsky: 'Clear', fair: 'Mostly sunny', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog',
  lightrain: 'Light rain', rain: 'Rain', heavyrain: 'Heavy rain',
  lightrainshowers: 'Light showers', rainshowers: 'Showers', heavyrainshowers: 'Heavy showers',
  lightsleet: 'Light sleet', sleet: 'Sleet', heavysleet: 'Heavy sleet', lightsleetshowers: 'Sleet showers', sleetshowers: 'Sleet showers', heavysleetshowers: 'Sleet showers',
  lightsnow: 'Light snow', snow: 'Snow', heavysnow: 'Heavy snow', lightsnowshowers: 'Snow showers', snowshowers: 'Snow showers', heavysnowshowers: 'Heavy snow showers'
};
export function describe(sym) {
  const base = String(sym || '').replace(/_(day|night|polartwilight)$/, '');
  const thunder = base.includes('thunder');
  const w = WORDS[base.replace('andthunder', '')] || '';
  return w ? w + (thunder ? ' and thunder' : '') : '';
}
const icon = sym => {
  const b = String(sym || '');
  if (b.includes('thunder')) return '⛈️';
  if (b.includes('snow') || b.includes('sleet')) return '🌨️';
  if (b.includes('rain')) return '🌧️';
  if (b.startsWith('fog')) return '🌫️';
  if (b.startsWith('cloudy')) return '☁️';
  if (b.startsWith('partlycloudy')) return '⛅';
  if (b.startsWith('fair')) return '🌤️';
  if (b.startsWith('clearsky')) return b.endsWith('night') ? '🌙' : '☀️';
  return '';
};

// Turn MET's hourly/6-hourly series into "now" plus one line per local day. Local time is
// approximated from longitude (no time-zone lookup in the Worker); good enough for day highs and lows.
export function summarise(json, lon) {
  const ts = (json && json.properties && json.properties.timeseries) || [];
  if (!ts.length) return null;
  const off = Math.round((+lon || 0) / 15) * 3600e3;
  const day = t => new Date(Date.parse(t) + off).toISOString().slice(0, 10);
  const hour = t => new Date(Date.parse(t) + off).getUTCHours();
  const first = ts[0], fd = first.data || {};
  const nowSym = (fd.next_1_hours || fd.next_6_hours || {}).summary?.symbol_code || '';
  const now = {
    at: first.time, tempC: num(fd.instant?.details?.air_temperature), windMs: num(fd.instant?.details?.wind_speed),
    symbol: nowSym, text: describe(nowSym), icon: icon(nowSym)
  };
  const days = new Map();
  for (const t of ts) {
    const d = t.data || {}, k = day(t.time), h = hour(t.time);
    const e = days.get(k) || { date: k, hi: -Infinity, lo: Infinity, rainMm: 0, sym: '', symDist: 99, n: 0 };
    const temp = num(d.instant?.details?.air_temperature);
    if (temp != null) { e.hi = Math.max(e.hi, temp); e.lo = Math.min(e.lo, temp); e.n++; }
    // Rain: use hourly amounts where MET gives them, 6-hourly blocks further out.
    if (d.next_1_hours) e.rainMm += num(d.next_1_hours.details?.precipitation_amount) || 0;
    else if (d.next_6_hours && [0, 6, 12, 18].includes(new Date(t.time).getUTCHours())) e.rainMm += num(d.next_6_hours.details?.precipitation_amount) || 0;
    const sym = (d.next_6_hours || d.next_1_hours || {}).summary?.symbol_code;
    if (sym && Math.abs(h - 12) < e.symDist) { e.sym = sym; e.symDist = Math.abs(h - 12); }
    days.set(k, e);
  }
  const out = [...days.values()].filter(e => e.n >= 4 && isFinite(e.hi)).slice(0, 10).map(e => ({
    date: e.date, highC: Math.round(e.hi), lowC: Math.round(e.lo), rainMm: Math.round(e.rainMm * 10) / 10,
    symbol: e.sym, text: describe(e.sym), icon: icon(e.sym)
  }));
  return { now, days: out, updatedAt: json.properties?.meta?.updated_at || '' };
}
const num = v => (typeof v === 'number' && isFinite(v) ? v : null);

export async function forecastFor(code, ctx) {
  const a = D.byCode[String(code || '').toUpperCase()];
  if (!a || !isFinite(a.la) || !isFinite(a.lo)) return { status: 400, body: { error: 'bad_request', detail: 'Unknown destination airport code.' } };
  const lat = a.la.toFixed(2), lon = a.lo.toFixed(2);
  const cache = (typeof caches !== 'undefined' && caches.default) || null;
  const key = new Request('https://weather.cache/' + a.c + '?' + lat + ',' + lon);
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return { status: 200, body: await hit.json() };
  }
  let r;
  try {
    r = await fetch(API + '?lat=' + lat + '&lon=' + lon, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  } catch (e) { return { status: 502, body: { error: 'provider_unavailable' } }; }
  if (!r.ok) return { status: 502, body: { error: 'provider_unavailable', status: r.status } };
  const s = summarise(await r.json(), a.lo);
  if (!s) return { status: 502, body: { error: 'provider_unavailable' } };
  const body = { code: a.c, city: a.city, ...s, checkedAt: new Date().toISOString(), source: WEATHER_SOURCE, sourceUrl: 'https://www.met.no/en' };
  if (cache) {
    const put = cache.put(key, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=' + TTL } }));
    if (ctx && ctx.waitUntil) ctx.waitUntil(put);
  }
  return { status: 200, body };
}
