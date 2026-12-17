// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../js/core.js');
const data = require('../js/data.js');
const fx = require('../js/fixtures.js');

const party = (adults, kids) => core.validateParty({ adults, kids }).party;
const trip = p => ({ d1: '2026-12-23', d2: '2026-12-27', rt: true, cab: 'economy', party: p });
const route = (a, b) => ({ from: data.byCode[a], to: data.byCode[b] });

test('money: minor units respect currency decimals', () => {
  assert.equal(core.toMinor('920', 'EUR'), 92000);
  assert.equal(core.toMinor('0.1', 'EUR') + core.toMinor('0.2', 'EUR'), 30);
  assert.equal(core.toMinor('1500', 'JPY'), 1500);
  assert.equal(core.toMinor('12.345', 'EUR'), 1235);
  assert.equal(core.toMinor('abc', 'EUR'), null);
  assert.match(core.fmtMinor(98000, 'EUR', 'en'), /980/);
  assert.match(core.fmtMinor(1500, 'JPY', 'en'), /1,500/);
});

test('check 1: €1,000 flights-only budget is for the whole party, never per person or whole holiday', () => {
  const ok = core.budgetCheck({ budgetMinor: 100000, scope: 'flights', familyTotal: { state: 'complete', total: 98000 } });
  assert.equal(ok.state, 'within');
  const over = core.budgetCheck({ budgetMinor: 100000, scope: 'flights', familyTotal: { state: 'complete', total: 104000 } });
  assert.equal(over.state, 'over');
  const hol = core.budgetCheck({ budgetMinor: 100000, scope: 'holiday', familyTotal: { state: 'complete', total: 98000 } });
  assert.equal(hol.state, 'unverifiable', 'check 13: whole holiday cannot be certified without accommodation');
});

test('check 2: party with children aged 9 and 2 maps to each provider correctly', () => {
  const p = party(2, [{ age: 9 }, { age: 2 }]);
  assert.deepEqual(core.partyCounts(p), { adults: 2, children: 2, seatInfants: 0, lapInfants: 0, teens: 0 });
  const sky = core.LINKS.skyscanner(route('FRA', 'LCA'), trip(p));
  assert.match(sky.url, /adultsv2=2&childrenv2=9%7C2/);
  const kiwi = core.LINKS.kiwi(route('FRA', 'LCA'), trip(p));
  assert.match(kiwi.url, /adults=2&children=2&infants=0/);
  assert.ok(kiwi.reenter.includes('children’s ages'), 'count-only links must say ages need re-entering');
  const kay = core.LINKS.kayak(route('FRA', 'LCA'), trip(p));
  assert.match(kay.url, /\/2adults\/children-9-2\?/);
  // babies: lap vs own seat, and at most one lap baby per adult
  const b = core.validateParty({ adults: 1, kids: [{ age: 0, seat: false }, { age: 1, seat: false }] });
  assert.equal(b.party.kids.filter(k => !k.seat).length, 1);
  assert.ok(b.msgs.length);
  // 12+ count as adults for count-based sites
  assert.equal(core.partyCounts(party(2, [{ age: 13 }])).adults, 3);
});

test('check 3: a one-adult indicative fare never becomes a verified party total', () => {
  const o = core.normalizeFeedOffer({ price: 189, airlineName: 'X' }, 'EUR');
  const c = core.comparable(o, { bags: 2, seats: true });
  assert.equal(c.state, 'indicative');
  assert.equal(c.total, null);
  assert.equal(core.budgetCheck({ budgetMinor: 100000, scope: 'flights', familyTotal: c, roughEstimate: 18900 * 4 }).state, 'maybe');
});

test('checks 4 & 5: comparable totals rank €980 before €1,040; unknown extras get no cheapest badge', () => {
  const rows = core.rankOffers(fx.offers('EUR'), { bags: 2, seats: true });
  assert.deepEqual(rows.map(r => r.o.seller), ['Example airline direct', 'Example agency A', 'Example agency B']);
  assert.equal(rows[0].c.total, 98000);
  assert.equal(rows[1].c.total, 104000);
  assert.equal(rows[2].c.state, 'incomplete');
  assert.deepEqual(rows[0].badges, ['Lowest among checked offers']);
  assert.ok(!rows[2].badges.includes('Lowest among checked offers'));
  assert.deepEqual(rows[2].badges, ['Lowest displayed base fare; extras unknown']);
});

