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
const EXP_TAG = { beach: 'b', city: 'c', sights: 's', nature: 'n', parks: 'p', snow: 'w' };
const EXP_NAME = { beach: 'beach', city: 'city break', sights: 'sightseeing', nature: 'nature', parks: 'theme parks', snow: 'snow', warm: 'warm weather', pool: 'pool weather' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// How well a place suits each chosen trip type in the travel month.
// a: airport ({ tags, c }) or a tags string. ctx: { month: 1-12, clim: { hi: [12], wet: [months] } | null }.
// Weather uses climate averages (what a month is usually like), never a forecast.
function expMatch(a, exp, ctx) {
  const tags = typeof a === 'string' ? a : (a && a.tags) || '';
  const want = (exp || []).filter(e => EXP_NAME[e]);
  const out = { score: 0, hits: [], notes: [], issues: [] };
  if (!want.length) return out;
  const mo = ctx && ctx.month, cl = ctx && ctx.clim, hi = cl && mo ? cl.hi[mo - 1] : null, wet = !!(cl && mo && cl.wet.includes(mo));
  const M = mo ? MONTHS[mo - 1] : '', t = hi != null ? `typically ${hi}°C in ${M}` : '';
  let sum = 0;
  for (const e of want) {
    let v = 0;
    if (e === 'warm' || e === 'pool') {
      if (hi == null) v = 0;
      else if (hi >= 24) { v = 1; out.notes.push(`Warm: ${t}`); }
      else if (hi >= (e === 'pool' ? 21 : 20)) { v = e === 'pool' ? 0.4 : 0.5; out.issues.push(e === 'pool' ? `Only ${hi}°C in ${M}: look for a heated pool` : `Mild rather than warm: ${t}`); }
      else out.issues.push(`Not warm in ${M}: ${t}`);
    } else if (!tags.includes(EXP_TAG[e])) v = 0;
    else if (e === 'beach') {
      if (hi == null || hi >= 26) { v = 1; if (t) out.notes.push(`Beach weather: ${t}`); }
      else if (hi >= 22) { v = 0.75; out.notes.push(`Warm enough for the beach: ${t} (the sea can feel cool)`); }
      else if (hi >= 19) { v = 0.3; out.issues.push(`Mild in ${M} (${hi}°C): beach walks rather than swimming`); }
      else { v = 0; out.issues.push(`Not beach weather in ${M}: ${t}`); }
    } else if (e === 'snow') {
      if (hi == null || hi <= 6) { v = 1; if (t) out.notes.push(`Winter season: ${t}`); }
      else if (hi <= 10) { v = 0.4; out.issues.push(`Snow is likely only in the mountains in ${M}`); }
      else { v = 0; out.issues.push(`No snow season in ${M}: ${t}`); }
    } else if (e === 'parks') {
      v = 1; if (hi != null && hi <= 5) { v = 0.8; out.issues.push(`Cold in ${M}: outdoor parks may open shorter hours`); }
    } else {
      v = 1; if (hi != null && hi >= 36) { v = 0.7; out.issues.push(`Very hot for walking around in ${M} (${hi}°C)`); }
    }
    if (v > 0 && wet) v *= e === 'nature' || e === 'beach' ? 0.6 : 0.8;
    if (v >= 0.5) out.hits.push(EXP_NAME[e]);
    sum += v;
  }
  if (wet) out.issues.push(`${M} is in the rainy season here`);
  out.score = sum / want.length;
  return out;
}
function scoreCandidates(cands, prefs) {
  const priced = cands.filter(c => c.price && c.price.perAdultMinor != null);
  const minP = priced.length ? Math.min(...priced.map(c => c.price.perAdultMinor)) : null;
  const minT = Math.min(...cands.map(c => (c.price && c.price.durMin) || c.estMin));
  return cands.map(c => {
    const m = expMatch(c.a, prefs.exp, { month: prefs.month, clim: c.clim || (prefs.clim && prefs.clim[c.a.c]) }), factors = [], issues = [];
    const t = (c.price && c.price.durMin) || c.estMin, actualTime = !!(c.price && c.price.durMin);
    const stops = c.price ? c.price.stops : null;
    let s = 0;
    s += m.score * 60; if ((prefs.exp || []).some(e => EXP_NAME[e]) && m.score === 0) s -= 20;
    if (m.hits.length) factors.push('Matches: ' + m.hits.join(', '));
    else if ((prefs.exp || []).some(e => EXP_NAME[e])) issues.push(m.issues[0] || 'Not known for the trip type you chose');
    factors.push(...m.notes.slice(0, 1)); issues.push(...m.issues.filter(x => !issues.includes(x)));
    const vi = prefs.visaList ? groupVisa(prefs.visaList(c.a.iso), c.a.iso) : prefs.visa ? visaInfo(prefs.visa(c.a.iso), prefs.pp, c.a.iso) : null;
    const who = vi && vi.all && vi.all.length > 1 ? ' for one of your passports' : '';
    if (vi && vi.level === 'hard') { s -= 10; issues.push('Visa needed before you travel' + who); }
    if (vi && vi.level === 'no') { s -= 80; issues.unshift('Entry not allowed' + (who || ' for your passport')); }
    s += 25 * (minT / t);
    if (prefs.nonstop) { if (stops === 0) { s += 10; factors.push('Nonstop on the checked fare'); } else if (stops == null) issues.push('Nonstop not confirmed'); else issues.push(stops + ' stop' + (stops > 1 ? 's' : '') + ' on the checked fare'); }
    else if (stops != null) s += stops === 0 ? 8 : stops === 1 ? 3 : 0;
    if (c.price && c.price.perAdultMinor != null && minP) { s += 25 * (minP / c.price.perAdultMinor); }
    if (prefs.maxMin && t > prefs.maxMin) issues.push((actualTime ? 'Journey ' : 'Estimated flight ') + fmtDur(t) + ' is over your limit');
    factors.push((actualTime ? 'Journey ' : 'About ') + fmtDur(t) + (actualTime ? '' : ' nonstop flying (distance estimate)'));
    return { ...c, fitScore: Math.round(s), match: m.score, factors, issues, time: t, actualTime, stops, visa: vi };
  });
}
// Pick up to three recommendations; one destination that wins several categories gets one card with several badges.
function pickShortlist(scored, prefs) {
  scored = scored.filter(c => !(c.visa && c.visa.level === 'no'));
  const ok = scored.filter(c => !(prefs.maxMin && c.time > prefs.maxMin) && !(prefs.nonstop && c.stops != null && c.stops > 0));
  let pool = ok.length ? ok : scored;
  // Keep every pick inside the trip type the family asked for, when any destination matches it.
  // Prefer places that suit the trip type in the travel month; fall back to partial matches.
  const good = pool.filter(c => c.match >= 0.5), some = pool.filter(c => c.match > 0.25);
  if (good.length) pool = good; else if (some.length) pool = some;
  const out = [];
  const add = (c, badge) => { if (!c) return; const ex = out.find(x => x.c.a.c === c.a.c); if (ex) ex.badges.push(badge); else out.push({ c, badges: [badge] }); };
  add([...pool].sort((a, b) => b.fitScore - a.fitScore)[0], 'fit');
  const priced = pool.filter(c => c.price && c.price.perAdultMinor != null);
  add(priced.sort((a, b) => a.price.perAdultMinor - b.price.perAdultMinor)[0], 'cheap');
  const timed = pool.filter(c => !prefs.nonstop || c.stops === 0);
  add([...timed].sort((a, b) => a.time - b.time)[0], 'fast');
  return out;
}

// ---------- Day-by-day plan ----------
// Builds a suggested plan from editorial activity notes (see places.js), the travellers, the trip
// types chosen and the month's typical weather. A plan is a starting point, never a booking.
const EXP_FLAG = { beach: 'b', sights: 's', city: 'c', nature: 'n', parks: 'p', snow: 'w', warm: 'o', pool: 'o' };
const GENERIC = { b: 'Beach time~bok', s: 'Old town and the main sights~sk', c: 'Markets and local food~ce', n: 'Nature trip nearby~nd', p: 'Theme park, zoo or aquarium~pkd', w: 'Snow day (sledging, skiing or a cable car)~wkd' };
function genericActs(tags) {
  const l = [...(tags || 'sc')].map(t => GENERIC[t]).filter(Boolean).concat(['A museum or indoor attraction~sik', 'Walk a different neighbourhood~c']);
  return l.map((x, i) => { const [name, f] = x.split('~'); return { id: 'g' + i, name, f }; });
}
function buildAgenda(o) {
  const party = o.party || { adults: 2, kids: [] };
  const kids = party.kids || [], family = kids.length > 0, little = kids.some(k => k.age < 6);
  const hi = o.clim && o.month ? o.clim.hi[o.month - 1] : null, wet = !!(o.clim && o.month && o.clim.wet.includes(o.month));
  const cold = hi != null && hi < 8, swim = hi == null || hi >= 22, beachy = (o.tags || '').includes('b') && swim;
  const generic = !(o.acts && o.acts.length);
  const want = new Set((o.exp || []).map(e => EXP_FLAG[e]).filter(Boolean));
  const has = (a, f) => a.f.includes(f);
  let pool = (generic ? genericActs(o.tags) : o.acts).filter(a =>
    !(has(a, 'o') && !swim) &&
    !(has(a, 'w') && hi != null && hi > 10 && !/[sip]/.test(a.f)) && !(family && has(a, 'a') && !has(a, 'k')));
  const score = a => 1 + 2 * [...want].filter(f => has(a, f)).length + (family && has(a, 'k') ? 1.5 : 0) + (!family && has(a, 'a') ? 0.5 : 0)
    + ((wet || cold) && has(a, 'i') ? 1 : 0) - (little && has(a, 'd') ? 1.5 : 0) - (has(a, 'e') ? 0.5 : 0);
  pool = pool.map((a, i) => ({ ...a, sc: score(a) - i * 0.01 })).sort((x, y) => y.sc - x.sc);
  const nights = Math.max(1, o.nights || 4), fullDays = o.days ? Math.min(Math.max(1, o.days), 14) : 0;
  const total = fullDays || Math.min(o.rt === false ? 4 : nights + 1, 14);
  const used = new Set();
  const take = pred => { const a = pool.find(x => !used.has(x.id) && pred(x)); if (a) used.add(a.id); return a; };
  const free = () => beachy ? 'Beach or pool time' : little ? 'Playground or a calm café' : 'Free time: wander, shop or rest';
  const item = (when, a, extra) => ({ when, name: a.name, q: a.name, url: a.url || '', src: a.src || '', flags: a.f, note: extra || (has(a, 'd') ? 'Takes most of the day' : has(a, 'w') && cold ? 'Dress warmly' : '') });
  const days = []; let lastFull = -9;
  for (let n = 1; n <= total; n++) {
    const items = [];
    if (n === 1 && !fullDays) {
      items.push({ when: 'Arrival', name: `Arrive in ${o.city || 'your destination'} and check in`, kind: 'travel' });
      const e = take(x => !has(x, 'd') && (has(x, 'e') || has(x, 'c')) && !has(x, 'i'));
      items.push(e ? item('Evening', e, 'Easy first outing') : { when: 'Evening', name: 'Short walk nearby and an early dinner', kind: 'rest' });
    } else if (!fullDays && n === total && o.rt !== false && total === nights + 1) {
      const e = take(x => !has(x, 'd') && !has(x, 'a'));
      items.push(e ? item('Morning', e, 'Keep it short before the flight') : { when: 'Morning', name: 'Pack, last walk and souvenirs', kind: 'rest' });
      items.push({ when: 'Later', name: 'Head to the airport and fly home', kind: 'travel' });
    } else {
      const fullOk = n - lastFull >= (little ? 3 : 2);
      const main = take(x => fullOk || !has(x, 'd'));
      if (!main) items.push({ when: 'All day', name: beachy ? 'Beach or pool day' : wet ? 'Slow day: café, indoor play or a film' : 'Free day: revisit a favourite or explore a new area', kind: 'rest' });
      else if (has(main, 'd')) { items.push(item('All day', main)); lastFull = n; }
      else {
        items.push(item('Morning', main));
        if (little) items.push({ when: 'Afternoon', name: 'Nap or quiet time, then ' + free().toLowerCase(), kind: 'rest' });
        else { const b = take(x => !has(x, 'd') && !has(x, 'e') && (!family || has(x, 'k') || has(x, 'b'))); items.push(b ? item('Afternoon', b) : { when: 'Afternoon', name: free(), kind: 'rest' }); }
        if (!family) { const e = take(x => !has(x, 'd') && (has(x, 'e') || has(x, 'a'))); if (e) items.push(item('Evening', e)); }
      }
      if (wet && items.some(x => x.flags && !x.flags.includes('i'))) { const r = pool.find(x => has(x, 'i')); if (r) items.push({ when: 'If it rains', name: r.name, q: r.name, url: r.url || '', src: r.src || '', flags: r.f, kind: 'backup' }); }
    }
    days.push({ n, date: o.start ? addDaysStr(o.start, n - 1) : '', title: (items.find(x => x.flags && x.when !== 'If it rains') || items[0]).name, items });
  }
  const notes = [];
  if (generic) notes.push(`We don't have notes on ${o.city || 'this place'} yet, so this plan is a general outline: use the map links to find specific places.`);
  if (hi != null) notes.push(`Typically ${hi}°C in ${MONTHS[o.month - 1]}${wet ? ', in the rainy season: each day has an indoor backup where we know one' : ''}${!swim && (o.tags || '').includes('b') ? '; too cool for swimming, so swimming trips are left out' : ''}.`);
  if (little) notes.push('Paced for small children: one main outing a day, with time to rest.');
  else if (family) notes.push('Paced for a family: one or two outings a day, mostly ones children enjoy.');
  else notes.push('Paced for adults: two outings a day plus an evening idea where we have one.');
  if (!fullDays && o.rt !== false && nights + 1 > 14) notes.push('Showing the first 14 days.');
  const hol = days.filter(d => /-(12-25|01-01)$/.test(d.date));
  if (hol.length) notes.push('Many attractions close or open shorter hours on 25 December and 1 January: keep those days easy.');
  return { days, notes, generic };
}

// ---------- Passports and visas ----------
// Codes from visa/<passport>.json: F<days>|F visa-free, A on arrival, T travel authorisation, E e-visa,
// R visa required, N no admission, H own country. Data: Passport Index (passportindex.org); always point
// visitors to official sources too.
const EEA_CH = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH'.split(' '));
const SCHENGEN = new Set('AT BE BG HR CZ DK EE FI FR DE GR HU IS IT LV LI LT LU MT NL NO PL PT RO SK SI ES SE CH'.split(' '));
const ETA_LINKS = {
  US: ['ESTA (official US site)', 'https://esta.cbp.dhs.gov/'],
  CA: ['eTA (official Canada site)', 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/eta.html'],
  GB: ['UK ETA (GOV.UK)', 'https://www.gov.uk/guidance/apply-for-an-electronic-travel-authorisation-eta'],
  AU: ['Australian visas (Home Affairs)', 'https://immi.homeaffairs.gov.au/'],
  NZ: ['NZeTA (Immigration New Zealand)', 'https://www.immigration.govt.nz/new-zealand-visas/visas/visa/nzeta'],
  IN: ['Indian e-Visa (official site)', 'https://indianvisaonline.gov.in/evisa/'],
  LK: ['Sri Lanka ETA (official site)', 'https://www.eta.gov.lk/'],
  TR: ['Turkey e-Visa (official site)', 'https://www.evisa.gov.tr/'],
  EG: ['Egypt e-Visa (official site)', 'https://visa2egypt.gov.eg/'],
  KE: ['Kenya eTA (official site)', 'https://www.etakenya.go.ke/']
};
const ADVICE = {
  GB: ['UK foreign travel advice', 'https://www.gov.uk/foreign-travel-advice'],
  US: ['US State Department country information', 'https://travel.state.gov/content/travel/en/international-travel/International-Travel-Country-Information-Pages.html'],
  DE: ['Auswärtiges Amt: Reise- und Sicherheitshinweise', 'https://www.auswaertiges-amt.de/de/ReiseUndSicherheit/reise-und-sicherheitshinweise'],
  IE: ['Ireland travel advice (DFA)', 'https://www.ireland.ie/en/dfa/overseas-travel/advice/'],
  CA: ['Canada travel advice', 'https://travel.gc.ca/travelling/advisories'],
  AU: ['Smartraveller (Australia)', 'https://www.smartraveller.gov.au/destinations'],
  NZ: ['SafeTravel (New Zealand)', 'https://www.safetravel.govt.nz/'],
  FR: ['Conseils aux voyageurs (France)', 'https://www.diplomatie.gouv.fr/fr/conseils-aux-voyageurs/'],
  NL: ['Reisadvies (Nederland Wereldwijd)', 'https://www.nederlandwereldwijd.nl/reisadvies']
};
// level: ok (no visa), easy (on arrival), apply (online authorisation/e-visa before travel), hard (visa), no, home
function visaInfo(codeStr, pp, dest) {
  if (!codeStr) return null;
  const k = codeStr[0], days = /^F\d+$/.test(codeStr) ? +codeStr.slice(1) : null;
  const free = EEA_CH.has(pp) && EEA_CH.has(dest);
  const out = {
    H: { level: 'home', short: 'Your own country', long: 'This is your passport country.' },
    F: { level: 'ok', short: free ? 'No visa (free movement)' : days ? `Visa-free, up to ${days} days` : 'Visa-free', long: free ? 'EU, EEA and Swiss citizens can travel here with a valid passport or national ID card.' : `No visa is needed for a holiday${days ? ` of up to ${days} days` : ''}.` },
    A: { level: 'easy', short: 'Visa on arrival', long: 'You get the visa at the airport when you land; a fee may be charged.' },
    T: { level: 'apply', short: 'Apply online before you fly (ETA)', long: 'An electronic travel authorisation is needed before you travel, for each traveller including children. It is usually approved quickly online.' },
    E: { level: 'apply', short: 'e-Visa needed before you fly', long: 'Apply online for an e-Visa before you travel, for each traveller including children. Allow time for approval.' },
    R: { level: 'hard', short: 'Visa needed before you travel', long: 'You need a visa from the embassy or consulate before you travel. This can take weeks: check before you book.' },
    N: { level: 'no', short: 'Entry not allowed', long: 'Entry is currently not allowed for this passport.' }
  }[k];
  return out ? { ...out, code: codeStr, days } : null;
}
// Several nationalities in one group: the trip is only as easy as its hardest passport.
// list: [[passport, code], ...]; returns the hardest visaInfo with .pp and .all (every passport's result).
const VISA_RANK = { home: 0, ok: 1, easy: 2, apply: 3, hard: 4, no: 5 };
function groupVisa(list, dest) {
  const all = (list || []).map(([pp, code]) => { const v = visaInfo(code, pp, dest); return v ? { ...v, pp } : null; }).filter(Boolean);
  if (!all.length) return null;
  const worst = all.reduce((w, v) => VISA_RANK[v.level] > VISA_RANK[w.level] ? v : w);
  return { ...worst, all };
}
// What to check about the passports themselves (well-established rules; details vary).
function passportNotes(pp, dest, kids) {
  const n = [];
  if (EEA_CH.has(pp) && EEA_CH.has(dest)) n.push('A passport or national ID card valid for the whole trip.');
  else if (SCHENGEN.has(dest)) n.push('Passport valid for at least 3 months after you leave the Schengen area, and issued within the last 10 years. Stays are limited to 90 days in any 180.');
  else n.push('Many countries ask for a passport valid at least 6 months after you arrive, with a blank page: check the rule for this country before you book.');
  if (kids) n.push('Each child needs their own passport (or ID card where allowed). A child travelling with only one parent may be asked for the other parent\'s written consent.');
  n.push('The name on each booking must match the passport exactly.');
  return n;
}
function entryLinks(pp, dest, codeStr) {
  const l = [];
  if (codeStr && /^[TE]/.test(codeStr) && ETA_LINKS[dest]) l.push(ETA_LINKS[dest]);
  if (ADVICE[pp]) l.push(ADVICE[pp]);
  l.push(['IATA Travel Centre (passport and visa rules airlines use)', 'https://www.iatatravelcentre.com/']);
  return l;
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
// ---------- Stay and get around (links only: hotel, rail and rental sites don't share prices with us) ----------
// National passenger rail operators (official sites).
const RAIL = { ES: ['Renfe', 'https://www.renfe.com/es/en'], IT: ['Trenitalia', 'https://www.trenitalia.com/en.html'], FR: ['SNCF Connect', 'https://www.sncf-connect.com/en-en/'],
  DE: ['Deutsche Bahn', 'https://int.bahn.de/en'], GB: ['National Rail', 'https://www.nationalrail.co.uk/'], NL: ['NS', 'https://www.ns.nl/en'], BE: ['SNCB', 'https://www.belgiantrain.be/en'],
  AT: ['ÖBB', 'https://www.oebb.at/en/'], CH: ['SBB', 'https://www.sbb.ch/en'], PT: ['CP', 'https://www.cp.pt/passageiros/en'], GR: ['Hellenic Train', 'https://www.hellenictrain.gr/en'],
  CZ: ['České dráhy', 'https://www.cd.cz/en/'], PL: ['PKP Intercity', 'https://www.intercity.pl/en/'], HU: ['MÁV', 'https://www.mavcsoport.hu/en'], DK: ['DSB', 'https://www.dsb.dk/en/'],
  SE: ['SJ', 'https://www.sj.se/en'], NO: ['Vy', 'https://www.vy.no/en'], FI: ['VR', 'https://www.vr.fi/en'], IE: ['Irish Rail', 'https://www.irishrail.ie/en-ie/'],
  HR: ['HŽPP', 'https://www.hzpp.hr/en'], TR: ['TCDD Taşımacılık', 'https://ebilet.tcddtasimacilik.gov.tr/'], IN: ['Indian Railways', 'https://www.irctc.co.in/', 'IRCTC'],
  TH: ['State Railway of Thailand', 'https://www.railway.co.th/'], VN: ['Vietnam Railways', 'https://dsvn.vn/'], KR: ['Korail', 'https://www.letskorail.com/'],
  US: ['Amtrak', 'https://www.amtrak.com/'], CA: ['VIA Rail', 'https://www.viarail.ca/en'], MA: ['ONCF', 'https://www.oncf.ma/en'], LK: ['Sri Lanka Railways', 'https://www.railway.gov.lk/'],
  MY: ['KTM', 'https://www.ktmb.com.my/'], CN: ['China Railway 12306', 'https://www.12306.cn/en/index.html'] };
// Intercity coach and bus booking sites, by country (homepages: enter the route there).
const BUS = [
  ['redBus', 'https://www.redbus.in/', 'Intercity buses across India', ['IN']],
  ['FlixBus India', 'https://www.flixbus.in/', 'Intercity buses on a growing set of routes in India; check it serves your city', ['IN']],
  ['redBus', 'https://www.redbus.my/', 'Buses across Malaysia and to Singapore', ['MY']],
  ['redBus', 'https://www.redbus.sg/', 'Buses from Singapore to Malaysia', ['SG']],
  ['redBus', 'https://www.redbus.id/', 'Buses and shuttles in Indonesia', ['ID']],
  ['redBus', 'https://www.redbus.pe/', 'Intercity buses in Peru', ['PE']],
  ['redBus', 'https://www.redbus.co/', 'Intercity buses in Colombia', ['CO']],
  ['Omio', 'https://www.omio.com/', 'Compare trains, buses and ferries', ['EU', 'US', 'CA']],
  ['FlixBus', 'https://www.flixbus.com/', 'Low-cost coaches between cities', ['EU', 'US', 'CA', 'BR']]
];
const busFor = a => BUS.filter(b => b[3].includes(a.iso) || b[3].includes(a.cont)).map(([n, u, note]) => [n, u, note]);
// Islands and places with no mainline passenger trains near the airport.
const NO_RAIL_AP = new Set(['LPA', 'TFS', 'ACE', 'FUE', 'IBZ', 'HER', 'RHO', 'CFU', 'KGS', 'JTR', 'FNC', 'DPS', 'HKT', 'MLE', 'ZNZ', 'SID', 'NAN', 'MRU', 'PUJ', 'MBJ', 'BGI', 'OLB', 'CUN', 'HRG', 'SSH',
  'HNL', 'OGG', 'SJU', 'NAS', 'UVF', 'SEZ', 'BVC', 'MPH', 'CEB', 'PQC', 'LGK', 'KBV', 'USM', 'OKA', 'CJU', 'LOP', 'IXZ', 'GPS', 'ADZ', 'PPT', 'ZQN', 'HBA', 'RKT', 'SLL', 'AQJ', 'PDP', 'FLN', 'SSA', 'REC', 'FOR', 'IGU', 'CTG', 'MDE', 'RMF', 'SJD', 'PVR', 'LIR']);
const NO_RAIL_ISO = new Set(['CY', 'MT', 'IS', 'MV', 'FJ', 'BB', 'JM', 'DO', 'OM', 'NP', 'BS', 'LC', 'SC', 'GM', 'PF', 'RW', 'JO']);
// Ride-hailing apps widely used, by country (check the app covers the city).
const RIDE = { grab: ['SG', 'MY', 'TH', 'VN', 'ID', 'PH', 'KH'], careem: ['AE', 'SA', 'QA', 'OM', 'JO', 'PK'], bolt: ['GB', 'IE', 'PT', 'ES', 'PL', 'CZ', 'HU', 'HR', 'MT', 'CY', 'GR', 'NL', 'BE', 'AT', 'DE', 'SE', 'NO', 'FI', 'DK', 'ZA', 'KE', 'NG', 'GH'],
  uber: ['US', 'CA', 'MX', 'BR', 'CL', 'CO', 'PE', 'AR', 'GB', 'IE', 'FR', 'ES', 'PT', 'IT', 'NL', 'BE', 'DE', 'AT', 'CH', 'PL', 'CZ', 'HR', 'GR', 'TR', 'AE', 'SA', 'QA', 'EG', 'ZA', 'KE', 'NG', 'IN', 'LK', 'BD', 'AU', 'NZ', 'JP', 'HK', 'TW', 'SE', 'NO', 'FI', 'DK'],
  ola: ['IN'], gojek: ['ID', 'SG'], didi: ['CN', 'MX', 'BR', 'CL', 'CO', 'PE', 'AU', 'NZ', 'JP'] };
const RIDE_NAME = { grab: 'Grab', careem: 'Careem', bolt: 'Bolt', uber: 'Uber', ola: 'Ola', gojek: 'Gojek', didi: 'DiDi' };
// Where tourists commonly hire mopeds or scooters (safety note shown).
const MOPED_ISO = new Set(['TH', 'VN', 'ID', 'PH', 'LK', 'KH', 'GR', 'CY', 'MT', 'IN', 'MX', 'DO', 'JM', 'TZ', 'MV', 'MU', 'BB']);
const MOPED_AP = new Set(['IBZ', 'PMI', 'TFS', 'LPA', 'ACE', 'FUE', 'OLB', 'CAG', 'CTA', 'PMO', 'NAP', 'DBV', 'SPU', 'FNC', 'BJV', 'DLM', 'AYT']);
const stayCity = c => String(c).replace(/ (South|North|Heathrow|Gatwick|International)$/, '');
function stayAndGetAround(a, trip) {
  const p = trip.party, city = stayCity(a.city), q = encodeURIComponent(city + ', ' + a.country), hasOut = !!(trip.rt && trip.d2);
  const ages = p.kids.map(k => k.age), adults = p.adults;
  const stay = [
    ['Booking.com', `https://www.booking.com/searchresults.html?ss=${q}${hasOut ? `&checkin=${trip.d1}&checkout=${trip.d2}` : ''}&group_adults=${adults}&group_children=${ages.length}${ages.map(x => '&age=' + x).join('')}&no_rooms=1`, hasOut ? 'Your dates, adults and children\u2019s ages' : 'Your travellers; enter the dates there'],
    ['Airbnb', `https://www.airbnb.com/s/${encodeURIComponent(city + '--' + a.country).replace(/%20/g, '-')}/homes?adults=${adults}&children=${ages.filter(x => x >= 2).length}&infants=${ages.filter(x => x < 2).length}${hasOut ? `&checkin=${trip.d1}&checkout=${trip.d2}` : ''}`, hasOut ? 'Your dates and travellers' : 'Your travellers; enter the dates there'],
    ['Google Hotels', 'https://www.google.com/travel/search?q=' + encodeURIComponent('hotels in ' + city), 'Map of hotels; enter dates and guests there']
  ];
  const noRail = NO_RAIL_AP.has(a.c) || NO_RAIL_ISO.has(a.iso), rail = RAIL[a.iso];
  const transit = ['Airport to town by public transport', `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(a.c + ' airport')}&destination=${encodeURIComponent(city)}&travelmode=transit`, 'Google Maps directions from the airport'];
  const bus = busFor(a);
  const trains = noRail ? { note: `No mainline passenger trains here: get around by bus, taxi or hire car.`, links: [...bus, transit] }
    : { note: a.iso === 'IN' ? 'Trains are run by Indian Railways; book on IRCTC, the official site. Popular trains often sell out weeks ahead, especially around festivals and holidays, so book early.'
        : rail ? `Trains are run by ${rail[0]}.` : 'Check local train and bus options.', links: [
      ...(rail ? [[(rail[2] || rail[0]) + ' (official)', rail[1], a.iso === 'IN' ? 'Indian Railways timetables and tickets' : 'Timetables and tickets']] : []),
      ...(a.cont === 'EU' ? [['Trainline', 'https://www.thetrainline.com/', 'Trains and coaches across Europe']] : []),
      ...(['TH', 'VN', 'MY', 'KH', 'LA', 'ID', 'PH', 'SG'].includes(a.iso) ? [['12Go', 'https://12go.asia/en', 'Trains, buses and ferries in Southeast Asia']] : []),
      ...bus, transit] };
  const apps = Object.keys(RIDE).filter(k => RIDE[k].includes(a.iso)).map(k => RIDE_NAME[k]);
  const wheels = { links: [['Car hire at ' + a.c, `https://www.kayak.com/cars/${a.c}/${trip.d1}${hasOut ? '/' + trip.d2 : ''}`, hasOut ? 'Kayak, with pick-up and drop-off dates' : 'Kayak, with your pick-up date']],
    apps, moped: MOPED_ISO.has(a.iso) || MOPED_AP.has(a.c), kids: p.kids.length > 0 };
  return { city, stay, trains, wheels };
}

// Low-cost airlines: direct searches on the airline's own website. Several low-cost airlines sell
// mainly on their own sites, so comparison sites can miss their fares; we never show a price for them
// (they don't share fares with us), only a link. Prefilled where the airline's search URL is known.
const LCC_SEARCH = {
  'ryanair.com'(r, t) {
    const p = t.party, n = partyCounts(p), teens = p.kids.filter(k => k.age >= 12 && k.age < 16).length;
    return { url: `https://www.ryanair.com/gb/en/trip/flights/select?adults=${n.adults - teens}&teens=${teens}&children=${n.children}&infants=${n.lapInfants + n.seatInfants}&dateOut=${t.d1}&dateIn=${t.rt ? t.d2 : ''}&isConnectedFlight=false&isReturn=${t.rt}&discount=0&originIata=${r.from.c}&destinationIata=${r.to.c}`, reenter: [] };
  },
  'easyjet.com'(r, t) {
    const p = t.party, kids = p.kids.filter(k => k.age >= 2 && k.age < 16).length, inf = p.kids.filter(k => k.age < 2).length;
    return { url: `https://www.easyjet.com/deeplink?lang=EN&dep=${r.from.c}&dest=${r.to.c}&dd=${t.d1}${t.rt ? '&rd=' + t.d2 : ''}&apax=${p.adults + p.kids.filter(k => k.age >= 16).length}&cpax=${kids}&ipax=${inf}`, reenter: [] };
  },
  'wizzair.com'(r, t) {
    const p = t.party, kids = p.kids.filter(k => k.age >= 2 && k.age < 15).length, inf = p.kids.filter(k => k.age < 2).length;
    return { url: `https://wizzair.com/en-gb/booking/select-flight/${r.from.c}/${r.to.c}/${t.d1}/${t.rt ? t.d2 : 'null'}/${p.adults + p.kids.filter(k => k.age >= 15).length}/${kids}/${inf}/null`, reenter: [] };
  },
  'southwest.com'(r, t) {
    return { url: `https://www.southwest.com/air/booking/select.html?originationAirportCode=${r.from.c}&destinationAirportCode=${r.to.c}&departureDate=${t.d1}${t.rt ? '&returnDate=' + t.d2 : ''}&tripType=${t.rt ? 'roundtrip' : 'oneway'}&adultPassengersCount=${t.party.adults}`, reenter: t.party.kids.length ? ['children'] : [] };
  }
};
function lccLink(site, r, t) {
  const f = LCC_SEARCH[site];
  return f ? { ...f(r, t), filled: true } : { url: `https://www.${site}/`, filled: false, reenter: ['route', 'dates', 'travellers'] };
}
// Which low-cost airlines to suggest for a route. air: the airline directory; seen: airline names in
// recent fares for this route. Seen first, then airlines based at either end, then others in the regions.
function lowCostFor(air, from, to, seen) {
  const lc = air.filter(a => a.al === 'L'), norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const seenN = (seen || []).map(norm).filter(Boolean);
  const isSeen = a => seenN.some(x => x === norm(a.n) || x.startsWith(norm(a.n)) || norm(a.n).startsWith(x));
  const out = [], add = (a, why) => { if (!out.some(x => x.a === a)) out.push({ a, why }); };
  for (const a of lc) if (isSeen(a)) add(a, 'seen');
  for (const a of lc) if (a.iso === from.iso || a.iso === to.iso) add(a, 'based');
  // Airlines with large networks across their region are worth checking from anywhere in it.
  const WIDE = ['Ryanair', 'easyJet', 'Wizz Air', 'Eurowings', 'Pegasus', 'flydubai', 'Air Arabia', 'IndiGo', 'AirAsia', 'Scoot', 'Jetstar', 'Southwest', 'Spirit', 'Frontier', 'Volaris', 'JetSMART'];
  for (const a of lc) if (WIDE.includes(a.n) && (a.ct === from.cont || a.ct === to.cont)) add(a, 'wide');
  for (const a of lc) if (a.ct === from.cont || a.ct === to.cont) add(a, 'region');
  return out;
}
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
// How a fare's dates relate to the visitor's: 'exact', or words like '1 day earlier' / '2 days later' / 'return 1 day later'.
function dateFit(o, d1, d2) {
  if (!o.dep) return { exact: false, text: 'Dates not stated' };
  const gap = (a, b) => Math.round((utcOf(a) - utcOf(b)) / 864e5);
  const out = gap(o.dep, d1), back = d2 && o.ret ? gap(o.ret, d2) : 0;
  if (!out && !back) return { exact: true, text: 'Your dates' };
  const w = (n, leg) => `${leg}${Math.abs(n)} day${Math.abs(n) > 1 ? 's' : ''} ${n < 0 ? 'earlier' : 'later'}`;
  return { exact: false, text: out && back && out === back ? w(out, '') : [out ? w(out, 'leaves ') : '', back ? w(back, 'returns ') : ''].filter(Boolean).join(', ') };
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

// Cheapest recent feed fare per low-cost airline in a list. Feed names vary ("Wizz Air UK", "Jet2.com"),
// so match on the start of the name. Returns [{ a: airline, o: offer }] cheapest first.
function lccFares(offers, list) {
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''), out = [];
  for (const { a } of list) {
    const n = norm(a.n); if (!n) continue;
    const hit = (offers || []).filter(o => o.source === 'feed' && o.fare && o.fare.minor && norm(o.airline).startsWith(n)).sort((x, y) => x.fare.minor - y.fare.minor)[0];
    if (hit) out.push({ a, o: hit });
  }
  return out.sort((x, y) => x.o.fare.minor - y.o.fare.minor);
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
    foundAt: f.foundAt || null, shiftDays: f.shiftDays == null ? null : +f.shiftDays
  };
}

// How long ago a cached fare was last seen by a real search. `today` is 'YYYY-MM-DD' (local).
// Fares older than STALE_DAYS are flagged: airline prices move daily, so they may have changed.
const STALE_DAYS = 3;
function fareAge(foundAt, today) {
  const f = /^\d{4}-\d{2}-\d{2}/.test(String(foundAt || '')) ? String(foundAt).slice(0, 10) : '';
  if (!f || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) return null;
  const days = Math.max(0, Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(f + 'T00:00:00Z')) / 864e5));
  if (!isFinite(days)) return null;
  const text = days === 0 ? 'seen today' : days === 1 ? 'seen yesterday' : `seen ${days} days ago`;
  return { days, date: f, text, stale: days > STALE_DAYS };
}

const core = {
  digits, toMinor, fmtMinor, DAY, ymd, nightsBetween, addDaysStr,
  validateParty, seatsOf, peopleOf, partyText, partyCounts,
  comparable, rankOffers, itinKey, groupOffers,
  km, estMinutes, fmtDur, nearbyAirports, originCodes,
  budgetCheck, expMatch, scoreCandidates, MONTHS, buildAgenda, visaInfo, groupVisa, lccLink, lowCostFor, lccFares, fareAge, STALE_DAYS, stayAndGetAround, passportNotes, entryLinks, EEA_CH, SCHENGEN, pickShortlist,
  LINKS, SITES, slug, safeUrl, httpsUrl, normalizeFeedOffer, siteLink, bySource, numOrNull, dateFit
};
if (typeof module === 'object' && module.exports) module.exports = core; else root.FFCORE = core;
})(typeof window !== 'undefined' ? window : globalThis);
