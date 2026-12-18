// Claude connector for Holiday Flight Finder: a remote MCP server (Streamable HTTP, stateless, JSON replies).
// Add it in Claude as a custom connector: https://holidayflightfinder-prices.ravikumarmurugesan.workers.dev/mcp
//
// Every tool is read-only. Nothing about the person is stored: tool arguments are used to answer the
// call and then dropped. Fares are Aviasales fares other travellers found recently, for ONE ADULT:
// indicative, never a quote for a family. The same rules as the website apply: no invented prices,
// no multiplying a one-adult fare into a family price, and every answer links to the booking sites.
import D from '../../js/data.js';
import K from '../../js/core.js';
import P from '../../js/places.js';

const SITE = 'https://holidayflightfinder.com';
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const LIMIT_PER_MIN = 120;
export const MCP_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version'
};
const INSTRUCTIONS = `Holiday Flight Finder helps families plan holidays from anywhere in the world.
Use find_destinations for "where can we go" questions, get_fares for prices on a route or from an airport, check_visa for passport rules, destination_weather for when to go, plan_days for a day-by-day plan and booking_links to hand the user over to booking sites with the trip filled in.
Fares are cached prices other travellers found recently for ONE ADULT. Always say so, never present them as a family total or a quote, and tell the user to confirm the price on the booking site. Visa results come from the Passport Index dataset: tell the user to confirm with the official source before travelling.`;

// ---------- helpers ----------
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
const MONTHS = K.MONTHS;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const today = () => ymd(new Date());
const addDays = (s, n) => K.addDaysStr(s, n);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const REGION = { europe: 'EU', asia: 'AS', 'middle east': 'AS', africa: 'AF', 'north america': 'NA', caribbean: 'NA', 'central america': 'NA', 'south america': 'SA', 'latin america': 'SA', oceania: 'OC', australia: 'OC', pacific: 'OC', anywhere: 'ANY', world: 'ANY' };
const EXP = { beach: 'beach', sun: 'warm', warm: 'warm', sights: 'sights', sightseeing: 'sights', culture: 'sights', city: 'city', 'city break': 'city', nature: 'nature', outdoors: 'nature', safari: 'nature', parks: 'parks', 'theme parks': 'parks', 'theme park': 'parks', snow: 'snow', ski: 'snow', winter: 'snow', pool: 'pool' };