test('check 6: route integrity: label airport and URL airport always agree', () => {
  // Regression for the old "Cheapest to Vienna" card that linked to DUB/ZRH.
  const p = party(1, []);
  for (const [a, b] of [['JFK', 'VIE'], ['FRA', 'VIE'], ['FRA', 'ZRH'], ['JFK', 'DUB']]) {
    const r = route(a, b);
    for (const [name, fn] of [['kayak', core.LINKS.kayak], ['google', core.LINKS.google], ['skyscanner', core.LINKS.skyscanner], ['expedia', core.LINKS.expedia]]) {
      const u = decodeURIComponent(fn(r, trip(p)).url).toUpperCase();
      assert.ok(u.includes(b), `${name} ${a}->${b} must link to ${b}`);
      for (const other of ['VIE', 'DUB', 'ZRH'].filter(x => x !== b)) assert.ok(!u.includes(other), `${name} must not link to ${other}`);
    }
  }
});

test('check 7: FRA-only search never adds HHN unless the user opts in', () => {
  assert.deepEqual(core.originCodes({ oa: 'FRA', near: [] }), ['FRA']);
  assert.deepEqual(core.originCodes({ oa: 'FRA', near: ['HHN'] }), ['FRA', 'HHN']);
  const near = core.nearbyAirports(data.ALL, 'FRA', 250).map(a => a.c);
  assert.ok(near.includes('HHN'));
  assert.notEqual(data.byCode.FRA.city, data.byCode.HHN.city);
});

test('check 8: distance estimates never satisfy a nonstop requirement', () => {
  const a = data.byCode.LCA, b = data.byCode.PMI;
  const cands = [
    { a, distKm: 2600, estMin: 210, price: null },
    { a: b, distKm: 1000, estMin: 105, price: { perAdultMinor: 14900, stops: 0, durMin: 140 } }
  ];
  const sc = core.scoreCandidates(cands, { exp: [], nonstop: true });
  assert.ok(sc[0].issues.includes('Nonstop not confirmed'));
  const pick = core.pickShortlist(sc, { exp: [], nonstop: true });
  const fast = pick.find(x => x.badges.includes('fast'));
  assert.equal(fast.c.a.c, 'PMI', 'shortest-journey pick must have a confirmed nonstop fare');
});

test('check 11: different flights or fare bundles are never grouped as the same purchase', () => {
  const offers = fx.offers('EUR');
  assert.equal(core.groupOffers(offers).length, 1);
  const other = { ...offers[0], fareBundle: 'flex' };
  assert.equal(core.groupOffers([...offers, other]).length, 2);
  const unknown = { ...offers[0], itinerary: null };
  assert.equal(core.groupOffers([unknown, { ...unknown }]).length, 2);
});

test('check 12: local dates, night counts and year rollover', () => {
  assert.equal(core.nightsBetween('2026-12-20', '2027-01-03'), 14);
  assert.equal(core.nightsBetween('2027-03-27', '2027-03-29'), 2, 'DST change does not shift nights');
  assert.equal(core.addDaysStr('2026-12-30', 3), '2027-01-02');
});

test('shortlist: one destination winning several categories gets one card', () => {
  const a = data.byCode.PMI;
  const sc = core.scoreCandidates([{ a, distKm: 1000, estMin: 105, price: { perAdultMinor: 10000, stops: 0, durMin: 120 } }, { a: data.byCode.TFS, distKm: 3500, estMin: 290, price: { perAdultMinor: 30000, stops: 0, durMin: 300 } }], { exp: ['beach'] });
  const pick = core.pickShortlist(sc, { exp: ['beach'] });
  assert.equal(pick.length, 1);
  assert.deepEqual(pick[0].badges.sort(), ['cheap', 'fast', 'fit']);
});

