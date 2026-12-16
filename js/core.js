// Pure logic for Holiday Flight Finder: no DOM access, so it can be unit-tested in Node.
(function (root) {
'use strict';

// ---------- Money (integer minor units) ----------
const digitsCache = {};
function digits(cur) {
  if (cur in digitsCache) return digitsCache[cur];
  let d = 2;
  try { d = new Intl.NumberFormat('en', { style: 'currency', currency: cur }).resolvedOptions().maximumFractionDigits; } catch (e) {}
  return (digitsCache[cur] = d);
}
// Parse a decimal amount without float drift: "12.345" -> 1235 (EUR), "1500" -> 1500 (JPY)
function toMinor(amount, cur) {
  if (amount === null || amount === undefined || amount === '') return null;
  const s = String(amount).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const d = digits(cur), neg = s[0] === '-', [i, f = ''] = s.replace('-', '').split('.');
  let minor = BigInt(i) * 10n ** BigInt(d) + BigInt((f + '0'.repeat(d + 1)).slice(0, d) || '0');
  if (f.length > d && +f[d] >= 5) minor += 1n;
  const n = Number(minor);
  return neg ? -n : n;
}
function fmtMinor(minor, cur, locale) {
  if (minor === null || minor === undefined) return '';
  const d = digits(cur);
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: d }).format(minor / 10 ** d);
  } catch (e) { return (minor / 10 ** d).toFixed(d) + ' ' + cur; }
}

