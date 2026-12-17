// Run: node --test tests/   (mocks the Travelpayouts API; no network)
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { parseQuery, _resetAirlines } from '../price-helper/src/index.js';

const env = { TP_TOKEN: 'test-token', ALLOWED_ORIGINS: 'https://holidayflightfinder.com', MARKER: '' };
const row = (o, d, price, extra = {}) => ({ origin: 'FRA', origin_airport: o, destination: d, destination_airport: d, price, airline: 'XQ', flight_number: 1, departure_at: '2026-12-23T07:00:00+01:00', return_at: '2026-12-27T12:00:00+02:00', transfers: 0, return_transfers: 0, duration_to: 270, link: '/search/FRA2312LCA27121', ...extra });

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(String(url));
    if (String(url).includes('airlines.json')) return new Response(JSON.stringify([{ code: 'XQ', name: 'SunExpress', is_lowcost: false }]));
    return handler(String(url), init);
  };
  return calls;
}
const call = path => worker.fetch(new Request('https://helper.test' + path, { headers: { Origin: 'https://holidayflightfinder.com' } }), env, { waitUntil() {} });

test('validates input', () => {
  const q = s => parseQuery(new URLSearchParams(s));
  assert.equal(q('origins=FRA&d1=2026-12-23&d2=2026-12-27&cur=eur').error, undefined);
  assert.equal(q('origins=FRA&d1=2026-12-23&d2=2026-12-20').error, 'dates');
  assert.equal(q('origins=FR1&d1=2026-12-23').error, 'origins');
  assert.equal(q('origins=FRA,HHN,MUC,STR,DUS&d1=2026-12-23').error, 'origins');
});

test('check 7: FRA results never include HHN departures unless asked', async () => {
  _resetAirlines();
  mockFetch(() => new Response(JSON.stringify({ success: true, data: [row('FRA', 'LCA', 189), row('HHN', 'PMI', 39)] })));
  const j = await (await call('/prices?origins=FRA&d1=2026-12-23&d2=2026-12-27&cur=eur')).json();
  assert.deepEqual(j.offers.map(o => o.originAirport), ['FRA']);
  assert.match(j.basis, /One adult/);
  assert.equal(j.offers[0].link, 'https://www.aviasales.com/search/FRA2312LCA27121');
});

test('check 9: provider timeout or error is reported as unavailable, not "no flights"', async () => {
  _resetAirlines();
  mockFetch(() => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; });
  const r = await call('/prices?origins=FRA&d1=2026-12-23&cur=eur');
  assert.equal(r.status, 502);
  assert.equal((await r.json()).error, 'provider_unavailable');
  mockFetch(() => new Response('oops', { status: 500 }));
  assert.equal((await call('/discover?origins=FRA&d1=2026-12-23&cur=eur')).status, 502);
});

test('empty result for exact dates falls back to the month and says so', async () => {
  _resetAirlines();
  const calls = mockFetch(url => new Response(JSON.stringify({ success: true, data: url.includes('departure_at=2026-12-23') ? [] : [row('FRA', 'LCA', 199)] })));
  const j = await (await call('/prices?origins=FRA&dest=LCA&d1=2026-12-23&d2=2026-12-27&cur=eur')).json();
  assert.equal(j.approx, true);
  assert.equal(j.offers.length, 1);
  assert.ok(calls.some(u => u.includes('departure_at=2026-12&')));
});

test('discover returns cheapest per destination and popular list', async () => {
  _resetAirlines();
  mockFetch(url => new Response(JSON.stringify({ success: true, data: url.includes('sorting=route') ? [row('FRA', 'PMI', 149), row('FRA', 'LCA', 189)] : [row('FRA', 'LCA', 189), row('FRA', 'LCA', 250), row('FRA', 'PMI', 149)] })));
  const j = await (await call('/discover?origins=FRA&d1=2026-12-23&d2=2026-12-27&cur=eur&dests=LCA,PMI')).json();
  assert.deepEqual(j.cheapest.map(o => [o.dest, o.price]), [['PMI', 149], ['LCA', 189]]);
  assert.deepEqual(j.popular.map(o => o.dest), ['PMI', 'LCA']);
});