test('outbound links: only https to expected hosts', () => {
  assert.equal(core.safeUrl('javascript:alert(1)'), null);
  assert.equal(core.safeUrl('https://evil.example/aviasales.com'), null);
  assert.ok(core.safeUrl('https://www.aviasales.com/search/FRA2312LCA27121'));
  assert.equal(core.httpsUrl('http://x.com'), null);
});

test('shortlist picks stay within the chosen trip type when possible', () => {
  const sc = core.scoreCandidates([{ a: data.byCode.BRU, distKm: 300, estMin: 50, price: null }, { a: data.byCode.NCE, distKm: 600, estMin: 80, price: null }], { exp: ['beach'] });
  const pick = core.pickShortlist(sc, { exp: ['beach'] });
  assert.deepEqual(pick.map(p => p.c.a.c), ['NCE']);
});

test('source links: known sites get a filled-in search for the same route; others keep the source page', () => {
  const r = route('FRA', 'LCA'), t = trip(party(2, [{ age: 9 }]));
  const k = core.siteLink('KAYAK', 'https://www.kayak.de/flight-routes/Frankfurt-FRA/Larnaca-LCA', r, t);
  assert.equal(k.label, 'Kayak'); assert.ok(k.filled); assert.match(k.url, /kayak\.com\/flights\/FRA-LCA\/2026-12-23/);
  const mo = core.siteLink('Momondo', 'https://www.momondo.de/x', r, t);
  assert.match(mo.url, /momondo\.com\/flights\/FRA-LCA/);
  const air = core.siteLink('Condor', 'https://www.condor.com/de/flug/larnaca', r, t);
  assert.equal(air.filled, false); assert.equal(air.url, 'https://www.condor.com/de/flug/larnaca');
  assert.equal(core.siteLink('X', 'javascript:alert(1)', r, t), null);
});

test('bySource keeps the cheapest offer from each source, cheapest first', () => {
  const o = (channel, airline, minor) => ({ channel, airline, fare: { minor, basis: 'adult' } });
  const rows = core.bySource([o('Kayak', 'A', 20000), o('Kayak', 'B', 18000), o('Skyscanner', 'A', 19000), o('Condor', 'Condor', 25000)]);
  assert.deepEqual(rows.map(r => [r.channel, r.fare.minor]), [['Kayak', 18000], ['Skyscanner', 19000], ['Condor', 25000]]);
  const one = core.bySource([o('Aviasales', 'A', 2), o('Aviasales', 'B', 1), o('Aviasales', 'A', 3)]);
  assert.deepEqual(one.map(r => r.airline), ['B', 'A']);
});

test('unknown stops never display as nonstop', () => {
  assert.equal(core.numOrNull(null), null); assert.equal(core.numOrNull(''), null); assert.equal(core.numOrNull(undefined), null);
  assert.equal(core.numOrNull(0), 0); assert.equal(core.numOrNull('1'), 1);
  assert.equal(core.normalizeFeedOffer({ price: 100, stops: null }, 'EUR').stops, null);
});