// ---------- Dates (local calendar dates as YYYY-MM-DD strings, no timezone shifts) ----------
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utcOf = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
function nightsBetween(d1, d2) {
  if (!DAY.test(d1 || '') || !DAY.test(d2 || '')) return null;
  return Math.round((utcOf(d2) - utcOf(d1)) / 864e5);
}
function addDaysStr(s, n) { const t = new Date(utcOf(s) + n * 864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; }

// ---------- Travellers ----------
// trav = { adults: n, kids: [{ age: 0..17, seat: bool }] }  (seat only matters under 2)
function validateParty(trav) {
  const out = { adults: Math.max(1, Math.min(9, trav.adults | 0)), kids: (trav.kids || []).map(k => ({ age: Math.max(0, Math.min(17, k.age | 0)), seat: k.age >= 2 ? true : !!k.seat })) };
  const msgs = [];
  let lap = out.kids.filter(k => k.age < 2 && !k.seat).length;
  if (lap > out.adults) {
    // give the extra babies their own seat rather than dropping them
    for (const k of out.kids) if (lap > out.adults && k.age < 2 && !k.seat) { k.seat = true; lap--; }
    msgs.push('Each baby on a lap needs an adult, so some babies were given their own seat.');
  }
  if (out.adults + out.kids.length > 9) { out.kids = out.kids.slice(0, 9 - out.adults); msgs.push('Airlines allow at most 9 travellers per booking.'); }
  return { party: out, msgs };
}
const seatsOf = p => p.adults + p.kids.filter(k => k.seat).length;
const peopleOf = p => p.adults + p.kids.length;
function partyText(p) {
  const kids = p.kids.length ? `${p.kids.length} child${p.kids.length > 1 ? 'ren' : ''} (aged ${p.kids.map(k => k.age < 2 ? (k.age === 0 ? 'under 1' : '1') + (k.seat ? ', own seat' : ', on lap') : k.age).join(', ')})` : '';
  return [`${p.adults} adult${p.adults > 1 ? 's' : ''}`, kids].filter(Boolean).join(', ');
}
// Typical airline rule: 12+ pays adult fare; 2-11 child; under 2 infant (lap or own seat).
function partyCounts(p) {
  const teens = p.kids.filter(k => k.age >= 12).length;
  return {
    adults: p.adults + teens,
    children: p.kids.filter(k => k.age >= 2 && k.age < 12).length,
    seatInfants: p.kids.filter(k => k.age < 2 && k.seat).length,
    lapInfants: p.kids.filter(k => k.age < 2 && !k.seat).length,
    teens
  };
}

// ---------- Comparable totals for seller offers ----------
// offer: { fare: { minor, basis: 'party'|'adult' }, bags: { included: true|false|null, minor: n|null },
//          seats: { included: true|false|null, minor: n|null }, feesMinor: n (known mandatory fees) }
// req:   { bags: n (shared family checked bags), seats: bool (wants to choose seats) }
// The offer's bag/seat amounts are the price for the *requested* quantity, as the provider adapter computed it.
function comparable(offer, req) {
  const fare = offer.fare || {};
  if (fare.minor == null) return { state: 'unavailable', total: null, reason: 'No price' };
  if (fare.basis !== 'party') return { state: 'indicative', total: null, base: fare.minor, reason: 'Fare is for one adult, not your whole party' };
  const parts = { fare: fare.minor, bags: 0, seats: 0, fees: offer.feesMinor || 0 }, unknown = [];
  if (req.bags > 0) {
    const b = offer.bags || {};
    if (b.included === true) parts.bags = 0; else if (b.minor != null) parts.bags = b.minor; else unknown.push('bags');
  }
  if (req.seats) {
    const s = offer.seats || {};
    if (s.included === true) parts.seats = 0; else if (s.minor != null) parts.seats = s.minor; else unknown.push('seats');
  }
  if (unknown.length) return { state: 'incomplete', total: null, base: fare.minor, parts, unknown, reason: 'Price of ' + unknown.join(' and ') + ' unknown' };
  return { state: 'complete', total: parts.fare + parts.bags + parts.seats + parts.fees, base: fare.minor, parts };
}
// Sort ascending by comparable total; incomplete/indicative offers after complete ones.
function rankOffers(offers, req) {
  const rows = offers.map(o => ({ o, c: comparable(o, req) }));
  rows.sort((a, b) => {
    const ra = a.c.state === 'complete' ? 0 : 1, rb = b.c.state === 'complete' ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return (a.c.total ?? a.c.base ?? Infinity) - (b.c.total ?? b.c.base ?? Infinity);
  });
  const complete = rows.filter(r => r.c.state === 'complete');
  const minTotal = complete.length ? Math.min(...complete.map(r => r.c.total)) : null;
  const incomplete = rows.filter(r => r.c.state !== 'complete' && r.c.base != null);
  const minBase = incomplete.length ? Math.min(...incomplete.map(r => r.c.base)) : null;
  for (const r of rows) {
    r.badges = [];
    if (r.c.state === 'complete' && r.c.total === minTotal) r.badges.push('Lowest among checked offers');
    if (r.c.state !== 'complete' && r.c.base === minBase && (minTotal === null || minBase < minTotal)) r.badges.push('Lowest displayed base fare; extras unknown');
  }
  return rows;
}

// ---------- Itineraries ----------
// itin: { segments: [{ carrier, number, dep: 'YYYY-MM-DDTHH:MM' }] }, fareBundle: 'light'|...
function itinKey(itin, bundle) {
  const segs = itin && Array.isArray(itin.segments) ? itin.segments : [];
  if (!segs.length || segs.some(s => !s.carrier || !s.number || !s.dep)) return null;
  return segs.map(s => `${s.carrier}${s.number}@${s.dep}`).join('>') + '|' + (bundle || 'unknown-bundle');
}
// Group offers that sell exactly the same flights and fare bundle. Offers with unknown flights stay on their own.
function groupOffers(offers) {
  const groups = new Map();
  offers.forEach((o, i) => {
    const k = itinKey(o.itinerary, o.fareBundle) || '__single_' + i;
    if (!groups.has(k)) groups.set(k, { key: k, known: !k.startsWith('__single_'), itinerary: o.itinerary, fareBundle: o.fareBundle, offers: [] });
    groups.get(k).offers.push(o);
  });
  return [...groups.values()];
}

// ---------- Geography ----------
function km(a, b) {
  const r = Math.PI / 180, dLa = (b.la - a.la) * r, dLo = (b.lo - a.lo) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.la * r) * Math.cos(b.la * r) * Math.sin(dLo / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}
// Rough nonstop time from distance. Only for discovery; never used as a schedule.
const estMinutes = d => Math.round((d / 820 + 0.5) * 60 / 5) * 5;
const fmtDur = m => !(m > 0) ? '' : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + pad(m % 60) + 'm' : '');
// Nearby airports the user can opt in to (never added automatically)
function nearbyAirports(all, code, maxKm) {
  const o = all.find(a => a.c === code); if (!o) return [];
  return all.filter(a => a.c !== code && a.iso === o.iso && km(o, a) <= (maxKm || 250)).map(a => ({ ...a, km: Math.round(km(o, a)) })).sort((a, b) => a.km - b.km);
}
function originCodes(st) { return [st.oa, ...(st.near || []).filter(c => c && c !== st.oa)]; }