test('missing token is an explicit not_configured state', async () => {
  const r = await worker.fetch(new Request('https://helper.test/prices?origins=FRA&d1=2026-12-23'), {}, {});
  assert.equal(r.status, 503);
});

test('the same fare returned for two origin queries is listed once', async () => {
  _resetAirlines();
  mockFetch(() => new Response(JSON.stringify({ success: true, data: [row('HHN', 'LCA', 105), row('FRA', 'LCA', 189)] })));
  const j = await (await call('/prices?origins=FRA,HHN&dest=LCA&d1=2026-12-23&d2=2026-12-27&cur=eur')).json();
  assert.deepEqual(j.offers.map(o => [o.originAirport, o.price]), [['HHN', 105], ['FRA', 189]]);
});

test('month fallback keeps only fares within 3 days of the chosen dates, nearest first', async () => {
  _resetAirlines();
  const t = (dep, ret, price) => row('FRA', 'AYT', price, { departure_at: dep + 'T07:00:00+01:00', return_at: ret + 'T12:00:00+03:00' });
  mockFetch(url => new Response(JSON.stringify({ success: true, data: url.includes('departure_at=2026-12-23') ? [] : [t('2026-12-17', '2026-12-24', 220), t('2026-12-22', '2026-12-29', 309), t('2026-12-23', '2026-12-26', 289), t('2026-12-24', '2026-12-31', 300)] })));
  const j = await (await call('/prices?origins=FRA&dest=AYT&d1=2026-12-23&d2=2026-12-30&cur=eur')).json();
  assert.equal(j.approx, true);
  assert.deepEqual(j.offers.map(o => [o.dep, o.shiftDays]), [['2026-12-24', 1], ['2026-12-22', 1]]);
  assert.equal(j.nearDays, 3);
});

import { flagsFor, placeName } from '../price-helper/src/places.js';
import { limited } from '../price-helper/src/index.js';
test('places: Google results become plan activities; unknown codes, other sites and missing key are refused', async () => {
  const gEnv = { ...env, GOOGLE_PLACES_KEY: 'k' };
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body).textQuery); return new Response(JSON.stringify({ places: [
    { id: 'a', displayName: { text: 'Kamares Aqueduct' }, primaryType: 'historical_landmark', types: ['historical_landmark', 'tourist_attraction'], googleMapsUri: 'https://maps.google.com/?cid=1', businessStatus: 'OPERATIONAL', location: { latitude: 34.9, longitude: 33.6 } },
    { id: 'b', displayName: { text: 'Some Hotel' }, primaryType: 'lodging', types: ['lodging'], location: { latitude: 34.9, longitude: 33.6 } },
    { id: 'c', displayName: { text: 'Far Away Park' }, primaryType: 'park', types: ['park'], location: { latitude: 40, longitude: 20 } },
    { id: 'd', displayName: { text: 'Closed Museum' }, primaryType: 'museum', types: ['museum'], businessStatus: 'CLOSED_PERMANENTLY' } ] })); };
  const g = (path, o = 'https://holidayflightfinder.com', e = gEnv) => worker.fetch(new Request('https://helper.test' + path, { headers: { Origin: o, 'CF-Connecting-IP': '1.2.3.' + Math.random() } }), e, {});
  const r = await g('/places?code=LCA&kids=1');
  const j = await r.json();
  assert.equal(r.status, 200);
  assert.deepEqual(j.places.map(p => [p.name, p.f]), [['Kamares Aqueduct', 's']]);
  assert.equal(j.places[0].url, 'https://maps.google.com/?cid=1');
  assert.ok(sent.some(q => /with kids in Larnaca, Cyprus/.test(q)) && sent.some(q => /beaches/.test(q)));
  assert.equal((await g('/places?code=XXX')).status, 400);
  assert.equal((await g('/places?code=LCA', 'https://evil.example')).status, 403);
  assert.equal((await g('/places?code=LCA', undefined, env)).status, 503);
  assert.equal(flagsFor(['water_park'], 'Siam Park'), 'pkdo');
  assert.equal(flagsFor(['museum'], 'Natural History Museum'), 'isk');
  assert.equal(placeName({ c: 'HER', city: 'Heraklion (Crete)' }), 'Heraklion, Crete');
  for (let i = 0; i < 20; i++) assert.equal(limited('9.9.9.9', 1000 + i), false);
  assert.equal(limited('9.9.9.9', 2000), true);
});