// ---------- Season-aware matching and day plans ----------
const places = require('../js/places.js');
test('beach in December prefers places that are warm then, not summer-only beaches', () => {
  const o = data.byCode.FRA;
  const cands = data.ALL.filter(a => a.cont === 'EU' && a.iso !== 'DE' && core.km(o, a) >= 300).map(a => ({ a, distKm: core.km(o, a), estMin: core.estMinutes(core.km(o, a)), price: null }));
  const sc = core.scoreCandidates(cands, { exp: ['beach'], month: 12, clim: data.CLIM });
  const pick = core.pickShortlist(sc, { exp: ['beach'], month: 12 });
  assert.ok(pick.length >= 1);
  for (const p of pick) assert.ok(['TFS', 'LPA', 'ACE', 'FUE'].includes(p.c.a.c), p.c.a.c);
  const nice = sc.find(c => c.a.c === 'NCE');
  assert.equal(nice.match, 0);
  assert.match(nice.issues[0], /Not beach weather in December/);
  const julyNice = core.expMatch(data.byCode.NCE, ['beach'], { month: 7, clim: data.CLIM.NCE });
  assert.equal(julyNice.score, 1);
});
test('warm, pool and snow use the month, and rainy seasons are flagged', () => {
  assert.equal(core.expMatch(data.byCode.DXB, ['warm'], { month: 1, clim: data.CLIM.DXB }).score, 1);
  assert.equal(core.expMatch(data.byCode.LHR, ['pool'], { month: 1, clim: data.CLIM.LHR }).score, 0);
  assert.equal(core.expMatch(data.byCode.INN, ['snow'], { month: 1, clim: data.CLIM.INN }).score, 1);
  assert.equal(core.expMatch(data.byCode.INN, ['snow'], { month: 7, clim: data.CLIM.INN }).score, 0);
  const goa = core.expMatch(data.byCode.GOI, ['beach'], { month: 7, clim: data.CLIM.GOI });
  assert.ok(goa.score < 1 && goa.issues.some(x => /rainy season/.test(x)));
  for (const a of data.ALL) assert.ok(data.CLIM[a.c] && data.CLIM[a.c].hi.length === 12, a.c);
});
test('day plan: arrival and departure days, pacing for small children, no swimming in cool months', () => {
  const kids = { adults: 2, kids: [{ age: 2, seat: true }, { age: 9, seat: true }] };
  const r = core.buildAgenda({ acts: places.placeActs('TFS'), city: 'Tenerife', tags: 'bnp', nights: 7, rt: true, party: kids, exp: ['beach'], month: 12, clim: data.CLIM.TFS, start: '2026-12-23' });
  assert.equal(r.days.length, 8);
  assert.match(r.days[0].items[0].name, /Arrive/);
  assert.match(r.days[7].items.at(-1).name, /fly home/);
  assert.equal(r.days[7].date, '2026-12-30');
  for (const d of r.days.slice(1, -1)) assert.ok(d.items.filter(i => i.when === 'Morning' || i.when === 'All day').length <= 1);
  assert.ok(r.notes.some(n => /25 December/.test(n)));
  const ids = r.days.flatMap(d => d.items.filter(i => i.q).map(i => i.name));
  assert.equal(new Set(ids).size, ids.length, 'no activity repeats');
  const cool = core.buildAgenda({ acts: places.placeActs('LCA'), city: 'Larnaca', tags: 'bs', nights: 4, rt: true, party: { adults: 2, kids: [] }, exp: [], month: 1, clim: data.CLIM.LCA, start: '2027-01-10' });
  assert.ok(!cool.days.flatMap(d => d.items).some(i => /Nissi/.test(i.name)), 'swim-only beach left out in January');
  const adults = cool.days[1].items.map(i => i.when);
  assert.ok(adults.includes('Afternoon'));
  const generic = core.buildAgenda({ acts: [], city: 'Perth', tags: 'b', nights: 3, rt: true, party: kids, exp: [], month: 1, clim: data.CLIM.PER });
  assert.ok(generic.generic && generic.notes[0].includes("don't have notes"));
});
test('dateFit says whether a fare is on the chosen dates, and how far off it is', () => {
  assert.deepEqual(core.dateFit({ dep: '2026-12-23', ret: '2026-12-30' }, '2026-12-23', '2026-12-30'), { exact: true, text: 'Your dates' });
  assert.equal(core.dateFit({ dep: '2026-12-22', ret: '2026-12-29' }, '2026-12-23', '2026-12-30').text, '1 day earlier');
  assert.equal(core.dateFit({ dep: '2026-12-23', ret: '2026-12-31' }, '2026-12-23', '2026-12-30').text, 'returns 1 day later');
  assert.equal(core.dateFit({ dep: '2026-12-25', ret: '2026-12-29' }, '2026-12-23', '2026-12-30').text, 'leaves 2 days later, returns 1 day earlier');
  assert.equal(core.normalizeFeedOffer({ price: 100, shiftDays: 2 }, 'EUR').shiftDays, 2);
});
test('day plan: full-day mode has no travel days', () => {
  const r = core.buildAgenda({ acts: places.placeActs('LCA'), city: 'Larnaca', tags: 'bs', days: 2, rt: true, party: { adults: 2, kids: [] }, exp: [], month: 5, clim: data.CLIM.LCA });
  assert.equal(r.days.length, 2);
  assert.ok(!r.days.flatMap(d => d.items).some(i => i.kind === 'travel'));
  const g = core.buildAgenda({ acts: [{ id: 'g1', name: 'Some Museum', f: 'si', url: 'https://maps.google.com/?cid=1', src: 'google' }], city: 'X', tags: 's', days: 1, party: { adults: 1, kids: [] } });
  assert.equal(g.days[0].items[0].url, 'https://maps.google.com/?cid=1');
});
test('visa levels, free movement, passport validity notes and official links', () => {
  assert.equal(core.visaInfo('F90', 'GB', 'CY').short, 'Visa-free, up to 90 days');
  assert.equal(core.visaInfo('F', 'DE', 'ES').short, 'No visa (free movement)');
  assert.equal(core.visaInfo('T', 'DE', 'US').level, 'apply');
  assert.equal(core.visaInfo('R', 'IN', 'GB').level, 'hard');
  assert.equal(core.visaInfo('', 'IN', 'GB'), null);
  assert.match(core.passportNotes('GB', 'ES', false)[0], /3 months after you leave the Schengen/);
  assert.match(core.passportNotes('DE', 'FR', false)[0], /national ID card/);
  assert.match(core.passportNotes('IN', 'TH', true).join(' '), /6 months[\s\S]*Each child/);
  const links = core.entryLinks('GB', 'US', 'T').map(l => l[1]);
  assert.deepEqual(links, ['https://esta.cbp.dhs.gov/', 'https://www.gov.uk/foreign-travel-advice', 'https://www.iatatravelcentre.com/']);
  const visa = require('../visa/IN.json');
  assert.equal(visa.d.GB, 'R');
  const sc = core.scoreCandidates([{ a: data.byCode.LHR, distKm: 6700, estMin: 540, price: null }, { a: data.byCode.DXB, distKm: 1900, estMin: 200, price: null }], { exp: [], pp: 'IN', visa: iso => visa.d[iso] });
  assert.ok(sc[0].issues.includes('Visa needed before you travel'));
});