class UserError extends Error {}
function place(q, what = 'place') {
  const raw = String(q || '').trim();
  if (!raw) throw new UserError(`Please give a ${what}: an airport code (e.g. MAN) or a city name.`);
  const up = raw.toUpperCase();
  if (/^[A-Z]{3}$/.test(up) && D.byCode[up]) return D.byCode[up];
  const n = norm(raw), list = D.ALL.filter(a => a.c !== 'HHN');
  const hit = list.find(a => norm(a.city) === n) || list.find(a => norm(a.city).startsWith(n)) || list.find(a => norm(a.city).includes(n) && n.length >= 4)
    || (() => { const c = D.C.find(c => norm(c.name) === n); return c && c.ap[0]; })();
  if (hit) return hit;
  const near = list.filter(a => n.split(' ').some(w => w.length >= 3 && (norm(a.city).includes(w) || norm(a.country).includes(w)))).slice(0, 6);
  throw new UserError(`"${raw}" isn't one of the ${list.length} airports Holiday Flight Finder covers.${near.length ? ' Did you mean: ' + near.map(a => `${a.city} (${a.c})`).join(', ') + '?' : ' Try the nearest big city or its airport code.'}`);
}
function country(q) {
  const raw = String(q || '').trim(), up = raw.toUpperCase();
  if (/^[A-Z]{2}$/.test(up)) return up;
  const n = norm(raw);
  const c = D.C.find(c => norm(c.name) === n);
  if (c) return c.iso;
  try {
    const dn = new Intl.DisplayNames(['en'], { type: 'region' });
    for (let i = 0; i < 26; i++) for (let j = 0; j < 26; j++) {
      const code = String.fromCharCode(65 + i, 65 + j); let name = '';
      try { name = dn.of(code); } catch (e) { continue; }
      if (name && name !== code && norm(name) === n) return code;
    }
  } catch (e) { /* no Intl support */ }
  const alias = { uk: 'GB', 'great britain': 'GB', britain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', usa: 'US', america: 'US', 'united states of america': 'US', uae: 'AE', emirates: 'AE', holland: 'NL', korea: 'KR', 'south korea': 'KR' }[n];
  if (alias) return alias;
  throw new UserError(`Couldn't recognise the passport country "${raw}". Use a two-letter code such as GB, IN or US.`);
}
function party(adults, ages) {
  const kids = (Array.isArray(ages) ? ages : []).map(Number).filter(a => Number.isFinite(a) && a >= 0 && a < 18).map(age => ({ age: Math.floor(age), seat: age >= 2 }));
  return K.validateParty({ adults: Number(adults) || 2, kids }).party;
}
const curOf = (cur, a) => { const c = String(cur || '').toUpperCase(); return D.CURS.includes(c) ? c : (D.CURBY[a.iso] || 'USD'); };
const money = (v, cur) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(v); } catch (e) { return `${v} ${cur}`; } };
const fdate = s => DAY.test(s || '') ? new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const hiOf = (a, m) => D.CLIM[a.c] ? D.CLIM[a.c].hi[m] : null;
const wetOf = (a, m) => !!(D.CLIM[a.c] && D.CLIM[a.c].wet.includes(m + 1));
const guide = a => `${SITE}/destinations/${K.slug(a.city)}.html`;
const finder = (o, a, d1, d2) => `${SITE}/?from=${o.c}${a ? '&to=' + a.c : ''}${d1 ? '&d1=' + d1 : ''}${d2 ? '&d2=' + d2 : ''}`;
const interests = list => [...new Set((Array.isArray(list) ? list : String(list || '').split(',')).map(x => EXP[norm(x)] || EXP[String(x).toLowerCase().trim()]).filter(Boolean))];
function dates(args, { needDate } = {}) {
  let d1 = String(args.depart_date || '');
  const nights = Math.max(1, Math.min(30, Number(args.nights) || 7));
  if (!DAY.test(d1)) {
    const m = Number(args.month);
    if (m >= 1 && m <= 12) { const t = new Date(), y = t.getUTCMonth() + 1 > m ? t.getUTCFullYear() + 1 : t.getUTCFullYear(); d1 = `${y}-${pad(m)}-${m === t.getUTCMonth() + 1 ? pad(Math.min(28, t.getUTCDate() + 7)) : '10'}`; }
    else if (needDate) throw new UserError('Please give a departure date (YYYY-MM-DD) or a month (1-12).');
    else d1 = addDays(today(), 14);
  }
  if (d1 < today()) throw new UserError('The departure date is in the past.');
  let d2 = String(args.return_date || '');
  const oneWay = args.one_way === true;
  if (!oneWay && !DAY.test(d2)) d2 = addDays(d1, nights);
  if (oneWay) d2 = '';
  if (d2 && d2 <= d1) throw new UserError('The return date must be after the departure date.');
  return { d1, d2, nights: d2 ? K.nightsBetween(d1, d2) : null, month: +d1.slice(5, 7) };
}
async function visaFor(passports, env) {
  const out = {};
  for (const pp of passports) {
    try {
      const r = await fetch(`${SITE}/visa/${pp}.json`, { cf: { cacheTtl: 86400, cacheEverything: true }, signal: AbortSignal.timeout(5000) });
      if (r.ok) out[pp] = await r.json();
    } catch (e) { /* visa data optional */ }
  }
  return out;
}
const ageOf = f => K.fareAge(f.foundAt || f.found_at, today());
const fareLine = (f, cur) => { const g = ageOf(f); return `${money(f.price, cur)} (${[f.airlineName, f.stops === 0 ? 'nonstop' : f.stops ? f.stops + ' stop' + (f.stops > 1 ? 's' : '') : '', fdate(f.dep) + (f.ret ? '–' + fdate(f.ret) : ''), g ? g.text + (g.stale ? ', may have changed' : '') : ''].filter(Boolean).join(', ')})`; };
const BASIS = 'Indicative fares other travellers found recently on Aviasales (each says when it was last seen), per adult; not a quote for your party, and children, bags and seats cost extra. Confirm the price on the booking site.';