import { whereFrom } from '../price-helper/src/index.js';
test('where: approximate location from Cloudflare, rounded, only for the site', async () => {
  assert.deepEqual(whereFrom({ country: 'DE', city: 'Mainz', latitude: '49.9929', longitude: '8.2473' }), { country: 'DE', city: 'Mainz', lat: 50, lon: 8.2 });
  assert.deepEqual(whereFrom(undefined), { country: null, city: null, lat: null, lon: null });
  const r = await worker.fetch(new Request('https://helper.test/where', { headers: { Origin: 'https://evil.example' } }), env, {});
  assert.equal(r.status, 403);
});

import { rankTrending, HUBS } from '../price-helper/src/trending.js';
test('trending adds up popularity across hubs, drops domestic routes and unknown places', () => {
  const r = (dest, airport) => ({ destination: dest, destination_airport: airport || dest });
  const t = rankTrending({ LON: [r('MAN'), r('BKK'), r('DXB'), r('XXX')], NYC: [r('CUN'), r('BKK')], DXB: [r('BKK'), r('DXB')], PAR: [r('LON', 'LHR')] });
  assert.equal(t[0].code, 'BKK'); assert.deepEqual(t[0].hubs, ['LON', 'NYC', 'DXB']);
  assert.ok(!t.some(x => x.code === 'MAN'), 'domestic London to Manchester dropped');
  assert.ok(t.some(x => x.code === 'LHR'), 'city code LON maps to a known airport');
  assert.ok(!t.some(x => x.code === 'XXX'));
  assert.ok(t.find(x => x.code === 'DXB').hubs.length === 1, 'Dubai from Dubai dropped');
  assert.equal(HUBS.length, 8);
});