// ---------- Budget ----------
// Returns a state the UI can explain. A budget is never certified from indicative or incomplete data.
function budgetCheck({ budgetMinor, scope, familyTotal, roughEstimate }) {
  if (!budgetMinor) return { state: 'none' };
  if (scope === 'holiday') {
    if (familyTotal && familyTotal.state === 'complete' && familyTotal.total > budgetMinor) return { state: 'over', text: 'Flights alone are over your whole-holiday budget' };
    return { state: 'unverifiable', text: 'Whole-holiday budget can’t be confirmed: accommodation isn’t priced here' };
  }
  if (familyTotal && familyTotal.state === 'complete') return familyTotal.total <= budgetMinor ? { state: 'within', text: 'Within your flight budget' } : { state: 'over', text: 'Over your flight budget' };
  if (roughEstimate != null) return roughEstimate <= budgetMinor ? { state: 'maybe', text: 'Rough estimate fits your budget (not a quote)' } : { state: 'maybe-over', text: 'Rough estimate is over your budget (not a quote)' };
  return { state: 'unknown', text: 'Price not checked yet' };
}

// ---------- Destination ranking ----------
// cand: { a (airport), distKm, estMin, tags, price: { perAdultMinor, state, stops, durMin } | null }
// prefs: { exp: ['beach',...], nonstop: bool, maxMin: n|null, budget: {...} }
const EXP_TAG = { beach: 'b', city: 'c', sights: 's', nature: 'n' };
function expMatch(tags, exp) {
  const want = (exp || []).map(e => EXP_TAG[e]).filter(Boolean);
  if (!want.length) return { score: 0, hits: [] };
  const hits = want.filter(t => (tags || '').includes(t));
  return { score: hits.length / want.length, hits };
}
function scoreCandidates(cands, prefs) {
  const priced = cands.filter(c => c.price && c.price.perAdultMinor != null);
  const minP = priced.length ? Math.min(...priced.map(c => c.price.perAdultMinor)) : null;
  const minT = Math.min(...cands.map(c => (c.price && c.price.durMin) || c.estMin));
  return cands.map(c => {
    const m = expMatch(c.a.tags, prefs.exp), factors = [], issues = [];
    const t = (c.price && c.price.durMin) || c.estMin, actualTime = !!(c.price && c.price.durMin);
    const stops = c.price ? c.price.stops : null;
    let s = 0;
    s += m.score * 40; if (m.hits.length) factors.push('Matches: ' + m.hits.map(h => ({ b: 'beach', c: 'city break', s: 'sightseeing', n: 'nature' })[h]).join(', '));
    else if ((prefs.exp || []).some(e => EXP_TAG[e])) issues.push('Not known for the trip type you chose');
    s += 25 * (minT / t);
    if (prefs.nonstop) { if (stops === 0) { s += 10; factors.push('Nonstop on the checked fare'); } else if (stops == null) issues.push('Nonstop not confirmed'); else issues.push(stops + ' stop' + (stops > 1 ? 's' : '') + ' on the checked fare'); }
    else if (stops != null) s += stops === 0 ? 8 : stops === 1 ? 3 : 0;
    if (c.price && c.price.perAdultMinor != null && minP) { s += 25 * (minP / c.price.perAdultMinor); }
    if (prefs.maxMin && t > prefs.maxMin) issues.push((actualTime ? 'Journey ' : 'Estimated flight ') + fmtDur(t) + ' is over your limit');
    factors.push((actualTime ? 'Journey ' : 'About ') + fmtDur(t) + (actualTime ? '' : ' nonstop flying (distance estimate)'));
    return { ...c, fitScore: Math.round(s), factors, issues, time: t, actualTime, stops };
  });
}
// Pick up to three recommendations; one destination that wins several categories gets one card with several badges.
function pickShortlist(scored, prefs) {
  const ok = scored.filter(c => !(prefs.maxMin && c.time > prefs.maxMin) && !(prefs.nonstop && c.stops != null && c.stops > 0));
  let pool = ok.length ? ok : scored;
  // Keep every pick inside the trip type the family asked for, when any destination matches it.
  const matching = pool.filter(c => expMatch(c.a.tags, prefs.exp).score > 0);
  if (matching.length) pool = matching;
  const out = [];
  const add = (c, badge) => { if (!c) return; const ex = out.find(x => x.c.a.c === c.a.c); if (ex) ex.badges.push(badge); else out.push({ c, badges: [badge] }); };
  add([...pool].sort((a, b) => b.fitScore - a.fitScore)[0], 'fit');
  const priced = pool.filter(c => c.price && c.price.perAdultMinor != null);
  add(priced.sort((a, b) => a.price.perAdultMinor - b.price.perAdultMinor)[0], 'cheap');
  const timed = pool.filter(c => !prefs.nonstop || c.stops === 0);
  add([...timed].sort((a, b) => a.time - b.time)[0], 'fast');
  return out;
}