// ---------- tools ----------
const S = (props, required = []) => ({ type: 'object', properties: props, required, additionalProperties: false });
const str = d => ({ type: 'string', description: d });
const ages = { type: 'array', items: { type: 'integer', minimum: 0, maximum: 17 }, description: "Children's ages in years (0 for babies). Prices and plans depend on them." };
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };

const TOOLS = [
  {
    name: 'find_destinations', title: 'Find holiday destinations',
    description: 'Suggest holiday destinations from a departure airport, matched to the month\'s typical weather, the kind of trip (beach, sights, city, nature, theme parks, snow), flight time, visa rules for the travellers\' passports and recent indicative fares. Use for "where can we go" questions. Covers 233 destinations in 88 countries.',
    inputSchema: S({
      from: str('Departure airport code (e.g. MAN, DXB, DEL) or city name.'),
      month: { type: 'integer', minimum: 1, maximum: 12, description: 'Travel month (1-12), if there is no exact date.' },
      depart_date: str('Departure date YYYY-MM-DD (optional; otherwise month, otherwise two weeks from today).'),
      nights: { type: 'integer', minimum: 1, maximum: 30, description: 'Length of stay in nights (default 7).' },
      interests: { type: 'array', items: { type: 'string', enum: ['beach', 'warm', 'sights', 'city', 'nature', 'parks', 'snow', 'pool'] }, description: 'Kind of trip wanted.' },
      region: { type: 'string', enum: ['anywhere', 'europe', 'asia', 'middle east', 'africa', 'north america', 'caribbean', 'south america', 'oceania'], description: 'Where to look (default anywhere).' },
      passports: { type: 'array', items: { type: 'string' }, description: 'Passport countries of everyone travelling (ISO codes like GB, IN, or names). Destinations needing hard visas are flagged.' },
      adults: { type: 'integer', minimum: 1, maximum: 9 }, children_ages: ages,
      max_fare_per_adult: { type: 'number', description: 'Optional budget per adult for the flight, in the currency below.' },
      max_flight_hours: { type: 'number', description: 'Optional limit on flying time.' },
      currency: str('Three-letter currency for fares (default: the departure country\'s).'),
      limit: { type: 'integer', minimum: 1, maximum: 15, description: 'How many suggestions (default 8).' }
    }, ['from']),
    annotations: { title: 'Find holiday destinations', ...RO },
    run: findDestinations
  },
  {
    name: 'get_fares', title: 'Get recent fares',
    description: 'Recent indicative fares (per adult) from a departure airport, either to one destination or the cheapest destinations overall, for given dates. Prices are what other travellers found recently on Aviasales, never a quote.',
    inputSchema: S({
      from: str('Departure airport code or city.'), to: str('Destination airport code or city (optional: leave out for the cheapest destinations).'),
      depart_date: str('YYYY-MM-DD'), return_date: str('YYYY-MM-DD (optional; default nights after departure)'), nights: { type: 'integer', minimum: 1, maximum: 30 },
      one_way: { type: 'boolean' }, currency: str('Three-letter currency (default: the departure country\'s).'), limit: { type: 'integer', minimum: 1, maximum: 20 }
    }, ['from', 'depart_date']),
    annotations: { title: 'Get recent fares', ...RO },
    run: getFares
  },
  {
    name: 'check_visa', title: 'Check visa and entry rules',
    description: 'Visa and entry requirements for a holiday, for one or more passports, plus passport validity and children\'s travel notes and official links. From the Passport Index dataset: confirm with the official source.',
    inputSchema: S({ passports: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Passport countries (ISO codes like GB or names like India).' }, destination: str('Destination airport code, city or country.'), children: { type: 'boolean', description: 'Are children travelling?' } }, ['passports', 'destination']),
    annotations: { title: 'Check visa and entry rules', ...RO },
    run: checkVisa
  },
  {
    name: 'destination_weather', title: 'Weather forecast and by month',
    description: 'The live forecast for the next week or so at a destination (MET Norway), plus the typical daytime high for each month, the rainy months, and the best months for the beach, snow or sightseeing (long-term averages).',
    inputSchema: S({ destination: str('Destination airport code or city.') }, ['destination']),
    annotations: { title: 'Weather forecast and by month', ...RO },
    run: weather
  },
  {
    name: 'plan_days', title: 'Plan the days',
    description: 'A day-by-day holiday plan for a destination, paced for the children\'s ages and suited to the month\'s weather (arrival and departure days included).',
    inputSchema: S({ destination: str('Destination airport code or city.'), start_date: str('Arrival date YYYY-MM-DD (optional).'), nights: { type: 'integer', minimum: 1, maximum: 21 }, adults: { type: 'integer', minimum: 1, maximum: 9 }, children_ages: ages, interests: { type: 'array', items: { type: 'string' } } }, ['destination']),
    annotations: { title: 'Plan the days', ...RO, openWorldHint: false },
    run: planDays
  },
  {
    name: 'booking_links', title: 'Booking links with the trip filled in',
    description: 'Links that open flight searches (Google Flights, Skyscanner, Kayak, Kiwi.com, Booking.com, Aviasales), low-cost airlines\' own sites, hotels and local transport for a trip, with route, dates and travellers filled in where the site allows.',
    inputSchema: S({ from: str('Departure airport code or city.'), to: str('Destination airport code or city.'), depart_date: str('YYYY-MM-DD'), return_date: str('YYYY-MM-DD (optional)'), one_way: { type: 'boolean' }, adults: { type: 'integer', minimum: 1, maximum: 9 }, children_ages: ages, cabin: { type: 'string', enum: ['economy', 'premiumeconomy', 'business', 'first'] } }, ['from', 'to', 'depart_date']),
    annotations: { title: 'Booking links with the trip filled in', ...RO, openWorldHint: false },
    run: bookingLinks
  }
];

async function findDestinations(args, env, h) {
  const o = place(args.from, 'departure airport'), t = dates(args), cur = curOf(args.currency, o);
  const reg = REGION[norm(args.region || 'anywhere')] || 'ANY';
  const mideast = new Set(['AE', 'QA', 'SA', 'OM', 'KW', 'BH', 'JO', 'IL', 'LB']);
  let pool = D.ALL.filter(a => a.c !== 'HHN' && a.iso !== o.iso && K.km(o, a) >= 300 && (reg === 'ANY' || a.cont === reg));
  if (norm(args.region) === 'middle east') pool = pool.filter(a => mideast.has(a.iso));
  if (!pool.length) throw new UserError('No destinations in that region from this airport.');
  const exp = interests(args.interests), p = party(args.adults, args.children_ages);
  const pps = [...new Set((args.passports || []).map(country))].slice(0, 6);
  const vis = await visaFor(pps, env);
  let fares = null, fareNote = '';
  try { fares = await h.fares('discover', { origins: [o.c], d1: t.d1, d2: t.d2, cur: cur.toLowerCase(), dests: pool.length <= 150 ? pool.map(a => a.c) : [] }); }
  catch (e) { fareNote = 'Fares are unavailable right now, so suggestions use weather, flight time and visas only.'; }
  const best = new Map((fares && fares.cheapest || []).map(f => [f.destAirport, f]));
  const cands = pool.map(a => {
    const f = best.get(a.c), distKm = K.km(o, a);
    return { a, distKm, estMin: K.estMinutes(distKm), clim: D.CLIM[a.c], fare: f, price: f ? { perAdultMinor: K.toMinor(f.price, cur), durMin: f.durMin || null, stops: f.stops } : null };
  });
  const prefs = { exp, month: t.month, clim: D.CLIM, maxMin: args.max_flight_hours ? args.max_flight_hours * 60 : null, visaList: pps.length ? iso => pps.map(pp => [pp, vis[pp] && vis[pp].d ? vis[pp].d[iso] : undefined]).filter(x => x[1]) : null };
  let scored = K.scoreCandidates(cands, prefs).filter(c => !(c.visa && c.visa.level === 'no'));
  if (args.max_fare_per_adult) scored = scored.filter(c => !c.fare || c.fare.price <= args.max_fare_per_adult);
  if (prefs.maxMin) scored = scored.filter(c => c.time <= prefs.maxMin);
  if (exp.length) { const m = scored.filter(c => c.match > 0); if (m.length >= 3) scored = m; }
  scored.sort((x, y) => y.fitScore - x.fitScore);
  const top = scored.slice(0, Math.max(1, Math.min(15, args.limit || 8)));
  const items = top.map(c => ({
    destination: c.a.city, country: c.a.country, airport: c.a.c,
    typical_high_c: hiOf(c.a, t.month - 1), rainy_season: wetOf(c.a, t.month - 1),
    flight: (c.actualTime ? 'journey ' : 'about ') + K.fmtDur(c.time) + (c.actualTime ? '' : ' nonstop (distance estimate)'),
    fare_per_adult: c.fare ? { price: c.fare.price, currency: cur, airline: c.fare.airlineName, stops: c.fare.stops, depart: c.fare.dep, return: c.fare.ret || null, dates_differ_by_days: c.fare.shiftDays || 0, found_at: c.fare.foundAt || null, link: c.fare.link || null } : null,
    visa: c.visa ? { level: c.visa.level, summary: c.visa.short } : null,
    why: c.factors.slice(0, 3), watch_out: c.issues.slice(0, 2),
    compare_and_plan: finder(o, c.a, t.d1, t.d2), guide: guide(c.a)
  }));
  const lines = items.map((d, i) => `${i + 1}. **${d.destination}, ${d.country}** (${d.airport}): typically ${d.typical_high_c}°C${d.rainy_season ? ', rainy season' : ''}; ${d.flight}${d.fare_per_adult ? `; recent fare from ${fareLine({ price: d.fare_per_adult.price, airlineName: d.fare_per_adult.airline, stops: d.fare_per_adult.stops, dep: d.fare_per_adult.depart, ret: d.fare_per_adult.return, foundAt: d.fare_per_adult.found_at }, cur)} per adult` : '; no recent fare saved'}${d.visa ? `; visa: ${d.visa.summary}` : ''}${d.watch_out.length ? `. Watch out: ${d.watch_out.join('; ')}` : ''}. [Compare & plan](${d.compare_and_plan})`);
  const head = `Holiday ideas from ${o.city} (${o.c}), ${fdate(t.d1)}${t.d2 ? ' – ' + fdate(t.d2) : ', one way'}, for ${K.partyText(p)}${exp.length ? ', ' + exp.join(', ') : ''}:`;
  const text = [head, ...lines, '', fareNote || BASIS, `More options: ${finder(o, null, t.d1, t.d2)}`].join('\n');
  return { text, data: { from: o.c, depart: t.d1, return: t.d2 || null, currency: cur, basis: fareNote || BASIS, destinations: items } };
}

async function getFares(args, env, h) {
  const o = place(args.from, 'departure airport'), t = dates(args, { needDate: true }), cur = curOf(args.currency, o);
  const a = args.to ? place(args.to, 'destination') : null;
  if (a && a.c === o.c) throw new UserError('The destination is the same as the departure airport.');
  const q = { origins: [o.c], d1: t.d1, d2: t.d2, cur: cur.toLowerCase(), dest: a ? a.c : '', dests: [] };
  let j;
  try { j = await h.fares(a ? 'prices' : 'discover', q); }
  catch (e) { return { text: `Fares are unavailable right now. Check live prices here instead: ${finder(o, a, t.d1, t.d2)}`, data: { error: 'provider_unavailable', finder: finder(o, a, t.d1, t.d2) } }; }
  const n = Math.max(1, Math.min(20, args.limit || 10));
  let rows = a ? (j.offers || []) : (j.cheapest || []).filter(f => !D.byCode[f.destAirport] || D.byCode[f.destAirport].iso !== o.iso);
  rows = rows.slice(0, n);
  const name = c => (D.byCode[c] ? D.byCode[c].city : c);
  const items = rows.map(f => ({ to: f.destAirport, destination: name(f.destAirport), price_per_adult: f.price, currency: cur, airline: f.airlineName, low_cost: f.lowCost, stops: f.stops, depart: f.dep, return: f.ret || null, dates_differ_by_days: f.shiftDays || 0, found_at: f.foundAt || null, link: f.link || null }));
  const title = a ? `Recent fares ${o.city} (${o.c}) → ${a.city} (${a.c})` : `Cheapest recent fares from ${o.city} (${o.c})`;
  const text = items.length
    ? [`${title}, ${fdate(t.d1)}${t.d2 ? ' – ' + fdate(t.d2) : ', one way'}${j.approx ? ' (none saved for the exact dates; these are within ' + (j.nearDays || 3) + ' days)' : ''}:`,
      ...items.map(f => `- ${a ? '' : f.destination === f.to ? `**${f.to}** (airport code): ` : `**${f.destination}** (${f.to}): `}${fareLine({ price: f.price_per_adult, airlineName: f.airline, stops: f.stops, dep: f.depart, ret: f.return, foundAt: f.found_at }, cur)}${f.link ? ` [see fare](${f.link})` : ''}`),
      '', BASIS, `Compare all booking sites: ${finder(o, a, t.d1, t.d2)}`].join('\n')
    : `No recent fares were saved for ${a ? 'this route' : 'this airport'} near these dates. That doesn't mean there are no flights: check live prices at ${finder(o, a, t.d1, t.d2)}`;
  return { text, data: { from: o.c, to: a ? a.c : null, depart: t.d1, return: t.d2 || null, currency: cur, approx: !!j.approx, basis: BASIS, fares: items } };
}

async function checkVisa(args, env) {
  const pps = [...new Set((args.passports || []).map(country))].slice(0, 6);
  if (!pps.length) throw new UserError('Please give at least one passport country.');
  let dest;
  try { dest = place(args.destination, 'destination'); } catch (e) { const iso = country(args.destination); dest = D.byIso[iso] ? D.byIso[iso].ap[0] : { iso, country: iso, city: iso }; }
  const vis = await visaFor(pps, env);
  const res = pps.map(pp => {
    const code = vis[pp] && vis[pp].d ? vis[pp].d[dest.iso] : undefined;
    const v = K.visaInfo(code, pp, dest.iso);
    return { passport: pp, level: v ? v.level : 'unknown', summary: v ? v.short : 'No data for this passport and destination: check the official source.', detail: v ? v.long : '', as_of: vis[pp] ? vis[pp].asOf : null, links: K.entryLinks(pp, dest.iso, code).map(([n, u]) => ({ name: n, url: u })) };
  });
  const notes = K.passportNotes(pps[0], dest.iso, !!args.children);
  const text = [`Entry to ${dest.country} for a holiday:`, ...res.map(r => `- ${r.passport} passport: **${r.summary}**${r.detail ? '. ' + r.detail : ''}${r.links[0] ? ` (${r.links[0].name}: ${r.links[0].url})` : ''}`), '', ...notes.map(n => '- ' + n), '', `Source: Passport Index data${res[0].as_of ? ', as of ' + res[0].as_of : ''}. Rules change: confirm with the official government source before you book.`].join('\n');
  return { text, data: { destination: dest.iso, results: res, passport_notes: notes } };
}

async function weather(args, env, h) {
  const a = place(args.destination, 'destination'), cl = D.CLIM[a.c];
  if (!cl) throw new UserError('No weather data for this destination.');
  const months = MONTHS.map((m, i) => ({ month: m, typical_high_c: cl.hi[i], rainy: cl.wet.includes(i + 1) }));
  const pick = f => months.filter((_, i) => f(i)).map(m => m.month);
  const beach = a.tags.includes('b') ? pick(i => cl.hi[i] >= 24 && !cl.wet.includes(i + 1)) : [];
  const snow = a.tags.includes('w') ? pick(i => cl.hi[i] <= 6) : [];
  const sights = pick(i => cl.hi[i] >= 12 && cl.hi[i] <= 30 && !cl.wet.includes(i + 1));
  let fc = null;
  try { const r = h && h.forecast ? await h.forecast(a.c) : null; fc = r && r.status === 200 ? r.body : null; } catch (e) { fc = null; }
  const fcLines = fc ? [`Forecast for ${a.city} now: ${fc.now.tempC != null ? Math.round(fc.now.tempC) + '°C' : ''}${fc.now.text ? ', ' + fc.now.text.toLowerCase() : ''}.`,
    fc.days.slice(0, 7).map(d => `${fdate(d.date)}: ${d.highC}°/${d.lowC}°C${d.text ? ' ' + d.text.toLowerCase() : ''}${d.rainMm >= 1 ? ', ' + d.rainMm + ' mm rain' : ''}`).join(' · '),
    `(${fc.source}, updated ${String(fc.updatedAt || fc.checkedAt).slice(0, 16).replace('T', ' ')} UTC.)`, ''] : [];
  const text = [...fcLines, `Typical weather in ${a.city}, ${a.country} (long-term averages, not a forecast):`, months.map(m => `${m.month.slice(0, 3)} ${m.typical_high_c}°C${m.rainy ? ' (rainy)' : ''}`).join(' · '),
    beach.length ? `Beach weather (24°C+, outside the rainy season): ${beach.join(', ')}.` : '', snow.length ? `Snow season: ${snow.join(', ')}.` : '', sights.length ? `Comfortable for sightseeing: ${sights.join(', ')}.` : '', `Guide: ${guide(a)}`].filter(Boolean).join('\n');
  return { text, data: { destination: a.c, forecast: fc ? { now: fc.now, days: fc.days, updated_at: fc.updatedAt, source: fc.source } : null, months, beach_months: beach, snow_months: snow, sightseeing_months: sights, guide: guide(a) } };
}

function planDays(args) {
  const a = place(args.destination, 'destination'), p = party(args.adults, args.children_ages);
  const start = DAY.test(args.start_date || '') ? args.start_date : addDays(today(), 30);
  const nights = Math.max(1, Math.min(21, Number(args.nights) || 5));
  const r = K.buildAgenda({ acts: P.placeActs(a.c), city: a.city, tags: a.tags, nights, rt: true, party: p, exp: interests(args.interests), month: +start.slice(5, 7), clim: D.CLIM[a.c], start });
  const text = [`${nights}-night plan for ${a.city} from ${fdate(start)}, for ${K.partyText(p)}:`, ...r.days.map(d => `**Day ${d.n}${d.date ? ' (' + fdate(d.date) + ')' : ''}:** ` + d.items.map(i => `${i.when}: ${i.name}`).join('; ')), '', ...r.notes.map(n => '- ' + n), 'Opening times and seasonal closures change: check before you go.', `Make your own version with live fares: ${SITE}/?to=${a.c}&plan=1&d1=${start}`].join('\n');
  return { text, data: { destination: a.c, start, nights, days: r.days, notes: r.notes } };
}

function bookingLinks(args) {
  const o = place(args.from, 'departure airport'), a = place(args.to, 'destination'), t = dates(args, { needDate: true }), p = party(args.adults, args.children_ages);
  const trip = { party: p, d1: t.d1, d2: t.d2, rt: !!t.d2, cab: ['economy', 'premiumeconomy', 'business', 'first'].includes(args.cabin) ? args.cabin : 'economy' };
  const r = { from: o, to: a };
  const fl = [['Google Flights', 'google'], ['Skyscanner', 'skyscanner'], ['Kayak', 'kayak'], ['Kiwi.com', 'kiwi'], ['Booking.com Flights', 'booking'], ['Aviasales', 'aviasales']].map(([n, k]) => { const l = K.LINKS[k](r, trip); return { name: n, url: l.url, reenter: l.reenter }; });
  const lcc = K.lowCostFor(D.AIR, o, a, []).filter(x => x.why !== 'region').slice(0, 6).map(({ a: al }) => { const l = K.lccLink(al.w, r, trip); return { name: al.n, url: l.url, filled: l.filled }; });
  const g = K.stayAndGetAround(a, trip);
  const text = [`Searches for ${o.city} → ${a.city}, ${fdate(t.d1)}${t.d2 ? ' – ' + fdate(t.d2) : ', one way'}, ${K.partyText(p)}:`,
    ...fl.map(l => `- [${l.name}](${l.url})${l.reenter.length ? ` (re-enter: ${l.reenter.join(', ')})` : ''}`),
    lcc.length ? `Low-cost airlines to check directly: ${lcc.map(l => `[${l.name}](${l.url})${l.filled ? '' : ' (homepage)'}`).join(', ')}. Not every airline flies this route.` : '',
    `Stay in ${g.city}: ${g.stay.map(([n, u]) => `[${n}](${u})`).join(', ')}.`,
    `Getting around: ${g.trains.note} ${g.trains.links.map(([n, u]) => `[${n}](${u})`).join(', ')}.`,
    `Compare and plan on Holiday Flight Finder: ${finder(o, a, t.d1, t.d2)}`].filter(Boolean).join('\n');
  return { text, data: { flights: fl, low_cost_airlines: lcc, stay: g.stay.map(([n, u, note]) => ({ name: n, url: u, note })), transport: { note: g.trains.note, links: g.trains.links.map(([n, u, note]) => ({ name: n, url: u, note })) }, finder: finder(o, a, t.d1, t.d2) } };
}

// ---------- JSON-RPC over Streamable HTTP ----------
const rl = new Map();
function limited(ip, now = Date.now()) {
  const h = (rl.get(ip) || []).filter(t => now - t < 60e3); h.push(now); rl.set(ip, h);
  if (rl.size > 5000) rl.clear();
  return h.length > LIMIT_PER_MIN;
}
const reply = (body, status = 200, extra = {}) => new Response(body == null ? null : JSON.stringify(body), { status, headers: { ...MCP_CORS, ...(body == null ? {} : { 'Content-Type': 'application/json' }), ...extra } });
const err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
export const toolList = () => TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }));