test('a group with several nationalities is checked against its hardest passport', () => {
  const g = core.groupVisa([['GB', 'F90'], ['IN', 'R']], 'CY');
  assert.equal(g.level, 'hard'); assert.equal(g.pp, 'IN'); assert.equal(g.all.length, 2);
  assert.equal(core.groupVisa([['DE', 'F'], ['CY', 'H']], 'CY').level, 'ok');
  assert.equal(core.groupVisa([['IN', '']], 'CY'), null);
  const gb = require('../visa/GB.json'), ind = require('../visa/IN.json');
  const sc = core.scoreCandidates([{ a: data.byCode.LCA, distKm: 3000, estMin: 260, price: null }], { exp: [], visaList: iso => [['GB', gb.d[iso]], ['IN', ind.d[iso]]] });
  assert.equal(sc[0].visa.level, 'hard');
  assert.ok(sc[0].issues.includes('Visa needed before you travel for one of your passports'));
});

test('low-cost airlines: route seen first, then home and destination bases, links prefilled where known', () => {
  const man = data.byCode.MAN, agp = data.byCode.AGP;
  const l = core.lowCostFor(data.AIR, man, agp, ['Ryanair']);
  assert.equal(l[0].a.n, 'Ryanair'); assert.equal(l[0].why, 'seen');
  assert.ok(l.some(x => x.a.n === 'easyJet' && x.why === 'based'));
  assert.ok(l.some(x => x.a.n === 'Vueling' && x.why === 'based'));
  assert.ok(l.some(x => x.a.n === 'Wizz Air' && x.why === 'wide'));
  assert.ok(l.some(x => x.a.n === 'Transavia' && x.why === 'region'));
  assert.ok(!l.some(x => x.a.n === 'Southwest'));
  const r = { from: { c: 'MAN', city: 'Manchester' }, to: { c: 'AGP', city: 'Malaga' } };
  const t = { d1: '2027-02-10', d2: '2027-02-17', rt: true, cab: 'economy', party: { adults: 2, kids: [{ age: 13 }, { age: 5 }, { age: 1, seat: false }] } };
  const fr = core.lccLink('ryanair.com', r, t);
  assert.ok(fr.filled && fr.url.includes('originIata=MAN') && fr.url.includes('dateIn=2027-02-17') && fr.url.includes('teens=1') && fr.url.includes('children=1') && fr.url.includes('infants=1'));
  assert.ok(core.lccLink('wizzair.com', r, { ...t, rt: false }).url.includes('/MAN/AGP/2027-02-10/null/'));
  const home = core.lccLink('jet2.com', r, t);
  assert.equal(home.filled, false); assert.equal(home.url, 'https://www.jet2.com/');
});