// ---------- Claude connector (MCP) ----------
const rpc = (method, params, id = 1) => worker.fetch(new Request('https://helper.test/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) }), env, { waitUntil() {} });
test('connector: initialize, list read-only tools, notifications get 202', async () => {
  const r = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.result.protocolVersion, '2025-06-18');
  assert.equal(j.result.serverInfo.name, 'holiday-flight-finder');
  const n = await worker.fetch(new Request('https://helper.test/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env, {});
  assert.equal(n.status, 202);
  const tools = (await (await rpc('tools/list', {})).json()).result.tools;
  assert.deepEqual(tools.map(t => t.name), ['find_destinations', 'get_fares', 'check_visa', 'destination_weather', 'plan_days', 'booking_links']);
  for (const t of tools) { assert.ok(t.title && t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false, t.name); assert.equal(t.inputSchema.type, 'object'); }
  assert.equal((await worker.fetch(new Request('https://helper.test/mcp'), env, {})).status, 405);
});
test('connector: fares are per adult, labelled indicative, never multiplied', async () => {
  _resetAirlines();
  mockFetch(() => new Response(JSON.stringify({ success: true, data: [row('MAN', 'AGP', 69, { origin: 'MAN', destination: 'AGP', destination_airport: 'AGP', departure_at: '2027-02-14T07:00:00Z', return_at: '2027-02-21T12:00:00Z' })] })));
  const j = await (await rpc('tools/call', { name: 'get_fares', arguments: { from: 'MAN', to: 'Malaga', depart_date: '2027-02-14', currency: 'GBP' } })).json();
  assert.equal(j.result.isError, false);
  assert.equal(j.result.structuredContent.fares[0].price_per_adult, 69);
  assert.match(j.result.content[0].text, /per adult; not a quote/);
  assert.doesNotMatch(j.result.content[0].text, /£138|£276/);
});
test('connector: unknown places and bad dates are explained, not crashes', async () => {
  const a = await (await rpc('tools/call', { name: 'destination_weather', arguments: { destination: 'Atlantis' } })).json();
  assert.equal(a.result.isError, true); assert.match(a.result.content[0].text, /isn't one of/);
  const b = await (await rpc('tools/call', { name: 'get_fares', arguments: { from: 'MAN', depart_date: '2001-01-01' } })).json();
  assert.equal(b.result.isError, true); assert.match(b.result.content[0].text, /past/);
  const c = await (await rpc('tools/call', { name: 'nope', arguments: {} })).json();
  assert.equal(c.error.code, -32602);
});

import { foundAt } from '../price-helper/src/index.js';
import { summarise, describe } from '../price-helper/src/weather.js';
test('foundAt reads the search date from an Aviasales link', () => {
  assert.equal(foundAt('/search/LGW1512LIS1?t=x&search_date=15122026&expected_price=69'), '2026-12-15');
  assert.equal(foundAt('/search/x'), '');
  assert.equal(foundAt('/s?search_date=99992026'), '');
});
test('weather summary groups MET Norway series into days', () => {
  const ts = [];
  for (let h = 0; h < 48; h += 1) ts.push({ time: new Date(Date.UTC(2026, 11, 17, h)).toISOString().replace('.000', ''), data: { instant: { details: { air_temperature: 10 + (h % 24) / 2, wind_speed: 3 } }, next_1_hours: { summary: { symbol_code: h % 24 === 12 ? 'rainshowers_day' : 'fair_day' }, details: { precipitation_amount: h % 24 === 12 ? 2 : 0 } } } });
  const s = summarise({ properties: { meta: { updated_at: '2026-12-17T00:00:00Z' }, timeseries: ts } }, 0);
  assert.equal(s.days.length, 2);
  assert.equal(s.days[0].date, '2026-12-17');
  assert.equal(s.days[0].highC, 22); assert.equal(s.days[0].lowC, 10);
  assert.equal(s.days[0].rainMm, 2); assert.equal(s.days[0].text, 'Showers');
  assert.equal(s.now.text, 'Mostly sunny');
  assert.equal(describe('heavyrainandthunder'), 'Heavy rain and thunder');
});

import { parseLive, pick } from '../price-helper/src/live.js';
test('live fares: query checks and offer picking', () => {
  const sp = o => new URLSearchParams(o);
  assert.equal(parseLive(sp({ origin: 'LGW', dest: 'LIS', d1: '2027-01-20', d2: '2027-01-27', adults: '2', ages: '7,1' }), '2026-12-17').ages.join(), '1,7');
  assert.equal(parseLive(sp({ origin: 'LGW', dest: 'LGW', d1: '2027-01-20' }), '2026-12-17').error, 'airports');
  assert.equal(parseLive(sp({ origin: 'LGW', dest: 'LIS', d1: '2026-01-20' }), '2026-12-17').error, 'dates');
  assert.equal(parseLive(sp({ origin: 'LGW', dest: 'LIS', d1: '2027-01-20', adults: '1', ages: '0,1' }), '2026-12-17').error, 'infants');
  const seg = (f, t, dep, arr, n) => ({ origin: { iata_code: f }, destination: { iata_code: t }, departing_at: dep, arriving_at: arr, marketing_carrier: { iata_code: 'ZZ' }, marketing_carrier_flight_number: n, passengers: [{ baggages: [{ type: 'checked', quantity: 1 }, { type: 'carry_on', quantity: 1 }] }] });
  const off = (id, total, segs, dur) => ({ id, total_amount: total, total_currency: 'GBP', owner: { name: 'Duffel Airways', iata_code: 'ZZ' }, conditions: { refund_before_departure: { allowed: false } }, slices: [{ duration: dur, segments: segs }] });
  const r = pick([off('a', '400.00', [seg('LGW', 'MAD', 'x', 'y', '1'), seg('MAD', 'LIS', 'x', 'y', '2')], 'PT6H'), off('b', '520.10', [seg('LGW', 'LIS', '2027-01-20T07:00:00', '2027-01-20T09:45:00', '3')], 'PT2H45M')], 1);
  assert.equal(r.count, 2); assert.equal(r.offers.length, 2);
  assert.equal(r.offers[0].slices[0].stops, 1); assert.deepEqual(r.offers[0].slices[0].via, ['MAD']);
  assert.equal(r.offers[1].slices[0].durMin, 165); assert.equal(r.offers[1].slices[0].bags.checked, 1); assert.equal(r.offers[0].refundable, false);
});