// ---------- Booking links (built from one route object so label and URL always agree) ----------
// route: { from: { c, city }, to: { c, city } }   trip: { d1, d2, rt, cab, party }
const yymmdd = s => s.slice(2).replace(/-/g, '');
const mdy = s => `${s.slice(5, 7)}/${s.slice(8)}/${s.slice(0, 4)}`;
const ddmm = s => s.slice(8) + s.slice(5, 7);
const cabG = { economy: '', premiumeconomy: ' premium economy', business: ' business class', first: ' first class' };
const kiwiCab = { economy: 'ECONOMY', premiumeconomy: 'PREMIUM_ECONOMY', business: 'BUSINESS', first: 'FIRST_CLASS' };
const cabB = { economy: 'ECONOMY', premiumeconomy: 'PREMIUM_ECONOMY', business: 'BUSINESS', first: 'FIRST' };
const cabW = { economy: 'economy', premiumeconomy: 'premium-economy', business: 'business', first: 'first' };
const cabT = { economy: 'y', premiumeconomy: 's', business: 'c', first: 'f' };
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Each builder returns { url, carries: [...], reenter: [...] } describing what the link really keeps.
const LINKS = {
  google(r, t) {
    const p = t.party, n = partyCounts(p);
    const who = (p.adults > 1 || p.kids.length) ? `, ${n.adults} adult${n.adults > 1 ? 's' : ''}${n.children + n.seatInfants ? `, ${n.children + n.seatInfants} child${n.children + n.seatInfants > 1 ? 'ren' : ''}` : ''}${n.lapInfants ? `, ${n.lapInfants} infant${n.lapInfants > 1 ? 's' : ''} on lap` : ''}` : '';
    const url = 'https://www.google.com/travel/flights?q=' + encodeURIComponent(`Flights from ${r.from.c} to ${r.to.c} on ${t.d1}${t.rt ? ' returning ' + t.d2 : ' one way'}${who}${cabG[t.cab] || ''}`);
    return { url, carries: ['route', 'dates', 'travellers', 'cabin'], reenter: p.kids.length ? ['children’s ages'] : [] };
  },
  skyscanner(r, t) {
    const p = t.party, n = partyCounts(p);
    const ages = p.kids.filter(k => k.age < 12).map(k => k.age);
    const url = `https://www.skyscanner.net/transport/flights/${r.from.c.toLowerCase()}/${r.to.c.toLowerCase()}/${yymmdd(t.d1)}/${t.rt ? yymmdd(t.d2) + '/' : ''}?adultsv2=${n.adults}${ages.length ? '&childrenv2=' + ages.join('%7C') : ''}&cabinclass=${t.cab}&rtn=${t.rt ? 1 : 0}`;
    return { url, carries: ['route', 'dates', 'travellers', 'ages', 'cabin'], reenter: n.seatInfants ? ['own seat for babies'] : [] };
  },
  kayak(r, t, host) {
    const p = t.party, n = partyCounts(p);
    const kids = p.kids.filter(k => k.age < 12).map(k => k.age < 2 ? '1' + (k.seat ? 'S' : 'L') : String(k.age));
    const pax = (n.adults > 1 || kids.length ? '/' + n.adults + 'adults' : '') + (kids.length ? '/children-' + kids.join('-') : '');
    const url = `https://www.${host || 'kayak.com'}/flights/${r.from.c}-${r.to.c}/${t.d1}${t.rt ? '/' + t.d2 : ''}${t.cab === 'economy' ? '' : '/' + t.cab}${pax}?sort=price_a`;
    return { url, carries: ['route', 'dates', 'travellers', 'ages', 'cabin'], reenter: [] };
  },
  kiwi(r, t) {
    const n = partyCounts(t.party);
    const fromS = slug(r.from.city) + '-' + slug(r.from.country || ''), toS = r.to.c.length === 3 ? slug(r.to.city) + '-' + slug(r.to.country || '') : slug(r.to.city);
    const url = `https://www.kiwi.com/en/search/results/${fromS}/${toS}/${t.d1}/${t.rt ? t.d2 : 'no-return'}?adults=${n.adults}&children=${n.children + n.seatInfants}&infants=${n.lapInfants}&cabinClass=${kiwiCab[t.cab]}-false&sortBy=price`;
    return { url, carries: ['route', 'dates', 'traveller counts', 'cabin'], reenter: t.party.kids.length ? ['children’s ages'] : [] };
  },
  expedia(r, t, host) {
    const p = t.party, n = partyCounts(p), kids = p.kids.filter(k => k.age < 12);
    const lapMixed = n.lapInfants && n.seatInfants;
    const url = `https://www.${host || 'expedia.com'}/Flights-Search?trip=${t.rt ? 'roundtrip' : 'oneway'}&leg1=from:${r.from.c},to:${r.to.c},departure:${mdy(t.d1)}TANYT${t.rt ? `&leg2=from:${r.to.c},to:${r.from.c},departure:${mdy(t.d2)}TANYT` : ''}&passengers=adults:${n.adults}${kids.length ? `,children:${kids.length}[${kids.map(k => k.age).join(';')}]` : ''}${n.lapInfants ? ',infantinlap:Y' : ',infantinlap:N'}&options=cabinclass:${t.cab === 'premiumeconomy' ? 'premium' : t.cab}&mode=search`;
    return { url, carries: ['route', 'dates', 'travellers', 'ages', 'cabin'], reenter: lapMixed ? ['which babies sit on a lap'] : [] };
  },
  booking(r, t) {
    const p = t.party, n = partyCounts(p), ages = p.kids.filter(k => k.age < 12).map(k => k.age);
    const url = `https://flights.booking.com/flights/${r.from.c}.AIRPORT-${r.to.c}.AIRPORT/?type=${t.rt ? 'ROUNDTRIP' : 'ONEWAY'}&adults=${n.adults}${ages.length ? '&children=' + ages.join(',') : ''}&cabinClass=${cabB[t.cab]}&depart=${t.d1}${t.rt ? '&return=' + t.d2 : ''}&sort=CHEAPEST`;
    return { url, carries: ['route', 'dates', 'travellers', 'ages', 'cabin'], reenter: n.lapInfants + n.seatInfants ? ['lap or own seat for babies'] : [] };
  },
  trip(r, t) {
    const n = partyCounts(t.party);
    const url = `https://www.trip.com/flights/showfarefirst?dcity=${r.from.c.toLowerCase()}&acity=${r.to.c.toLowerCase()}&ddate=${t.d1}${t.rt ? '&rdate=' + t.d2 : ''}&triptype=${t.rt ? 'rt' : 'ow'}&class=${cabT[t.cab]}&quantity=${n.adults}&childqty=${n.children + n.seatInfants}&babyqty=${n.lapInfants}`;
    return { url, carries: ['route', 'dates', 'traveller counts', 'cabin'], reenter: t.party.kids.length ? ['children’s ages'] : [] };
  },
  aviasales(r, t) {
    const n = partyCounts(t.party);
    const url = `https://www.aviasales.com/search/${r.from.c}${ddmm(t.d1)}${r.to.c}${t.rt ? ddmm(t.d2) : ''}${n.adults}${n.children + n.seatInfants || n.lapInfants ? String(n.children + n.seatInfants) + n.lapInfants : ''}`;
    return { url, carries: ['route', 'dates', 'traveller counts'], reenter: ['cabin', ...(t.party.kids.length ? ['children’s ages'] : [])] };
  },
  wego(r, t) {
    const n = partyCounts(t.party);
    const url = `https://www.wego.com/flights/searches/${r.from.c}-${r.to.c}/${t.d1}${t.rt ? ':' + t.d2 : ''}/${cabW[t.cab]}/${n.adults}a:${n.children + n.seatInfants}c:${n.lapInfants}i`;
    return { url, carries: ['route', 'dates', 'traveller counts', 'cabin'], reenter: t.party.kids.length ? ['children’s ages'] : [] };
  },
  skiplagged(r, t) {
    const n = partyCounts(t.party);
    const url = `https://skiplagged.com/flights/${r.from.c}/${r.to.c}/${t.d1}${t.rt ? '/' + t.d2 : ''}?adults=${n.adults}&children=${n.children + n.seatInfants + n.lapInfants}`;
    return { url, carries: ['route', 'dates', 'traveller counts'], reenter: ['cabin', 'children’s ages'] };
  }
};
const kayakLike = host => (r, t) => LINKS.kayak(r, t, host);
const expLike = host => (r, t) => LINKS.expedia(r, t, host);
// name, note, builder | null, homepage
const SITES = [
  ['Search engines that compare many sellers', [
    ['Google Flights', 'Many airlines, price graph', LINKS.google],
    ['Skyscanner', 'Airlines and agents worldwide', LINKS.skyscanner],
    ['Kayak', 'Global metasearch', LINKS.kayak],
    ['Momondo', 'Kayak network', kayakLike('momondo.com')],
    ['Cheapflights', 'Kayak network', kayakLike('cheapflights.com')],
    ['Kiwi.com', 'Self-transfer combinations', LINKS.kiwi],
    ['Aviasales', 'Strong for Asia & Europe', LINKS.aviasales],
    ['Wego', 'Middle East & Asia', LINKS.wego],
    ['Skiplagged', 'Hidden-city fares (risky with bags)', LINKS.skiplagged],
    ['Google Travel Explore', 'Map of destinations', null, 'google.com/travel/explore']
  ]],
  ['Online travel agencies', [
    ['Expedia', 'Flights + hotel bundles', expLike('expedia.com')],
    ['Booking.com Flights', 'flights.booking.com', LINKS.booking],
    ['Trip.com', 'Global, strong in Asia', LINKS.trip],
    ['Opodo', 'Europe', null, 'opodo.com'],
    ['eDreams', 'Europe', null, 'edreams.com'],
    ['lastminute.com', 'Europe', null, 'lastminute.com'],
    ['ebookers', 'Europe, Expedia group', expLike('ebookers.com')],
    ['Check24 Flüge', 'Germany', null, 'check24.de/flug'],
    ['Priceline', 'US agency', null, 'priceline.com'],
    ['Orbitz', 'Expedia group', expLike('orbitz.com')],
    ['Agoda Flights', 'Asia-Pacific', null, 'agoda.com/flights'],
    ['Gotogate', 'Worldwide', null, 'gotogate.com'],
    ['Flight Centre', 'Agency with shops', null, 'flightcentre.com']
  ]],
  ['Regional booking sites', [
    ['MakeMyTrip', 'India', null, 'makemytrip.com'], ['Cleartrip', 'India & Gulf', null, 'cleartrip.com'], ['ixigo', 'India', null, 'ixigo.com'],
    ['Almosafer', 'Middle East', null, 'almosafer.com'], ['Traveloka', 'Southeast Asia', null, 'traveloka.com'], ['Despegar', 'Latin America', null, 'despegar.com'],
    ['Travelstart', 'Africa', null, 'travelstart.com'], ['Webjet', 'Australia & NZ', null, 'webjet.com.au'], ['Wotif', 'Australia, Expedia group', expLike('wotif.com')]
  ]]
];