test('stay and get around: hotels carry dates and ages, islands get no train links, moped note where common', () => {
  const trip = { d1: '2027-02-10', d2: '2027-02-17', rt: true, party: { adults: 2, kids: [{ age: 5 }, { age: 1 }] } };
  const agp = core.stayAndGetAround(data.byCode.AGP, trip);
  assert.ok(agp.stay[0][1].includes('checkin=2027-02-10') && agp.stay[0][1].includes('age=5&age=1'));
  assert.ok(agp.trains.links.some(l => l[0].startsWith('Renfe')));
  assert.deepEqual(agp.wheels.apps, ['Bolt', 'Uber']);
  const tfs = core.stayAndGetAround(data.byCode.TFS, trip);
  assert.equal(tfs.city, 'Tenerife'); assert.match(tfs.trains.note, /No mainline passenger trains/); assert.equal(tfs.wheels.moped, true);
  const dps = core.stayAndGetAround(data.byCode.DPS, { ...trip, rt: false });
  assert.ok(dps.wheels.apps.includes('Grab') && dps.wheels.moped);
  assert.ok(!dps.stay[0][1].includes('checkin'));
  const goa = core.stayAndGetAround(data.byCode.GOI, trip).trains, gn = goa.links.map(l => l[0]);
  assert.ok(gn.includes('IRCTC (official)') && gn.includes('redBus') && gn.includes('FlixBus India'));
  assert.ok(!gn.includes('Omio') && /IRCTC/.test(goa.note));
  const agpN = core.stayAndGetAround(data.byCode.AGP, trip).trains.links.map(l => l[0]);
  assert.ok(agpN.includes('Omio') && agpN.includes('FlixBus') && !agpN.includes('redBus'));
  assert.ok(!core.stayAndGetAround(data.byCode.DXB, trip).trains.note.startsWith('No mainline'));
});

test('lccFares matches feed airline names to the directory and keeps the cheapest', () => {
  const ez = { n: 'easyJet' }, wz = { n: 'Wizz Air' }, fr = { n: 'Ryanair' };
  const off = (airline, minor, source = 'feed') => ({ source, airline, fare: { minor } });
  const r = core.lccFares([off('easyJet', 9000), off('easyJet', 7000), off('Wizz Air UK', 5000), off('Ryanair', 4000, 'web'), off('Jet2.com', 3000)], [{ a: ez }, { a: wz }, { a: fr }]);
  assert.deepStrictEqual(r.map(x => [x.a.n, x.o.fare.minor]), [['Wizz Air', 5000], ['easyJet', 7000]]);
});

test('fareAge says when a fare was last seen and flags old ones', () => {
  const K = require('../js/core.js');
  assert.deepEqual(K.fareAge('2026-12-17', '2026-12-17'), { days: 0, date: '2026-12-17', text: 'seen today', stale: false });
  assert.equal(K.fareAge('2026-12-16', '2026-12-17').text, 'seen yesterday');
  const old = K.fareAge('2026-12-10', '2026-12-17');
  assert.equal(old.days, 7); assert.equal(old.stale, true);
  assert.equal(K.fareAge('', '2026-12-17'), null);
  assert.equal(K.fareAge('2026-12-20', '2026-12-17').days, 0);
});