async function handle(m, env, h) {
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(m && m.id, -32600, 'Invalid request');
  const isNote = m.id === undefined || m.id === null;
  if (isNote) return null;
  const p = m.params || {};
  switch (m.method) {
    case 'initialize': {
      const v = VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0];
      return { jsonrpc: '2.0', id: m.id, result: { protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'holiday-flight-finder', title: 'Holiday Flight Finder', version: '1.0.0', websiteUrl: SITE }, instructions: INSTRUCTIONS } };
    }
    case 'ping': return { jsonrpc: '2.0', id: m.id, result: {} };
    case 'tools/list': return { jsonrpc: '2.0', id: m.id, result: { tools: toolList() } };
    case 'resources/list': return { jsonrpc: '2.0', id: m.id, result: { resources: [] } };
    case 'prompts/list': return { jsonrpc: '2.0', id: m.id, result: { prompts: [] } };
    case 'tools/call': {
      const t = TOOLS.find(x => x.name === p.name);
      if (!t) return err(m.id, -32602, 'Unknown tool: ' + p.name);
      try {
        const out = await t.run(p.arguments || {}, env, h);
        return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: out.text }], structuredContent: out.data, isError: false } };
      } catch (e) {
        const msg = e instanceof UserError ? e.message : 'Something went wrong on our side. Try again, or use ' + SITE;
        return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: msg }], isError: true } };
      }
    }
    default: return err(m.id, -32601, 'Method not found: ' + m.method);
  }
}

export async function mcp(req, env, ctx, h) {
  if (req.method !== 'POST') return reply({ error: 'Use POST. This is the Holiday Flight Finder connector for Claude (Model Context Protocol).' }, 405, { Allow: 'POST, OPTIONS' });
  if (limited(req.headers.get('CF-Connecting-IP') || '')) return reply(err(null, -32000, 'Too many requests: try again in a minute.'), 429, { 'Retry-After': '60' });
  const len = +(req.headers.get('Content-Length') || 0);
  if (len > 65536) return reply(err(null, -32600, 'Request too large'), 413);
  let body;
  try { body = await req.json(); } catch (e) { return reply(err(null, -32700, 'Parse error'), 400); }
  if (Array.isArray(body)) {
    if (!body.length || body.length > 10) return reply(err(null, -32600, 'Invalid batch'), 400);
    const out = (await Promise.all(body.map(m => handle(m, env, h)))).filter(Boolean);
    return out.length ? reply(out) : reply(null, 202);
  }
  const out = await handle(body, env, h);
  return out ? reply(out) : reply(null, 202);
}