// Only let users leave to https URLs on hosts we expect (feed links, our own builders, known sites).
const SAFE_HOSTS = ['aviasales.com', 'google.com', 'skyscanner.net', 'kayak.com', 'momondo.com', 'cheapflights.com', 'kiwi.com', 'wego.com', 'skiplagged.com', 'expedia.com', 'booking.com', 'trip.com', 'ebookers.com', 'orbitz.com', 'wotif.com'];
function safeUrl(u, extraHosts) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:') return null;
    const hosts = [...SAFE_HOSTS, ...(extraHosts || [])];
    return hosts.some(h => x.hostname === h || x.hostname.endsWith('.' + h)) ? x.href : null;
  } catch (e) { return null; }
}
// Any https URL (for sources a researcher cited); still no javascript:/data: etc.
function httpsUrl(u) { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch (e) { return null; } }

// Map a price source (site name and/or page URL) to a "go to that site" link with the trip filled in.
// Known sites get our deep link; anything else gets the https page where the price was found.
const SOURCE_KEYS = [
  ['google', 'google', null, 'Google Flights'], ['skyscanner', 'skyscanner', null, 'Skyscanner'],
  ['momondo', 'kayak', 'momondo.com', 'Momondo'], ['cheapflights', 'kayak', 'cheapflights.com', 'Cheapflights'], ['kayak', 'kayak', 'kayak.com', 'Kayak'],
  ['kiwi', 'kiwi', null, 'Kiwi.com'], ['ebookers', 'expedia', 'ebookers.com', 'ebookers'], ['orbitz', 'expedia', 'orbitz.com', 'Orbitz'], ['expedia', 'expedia', 'expedia.com', 'Expedia'],
  ['trip.com', 'trip', null, 'Trip.com'], ['booking.com', 'booking', null, 'Booking.com'], ['aviasales', 'aviasales', null, 'Aviasales'], ['wego', 'wego', null, 'Wego']
];
function siteLink(name, url, route, trip) {
  let host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) {}
  const nm = String(name || '').toLowerCase();
  for (const hay of [host, nm]) {
    if (!hay) continue;
    for (const [k, b, h, label] of SOURCE_KEYS) if (hay.includes(k)) {
      const l = LINKS[b](route, trip, h);
      return { label, url: l.url, filled: true, reenter: l.reenter };
    }
  }
  const u = httpsUrl(url);
  return u ? { label: String(name || host), url: u, filled: false, reenter: [] } : null;
}
// Cheapest offer per source (or per airline when every offer comes from one source), cheapest first.
function bySource(offers) {
  const chans = new Set(offers.map(o => (o.channel || '').toLowerCase()));
  const keyOf = chans.size > 1 ? o => (o.channel || '').toLowerCase() : o => (o.channel || '') + '|' + (o.airline || '').toLowerCase();
  const best = new Map();
  for (const o of offers) {
    if (o.fare == null || o.fare.minor == null) continue;
    const k = keyOf(o), cur = best.get(k);
    if (!cur || o.fare.minor < cur.fare.minor) best.set(k, o);
  }
  return [...best.values()].sort((a, b) => a.fare.minor - b.fare.minor);
}

// Unknown stays unknown: null/''/undefined never become 0 ("nonstop").
const numOrNull = v => v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v;

// ---------- Fare feed normalisation ----------
// Feed rows are cached fares found by other travellers: one adult, indicative. Never a party quote.
function normalizeFeedOffer(f, cur) {
  const minor = toMinor(f.price, cur);
  return {
    source: 'feed', seller: f.seller || null, channel: 'Aviasales', airline: String(f.airlineName || f.airline || ''),
    lowCost: f.lowCost === true ? true : f.lowCost === false ? false : null,
    fare: { minor, basis: 'adult' },
    bags: { included: null, minor: null }, seats: { included: null, minor: null },
    stops: numOrNull(f.stops), durMin: +f.durMin || null,
    dep: String(f.dep || ''), ret: String(f.ret || ''), dest: String(f.dest || ''), destAirport: String(f.destAirport || f.dest || ''),
    originAirport: String(f.originAirport || ''), link: safeUrl(f.link), itinerary: null, fareBundle: null,
    foundAt: f.foundAt || null
  };
}

const core = {
  digits, toMinor, fmtMinor, DAY, ymd, nightsBetween, addDaysStr,
  validateParty, seatsOf, peopleOf, partyText, partyCounts,
  comparable, rankOffers, itinKey, groupOffers,
  km, estMinutes, fmtDur, nearbyAirports, originCodes,
  budgetCheck, expMatch, scoreCandidates, pickShortlist,
  LINKS, SITES, slug, safeUrl, httpsUrl, normalizeFeedOffer, siteLink, bySource, numOrNull
};
if (typeof module === 'object' && module.exports) module.exports = core; else root.FFCORE = core;
})(typeof window !== 'undefined' ? window : globalThis);
