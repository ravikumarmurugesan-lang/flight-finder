// Holiday Flight Finder UI. Pure logic lives in core.js; reference data in data.js.
{
const D = window.FFDATA, K = window.FFCORE;
const { CLIM, CONT, C, byIso, ALL, byCode, CITY, CURS, CURBY, AIR, ALN, EXPERIENCES } = D;
// Destination regions offered in the form: every continent, or anywhere in the world.
const DCN = { ANY: 'Anywhere in the world', ...CONT };
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Scrolling to something first switches to the view (and trip tab) that holds it.
const scrollTo = el => {
  if (!el) return;
  const v = el.closest('[data-view]'), t = el.closest('[data-tab]');
  if (v && window.goView) window.goView(v.dataset.view, t ? t.dataset.tab : (el.id === 'offerS' ? 'flights' : null));
  if (v && v.dataset.view !== 'search' && (el.id === 'offerS' || el.id === 'results' || el.id === 'planS')) { window.scrollTo({ top: 0, behavior: 'auto' }); return; }
  el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' });
};
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = n => { const d = today(); d.setDate(d.getDate() + n); return K.ymd(d); };
const cityOf = c => CITY[c] || c;
const todayYmd = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
// "seen today" / "seen 5 days ago · may have changed": when a real search last saw the fare.
const ageTag = f => { const g = K.fareAge(f, todayYmd()); return g ? `<span class="age${g.stale ? ' old' : ''}" title="Last seen by a real search on ${g.date}">${g.text}${g.stale ? ' · may have changed' : ''}</span>` : ''; };
const timeStr = iso => { try { return new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const fmtD = s => K.DAY.test(s || '') ? new Date(s + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : (s || '');
const monthName = s => K.DAY.test(s || '') ? new Date(s + 'T00:00').toLocaleDateString(undefined, { month: 'long' }) : '';

// ---------------- State ----------------
const KEY = 'ff-state-v2';
const DEF = { pp: '', ppx: [], mode: 'discover', oc: 'DE', oa: 'FRA', near: [], rmode: 'cont', dc: 'ANY', xc: 'CY', xa: 'LCA', exp: ['beach'], trip: 'rt', d1: addDays(0), d2: addDays(7), hol: '', datesSet: false, adults: 2, kids: [], cab: 'economy', bud: '', scope: 'flights', cur: '', prio: 'value', bags: 0, maxh: '', nonstop: false, seats: false, sort: 'value' };
let st = { ...DEF };
const FRESH = (() => { try { return !localStorage.getItem(KEY); } catch (e) { return false; } })();
try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && typeof s === 'object') st = { ...st, ...s }; } catch (e) {}
// Dates start from today unless the visitor picked their own (holiday chip or date field) and they are still ahead.
if (!st.datesSet || !K.DAY.test(st.d1) || st.d1 < K.ymd(today())) { st.d1 = addDays(0); st.d2 = addDays(7); st.hol = ''; st.datesSet = false; }
// Deep links from the guide pages, e.g. ?from=FRA&to=LCA&plan=1 or ?region=EU&exp=beach&d1=2027-01-10
const QP = new URLSearchParams(location.search);
const DEEP = ['from', 'to', 'region', 'exp', 'd1'].some(k => QP.has(k));
// A first-time visitor whose location we can't work out chooses their airport: we never assume one.
// 'locating' while the lookup runs, 'need' if it found nothing, '' once an airport is known.
// fromOk: the starting airport is known (found, chosen or in the link). States saved before this flag existed count as known.
if (st.fromOk === undefined) st.fromOk = !FRESH;
if (QP.has('from')) st.fromOk = true;
let needFrom = !st.fromOk ? 'locating' : '', regionTouched = false;
(() => {
  const up = k => (QP.get(k) || '').toUpperCase(), f = up('from'), t = up('to'), r = up('region'), d1 = QP.get('d1') || '', d2 = QP.get('d2') || '';
  if (byCode[f] && f !== 'HHN') { st.oa = f; st.oc = byCode[f].iso; st.near = []; st.cur = CURBY[st.oc] || st.cur; }
  if (byCode[t] && t !== st.oa) { st.mode = 'direct'; st.xa = t; st.xc = byCode[t].iso; }
  else if (DCN[r]) { st.mode = 'discover'; st.rmode = 'cont'; st.dc = r; }
  else if (byIso[r]) { st.mode = 'discover'; st.rmode = 'country'; st.dc = r; }
  if (QP.has('pp')) { const l = up('pp').split(',').filter(x => /^[A-Z]{2}$/.test(x)); if (l.length) { st.pp = l[0]; st.ppx = l.slice(1, 4); } }
  if (QP.has('exp')) st.exp = QP.get('exp').split(',').filter(x => EXPERIENCES.some(y => y[0] === x && y[2] !== ''));
  if (K.DAY.test(d1) && d1 >= K.ymd(today())) { st.d1 = d1; st.hol = ''; st.datesSet = true; st.trip = 'rt'; st.d2 = K.DAY.test(d2) && d2 > d1 ? d2 : K.addDaysStr(d1, 7); }
})();
if (!byIso[st.oc]) st.oc = 'DE';
// Only names-free trip details are stored (no personal data is collected at all).
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
const rt = () => st.trip === 'rt';
let party = K.validateParty({ adults: st.adults, kids: st.kids }).party, partyMsgs = [];
const syncParty = () => { const v = K.validateParty({ adults: st.adults, kids: st.kids }); party = v.party; partyMsgs = v.msgs; st.adults = party.adults; st.kids = party.kids; };
const tripObj = () => ({ d1: st.d1, d2: st.d2, rt: rt(), cab: st.cab, party });
const origin = () => byCode[st.oa];
const routeTo = a => ({ from: origin(), to: a });
const budgetMinor = () => { const m = K.toMinor(st.bud, st.cur); return m && m > 0 ? m : null; };

// ---------------- Providers ----------------
const PRICE_API = (typeof window.PRICE_API === 'string' ? window.PRICE_API : '').replace(/\/$/, '');
const PROD = /(^|\.)holidayflightfinder\.com$/.test(location.hostname);
const demoAllowed = () => !PROD && new URLSearchParams(location.search).get('demo') === '1';
let FX = null, sampleFn = null, canWeb = false;
const provider = () => FX ? 'demo' : PRICE_API ? 'feed' : disc.web ? 'web' : 'none';
const CAP = {
  none: { party: false, refresh: false },
  feed: { party: false, refresh: false, label: 'Aviasales (Travelpayouts fare data)' },
  web: { party: false, refresh: false, label: 'web sources found by Claude' },
  demo: { party: true, refresh: true, label: 'demo fixture' }
};

// Discovery: cheapest + popular destinations for the current origin/dates
let disc = { key: '', state: 'idle', cheapest: [], popular: [], checkedAt: '', approx: false, web: false, error: '' };
let discAbort = null, discTimer = 0;
const discKey = () => [K.originCodes(st).join(','), st.d1, rt() ? st.d2 : '', st.cur, st.mode, st.rmode, st.dc, st.xa].join('|');
const destPool = () => {
  const o = new Set(K.originCodes(st));
  if (st.mode === 'direct') return byCode[st.xa] && !o.has(st.xa) ? [byCode[st.xa]] : [];
  // A continent search leaves out the home country and anything closer than 300 km (not a flying holiday).
  const home = origin(), list = st.rmode === 'cont' ? ALL.filter(a => (st.dc === 'ANY' || a.cont === st.dc) && a.iso !== home.iso) : (byIso[st.dc] ? byIso[st.dc].ap : []);
  return list.filter(a => !o.has(a.c) && a.c !== 'HHN' && K.km(home, a) >= 300);
};
function feedQ(extra) {
  const q = new URLSearchParams({ origins: K.originCodes(st).join(','), d1: st.d1, cur: st.cur.toLowerCase() });
  if (rt()) q.set('d2', st.d2);
  for (const [k, v] of Object.entries(extra || {})) if (v) q.set(k, v);
  return q;
}
async function loadDiscovery(force) {
  const key = discKey();
  if (!force && key === disc.key && disc.state !== 'idle') return;
  discAbort?.abort();
  const p = provider();
  if (p === 'none' || (p === 'web' && !force)) { if (p === 'none') disc = { ...disc, key, state: 'none', cheapest: [], popular: [] }; renderResults(); return; }
  disc = { ...disc, key, state: 'loading' }; renderResults();
  const ac = discAbort = new AbortController();
  try {
    let j;
    if (p === 'demo') j = { ...FX.discover(st.cur), checkedAt: new Date().toISOString(), approx: false };
    else if (p === 'feed') {
      const r = await fetch(PRICE_API + '/discover?' + feedQ({ dests: (l => l.length <= 150 ? l.join(',') : '')([...new Set(destPool().map(a => a.c))]) }), { signal: ac.signal });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(body.error || 'http_' + r.status), { code: body.error });
      j = body;
    } else j = await webDiscover(ac.signal);
    if (discKey() !== key) return; // a newer search replaced this one
    disc = { ...disc, key, state: 'ok', cheapest: j.cheapest || [], popular: j.popular || [], checkedAt: j.checkedAt || new Date().toISOString(), approx: !!j.approx, sources: j.sources || [], error: '' };
  } catch (e) {
    if (e.name === 'AbortError' || discKey() !== key) return;
    disc = { ...disc, key, state: 'error', cheapest: [], popular: [], error: e.code || e.message || 'error' };
  }
  renderResults();
}
const priceFor = a => {
  const hit = typeof cachedFor === 'function' ? cachedFor(a.c) : null;
  if (hit && (disc.state !== 'ok' || !disc.cheapest.some(x => x.destAirport === a.c))) {
    const b = K.bySource(hit.offers)[0];
    if (b) return { perAdultMinor: b.fare.minor, stops: b.stops, durMin: b.durMin, airline: b.airline, link: null, foundAt: b.foundAt || '', src: b.channel, srcUrl: b.link };
  }
  if (disc.state !== 'ok') return null;
  const r = disc.cheapest.find(x => x.destAirport === a.c) || disc.cheapest.find(x => !x.destAirport && x.dest === cityOf(a.c));
  if (!r) return null;
  const minor = K.toMinor(r.price, st.cur);
  return minor ? { perAdultMinor: minor, stops: K.numOrNull(r.stops), durMin: +r.durMin || null, airline: r.airlineName || r.airline || '', link: K.safeUrl(r.link), dep: r.dep, ret: r.ret, foundAt: r.foundAt || '', src: r.sourceName || '', srcUrl: K.httpsUrl(r.sourceUrl || '') } : null;
};

// Claude web search (only when this page runs inside Claude and the visitor asks)
(async () => {
  try {
    const c = window.claude; if (!c?.use) return;
    const sm = await c.use('sample'); if (!sm) return;
    const lim = await sm.limits?.(); if (!lim?.webSearch) return;
    sampleFn = sm; canWeb = true; renderResults(); if (st.mode === 'direct' && st.xa) { offDest = st.xa; $('offerS').hidden = false; } if (offDest) loadOffers();
  } catch (e) {}
})();
const ask = async (prompt, signal) => {
  const r = await sampleFn(prompt, { webSearch: true, modelTier: 'default', signal, cache: true });
  const m = String(r.text || '').match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]) : {};
};
async function webDiscover(signal) {
  const o = origin(), pool = scored().slice(0, 10).map(c => c.a);
  const prompt = `You are a careful flight fare researcher. Use web search. Never invent a price: only report prices you actually found on a page, with that page's https URL.
Departure airport(s): ${K.originCodes(st).join(', ')} (${o.city}).
Dates: depart ${st.d1}${rt() ? ', return ' + st.d2 : ', one way'}. Cabin: ${st.cab}. Currency: ${st.cur}.
1) For each of these destination airports, find the lowest fare you can see for ONE ADULT for these dates (or say nothing if none found): ${pool.map(a => a.c + ' (' + a.city + ')').join(', ')}.
2) List up to 6 destinations that sources describe as popular or trending from ${o.city} in ${monthName(st.d1)}, each with the source.
Reply with ONLY JSON: {"fares":[{"destination":"IATA","airline":"name","price":123,"stops":0,"duration":"4h 30m","sourceName":"site","sourceUrl":"https://..."}],"popular":[{"destination":"IATA","note":"short reason from source","sourceName":"site","sourceUrl":"https://..."}]}`;
  const j = await ask(prompt, signal);
  const dur = t => { const m = String(t || '').match(/(\d+)\s*h(?:\D+(\d+))?/i); return m ? (+m[1]) * 60 + (+(m[2] || 0)) : null; };
  const fares = (Array.isArray(j.fares) ? j.fares : []).filter(f => byCode[String(f.destination || '').toUpperCase()] && +f.price > 0 && K.httpsUrl(f.sourceUrl));
  const best = new Map();
  for (const f of fares.sort((a, b) => a.price - b.price)) { const c = String(f.destination).toUpperCase(); if (!best.has(c)) best.set(c, { destAirport: c, dest: c, price: f.price, stops: f.stops, durMin: dur(f.duration), airlineName: String(f.airline || ''), sourceName: String(f.sourceName || ''), sourceUrl: f.sourceUrl }); }
  const popular = (Array.isArray(j.popular) ? j.popular : []).filter(p => byCode[String(p.destination || '').toUpperCase()] && K.httpsUrl(p.sourceUrl)).slice(0, 6)
    .map((p, i) => ({ rank: i + 1, destAirport: String(p.destination).toUpperCase(), dest: String(p.destination).toUpperCase(), note: String(p.note || ''), sourceName: String(p.sourceName || ''), sourceUrl: p.sourceUrl }));
  return { cheapest: [...best.values()], popular, checkedAt: new Date().toISOString() };
}

// ---------------- Wizard ----------------
const kidAgeOpts = () => ['<option value="0">Under 1</option><option value="1">1</option>', ...Array.from({ length: 16 }, (_, i) => `<option value="${i + 2}">${i + 2}</option>`)].join('');
function fillStatic() {
  $('oc').innerHTML = C.map(c => `<option value="${c.iso}">${esc(c.name)}</option>`).join('');
  $('xc').innerHTML = C.map(c => `<option value="${c.iso}">${esc(c.name)}</option>`).join('');
  $('pax').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<option>${n}</option>`).join('');
  $('bags').innerHTML = Array.from({ length: 10 }, (_, i) => `<option value="${i}">${i === 0 ? 'None, cabin bags only' : i + ' bag' + (i > 1 ? 's' : '')}</option>`).join('');
  const curName = c => { try { return new Intl.DisplayNames(undefined, { type: 'currency' }).of(c); } catch (e) { return c; } };
  const curOpts = [...CURS].sort().map(c => `<option value="${c}">${c} · ${esc(curName(c))}</option>`).join('');
  $('cur').innerHTML = curOpts; $('cur2').innerHTML = curOpts;
  const sym = c => { try { return (new Intl.NumberFormat(undefined, { style: 'currency', currency: c }).formatToParts(0).find(x => x.type === 'currency') || {}).value || ''; } catch (e) { return ''; } };
  $('curTop').innerHTML = [...CURS].sort().map(c => { const y = sym(c); return `<option value="${c}" title="${esc(curName(c))}">${c}${y && y !== c ? ' ' + esc(y) : ''}</option>`; }).join('');
  $('exp').innerHTML = EXPERIENCES.map(([k, n]) => `<button type="button" data-e="${k}" aria-pressed="false">${esc(n)}</button>`).join('');
}
function fillOA() {
  const c = byIso[st.oc];
  $('oa').innerHTML = c.ap.map(a => `<option value="${a.c}">${esc(a.city)} (${a.c})</option>`).join('');
  if (!c.ap.some(a => a.c === st.oa)) { st.oa = c.ap[0].c; st.near = []; }
  $('oa').value = st.oa;
  const near = K.nearbyAirports(ALL, st.oa, 250);
  st.near = (st.near || []).filter(c => near.some(a => a.c === c));
  $('nearW').hidden = !near.length;
  $('near').innerHTML = near.map(a => `<label class="chk"><input type="checkbox" value="${a.c}" ${st.near.includes(a.c) ? 'checked' : ''}> ${esc(a.city)} (${a.c}) · ${a.km} km from ${esc(origin().city)}${a.c === 'HHN' ? ': a separate airport about 2 hours by road from Frankfurt' : ''}</label>`).join('');
}
function fillDC() {
  if (st.rmode === 'cont') { $('dcL').firstChild.textContent = 'Continent'; $('dc').innerHTML = Object.entries(DCN).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); if (!DCN[st.dc]) st.dc = 'ANY'; }
  else { $('dcL').firstChild.textContent = 'Country'; $('dc').innerHTML = C.map(c => `<option value="${c.iso}">${esc(c.name)}</option>`).join(''); if (!byIso[st.dc]) st.dc = 'ES'; }
  $('dc').value = st.dc;
}
function fillXA() {
  if (!byIso[st.xc]) st.xc = 'CY';
  const list = byIso[st.xc].ap.filter(a => a.c !== st.oa);
  $('xa').innerHTML = list.map(a => `<option value="${a.c}">${esc(a.city)} (${a.c})</option>`).join('');
  if (!list.some(a => a.c === st.xa)) st.xa = list[0] ? list[0].c : '';
  $('xa').value = st.xa; $('xc').value = st.xc;
}
function renderKids() {
  $('kids').innerHTML = st.kids.map((k, i) => `<div class="kid"><label>Child ${i + 1} age<select data-k="${i}" data-f="age">${kidAgeOpts()}</select></label>${k.age < 2 ? `<label>Seat<select data-k="${i}" data-f="seat"><option value="0">On a lap</option><option value="1">Own seat</option></select></label>` : ''}<button type="button" class="btn swap" data-rm="${i}" aria-label="Remove child ${i + 1}">Remove</button></div>`).join('');
  st.kids.forEach((k, i) => { const a = $('kids').querySelector(`[data-k="${i}"][data-f=age]`); a.value = k.age; const s = $('kids').querySelector(`[data-k="${i}"][data-f=seat]`); if (s) s.value = k.seat ? '1' : '0'; });
  $('addKid').hidden = st.adults + st.kids.length >= 9;
  $('paxMsg').textContent = partyMsgs.join(' ') + (st.kids.some(k => k.age >= 12) ? ' Children 12 and over usually pay the adult fare.' : '');
}
function syncForm() {
  syncParty();
  if (!st.cur) st.cur = CURBY[st.oc] || 'EUR';
  for (const k of ['trip', 'd1', 'd2', 'cab', 'cur', 'maxh', 'sort']) $(k).value = st[k];
  $('cur2').value = st.cur; $('curTop').value = st.cur; if (passports.length) fillNat();
  $('pax').value = st.adults; $('bags').value = st.bags; $('bud').value = st.bud;
  $('nonstop').checked = !!st.nonstop; $('seats').checked = !!st.seats;
  $('oc').value = st.oc;
  $('mCont').setAttribute('aria-pressed', st.rmode === 'cont'); $('mCountry').setAttribute('aria-pressed', st.rmode === 'country');
  $('discW').hidden = st.mode !== 'discover'; $('dirW').hidden = st.mode !== 'direct';
  $('l2').textContent = st.mode === 'discover' ? 'Where would you like to go?' : 'Where are you going?';
  for (const b of $('exp').children) b.setAttribute('aria-pressed', st.exp.includes(b.dataset.e));
  $('expNote').textContent = `Places are matched to your travel month (${K.MONTHS[travelMonth() - 1]}): beach, pool and warm-weather picks need typical warm days then, snow picks need winter. Weather is a long-term average, not a forecast.`;
  for (const b of document.querySelectorAll('[data-scope]')) b.setAttribute('aria-checked', b.dataset.scope === st.scope);
  for (const b of $('prio').children) b.setAttribute('aria-checked', b.dataset.p === st.prio);
  $('d2L').style.display = rt() ? '' : 'none'; $('d1').min = K.ymd(today()); $('d2').min = st.d1;
  const n = rt() ? K.nightsBetween(st.d1, st.d2) : null;
  $('nightsHint').textContent = n != null ? `${n} night${n === 1 ? '' : 's'} away.` : '';
  $('holSrc').innerHTML = st.oc === 'DE' ? 'Official school-holiday dates for each German state: <a href="https://www.kmk.org/service/ferien.html" target="_blank" rel="noopener">KMK Ferienkalender ↗</a>' : 'Holiday windows are typical dates only. Check your school calendar and enter your own dates if they differ.';
  renderKids(); renderHol();
}

// Holiday windows (typical; exact dates vary by school and region)
const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); };
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const nice = d => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function holidays() {
  const t = today(), y = t.getFullYear(), south = origin() && origin().la < -10;
  const next = f => { let r = f(y); if (r[0] < t) r = f(y + 1); return r; };
  return [
    ['xmas', 'Christmas', next(Y => [new Date(Y, 11, 21), new Date(Y + 1, 0, 3)])],
    ['easter', 'Easter', next(Y => { const E = easter(Y); return [plus(E, -9), plus(E, 8)]; })],
    ['summer', 'Summer', south ? next(Y => [new Date(Y, 11, 18), new Date(Y + 1, 0, 25)]) : next(Y => [new Date(Y, 6, 18), new Date(Y, 7, 15)])],
    ['autumn', 'Autumn half-term', south ? next(Y => [new Date(Y, 3, 5), new Date(Y, 3, 19)]) : next(Y => [new Date(Y, 9, 17), new Date(Y, 9, 31)])]
  ];
}
const renderHol = () => { $('hol').innerHTML = holidays().map(([k, n, [a, b]]) => `<button type="button" data-h="${k}" aria-pressed="${st.hol === k && st.d1 === K.ymd(a)}">${n} · ${nice(a)} – ${nice(b)}</button>`).join(''); };
const holName = () => { const h = holidays().find(x => x[0] === st.hol && K.ymd(x[2][0]) === st.d1); return h ? h[1] : ''; };

let step = 0; const NSTEP = 5;
function showStep(n, focus) {
  step = Math.max(0, Math.min(NSTEP, n));
  for (const f of document.querySelectorAll('.step')) f.hidden = +f.dataset.s !== step;
  $('prog').hidden = $('nav').hidden = step === 0;
  for (const b of $('prog').querySelectorAll('button')) { const k = +b.dataset.go; b.setAttribute('aria-current', k === step ? 'step' : 'false'); b.classList.toggle('done', k < step); }
  $('wNext').textContent = step === NSTEP ? 'Show my shortlist ✈' : 'Next →';
  $('wStep').textContent = 'Step ' + step + ' of ' + NSTEP;
  if (focus) document.querySelector(`.step[data-s="${step}"] legend`)?.focus();
}

// ---------------- Route map: the real great-circle route on a world map, zoomed to fit ----------------
// Land comes from img/world.svg (equirectangular, 1000×389, latitude 80°N to 60°S), loaded once and
// reused through <use>, so every map is small and takes the theme colours.
const RM = { W: 1000, H: 389, TOP: 80, BOT: -60 };
const rmX = lo => (lo + 180) / 360 * RM.W, rmY = la => (RM.TOP - Math.max(RM.BOT, Math.min(RM.TOP, la))) / (RM.TOP - RM.BOT) * RM.H;
let landState = '';
function loadLand(then) {
  if (landState === 'ok') return then && then();
  if (landState) return;
  landState = 'loading';
  const v = (document.querySelector('script[src*="app.js"]')?.src.split('?')[1]) || '';
  fetch('img/world.svg' + (v ? '?' + v : '')).then(r => r.text()).then(t => {
    const d = (t.match(/ d="([^"]+)"/g) || []).map(x => x.slice(4, -1)).join(' ');
    if (!d) throw new Error('no land');
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    s.innerHTML = `<defs><path id="rmLand" d="${d}"/></defs>`;
    document.body.appendChild(s); landState = 'ok'; refreshMaps();
  }).catch(() => { landState = 'error'; });
}
// Points along the great circle from a to b, longitudes unwrapped so the line never jumps across the map.
function gcPoints(a, b, n = 48) {
  const r = Math.PI / 180, v = p => [Math.cos(p.la * r) * Math.cos(p.lo * r), Math.cos(p.la * r) * Math.sin(p.lo * r), Math.sin(p.la * r)];
  const A = v(a), B = v(b), dot = Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])), w = Math.acos(dot);
  const out = []; let prev = a.lo;
  for (let i = 0; i <= n; i++) {
    const t = i / n, s1 = w ? Math.sin((1 - t) * w) / Math.sin(w) : 1 - t, s2 = w ? Math.sin(t * w) / Math.sin(w) : t;
    const x = s1 * A[0] + s2 * B[0], y = s1 * A[1] + s2 * B[1], z = s1 * A[2] + s2 * B[2];
    let lo = Math.atan2(y, x) / r; const la = Math.atan2(z, Math.hypot(x, y)) / r;
    while (lo - prev > 180) lo -= 360; while (lo - prev < -180) lo += 360; prev = lo;
    out.push([rmX(lo), rmY(la)]);
  }
  return out;
}
const rmPath = pts => 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L');
// o: origin airport; dests: [{ a, main }]; aspect: width/height of the drawing.
function routeMapSvg(o, dests, { aspect = 2.2, labels = true, note = '', px = 400 } = {}) {
  if (!o) return '';
  const main = dests.find(d => d.main), routes = dests.map(d => ({ ...d, pts: gcPoints(o, d.a, d.main ? 64 : 24) }));
  const all = [[rmX(o.lo), rmY(o.la)], ...routes.flatMap(r => r.pts)];
  let x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
  const pad = Math.max(14, (x1 - x0) * 0.12, (y1 - y0) * 0.18); x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  let w = Math.max(70, x1 - x0), h = Math.max(70 / aspect, y1 - y0);
  if (w / h < aspect) w = h * aspect; else h = w / aspect;
  const cx = (x0 + x1) / 2, cy = Math.min(RM.H - h / 2 + 30, Math.max(h / 2 - 30, (y0 + y1) / 2));
  const k = w / Math.max(200, px); // k: map units per screen pixel
  const topY = Math.min(...all.map(p => p[1])) - 26 * k, botY = Math.max(...all.map(p => p[1])) + 10 * k;
  let vy = cy - h / 2; if (topY < vy) vy = topY; else if (botY > vy + h) vy = Math.max(topY, botY - h);
  const vb = [cx - w / 2, vy, w, h];
  const land = landState === 'ok' ? [-1, 0, 1].map(i => `<use href="#rmLand" x="${i * RM.W}"/>`).join('') : '';
  const motion = !reduced();
  const lab = (x, y, t, cls) => `<text class="${cls}" x="${x.toFixed(1)}" y="${(y - 9 * k).toFixed(1)}" font-size="${(13 * k).toFixed(2)}">${esc(t)}</text>`;
  const minor = routes.filter(r => !r.main).map(r => { const e = r.pts[r.pts.length - 1];
    return `<path class="rmarc sub" d="${rmPath(r.pts)}" stroke-width="${(1.2 * k).toFixed(2)}"/><circle class="rmdot sub" cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="${(3 * k).toFixed(2)}"><title>${esc(r.a.city)}</title></circle>`; }).join('');
  let big = '';
  if (main) {
    const r = routes.find(x => x.main), d = rmPath(r.pts), e = r.pts[r.pts.length - 1];
    big = `<path class="rmarc track" d="${d}" stroke-width="${(2.4 * k).toFixed(2)}" stroke-dasharray="${(5 * k).toFixed(2)} ${(5 * k).toFixed(2)}"/>
      <path class="rmarc main${motion ? ' draw' : ''}" d="${d}" pathLength="1" stroke-width="${(3 * k).toFixed(2)}"/>
      <circle class="rmdot to" cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="${(6 * k).toFixed(2)}"/>
      ${motion ? `<g class="rmplane"><path d="M${-9 * k},0 L${9 * k},0 M${2 * k},0 L${-4 * k},${-7 * k} M${2 * k},0 L${-4 * k},${7 * k} M${-7 * k},0 L${-10 * k},${-4 * k} M${-7 * k},0 L${-10 * k},${4 * k}" stroke-width="${(2.6 * k).toFixed(2)}"/><animateMotion dur="5s" repeatCount="indefinite" rotate="auto" path="${d}"/></g>` : ''}
      ${labels ? lab(e[0], e[1], main.label || main.a.c, 'rmlab to') : ''}`;
  }
  const ox = rmX(o.lo), oy = rmY(o.la);
  return `<svg class="rmsvg" viewBox="${vb.map(n => n.toFixed(1)).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(main ? `Map of the route from ${o.city} to ${main.a.city}` : `Map of destinations from ${o.city}`)}">
    <rect class="rmsea" x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}"/><g class="rmland">${land}</g>${minor}${big}
    <circle class="rmdot from" cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="${(6 * k).toFixed(2)}"/>${labels ? lab(ox, oy, o.c, 'rmlab from') : ''}</svg>${note}`;
}
const fitAspect = (el, hpx) => Math.max(1.2, Math.min(9, (el.clientWidth || 360) / hpx));
const kmText = d => { const k = Math.round(d / 10) * 10; return k.toLocaleString() + ' km' + (['USD', 'GBP'].includes(st.cur) ? ' (' + (Math.round(d * 0.621371 / 10) * 10).toLocaleString() + ' mi)' : ''); };
function routeStats(o, a, durMin) {
  const d = K.km(o, a), t = durMin || K.estMinutes(d), w = wxCache[a.c];
  return [`<span>📏 ${esc(kmText(d))}</span>`, `<span>⏱ ${durMin ? K.fmtDur(t) + ' flight' : 'about ' + K.fmtDur(t) + ' if nonstop'}</span>`,
    w && w.state === 'ok' && w.now && w.now.tempC != null ? `<span>${esc(w.now.icon || '🌡')} ${Math.round(w.now.tempC)}°C in ${esc(a.city)} now</span>` : ''].join('');
}
const mapsToRefresh = new Set();
let rmResize = 0;
window.addEventListener('resize', () => { clearTimeout(rmResize); rmResize = setTimeout(refreshMaps, 200); });
function refreshMaps() { for (const f of mapsToRefresh) f(); }

// ---------------- Boarding-pass summary ----------------
const longDate = s => { const d = new Date(s + 'T00:00'); return [d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), d.getFullYear()]; };
function renderPass() {
  const o = origin(), cab = { economy: 'Economy', premiumeconomy: 'Premium economy', business: 'Business', first: 'First' }[st.cab];
  $('rTrip').textContent = `${rt() ? 'Return' : 'One way'} · ${cab}`;
  const hn = holName(); $('rHol').hidden = !hn; $('rHol').textContent = hn ? hn + ' holidays' : '';
  $('rFrom').textContent = K.originCodes(st).join('/'); $('rFromN').textContent = `${o.city}, ${o.country}`;
  if (st.mode === 'direct' && byCode[st.xa]) { const a = byCode[st.xa]; $('rTo').textContent = a.c; $('rToN').textContent = `${a.city}, ${a.country}`; }
  else { $('rTo').textContent = st.dc === 'ANY' ? '🌍' : st.dc; $('rToN').textContent = st.dc === 'ANY' ? 'Anywhere in the world' : 'Somewhere in ' + (st.rmode === 'cont' ? CONT[st.dc] : byIso[st.dc]?.name); }
  const [a, ay] = longDate(st.d1); $('rD1').textContent = a; $('rD1y').textContent = ay;
  $('rNw').style.visibility = $('rRet').style.visibility = rt() ? 'visible' : 'hidden';
  if (rt()) { const [b, by] = longDate(st.d2); $('rD2').textContent = b; $('rD2y').textContent = by; $('rNights').textContent = K.nightsBetween(st.d1, st.d2); }
  $('sWho').textContent = K.peopleOf(party) + (K.peopleOf(party) === 1 ? ' person' : ' people');
  $('sWho').title = K.partyText(party);
  const bm = budgetMinor(); $('sBud').textContent = bm ? K.fmtMinor(bm, st.cur) + (st.scope === 'holiday' ? ' holiday' : ' flights') : 'Not set';
  $('sBags').textContent = st.bags;
  renderRouteCard();
}
function renderRouteCard() {
  const el = $('rMap'), stats = $('rStats'), o = origin(); if (!el) return;
  if (needFrom || !o) { el.innerHTML = ''; stats.innerHTML = ''; return; }
  loadLand(); mapsToRefresh.add(renderRouteCard);
  const asp = fitAspect(el, innerWidth < 700 ? 120 : 130);
  if (st.mode === 'direct' && byCode[st.xa]) {
    const a = byCode[st.xa];
    el.innerHTML = routeMapSvg(o, [{ a, main: true }], { aspect: asp, px: el.clientWidth });
    stats.innerHTML = routeStats(o, a);
  } else {
    const seen = new Set(), pool = destPool().filter(a => !seen.has(a.city) && seen.add(a.city)).slice(0, 240);
    el.innerHTML = routeMapSvg(o, pool.map(a => ({ a })), { aspect: asp, px: el.clientWidth });
    stats.innerHTML = `<span>📍 ${pool.length} destination${pool.length === 1 ? '' : 's'} to compare</span>`;
  }
}

// ---------------- Candidates and ranking ----------------
let showAll = false; const cmp = new Set(); let offDest = '';
function candidates() {
  const o = origin();
  return destPool().map(a => { const d = K.km(o, a); return { a, distKm: d, estMin: K.estMinutes(d), price: priceFor(a) }; });
}
const travelMonth = () => K.DAY.test(st.d1 || '') ? +st.d1.slice(5, 7) : new Date().getMonth() + 1;
const prefs = () => ({ exp: st.exp, nonstop: st.nonstop, maxMin: st.maxh ? +st.maxh * 60 : null, month: travelMonth(), clim: CLIM, visaList: nats().length ? visaList : null });
const typHi = a => CLIM[a.c] ? CLIM[a.c].hi[travelMonth() - 1] : null;
const climText = a => { const h = typHi(a); return h == null ? '' : `typically ${h}°C in ${K.MONTHS[travelMonth() - 1]}${CLIM[a.c].wet.includes(travelMonth()) ? ', rainy season' : ''}`; };
const scored = () => K.scoreCandidates(candidates(), prefs());
const roughFamily = c => c.price ? c.price.perAdultMinor * K.seatsOf(party) : null;
const budgetOf = c => K.budgetCheck({ budgetMinor: budgetMinor(), scope: st.scope, familyTotal: null, roughEstimate: roughFamily(c) });
function sortList(list, by) {
  const p = c => c.price ? c.price.perAdultMinor : Infinity;
  if (by === 'cheap') return [...list].sort((a, b) => p(a) - p(b) || a.time - b.time);
  if (by === 'fast') return [...list].sort((a, b) => a.time - b.time);
  return [...list].sort((a, b) => b.fitScore - a.fitScore);
}
function compromise(c) {
  if (c.issues.length) return c.issues[0];
  if (!c.price) return disc.state === 'ok' ? 'No saved fare near your dates: check the live price' : 'Price not checked yet';
  if (c.price.stops > 0) return c.price.stops + ' stop' + (c.price.stops > 1 ? 's' : '') + ' on the checked fare';
  const b = budgetOf(c); if (b.state === 'maybe-over') return b.text;
  if (c.time > 300) return 'Long travel day with children';
  return 'Popular dates can sell out: check soon';
}

// ---------------- Rendering helpers ----------------
const m = v => K.fmtMinor(v, st.cur);
const TAGN = { b: 'Beach', c: 'City break', s: 'Sightseeing', n: 'Nature', p: 'Theme parks', w: 'Snow & winter' };
const tagsText = a => [...(a.tags || '')].map(t => TAGN[t]).filter(Boolean).join(' · ');
const weatherUrl = a => 'https://www.google.com/search?q=' + encodeURIComponent(`${a.city} average weather ${monthName(st.d1)}`);
function priceBlock(c, big) {
  if (c.price) {
    const rough = roughFamily(c), b = budgetOf(c), src = provider() === 'web' ? (c.price.src ? 'found on ' + c.price.src : 'found on the web') : provider() === 'demo' ? 'demo data' : 'recent Aviasales search';
    return `<div class="pb${big ? ' big' : ''}"><span class="qs ind">Indicative</span><b>${m(c.price.perAdultMinor)}</b><small>per adult · ${esc(src)}${c.price.foundAt ? ' · ' + ageTag(c.price.foundAt) : disc.checkedAt ? ' · checked ' + timeStr(disc.checkedAt) : ''}${disc.approx ? ' · nearby dates' : ''}</small>
      <small class="rough">Rough guide for ${K.seatsOf(party)} seat${K.seatsOf(party) > 1 ? 's' : ''}: ≈ ${m(rough)}. Not a quote: children's fares, bags and seats differ.</small>
      ${b.state !== 'none' ? `<small class="bud b-${b.state}">${esc(b.text)}</small>` : ''}</div>`;
  }
  const b = budgetOf(c);
  const gk = offKeyFor(c.a.c), na = disc.state === 'loading' || gapBusy.has(gk) ? 'Checking…' : disc.state === 'error' ? 'Prices unavailable right now' : disc.state === 'ok' ? 'No saved fare near your dates' : 'Price not checked';
  return `<div class="pb${big ? ' big' : ''}"><span class="qs na">${na}</span><a class="btn swap" href="${esc(K.LINKS.google(routeTo(c.a), tripObj()).url)}" target="_blank" rel="noopener">Check current price ↗</a>${b.state === 'unverifiable' ? `<small class="bud b-unverifiable">${esc(b.text)}</small>` : ''}</div>`;
}
const journeyText = c => c.actualTime
  ? `${c.stops === 0 ? 'Nonstop' : c.stops != null ? c.stops + ' stop' + (c.stops > 1 ? 's' : '') : ''} · ${K.fmtDur(c.time)} (checked fare)`
  : `About ${K.fmtDur(c.estMin)} flying if nonstop (distance estimate, not a schedule)`;
const BADGE = { fit: 'Best family fit', cheap: 'Lowest indicative fare', fast: 'Shortest journey' };
const badgeFor = (k, c) => k === 'fast' && !c.actualTime ? 'Shortest estimated flight' : BADGE[k];

function recCard({ c, badges }) {
  const a = c.a;
  return `<article class="rcard">
    <div class="rtop">${badges.map(b => `<span class="badge">${esc(badgeFor(b, c))}</span>`).join('')}</div>
    <h3>${esc(a.city)} <span class="code">${K.originCodes(st)[0]} → ${a.c}</span></h3>
    <p class="hint">${esc(a.country)}${tagsText(a) ? ' · ' + esc(tagsText(a)) : ''}${climText(a) ? ' · <span class="clim">' + esc(climText(a)) + '</span>' : ''} · ${esc(fmtD(st.d1))}${rt() ? ' – ' + esc(fmtD(st.d2)) + ' · ' + K.nightsBetween(st.d1, st.d2) + ' nights' : ''}</p>
    ${visaBadge(a)}
    ${priceBlock(c, true)}
    <ul class="why">${c.factors.slice(0, 3).map(f => `<li>${esc(f)}</li>`).join('')}</ul>
    <p class="comp"><b>Compromise:</b> ${esc(compromise(c))}</p>
    <div class="acts"><button type="button" class="btn go" data-off="${a.c}">Compare flight offers</button><button type="button" class="btn swap" data-plan="${a.c}">Plan the days</button><a class="wx" href="${esc(weatherUrl(a))}" target="_blank" rel="noopener">Typical ${esc(monthName(st.d1))} weather ↗</a></div>
  </article>`;
}
function destCard(c) {
  const a = c.a, on = cmp.has(a.c);
  return `<article class="dcard">
    <div class="dtop"><h3>${esc(a.city)} <span class="code">${a.c}</span></h3><label class="chk sm"><input type="checkbox" data-cmp="${a.c}" ${on ? 'checked' : ''} ${!on && cmp.size >= 3 ? 'disabled' : ''}> Compare</label></div>
    <p class="hint">${esc(a.country)}${tagsText(a) ? ' · ' + esc(tagsText(a)) : ''}${climText(a) ? ' · <span class="clim">' + esc(climText(a)) + '</span>' : ''}</p>
    ${visaBadge(a)}
    ${priceBlock(c)}
    <p class="jt">${esc(journeyText(c))}</p>
    <p class="reason"><b>Why:</b> ${esc(c.factors[0] || '')}</p>
    <p class="comp"><b>Compromise:</b> ${esc(compromise(c))}</p>
    <div class="acts"><button type="button" class="btn go" data-off="${a.c}">Compare flight offers</button><button type="button" class="btn swap" data-plan="${a.c}">Plan the days</button></div>
  </article>`;
}

function renderDState() {
  const p = provider(), el = $('dstate');
  let h = '';
  if (p === 'demo') h = `<span class="qs demo">Demo</span> ${esc(FX.label)}`;
  else if (disc.state === 'loading') h = '<span class="spin"></span>Checking recent fares…';
  else if (disc.state === 'ok') h = `<span class="qs ind">Indicative</span> ${p === 'web' ? 'Fares Claude found on the web just now, for one adult, each with its source.' : 'Fares that Aviasales users found recently, for one adult.'} Checked ${timeStr(disc.checkedAt)}${disc.approx ? '; no fares were saved for your exact dates, so some are for nearby dates' : ''}. Not a quote for your family: always confirm on the booking site.`;
  else if (disc.state === 'error') h = `<span class="qs na">Unavailable</span> The fare service isn't responding right now${disc.error === 'rate_limited' ? ' (too many requests)' : ''}. Destinations below are suggested without prices; every “Check current price” link still works.`;
  else h = `<span class="qs na">No prices</span> Prices aren't connected on this site yet, so suggestions use trip type and estimated flight time. Use “Check current price” for live fares.`;
  if (canWeb && p !== 'demo' && p !== 'feed' && disc.state !== 'loading') h += ` <button type="button" class="btn swap" id="webGo">${disc.state === 'ok' ? 'Search again' : 'Find fares with Claude (web search)'}</button>`;
  el.innerHTML = h;
  const w = $('webGo'); if (w) w.onclick = () => { disc.web = true; loadDiscovery(true); };
}

function renderShortlist(list) {
  const o = origin(), region = st.mode === 'direct' ? (byCode[st.xa]?.city || '') : st.rmode === 'cont' ? (st.dc === 'ANY' ? 'the world' : CONT[st.dc]) : byIso[st.dc]?.name;
  $('resH').textContent = needFrom ? 'Your shortlist' : st.mode === 'direct' ? `${o.city} to ${region}` : `Your shortlist: ${o.city} to ${region}`;
  $('resSub').textContent = `${K.partyText(party)} · ${fmtD(st.d1)}${rt() ? ' – ' + fmtD(st.d2) : ', one way'}${st.mode === 'discover' && st.exp.length ? ' · ' + st.exp.map(e => (EXPERIENCES.find(x => x[0] === e) || [])[1]).filter(Boolean).join(', ') : ''}${budgetMinor() ? ' · budget ' + m(budgetMinor()) + (st.scope === 'holiday' ? ' for the whole holiday' : ' for return flights') : ''}.`;
  if (!list.length) { $('short').innerHTML = '<div class="empty">No destinations in this area from your airport. Try another region.</div>'; return; }
  const picks = K.pickShortlist(list, prefs());
  let h = picks.map(recCard).join('');
  if (!list.some(c => c.price) && st.mode === 'discover') {
    const ev = K.LINKS.skyscanner({ from: o, to: { c: 'everywhere', city: 'everywhere' } }, tripObj()).url;
    h += `<article class="rcard ghost"><div class="rtop"><span class="badge muted">Lowest price</span></div><h3>Not checked</h3><p>We can't show which place is cheapest without a fare feed, and we won't guess.</p><div class="acts"><a class="btn swap" href="${esc(ev)}" target="_blank" rel="noopener">Cheapest places on Skyscanner ↗</a><a class="btn swap" href="https://www.google.com/travel/explore" target="_blank" rel="noopener">Google Travel Explore ↗</a></div></article>`;
  }
  $('short').innerHTML = h;
}

function renderTrend() {
  const o = origin(), mon = monthName(st.d1);
  $('trendH').textContent = `Popular from ${o.city} in ${mon}`;
  const pop = disc.state === 'ok' ? disc.popular.filter(r => byCode[r.destAirport] || ALL.some(a => cityOf(a.c) === r.dest)) : [];
  if (!pop.length) {
    $('trendSub').textContent = disc.state === 'loading' ? 'Checking…' : provider() === 'none' ? 'Popular destinations appear here once the fare feed is connected. Until then, explore what people are booking:' : disc.state === 'error' ? 'Not available right now.' : 'No popularity data for these dates yet.';
    $('trend').innerHTML = provider() === 'none' || disc.state === 'error' ? `<div class="links"><a href="https://www.google.com/travel/explore" target="_blank" rel="noopener">Google Travel Explore ↗</a><a href="${esc(K.LINKS.skyscanner({ from: o, to: { c: 'everywhere', city: 'everywhere' } }, tripObj()).url)}" target="_blank" rel="noopener">Skyscanner “Everywhere” ↗</a></div>` : '';
    return;
  }
  $('trendSub').textContent = provider() === 'web' ? 'Destinations that sources describe as popular for this month. Each links to its source.' : provider() === 'demo' ? 'Demo data.' : `Ranked by how often Aviasales users searched these routes recently, with the lowest fare they found for one adult (indicative).`;
  $('trend').innerHTML = pop.slice(0, 8).map(r => {
    const a = byCode[r.destAirport] || ALL.find(x => cityOf(x.c) === r.dest), price = r.price ? K.toMinor(r.price, st.cur) : null;
    return `<div class="tcard"><span class="rank">#${r.rank}</span><div><b>${esc(a.city)}</b><small>${esc(a.country)}${r.note ? ' · ' + esc(r.note) : ''}</small>${price ? `<small>from ${m(price)} per adult (indicative)</small>` : ''}${r.sourceUrl && K.httpsUrl(r.sourceUrl) ? `<small><a href="${esc(K.httpsUrl(r.sourceUrl))}" target="_blank" rel="noopener">Source: ${esc(r.sourceName || 'link')} ↗</a></small>` : ''}</div><button type="button" class="btn swap" data-off="${a.c}">Offers</button></div>`;
  }).join('');
}

function renderCards(list) {
  const sorted = sortList(list, st.sort), n = showAll ? sorted.length : Math.min(6, sorted.length);
  $('destS').hidden = st.mode === 'direct';
  $('destH').textContent = `All destinations (${list.length})`;
  $('destSub').textContent = 'Tick up to three to compare side by side.';
  $('cards').innerHTML = sorted.slice(0, n).map(destCard).join('') || '<div class="empty">No destinations match.</div>';
  $('more').hidden = sorted.length <= 6; $('more').textContent = showAll ? 'Show fewer' : `Show all ${sorted.length} destinations`;
  $('cmpBar').hidden = cmp.size === 0; $('cmpTxt').textContent = `${cmp.size} of 3 selected`;
  $('cmpGo').disabled = cmp.size < 2;
}
function renderCompare(list) {
  const rows = list.filter(c => cmp.has(c.a.c));
  if (rows.length < 2 || !$('cmpOut').dataset.open) { $('cmpOut').innerHTML = ''; return; }
  const line = (label, f) => `<tr><th scope="row">${label}</th>${rows.map(c => `<td>${f(c)}</td>`).join('')}</tr>`;
  $('cmpOut').innerHTML = `<div class="tablewrap"><table class="ftab cmpt"><caption>Comparing ${rows.length} destinations</caption><thead><tr><td></td>${rows.map(c => `<th scope="col">${esc(c.a.city)} (${c.a.c})</th>`).join('')}</tr></thead><tbody>
    ${line('Fare', c => c.price ? `${m(c.price.perAdultMinor)} per adult <small>(indicative)</small>` : 'Not checked')}
    ${line('Rough family guide', c => c.price ? '≈ ' + m(roughFamily(c)) + ' <small>(not a quote)</small>' : '—')}
    ${line('Budget', c => esc(budgetOf(c).text || '—'))}
    ${line('Journey', c => esc(journeyText(c)))}
    ${line('Trip type', c => esc(tagsText(c.a) || '—'))}
    ${line('Why', c => esc(c.factors[0] || ''))}
    ${line('Compromise', c => esc(compromise(c)))}
    ${line('', c => `<button type="button" class="btn go" data-off="${c.a.c}">Compare flight offers</button>`)}
  </tbody></table></div>`;
}

// ---------------- Offers for one destination ----------------
// Prices start loading the moment a destination is chosen. Results are cached per route and dates,
// so going back to a destination shows its prices at once.
const offerProvider = () => FX ? 'demo' : PRICE_API ? 'feed' : canWeb ? 'web' : 'none';
const OFF_TTL = 30 * 60e3, offCache = new Map();
const offKeyFor = code => [code, K.originCodes(st).join(','), st.d1, rt() ? st.d2 : '', st.cur, st.cab, offerProvider()].join('|');
const offKey = () => offKeyFor(offDest);
let offState = { key: '', state: 'idle', offers: [], checkedAt: '', error: '', pending: [] }, offAbort = null, offTimer = 0;
const cachedFor = code => { const c = offCache.get(offKeyFor(code)); return c && Date.now() - c.at < OFF_TTL && c.offers.length ? c : null; };
async function openOffers(code) {
  offDest = code; $('offerS').hidden = false;
  renderSites(); await loadOffers(); scrollTo($('offerS'));
}
const WEB_GROUPS = [
  ['Comparison sites', 'Google Flights, Skyscanner, Kayak and Momondo'],
  ['Travel agencies', 'Kiwi.com, Expedia, Trip.com, Booking.com, eDreams or Opodo, and lastminute.com'],
  ['Airlines', 'the websites of airlines that fly this route (for example national and low-cost airlines)']
];
async function loadOffers(force) {
  if (!offDest) return;
  const key = offKey(), p = offerProvider();
  if (!force && key === offState.key && offState.state !== 'idle') { renderOffers(); return; }
  const hit = !force && cachedFor(offDest);
  if (hit) { offState = { key, state: 'ok', offers: hit.offers, checkedAt: hit.checkedAt, error: '', pending: [] }; renderOffers(); renderResults(); return; }
  offAbort?.abort(); const ac = offAbort = new AbortController();
  offState = { key, state: p === 'none' ? 'none' : 'loading', offers: [], checkedAt: '', error: '', pending: p === 'web' ? WEB_GROUPS.map(g => g[0]) : [] }; renderOffers();
  if (p === 'none') return;
  const done = offers => {
    if (offKey() !== key) return;
    offState = { ...offState, state: offState.pending.length ? 'partial' : 'ok', offers, checkedAt: new Date().toISOString() };
    if (!offState.pending.length) offCache.set(key, { at: Date.now(), offers, checkedAt: offState.checkedAt });
    renderOffers(); renderResults();
  };
  try {
    if (p === 'demo') { offState.pending = []; done(FX.offers(st.cur).filter(o => o.destAirport === offDest && K.originCodes(st).includes(o.originAirport) && o.dep === st.d1 && (!rt() || o.ret === st.d2))); return; }
    if (p === 'feed') {
      const r = await fetch(PRICE_API + '/prices?' + feedQ({ dest: offDest }), { signal: ac.signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || 'http'), { code: j.error });
      offState.pending = [];
      done((j.offers || []).map(f => ({ ...K.normalizeFeedOffer(f, st.cur), approx: !!j.approx })));
      return;
    }
    // web: three searches in parallel; each group's prices appear as soon as it finishes
    let acc = [], failed = 0;
    await Promise.all(WEB_GROUPS.map(async ([name, sources]) => {
      try { const got = await webOffers(sources, ac.signal); if (offKey() !== key) return; acc = acc.concat(got); }
      catch (e) { if (e.name === 'AbortError') throw e; failed++; }
      offState.pending = offState.pending.filter(x => x !== name);
      done(acc);
    }));
    if (offKey() === key && failed === WEB_GROUPS.length) throw Object.assign(new Error('web'), { code: 'web_failed' });
  } catch (e) {
    if (e.name === 'AbortError' || offKey() !== key) return;
    offState = { key, state: 'error', offers: [], checkedAt: '', error: e.code || e.message, pending: [] };
    renderOffers();
  }
}
// Stay and get around: hotel, train, car, ride-app and scooter options for a destination (links only).
function renderAround(el, a) {
  if (!el) return; if (!a) { el.innerHTML = ''; return; }
  const g = K.stayAndGetAround(a, tripObj()), L = ([n, u, note]) => `<a href="${esc(u)}" target="_blank" rel="noopener"><b>${esc(n)} ↗</b><small>${esc(note)}</small></a>`;
  const w = g.wheels;
  el.innerHTML = `<h3>Stay and get around in ${esc(g.city)}</h3>
    <p class="hint">Searches open on each site with your trip filled in where the site allows. These sites don't share prices with us, so none are shown here.</p>
    <div class="agrid">
      <div class="acol"><h4><span aria-hidden="true">🏨</span> Stay</h4>${g.stay.map(L).join('')}</div>
      <div class="acol"><h4><span aria-hidden="true">🚆</span> Trains and buses</h4><p>${esc(g.trains.note)}</p>${g.trains.links.map(L).join('')}</div>
      <div class="acol"><h4><span aria-hidden="true">🛵</span> Scooters, bikes and cars</h4>${w.links.map(L).join('')}
        ${w.apps.length ? `<p>Ride apps used in ${esc(a.country)}: <b>${esc(w.apps.join(', '))}</b>. Check the app covers ${esc(g.city)}.</p>` : ''}
        ${w.moped ? `<p class="warn">Scooter and moped hire is common here. You usually need a motorbike licence (not just a car licence), helmets are a must, and many travel insurance policies don't cover scooter accidents: check yours first.${w.kids ? ' Not recommended with young children.' : ''}</p>` : `<p>E-scooter and bike-share apps run in many cities; availability varies, so check locally.</p>`}
      </div>
    </div>`;
}
// Low-cost airlines to check directly (links only: they don't share fares with us, and we don't scrape).
function renderLcc(a, r, t) {
  const o = origin(), seen = (offState.offers || []).filter(x => x.lowCost).map(x => x.airline);
  const list = K.lowCostFor(AIR, o, a, seen);
  if (!list.length) { $('lcc').innerHTML = ''; return; }
  const item = ({ a: al, why }) => { const l = K.lccLink(al.w, r, t);
    return `<a href="${esc(l.url)}" target="_blank" rel="noopener"><b>${esc(al.n)} ↗</b><small>${esc(al.cn)}${fareOf.has(al) ? ` · <span class="tag lc">recent fare ${esc(m(fareOf.get(al).fare.minor))}</span>` : why === 'seen' ? ' · <span class="tag lc">in recent fares for this route</span>' : ''}</small><small class="${l.filled ? 'fill' : ''}">${l.filled ? 'Opens with your route and dates' + (l.reenter.length ? '; re-enter ' + esc(l.reenter.join(', ')) : '') : 'Opens the airline’s homepage: enter your trip there'}</small></a>`; };
  const fares = K.lccFares(offState.offers, list), fareOf = new Map(fares.map(f => [f.a, f.o]));
  const fd = o => o.dep ? fmtD(o.dep) + (o.ret ? ' – ' + fmtD(o.ret) : '') : '';
  const strip = fares.length ? `<div class="lfares"><b>Recent fares from these airlines</b><small>Found by Aviasales users, for one adult, not a quote for your party. Prices change quickly.</small><div class="lfrow">${fares.map(({ a: al, o: f }) => `<a href="${esc(f.link || K.LINKS.aviasales(r, t).url)}" target="_blank" rel="sponsored noopener"><b>${esc(al.n)}</b><span class="lp">${esc(m(f.fare.minor))}</span><small>${esc(fd(f))}${f.stops === 0 ? ' · nonstop' : ''}</small><small>See on Aviasales ↗</small></a>`).join('')}</div></div>` : '';
  const top = list.filter(x => x.why !== 'region'), more = list.filter(x => x.why === 'region');
  const ends = [...new Set([o.country, a.country])].join(' or ');
  $('lcc').innerHTML = `<h3>Low-cost airlines: check them directly</h3>
    <p class="hint">Some low-cost airlines sell mainly on their own websites, so comparison sites can miss their fares. ${fares.length ? 'The airlines don\u2019t share prices with us directly; the fares below are ones Aviasales users found recently, and each airline\u2019s own search is linked underneath.' : 'They don\u2019t share prices with us, so we link to each airline\u2019s own search instead of showing a price.'} Not every airline flies ${esc(o.city)} to ${esc(a.city)}: their search shows if they do.</p>
    ${strip}${strip && top.length ? '<p class="hint">Or search each airline\u2019s own website:</p>' : ''}
    ${top.length ? `<div class="grp">${seen.length ? 'In recent fares for this route, ' : ''}based in ${esc(ends)}, or with large networks in ${esc([...new Set([CONT[o.cont], CONT[a.cont]])].join(' and '))}</div><div class="airs">${top.map(item).join('')}</div>` : ''}
    ${more.length ? `<details${top.length ? '' : ' open'}><summary>More low-cost airlines in ${esc([...new Set([CONT[o.cont], CONT[a.cont]])].join(' and '))} (${more.length})</summary><div class="airs">${more.map(item).join('')}</div></details>` : ''}`;
}
// Fill gaps: the broad search keeps one fare per destination and can miss some. For the places a
// visitor sees first that still have no fare, ask the route-by-route search (a few at a time).
const gapTried = new Set(), gapBusy = new Set(); let gapTimer = 0;
function fillGaps(codes) {
  if (offerProvider() !== 'feed' || disc.state !== 'ok') return;
  const todo = codes.filter(c => { const k = offKeyFor(c); return !gapTried.has(k) && !cachedFor(c) && !disc.cheapest.some(x => x.destAirport === c); }).slice(0, 8);
  if (!todo.length) return;
  for (const c of todo) { const k = offKeyFor(c); gapTried.add(k); gapBusy.add(k); }
  const run = async c => {
    const k = offKeyFor(c);
    try {
      const r = await fetch(PRICE_API + '/prices?' + feedQ({ dest: c }));
      const j = await r.json().catch(() => ({}));
      if (r.ok && (j.offers || []).length && offKeyFor(c) === k) offCache.set(k, { at: Date.now(), offers: j.offers.map(f => ({ ...K.normalizeFeedOffer(f, st.cur), approx: !!j.approx })), checkedAt: j.checkedAt || new Date().toISOString() });
    } catch (e) {}
    gapBusy.delete(k);
  };
  (async () => { const q = [...todo]; await Promise.all([0, 1].map(async () => { while (q.length) await run(q.shift()); })); renderResults(); })();
  renderResults();
}
// Fetch soon after the destination or dates change (debounced so typing doesn't start many searches)
const queueOffers = () => { clearTimeout(offTimer); offTimer = setTimeout(() => loadOffers(), 500); };
async function webOffers(sources, signal) {
  const a = byCode[offDest], o = origin();
  const j = await ask(`You are a careful flight fare researcher. Use web search. Never invent a price: only report prices you actually saw on a page, with that page's https URL.
Route: ${K.originCodes(st).join('/')} (${o.city}) to ${a.c} (${a.city}), ${rt() ? 'return' : 'one way'}, departing ${st.d1}${rt() ? ', returning ' + st.d2 : ''}. Cabin ${st.cab}. Currency ${st.cur}.
Check these sources: ${sources}. For EACH source where you find a price for this route, report the lowest price it shows for ONE ADULT.
If the price is for other dates than requested, say which dates in "pricedFor" (e.g. "any date in December" or "2026-12-22 to 2026-12-29").
Reply with ONLY JSON: {"fares":[{"sourceName":"site or airline","sourceUrl":"https://...","price":123,"airline":"name or empty","stops":0,"duration":"4h 30m","pricedFor":"dates the price is for","checkedBagIncluded":null}]}`, signal);
  const dur = t => { const mm = String(t || '').match(/(\d+)\s*h(?:\D+(\d+))?/i); return mm ? (+mm[1]) * 60 + (+(mm[2] || 0)) : null; };
  return (Array.isArray(j.fares) ? j.fares : []).filter(f => +f.price > 0 && K.httpsUrl(f.sourceUrl)).map(f => ({
    source: 'web', seller: String(f.sourceName || ''), channel: String(f.sourceName || 'web'), airline: String(f.airline || ''), pricedFor: String(f.pricedFor || ''),
    fare: { minor: K.toMinor(f.price, st.cur), basis: 'adult' }, bags: { included: f.checkedBagIncluded === true ? true : null, minor: null }, seats: { included: null, minor: null },
    stops: K.numOrNull(f.stops), durMin: dur(f.duration), link: K.httpsUrl(f.sourceUrl), itinerary: null, fareBundle: null, destAirport: offDest
  })).filter(f => f.fare.minor);
}
const extrasCell = (x, req) => !req ? '<small>Not requested</small>' : x.included === true ? 'Included' : x.minor != null ? m(x.minor) : '<small>Unknown</small>';
// ---------------- Live weather forecast (MET Norway, via the price helper; cached about an hour) ----------------
const wxCache = {};
async function loadWx(code) {
  if (!PRICE_API || FX || wxCache[code]) return;
  wxCache[code] = { state: 'loading' };
  try {
    const r = await fetch(PRICE_API + '/weather?code=' + encodeURIComponent(code));
    if (!r.ok) throw new Error(r.status);
    wxCache[code] = { state: 'ok', ...(await r.json()) };
  } catch (e) { wxCache[code] = { state: 'error' }; }
  if (offDest === code) { renderWx(byCode[code]); renderTripMap(); }
  if (planDest === code && !$('planS').hidden) renderPlan();
}
const wxFor = (code, date) => { const w = wxCache[code]; return w && w.state === 'ok' ? (w.days || []).find(d => d.date === date) || null : null; };
function renderTripMap() {
  const el = $('tripMap'), o = origin(), a = byCode[offDest]; if (!el) return;
  if (!o || !a) { el.innerHTML = ''; return; }
  loadLand(); mapsToRefresh.add(renderTripMap);
  const off = offState && offState.offers && offState.offers.length ? K.bySource(offState.offers)[0] : null;
  el.innerHTML = `<div class="tmwrap">${routeMapSvg(o, [{ a, main: true, label: a.c }], { aspect: fitAspect(el, innerWidth < 700 ? 170 : innerWidth >= 1600 ? 280 : 230), px: el.clientWidth })}</div>
    <p class="rmstats"><span class="rmends"><b>${esc(o.city)}</b> → <b>${esc(a.city)}</b>, ${esc(a.country)}</span>${routeStats(o, a, off && off.stops === 0 ? off.durMin : null)}</p>`;
}
function renderWx(a) {
  const el = $('wxNow'); if (!el) return;
  const w = wxCache[a.c];
  if (!w) { loadWx(a.c); el.innerHTML = ''; return; }
  if (w.state !== 'ok' || !w.days || !w.days.length) { el.innerHTML = ''; return; }
  const n = w.now || {}, inTrip = d => d >= st.d1 && d <= (rt() ? st.d2 : st.d1);
  const tripDays = w.days.filter(d => inTrip(d.date));
  const days = (tripDays.length ? tripDays : w.days).slice(0, 7);
  el.innerHTML = `<div class="wxhead"><b>${esc(a.city)} now</b> <span class="wxn">${esc(n.icon || '')} ${n.tempC != null ? Math.round(n.tempC) + '°C' : ''}</span> <span>${esc(n.text || '')}</span>
    <small>${tripDays.length ? 'Forecast for your trip' : 'Next days'} · updated ${esc(timeStr(w.updatedAt || w.checkedAt))}</small></div>
    <ol class="wxdays">${days.map(d => `<li class="${inTrip(d.date) ? 'in' : ''}"><small>${esc(fmtD(d.date))}</small><span aria-hidden="true">${esc(d.icon || '')}</span><b>${d.highC}°</b><small>${d.lowC}° · ${esc(d.text || '')}${d.rainMm >= 1 ? ' · ' + d.rainMm + ' mm' : ''}</small></li>`).join('')}</ol>
    <p class="hint">${tripDays.length ? '' : 'Your trip is beyond the forecast range, so plan on the typical weather for the month. '}Live forecast: <a href="https://www.met.no/en" target="_blank" rel="noopener">MET Norway</a> (CC BY 4.0).</p>`;
}

// ---------------- Live family price (Duffel via the price helper; a real airline search, so only on request) ----------------
const liveState = {};
const liveKey = a => [origin() ? origin().c : '', a.c, st.d1, rt() ? st.d2 : '', party.adults, party.kids.map(k => k.age).join('.'), st.cab].join('|');
const fmtCur = (v, cur) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(+v); } catch (e) { return cur + ' ' + Math.round(+v); } };
const hm = iso => String(iso || '').slice(11, 16);
const airlineSite = name => { const n = String(name || '').toLowerCase(); const x = D.AIR.find(z => z.n.toLowerCase() === n); return x ? 'https://www.' + x.w + '/' : ''; };
async function loadLive(a) {
  const k = liveKey(a); liveState[k] = { state: 'loading' }; renderLive(a);
  const q = new URLSearchParams({ origin: origin().c, dest: a.c, d1: st.d1, adults: party.adults, cabin: st.cab });
  if (rt()) q.set('d2', st.d2);
  if (party.kids.length) q.set('ages', party.kids.map(x => x.age).join(','));
  try {
    const r = await fetch(PRICE_API + '/live?' + q);
    const j = await r.json().catch(() => ({}));
    liveState[k] = r.ok ? { state: 'ok', ...j } : { state: r.status === 429 ? 'busy' : r.status === 503 ? 'off' : 'error' };
  } catch (e) { liveState[k] = { state: 'error' }; }
  if (offDest === a.c) renderLive(a);
}
let liveOn; // undefined until the price helper says whether live prices are set up (503 = not yet)
function renderLive(a) {
  const el = $('liveBox'); if (!el) return;
  if (!PRICE_API || FX || !origin() || liveState.off) { el.innerHTML = ''; return; }
  if (liveOn === undefined) { liveOn = null; fetch(PRICE_API + '/live').then(r => { liveOn = r.status !== 503 && r.status !== 404; }, () => { liveOn = false; }).then(() => { if (offDest) renderLive(byCode[offDest]); }); }
  if (!liveOn) { el.innerHTML = ''; return; }
  const k = liveKey(a), L = liveState[k], who = K.partyText(party), g = K.LINKS.google(routeTo(a), tripObj()).url;
  const head = `<h3>Live price for ${esc(who)}</h3>`;
  if (!L) { el.innerHTML = `${head}<p class="hint">Ask the airlines now for ${esc(origin().city)} → ${esc(a.city)}, ${esc(fmtD(st.d1))}${rt() ? ' – ' + esc(fmtD(st.d2)) : ''}: a real total for everyone, children's fares and taxes included.</p><button type="button" class="btn go" id="liveGo">Check live price now</button>`; $('liveGo').onclick = () => loadLive(a); return; }
  if (L.state === 'loading') { el.innerHTML = `${head}<p class="hint"><span class="spin"></span>Asking the airlines… this takes up to 20 seconds.</p>`; return; }
  if (L.state === 'off') { liveState.off = true; el.innerHTML = ''; return; }
  if (L.state !== 'ok') { el.innerHTML = `${head}<p class="hint">${L.state === 'busy' ? 'Too many live checks from here in the last hour. Try again later, or' : 'Live prices are unavailable right now.'} <a href="${esc(g)}" target="_blank" rel="noopener">Check on Google Flights ↗</a></p>`; return; }
  if (!L.offers || !L.offers.length) { el.innerHTML = `${head}<p class="hint">No airline returned a fare for these dates and travellers. <a href="${esc(g)}" target="_blank" rel="noopener">Check on Google Flights ↗</a></p>`; return; }
  const low = Math.min(...L.offers.map(o => +o.total));
  const sl = s => `${hm(s.dep)}→${hm(s.arr)} ${s.stops === 0 ? 'nonstop' : s.stops + ' stop' + (s.stops > 1 ? 's' : '') + (s.via.length ? ' via ' + s.via.join(', ') : '')}${s.durMin ? ' · ' + K.fmtDur(s.durMin) : ''}`;
  const bag = s => s.bags.checked > 0 ? `${s.bags.checked} checked bag${s.bags.checked > 1 ? 's' : ''} each` : s.bags.checked === 0 ? 'no checked bag' : '';
  el.innerHTML = `${head}${L.testMode ? '<p class="fmsg near"><b>Test data:</b> the live-price service is in test mode, so these fares are fictional.</p>' : ''}
  <div class="tablewrap"><table class="ftab live"><thead><tr><th>Airline</th><th>Total for ${esc(who)}</th><th>Flights</th><th>Bags &amp; rules</th><th></th></tr></thead><tbody>
  ${L.offers.map(o => { const site = airlineSite(o.airline); return `<tr class="${+o.total === low ? 'cheap' : ''}"><td><b>${esc(o.airline)}</b>${+o.total === low ? '<span class="tag h">Cheapest now</span>' : ''}<small>${esc(o.slices.map(s => s.flights.join('+')).join(' / '))}</small></td>
    <td class="p">${esc(fmtCur(o.total, o.currency))}<small>all travellers, taxes included</small></td>
    <td>${o.slices.map(s => `<small>${esc(sl(s))}</small>`).join('')}</td>
    <td><small>${esc([bag(o.slices[0]), o.slices[0].fareBrand, o.refundable === true ? 'refundable' : o.refundable === false ? 'non-refundable' : '', o.changeable === true ? 'changes allowed' : ''].filter(Boolean).join(' · ') || 'See airline')}</small></td>
    <td><a class="btn ${+o.total === low ? 'go' : 'swap'}" href="${esc(site || g)}" target="_blank" rel="noopener">${site ? 'Book with ' + esc(o.airline) : 'Find this flight'} ↗</a></td></tr>`; }).join('')}
  </tbody></table></div>
  <p class="hint"><span class="qs ok">Live</span> Priced by the airlines ${L.cached ? 'in the last 15 minutes' : 'just now'} (${esc(timeStr(L.checkedAt))}) via Duffel, for your whole party with children's ages. Fares can change until booked, and the airline's own site may differ slightly.${party.kids.some(x => x.age < 2) ? ' Babies under 2 are priced on a lap; a seat for them costs more.' : ''}</p>
  <p><button type="button" class="btn swap" id="liveAgain">Check again</button></p>`;
  $('liveAgain').onclick = () => loadLive(a);
}

function renderOffers() {
  if (!offDest) return;
  const a = byCode[offDest], r = routeTo(a), t = tripObj(), p = offerProvider();
  renderLcc(a, r, t); renderAround($('around'), a); renderWx(a); renderLive(a); renderTripMap();
  $('offH').textContent = `Flight offers: ${origin().city} → ${a.city}`;
  $('offPlan').dataset.plan = a.c; $('offPlan').textContent = `Plan the days in ${a.city}`;
  renderEntry(a);
  $('offSub').textContent = `${K.originCodes(st).join('/')} → ${a.c} · ${fmtD(st.d1)}${rt() ? ' – ' + fmtD(st.d2) : ', one way'} · ${K.partyText(party)} · ${st.bags} checked bag${st.bags == 1 ? '' : 's'}${st.seats ? ' · seat choice wanted' : ''}.`;
  const req = { bags: +st.bags, seats: !!st.seats };
  const pricedLabels = new Set((offState.offers || []).map(o => (K.siteLink(o.channel, o.link, r, t) || {}).label));
  const ALT = { google: 'Google Flights', skyscanner: 'Skyscanner', kayak: 'Kayak', kiwi: 'Kiwi.com', booking: 'Booking.com' };
  const alt = Object.keys(ALT).filter(k => !pricedLabels.has(ALT[k])).map(k => { const l = K.LINKS[k](r, t); return `<a href="${esc(l.url)}" target="_blank" rel="noopener" title="${esc(l.reenter.length ? 'You may need to re-enter: ' + l.reenter.join(', ') : 'Opens with your trip filled in')}">${ALT[k]} ↗</a>`; }).join('');
  const reenter = [...new Set(Object.keys(ALT).flatMap(k => K.LINKS[k](r, t).reenter.map(x => `${x} on ${ALT[k]}`)))];
  const sb = K.stayAndGetAround(a, t).stay[0];
  const stayTease = `<div class="stease"><span aria-hidden="true">🏨</span> <b>Where to stay in ${esc(K.stayAndGetAround(a, t).city)}</b> <a href="${esc(sb[1])}" target="_blank" rel="noopener">Hotels on Booking.com ↗</a><small>${esc(sb[2])}. Booking.com doesn't share prices with us, so none are shown here.</small> <a href="#trip/stay" class="more">More places to stay and ways to get around</a></div>`;
  const altBlock = (!alt ? '' : `<div class="altw"><b>${offState.offers && offState.offers.length ? 'Not priced here: check these too' : 'Check current price'}</b><div class="links">${alt}</div>${reenter.length ? `<small>These open with your route, dates and travellers. You may need to re-enter: ${esc(reenter.join('; '))}.</small>` : '<small>These open with your route, dates and travellers filled in.</small>'}</div>`) + stayTease;
  let h = '';
  const pend = offState.pending && offState.pending.length ? `<p class="fmsg"><span class="spin"></span>Still checking: ${esc(offState.pending.join(', ').toLowerCase())}${p === 'web' ? ' (web searches take about 30–60 seconds)' : ''}…</p>` : '';
  if (offState.state === 'loading') h = `<p class="fmsg"><span class="spin"></span>${p === 'web' ? 'Searching comparison sites, travel agencies and airlines at the same time. Prices appear here as each search finishes (about 30–60 seconds).' : 'Checking prices…'}</p><div class="skel"></div><div class="skel"></div><div class="skel"></div>`;
  else if (offState.state === 'none') h = `<p class="fmsg">No fare service is connected, so we can't list offers here. We won't show made-up prices.</p>`;
  else if (offState.state === 'error') h = `<p class="fmsg">Prices are unavailable right now${offState.error === 'rate_limited' ? ' (too many requests)' : ''}. This doesn't mean there are no flights: use the searches below.</p>`;
  else if (!offState.offers.length && offState.state === 'partial') h = pend + '<div class="skel"></div><div class="skel"></div>';
  else if (!offState.offers.length) h = p === 'demo' ? `<p class="fmsg">The demo only has fictional offers for Frankfurt → Larnaca on ${esc(fmtD(FX.dates[0]))} – ${esc(fmtD(FX.dates[1]))}, in EUR.</p>` : `<p class="fmsg">No recent fares were found for these dates. Flights may still exist: check the searches below.</p>`;
  else {
    const ranked = K.rankOffers(offState.offers, req), groups = K.groupOffers(ranked.map(x => x.o)), info = new Map(ranked.map(x => [x.o, x]));
    const indicative = ranked.every(x => x.c.state === 'indicative');
    if (indicative) {
      const fits = new Map(offState.offers.map(o => [o, o.pricedFor ? { exact: false, text: '' } : K.dateFit(o, st.d1, rt() ? st.d2 : '')]));
      const exactOnes = offState.offers.filter(o => fits.get(o).exact), nearOnly = !exactOnes.length && p === 'feed';
      const rows = K.bySource(exactOnes.length ? exactOnes : offState.offers), low = rows[0] ? rows[0].fare.minor : null, ppl = K.seatsOf(party);
      const yourSearch = K.LINKS.aviasales(r, t).url;
      if (nearOnly) h += `<p class="fmsg near"><b>No saved fares for your exact dates.</b> These were found within 3 days of them, so the price for ${esc(fmtD(st.d1))}${rt() ? ' – ' + esc(fmtD(st.d2)) : ''} may differ. “Search your dates” opens Aviasales with your own dates and travellers.</p>`;
      h += pend + `<div class="tablewrap"><table class="ftab src"><caption>Cheapest price ${new Set(rows.map(o => o.channel)).size > 1 ? 'from each source' : 'by airline on ' + esc(rows[0] ? rows[0].channel : '')}</caption><thead><tr><th>Source</th><th>Cheapest found</th><th>Flight</th><th>Price is for</th><th></th></tr></thead><tbody>
      ${rows.map(o => {
        const fit = fits.get(o), exact = fit.exact;
        const go = p === 'feed' ? (exact && o.link ? { label: 'Aviasales', url: o.link, filled: true, reenter: [] } : { label: 'Aviasales', text: 'Search your dates on Aviasales', url: yourSearch, filled: true, reenter: [] }) : K.siteLink(o.channel, o.link, r, t);
        const dates = o.pricedFor || (o.dep ? fmtD(o.dep) + (o.ret ? ' – ' + fmtD(o.ret) : '') : '') || 'Not stated';
        return `<tr class="${o.fare.minor === low ? 'cheap' : ''}"><td><b>${esc(p === 'feed' ? o.airline || 'Airline not stated' : o.channel)}</b>${o.fare.minor === low ? '<span class="tag h">Cheapest found</span>' : ''}${p === 'feed' ? '<small>via Aviasales</small>' : o.airline ? `<small>${esc(o.airline)}</small>` : ''}</td>
          <td class="p">${m(o.fare.minor)}<small>per adult · ≈ ${m(o.fare.minor * ppl)} for ${ppl} seat${ppl > 1 ? 's' : ''} (rough)</small>${o.foundAt ? `<small>${ageTag(o.foundAt)}</small>` : ''}</td>
          <td>${o.stops === 0 ? 'Nonstop' : o.stops != null ? o.stops + ' stop' + (o.stops > 1 ? 's' : '') : '<small>Stops not stated</small>'}${o.durMin ? `<small>${K.fmtDur(o.durMin)}</small>` : ''}</td>
          <td>${exact ? `<b class="okd">✓ ${esc(dates)}</b><small>your dates</small>` : `${esc(dates)}${fit.text ? `<small class="shift">${esc(fit.text)}</small>` : '<small>check your dates on the site</small>'}`}</td>
          <td>${go ? `<a class="btn ${o.fare.minor === low ? 'go' : 'swap'}" href="${esc(go.url)}" target="_blank" rel="noopener">${esc(go.text || 'Go to ' + go.label)} ↗</a><small>${go.filled ? (go.reenter.length ? 'Trip filled in; re-enter ' + esc(go.reenter.join(', ')) : 'Opens with your trip filled in') : 'Opens the page where this price was found'}</small>${p === 'feed' && !exact && o.link ? `<small><a href="${esc(o.link)}" target="_blank" rel="noopener">See this ${esc(dates)} fare ↗</a></small>` : ''}` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="hint"><span class="qs ind">Indicative</span> Prices for one adult ${p === 'web' ? 'that Claude found on each site just now' : 'that Aviasales users found recently (each shows when it was last seen; airline prices change daily)'}${offState.checkedAt ? ', checked ' + timeStr(offState.checkedAt) : ''}. The rough total multiplies by seats and isn't a quote: children's fares, bags and seats differ. Confirm the final price on the site before you book.</p>`;
    }
    for (const g of groups) {
      if (indicative) break;
      const sellers = g.offers.map(o => info.get(o));
      if (g.known) {
        const segs = g.itinerary.segments.map(s => `${esc(s.carrier + s.number)} ${esc(s.from)} ${esc(s.dep.slice(11))} → ${esc(s.to)} ${esc((s.arr || '').slice(11))} (${esc(fmtD(s.dep.slice(0, 10)))})`).join(' · ');
        h += `<div class="igroup"><h3 class="oh">Same flights, ${sellers.length} seller${sellers.length > 1 ? 's' : ''}</h3><p class="hint">${segs} · fare: ${esc(g.fareBundle || 'unknown')}${p === 'demo' ? ' · <b>fictional</b>' : ''}</p>
        <div class="tablewrap"><table class="ftab"><thead><tr><th>Seller</th><th>Return fare for party</th><th>${req.bags} bag${req.bags == 1 ? '' : 's'}</th><th>Seats</th><th>Comparable total</th><th></th></tr></thead><tbody>
        ${sellers.map(x => `<tr class="${x.badges.includes('Lowest among checked offers') ? 'cheap' : ''}"><td><b>${esc(x.o.seller)}</b>${x.badges.map(b => `<span class="tag ${b.startsWith('Lowest among') ? 'h' : ''}">${esc(b)}</span>`).join('')}</td><td>${m(x.o.fare.minor)}</td><td>${extrasCell(x.o.bags, req.bags > 0)}</td><td>${extrasCell(x.o.seats, req.seats)}</td><td class="p">${x.c.state === 'complete' ? m(x.c.total) : `<small>Incomplete: ${esc(x.c.reason)}</small>`}</td><td>${x.c.state === 'complete' ? `<button type="button" class="btn go" data-go-off="${esc(x.o.id)}">Continue</button>` : `<button type="button" class="btn swap" data-go-off="${esc(x.o.id)}">Check inclusions</button>`}</td></tr>`).join('')}
        </tbody></table></div><p class="hint">Paying for seat selection doesn't guarantee seats together; it depends on what is free when you book.</p></div>`;
      } else {
        const x = sellers[0], o = x.o;
        h += `<div class="offer"><div class="oa"><b>${esc(o.airline || 'Airline not stated')}</b><small>${o.channel ? 'via ' + esc(o.channel) : ''}${o.seller && o.seller !== o.channel ? ' · seller ' + esc(o.seller) : ''}${o.dep ? ' · ' + esc(fmtD(o.dep)) + (o.ret ? ' → ' + esc(fmtD(o.ret)) : '') : ''}</small>${x.badges.map(b => `<span class="tag">${esc(b)}</span>`).join('')}</div>
          <div class="ot"><b>${o.stops === 0 ? 'Nonstop' : o.stops != null ? o.stops + ' stop' + (o.stops > 1 ? 's' : '') : 'Stops unknown'}</b><small>${o.durMin ? K.fmtDur(o.durMin) + ' outbound' : ''}</small></div>
          <div class="op"><b>${m(o.fare.minor)}</b><small>per adult · indicative</small><small>Family total: not quoted · bags ${o.bags.included ? 'included' : 'unknown'}</small></div>
          ${o.link ? `<a class="btn swap ob" href="${esc(o.link)}" target="_blank" rel="noopener">Check on ${esc(o.channel || 'site')} ↗</a>` : ''}</div>`;
      }
    }
  }
  $('offers').innerHTML = h + altBlock;
}
// Hand-off: refresh the offer where the provider supports it and show any change first.
async function handoff(id) {
  const o = offState.offers.find(x => x.id === id); if (!o) return;
  const req = { bags: +st.bags, seats: !!st.seats }, before = K.comparable(o, req);
  if (before.state !== 'complete') { $('rfH').textContent = 'Extras not priced'; $('rfP').textContent = `${o.seller} doesn't show the price of ${before.unknown.join(' and ')} for your request. Check them on the seller's site before you pay.`; $('rfOk').textContent = 'OK'; $('refreshDlg').showModal(); return; }
  let after = before, fresh = o;
  if (CAP[provider()].refresh && FX) { fresh = await FX.refresh(o); after = K.comparable(fresh, req); }
  const changed = after.total !== before.total;
  $('rfH').textContent = changed ? 'The price has changed' : 'Price confirmed';
  $('rfP').textContent = changed ? `${o.seller}: was ${m(before.total)}, now ${m(after.total)} for your party, including requested extras. Do you want to continue?` : `${o.seller}: ${m(after.total)} for your party, including requested extras.`;
  $('rfOk').textContent = 'Continue';
  $('refreshDlg').onclose = () => {
    if ($('refreshDlg').returnValue !== 'ok') return;
    const i = offState.offers.indexOf(o); if (i >= 0) offState.offers[i] = fresh; renderOffers();
    $('offers').insertAdjacentHTML('afterbegin', fresh.link ? `<p class="fmsg">Price confirmed: <a class="btn go" href="${esc(fresh.link)}" target="_blank" rel="noopener">Open ${esc(fresh.seller)} ↗</a></p>` : '<p class="fmsg">Demo: there is no real booking site to open.</p>');
  };
  $('refreshDlg').showModal();
}

// ---------------- Directories (behind "More search options") ----------------
function renderSites() {
  const list = scored(), target = byCode[offDest] || (st.mode === 'direct' ? byCode[st.xa] : sortList(list, st.sort)[0]?.a);
  if (!target) { $('sites').innerHTML = ''; return; }
  const r = routeTo(target), t = tripObj();
  $('cmpH').textContent = `Compare ${origin().c} → ${target.c} (${target.city}) on travel sites`;
  $('cmpSub').textContent = 'Blue-bordered sites open with your search filled in; hover to see anything you must re-enter. The rest open their homepage.';
  $('sites').innerHTML = K.SITES.map(([g, items]) => `<div class="grp">${esc(g)}</div><div class="sites">${items.map(([n, d, fn, home]) => {
    const l = fn ? fn(r, t) : { url: 'https://www.' + home, reenter: null };
    return `<a class="${fn ? 'deep' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener"><b>${esc(n)} ↗</b><small>${esc(d)}${fn ? (l.reenter.length ? ' · re-enter ' + esc(l.reenter.join(', ')) : ' · search filled in') : ''}</small></a>`;
  }).join('')}</div>`).join('');
}
let alF = '';
function renderAir() {
  const q = $('aq').value.trim().toLowerCase();
  const list = AIR.filter(a => (!alF || a.al === alF) && (!q || (a.n + ' ' + a.cn + ' ' + (ALN[a.al] || '') + ' ' + (CONT[a.ct] || '')).toLowerCase().includes(q)));
  const home = list.filter(a => a.iso === st.oc), rest = list.filter(a => a.iso !== st.oc);
  const card = a => `<a href="https://www.${esc(a.w)}" target="_blank" rel="noopener"><b>${esc(a.n)} ↗</b><small>${esc(a.cn)} · ${esc(a.w)}</small><span>${a.al ? `<span class="tag${a.al === 'L' ? ' lc' : ' h'}">${ALN[a.al]}</span>` : ''}</span></a>`;
  const grp = (h, l) => l.length ? `<div class="grp">${esc(h)} (${l.length})</div><div class="airs">${l.map(card).join('')}</div>` : '';
  $('airs').innerHTML = (grp('Based in ' + byIso[st.oc].name, home) + grp('Other airlines', rest)) || '<div class="empty">No airlines match.</div>';
}
function calc() {
  const L = +$('cL').value, F = +$('cF').value, fb = +$('fB').value || 0, fs = +$('fS').value || 0, dirs = rt() ? 2 : 1, bags = +st.bags, seats = K.seatsOf(party);
  if (!(L > 0 && F > 0)) { $('cOut').innerHTML = '<p class="sub" style="margin:0">Enter both fares for your whole party to compare.</p>'; return; }
  const xb = bags * fb * dirs, xs = st.seats ? fs * seats * dirs : 0, lt = L + xb + xs, ft = F, mx = Math.max(lt, ft), diff = Math.abs(lt - ft);
  const fmt = v => K.fmtMinor(K.toMinor(v.toFixed(2), st.cur), st.cur);
  const missing = (bags && !fb) || (st.seats && !fs);
  const verdict = missing ? 'Enter the low-cost bag and seat prices to compare fairly.' : diff / mx < .05 ? 'About the same price: full-service usually gives you more for it.' : lt < ft ? `Low-cost saves ${fmt(diff)} for your group.` : `Full-service is ${fmt(diff)} cheaper once extras are added.`;
  const bar = (n, v, c, note) => `<div class="cbar"><div class="lbl"><span>${n}</span><b>${fmt(v)}</b></div><div class="trk"><i style="width:${(v / mx * 100).toFixed(1)}%;background:${c}"></i></div><small>${note}</small></div>`;
  $('cOut').innerHTML = `<div class="verdict">${esc(verdict)}</div>` + bar('Low-cost total', lt, 'var(--acc)', `Fare ${fmt(L)} + ${bags} bag${bags == 1 ? '' : 's'} ${fmt(xb)} + seats ${fmt(xs)}`) + bar('Full-service total', ft, 'var(--sky)', 'Fare as entered. Check that it includes the bags you need.');
}

// ---------------- Main render ----------------
function renderResults() {
  const list = scored();
  renderDState(); renderShortlist(list); renderTrend(); renderCards(list); renderCompare(list); renderWorld(); renderWarm();
  clearTimeout(gapTimer); if (disc.state === 'ok') { const vis = [...K.pickShortlist(list, prefs()).map(p => p.c.a.c), ...sortList(list, st.sort).slice(0, 6).map(c => c.a.c)]; gapTimer = setTimeout(() => fillGaps([...new Set(vis)]), 300); }
  if (offDest) renderOffers();
  $('lede').textContent = provider() === 'feed' || provider() === 'demo' ? 'Discover destinations, see recent indicative fares, and open flight searches with your trip details.' : 'Discover destinations and open flight searches with your trip details.';
  $('footNote').textContent = 'Flight times marked “estimate” are worked out from distance for a nonstop flight; they are not schedules. ' + (provider() === 'feed' ? 'Indicative fares are cached prices for one adult from Aviasales searches and can change at any time.' : 'No prices are stored in this page: each search link opens a live search on that site.');
}
function render() {
  syncForm(); if (!needFrom) save(); applyNeedFrom(); renderPass(); renderFromNote(); renderSites(); renderAir(); calc();
  renderResults();
  clearTimeout(discTimer); if (!needFrom) discTimer = setTimeout(() => loadDiscovery(), 400);
  if (st.mode === 'direct' && st.xa && byCode[st.xa] && offerProvider() !== 'none' && offDest !== st.xa) { offDest = st.xa; $('offerS').hidden = false; }
  if (offDest) { if (!destPool().some(a => a.c === offDest) && st.mode === 'discover') { offDest = ''; $('offerS').hidden = true; } else { renderOffers(); queueOffers(); } }
  if (planDest && typeof renderPlan === 'function') renderPlan();
}


// ---------------- Day-by-day plan ----------------
const VER = ((document.currentScript && document.currentScript.src) || '').split('?')[1] || '';
let planDest = '', placesP = null, planLen = 'trip';
const gPlaces = new Map(); // code|kids -> { state: 'loading'|'ok'|'off', list }
async function loadGoogle(code) {
  const kids = party.kids.length ? 1 : 0, k = code + '|' + kids;
  if (!PRICE_API || FX) return null;
  if (gPlaces.has(k)) return gPlaces.get(k).promise;
  const entry = { state: 'loading', list: [] };
  entry.promise = (async () => {
    try {
      const r = await fetch(`${PRICE_API}/places?code=${code}&kids=${kids}`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { entry.state = 'off'; entry.error = j.error || 'http_' + r.status; if (j.error !== 'not_configured') gPlaces.delete(k); return entry; }
      entry.list = (j.places || []).map(p => ({ id: 'g-' + p.id, name: String(p.name || ''), f: String(p.f || 's'), url: K.httpsUrl(p.url || ''), src: 'google' })).filter(p => p.name);
      entry.state = 'ok';
    } catch (e) { entry.state = 'off'; gPlaces.delete(k); }
    return entry;
  })();
  gPlaces.set(k, entry);
  return entry.promise;
}
const normName = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\b(the|and|of|de|la|el)\b/g, ' ').replace(/\s+/g, ' ').trim();
// Our notes first (they carry pacing hints), then Google places we don't already have.
function mergeActs(notes, google) {
  const have = notes.map(a => normName(a.name));
  const extra = google.filter(g => { const n = normName(g.name); return n && !have.some(h => h.includes(n) || n.includes(h)); });
  return [...notes, ...extra];
}
const loadPlaces = () => placesP || (placesP = new Promise(res => {
  if (window.FFPLACES) return res(window.FFPLACES);
  const s = document.createElement('script'); s.src = 'js/places.js' + (VER ? '?' + VER : '');
  s.onload = () => res(window.FFPLACES); s.onerror = () => { placesP = null; res(null); }; document.head.appendChild(s);
}));
const mapUrl = (name, a) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name}, ${a.city}, ${a.country}`);
async function openPlan(code) {
  // The day plan is a tab of the trip: open that destination's trip too.
  if (offDest !== code && byCode[code]) { offDest = code; $('offerS').hidden = false; renderSites(); loadOffers(); }
  planDest = code; $('planS').hidden = false; $('plan').innerHTML = '<li class="skel"></li>';
  const g = loadGoogle(code);
  await loadPlaces(); renderPlan(); scrollTo($('planS'));
  if (g) { await g; if (planDest === code) renderPlan(); }
}
function planData() {
  const a = byCode[planDest]; if (!a) return null;
  const P = window.FFPLACES, g = gPlaces.get(a.c + '|' + (party.kids.length ? 1 : 0));
  const notes = P ? P.placeActs(a.c) : [], acts = g && g.state === 'ok' ? mergeActs(notes, g.list) : notes;
  const full = planLen !== 'trip' ? +planLen : 0;
  return { a, g, notes, r: K.buildAgenda({ acts, days: full, city: a.city, tags: a.tags, nights: rt() ? K.nightsBetween(st.d1, st.d2) : 4, rt: rt(), party, exp: st.mode === 'discover' ? st.exp : [], month: travelMonth(), clim: CLIM[a.c], start: st.d1 }) };
}
function renderPlan() {
  const d = planData(); if (!d) { $('planS').hidden = true; return; }
  if (!wxCache[d.a.c]) loadWx(d.a.c);
  const { a, r, g } = d, nights = rt() ? K.nightsBetween(st.d1, st.d2) : 0;
  $('planH').textContent = planLen !== 'trip' ? `${planLen}-day plan for ${a.city}` : `${rt() ? nights + '-night' : 'First days'} plan for ${a.city}`;
  $('planLen').value = planLen;
  const usedG = r.days.some(day => day.items.some(i => i.src === 'google'));
  $('planSrc').innerHTML = !g ? '' : g.state === 'loading' ? '<span class="spin"></span>Adding places from Google Maps…' : g.state === 'ok' ? (usedG ? 'Includes places from <b>Google Maps</b>' : '') : '';
  $('planSub').textContent = `${K.partyText(party)} · ${fmtD(st.d1)}${rt() ? ' – ' + fmtD(st.d2) : ''}${climText(a) ? ' · ' + climText(a) : ''}.`;
  $('planNotes').innerHTML = r.notes.map(n => `<li>${esc(n)}</li>`).join('');
  $('plan').innerHTML = r.days.map(day => `<li class="pday"><h3><span class="dn">Day ${day.n}</span> ${esc(fmtD(day.date))}${(f => f ? ` <span class="wxday" title="Forecast, MET Norway">${esc(f.icon || '')} ${f.highC}°/${f.lowC}° ${esc(f.text || '')}</span>` : '')(wxFor(a.c, day.date))}</h3><ul>${day.items.map(it => `<li class="pit ${it.kind || 'act'}"><span class="when">${esc(it.when)}</span><span class="what">${esc(it.name)}${it.note ? ` <small>${esc(it.note)}</small>` : ''}</span>${it.q ? `<a class="map" href="${esc(it.url || mapUrl(it.q, a))}" target="_blank" rel="noopener" aria-label="${esc(it.name)} on Google Maps">Map ↗</a>` : ''}</li>`).join('')}</ul></li>`).join('');
}
const planText = () => { const d = planData(); if (!d) return ''; return [$('planH').textContent, $('planSub').textContent, '', ...d.r.days.flatMap(day => [`Day ${day.n} (${fmtD(day.date)})`, ...day.items.map(i => `  ${i.when}: ${i.name}${i.note ? ' (' + i.note + ')' : ''}`)]), '', ...d.r.notes, 'Made with holidayflightfinder.com: check opening times before you go.'].join('\n'); };
$('planLen').onchange = e => { planLen = e.target.value; renderPlan(); };
$('planPrint').onclick = () => { document.body.classList.add('print-plan'); window.print(); setTimeout(() => document.body.classList.remove('print-plan'), 500); };
$('planCopy').onclick = async () => { try { await navigator.clipboard.writeText(planText()); $('planMsg').textContent = 'Copied.'; } catch (e) { $('planMsg').textContent = 'Copy is blocked here: select the plan and copy it instead.'; } };
window.addEventListener('afterprint', () => document.body.classList.remove('print-plan'));


// ---------------- Passports, visas and the starting airport ----------------
const regionName = c => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c) || c; } catch (e) { return c; } };
// st.pp = first nationality, st.ppx = other nationalities in the group (up to 3). One visa file per nationality.
let vcache = {}, passports = [], ppAuto = false;
const nats = () => [...new Set([st.pp, ...(st.ppx || [])].filter(Boolean))];
const visaReady = () => nats().filter(p => vcache[p] && vcache[p].state === 'ok');
const visaLoading = () => nats().some(p => !vcache[p] || vcache[p].state === 'loading');
const visaList = iso => visaReady().map(p => [p, vcache[p].d[iso]]);
const asOfVisa = () => (visaReady().map(p => vcache[p].asOf).sort()[0] || '');
async function loadOne(pp) {
  if (vcache[pp] && vcache[pp].state !== 'error') return;
  vcache[pp] = { d: null, asOf: '', state: 'loading' };
  try {
    const r = await fetch(`visa/${pp}.json` + (VER ? '?' + VER : ''));
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    vcache[pp] = { d: j.d || {}, asOf: j.asOf || '', state: 'ok' };
  } catch (e) { vcache[pp] = { d: null, asOf: '', state: 'error' }; }
}
async function loadVisa() {
  const want = nats().filter(p => !vcache[p] || vcache[p].state === 'error');
  if (!want.length) return;
  const p = Promise.all(want.map(loadOne));
  if (offDest) renderEntry(byCode[offDest]);
  await p;
  renderResults(); if (offDest) renderEntry(byCode[offDest]);
}
let ppOpts = '<option value="">Choose…</option>';
function fillNat() {
  for (const el of document.querySelectorAll('select.ppsel')) {
    const i = +el.dataset.i, v = i === 0 ? st.pp : (st.ppx || [])[i - 1];
    if (el.dataset.filled !== '1') { el.innerHTML = el.id === 'ppR' ? ppOpts.replace('Choose…', 'Choose nationality…') : ppOpts; el.dataset.filled = '1'; }
    el.value = v || '';
  }
}
function renderNat() {
  const x = st.ppx || [];
  $('ppx').innerHTML = x.map((p, k) => `<div class="natx"><label>Another nationality<select class="ppsel" data-i="${k + 1}">${ppOpts}</select></label><button type="button" class="btn swap natrm" data-rm="${k}" aria-label="Remove this nationality">×</button></div>`).join('');
  for (const el of $('ppx').querySelectorAll('select')) el.dataset.filled = '1';
  $('addPP').hidden = x.length >= 3 || !passports.length;
  $('ppRx').textContent = x.filter(Boolean).length ? '+ ' + x.filter(Boolean).map(regionName).join(', ') : '';
  fillNat();
}
async function loadPassports() {
  try { const j = await (await fetch('visa/index.json' + (VER ? '?' + VER : ''))).json(); passports = j.passports || []; } catch (e) { passports = []; }
  ppOpts = '<option value="">Choose…</option>' + passports.map(c => [c, regionName(c)]).sort((x, y) => x[1].localeCompare(y[1])).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
  for (const el of document.querySelectorAll('select.ppsel')) el.dataset.filled = '';
  if (st.pp && ppAuto && !passports.includes(st.pp)) st.pp = '';
  if (!st.pp && passports.includes(st.oc) && FRESH && !needFrom) { st.pp = st.oc; ppAuto = true; }
  st.ppx = (st.ppx || []).filter(p => !p || passports.includes(p));
  renderNat(); save(); loadVisa();
}
const natLabel = list => list.length === 1 ? `${regionName(list[0])} passport` : list.length === 2 ? `${regionName(list[0])} and ${regionName(list[1])} passports` : `${list.length} nationalities`;
function visaBadge(a) {
  const ready = visaReady(); if (!ready.length) return '';
  const v = K.groupVisa(visaList(a.iso), a.iso);
  if (!v || v.level === 'home' && v.all.length === 1) return '';
  if (v.all.length === 1) return `<p class="visa v-${v.level}"><span>${esc(v.short)}</span> <small>${esc(natLabel([v.pp]))}</small></p>`;
  const same = v.all.every(x => x.level === v.level || (x.level === 'home' && v.level === 'ok'));
  if (same) return `<p class="visa v-${v.level}"><span>${esc(v.short)}</span> <small>${esc(natLabel(ready))}</small></p>`;
  const rest = v.all.filter(x => x.pp !== v.pp && x.level !== 'home').map(x => `${regionName(x.pp)}: ${x.short.charAt(0).toLowerCase() + x.short.slice(1)}`);
  return `<p class="visa v-${v.level}"><span>${esc(v.short)}</span> <small>for the ${esc(natLabel([v.pp]))}${rest.length ? '; ' + esc(rest.join('; ')) : ''}</small></p>`;
}
function renderEntry(a) {
  const el = $('entry'); if (!a) { el.innerHTML = ''; return; }
  const kids = party.kids.length > 0, list = nats();
  const pick = `<label class="ppick">Nationality <select id="pp2" class="ppsel" data-i="0">${ppOpts}</select></label>`;
  if (!list.length) { el.innerHTML = `<h3>Entry requirements for ${esc(a.country)}</h3><p>Choose your nationality to check whether you need a visa. ${pick}</p>`; fillNat(); return; }
  const rows = list.map(p => {
    const c = vcache[p], v = c && c.state === 'ok' ? K.visaInfo(c.d[a.iso], p, a.iso) : null;
    const st8 = !c || c.state === 'loading' ? '<span class="spin"></span> Checking…' : v ? `<span class="visa v-${v.level}"><span>${esc(v.short)}</span></span> ${esc(v.long)}` : 'No visa information for this nationality: check the official sources below.';
    return `<li><b>${esc(regionName(p))}</b>${st8}</li>`;
  }).join('');
  const notes = [...new Set(list.flatMap(p => K.passportNotes(p, a.iso, kids)))];
  const links = []; for (const p of list) { const c = vcache[p], code = c && c.d ? c.d[a.iso] : ''; for (const l of K.entryLinks(p, a.iso, code)) if (!links.some(x => x[1] === l[1])) links.push(l); }
  const asOf = asOfVisa();
  el.innerHTML = `<h3>Entry requirements for ${esc(a.country)}</h3><p class="hint">${list.length > 1 ? 'Checked for each nationality in your group.' : 'For ' + esc(regionName(list[0])) + ' passport holders.'} ${pick} <button type="button" class="btn swap" id="addPP2">+ Add a nationality</button></p>
    <ul class="vrows">${rows}</ul>
    <ul class="pnotes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
    <div class="elinks"><b>Check before you book:</b> ${links.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)} ↗</a>`).join('')}</div>
    <p class="hint">Visa data from the Passport Index${asOf ? ', updated ' + esc(fmtD(asOf)) : ''}. Rules change and depend on the reason and length of your trip: always confirm with the destination's official sources or your airline. Beware of unofficial sites that charge extra for online visas.</p>`;
  $('addPP2').hidden = (st.ppx || []).length >= 3;
  fillNat();
}
const natChanged = () => { ppAuto = false; save(); renderNat(); loadVisa(); render(); };
document.addEventListener('change', e => {
  const t = e.target; if (!t.classList || !t.classList.contains('ppsel')) return;
  const i = +t.dataset.i;
  if (i === 0) st.pp = t.value; else { st.ppx = [...(st.ppx || [])]; st.ppx[i - 1] = t.value; }
  natChanged();
});
document.addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'addPP' || t.id === 'addPP2') { st.ppx = [...(st.ppx || []), '']; renderNat(); if (t.id === 'addPP2') { showStep(1, true); scrollTo($('f')); } const s = $('ppx').querySelector('.natx:last-child select'); if (s) s.focus(); }
  else if (t.dataset && t.dataset.rm != null) { st.ppx = (st.ppx || []).filter((_, k) => k !== +t.dataset.rm); natChanged(); }
});

// First visit: start from the airport nearest the visitor (approximate location from the price helper,
// or the browser's language region). Nothing is stored except the chosen airport in this browser.
let originTouched = false;
function applyNeedFrom() {
  document.body.classList.toggle('needfrom', !!needFrom);
  const oc = $('oc'); let ph = oc.querySelector('option[value=""]');
  if (needFrom) { if (!ph) { ph = new Option(needFrom === 'locating' ? 'Finding your nearest airport…' : 'Choose your country…', ''); oc.prepend(ph); } ph.textContent = needFrom === 'locating' ? 'Finding your nearest airport…' : 'Choose your country…'; oc.value = ''; $('oa').innerHTML = '<option value="">Choose a country first</option>'; $('oa').disabled = true; $('nearW').hidden = true; }
  else { if (ph) ph.remove(); $('oa').disabled = false; }
  const msg = needFrom === 'locating' ? 'Finding your nearest airport…' : 'Where are you flying from? Choose your country and airport to see destinations and fares from there.';
  for (const id of ['needFrom', 'resNeed']) { const el = $(id); if (el) { el.hidden = !needFrom; el.textContent = msg; } }
  if (needFrom) { $('rFrom').textContent = '?'; $('rFromN').textContent = needFrom === 'locating' ? 'Finding your airport…' : 'Choose your airport'; }
}
function nearestAirport(w) {
  const pts = ALL.filter(a => a.c !== 'HHN'), inC = pts.filter(a => a.iso === w.country);
  if (w.lat != null && w.lon != null) {
    const here = { la: w.lat, lo: w.lon };
    const best = l => l.map(a => [K.km(here, a), a]).sort((x, y) => x[0] - y[0])[0];
    const b = best(inC.length ? inC : pts);
    if (b && (inC.length || b[0] < 500)) return b[1];
  }
  return inC[0] || null;
}
async function locate() {
  let w = null, by = 'location';
  if (PRICE_API && !FX) {
    try { const ac = new AbortController(); const t = setTimeout(() => ac.abort(), 2500); const r = await fetch(PRICE_API + '/where', { signal: ac.signal }); clearTimeout(t); if (r.ok) w = await r.json(); } catch (e) {}
  }
  if (!w || !w.country) { const reg = (navigator.languages || [navigator.language || '']).map(l => (l.split('-')[1] || '').toUpperCase()).find(r => /^[A-Z]{2}$/.test(r)); if (reg) { w = { country: reg }; by = 'language'; } }
  if (!w || originTouched) { if (!originTouched) { needFrom = 'need'; render(); } return; }
  const a = nearestAirport(w);
  if (!a && !originTouched) { needFrom = 'need'; render(); return; }
  if (a && !originTouched) {
    st.oc = a.iso; st.oa = a.c; st.near = []; st.cur = CURBY[a.iso] || st.cur;
    st.autoFrom = { c: a.c, city: w.city || '', by }; needFrom = ''; st.fromOk = true;
    // Suggest places in the visitor's own part of the world first (they can pick "Anywhere" or another region).
    if (FRESH && !regionTouched && !DEEP && st.mode === 'discover' && st.rmode === 'cont') st.dc = a.cont;
    fillOA(); fillXA();
  }
  if ((!st.pp || ppAuto) && (!passports.length || passports.includes(w.country))) { st.pp = w.country; ppAuto = true; if (passports.length) fillNat(); loadVisa(); }
  render();
}
function renderFromNote() {
  const n = $('fromNote'), f = st.autoFrom;
  if (!f || f.c !== st.oa || !byCode[f.c]) { n.hidden = true; return; }
  n.hidden = false;
  n.textContent = f.by === 'location' ? `We picked ${byCode[f.c].city}, the nearest airport we list to ${f.city || 'your approximate location'}. Change it any time.` : `We picked ${byCode[f.c].city} from your browser's language settings. Change it any time.`;
}

// ---------------- Warm right now ----------------
// Places with a typical daily high of 23°C or more in the travel month, outside their rainy season,
// shortest flight first. Temperatures are long-term averages (see CLIM in data.js), not forecasts.
function renderWarm() {
  const S = $('warmS'); if (!S) return;
  const mon = travelMonth(), o = origin(), home = new Set(K.originCodes(st));
  const list = ALL.filter(a => a.c !== 'HHN' && /[bp]/.test(a.tags || '') && !home.has(a.c) && a.iso !== o.iso && CLIM[a.c] && CLIM[a.c].hi[mon - 1] >= 23 && !CLIM[a.c].wet.includes(mon))
    .map(a => ({ a, hi: CLIM[a.c].hi[mon - 1], km: K.km(o, a) })).filter(x => x.km >= 300)
    .sort((x, y) => x.km - y.km);
  const seen = new Set(), pick = [];
  for (const x of list) { const k = x.a.city.replace(/ .*/, '') + x.a.iso; if (seen.has(k)) continue; seen.add(k); pick.push(x); if (pick.length >= 14) break; }
  if (!pick.length) { S.hidden = true; return; }
  S.hidden = false;
  const now = new Date().getMonth() + 1;
  $('warmT').textContent = mon === now ? 'Warm right now' : `Warm in ${K.MONTHS[mon - 1]}`;
  $('warmSub').textContent = `Beach and resort places that are typically 23°C or warmer in ${K.MONTHS[mon - 1]} and outside their rainy season, nearest to ${o.city} first. Long-term averages, not a forecast.`;
  $('warm').innerHTML = pick.map(({ a, hi, km }) => {
    const pr = priceFor(a), hot = hi >= 32 ? ' hot' : hi >= 29 ? ' warmer' : '';
    return `<button type="button" class="wchip${hot}" role="listitem" data-wgo="${a.c}" aria-label="${esc(placeName(a))}, ${esc(a.country)}: typically ${hi}°C. See fares from ${esc(o.city)}">
      <span class="wt">${hi}°</span><b>${esc(placeName(a))}</b><small>${esc(a.country)}</small>
      <small class="wf">${pr ? 'from ' + m(pr.perAdultMinor) + ' · indicative' : 'about ' + K.fmtDur(K.estMinutes(km)) + ' flying'}</small>${visaBadge(a)}</button>`;
  }).join('');
}

// ---------------- Trending around the world ----------------
// Real search popularity from the price helper (/trending): 8 hubs, this month and next. No prices here:
// they would be from other cities. The visitor gets a button for fares from their own airport.
let world = { state: 'idle', list: [], hubs: [], checkedAt: '' }, wSel = 0, wTimer = null, wUser = false;
const WW = 1000, WH = 389, WTOP = 80, WBOT = -60;
const wx = lo => (lo + 180) / 360 * WW, wy = la => (WTOP - Math.max(WBOT, Math.min(WTOP, la))) / (WTOP - WBOT) * WH;
const placeName = a => /^London /.test(a.city) ? 'London' : a.city;
async function loadWorld() {
  if (!PRICE_API || FX) return;
  world.state = 'loading';
  try {
    const r = await fetch(PRICE_API + '/trending'); if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    world = { state: 'ok', list: (j.trending || []).filter(t => byCode[t.code]).slice(0, 10), hubs: (j.hubs || []).filter(h => h.lat != null), checkedAt: j.checkedAt || '' };
  } catch (e) { world.state = 'error'; }
  renderWorld(); startWorldCycle();
}
function wArc(h, a) {
  const x1 = wx(h.lon), y1 = wy(h.lat), x2 = wx(a.lo), y2 = wy(a.la);
  const mx = (x1 + x2) / 2, my = Math.max(8, (y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.28);
  return `M${x1.toFixed(1)},${y1.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
}
function renderWorld() {
  const S = $('worldS'); if (!S) return;
  if (world.state !== 'ok' || !world.list.length) { S.hidden = true; return; }
  S.hidden = false;
  const L = world.list, sel = L[wSel] || L[0], a = byCode[sel.code], hubBy = Object.fromEntries(world.hubs.map(h => [h.code, h]));
  const max = L[0].score, motion = !reduced(), o = origin();
  const arcs = sel.hubs.map(c => hubBy[c]).filter(Boolean).map((h, i) => {
    const d = wArc(h, a);
    return `<path class="warc" d="${d}" style="animation-delay:${i * 0.12}s"/>${motion ? `<circle class="wplane" r="3"><animateMotion dur="${2.6 + i * 0.2}s" repeatCount="indefinite" path="${d}" begin="${i * 0.12}s"/></circle>` : ''}`;
  }).join('');
  const placed = [];
  const hubs = world.hubs.map(h => { const x = wx(h.lon), y = wy(h.lat), lab = !placed.some(([px, py]) => Math.hypot(px - x, py - y) < 45); if (lab) placed.push([x, y]);
    return `<g class="whub${sel.hubs.includes(h.code) ? ' on' : ''}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle r="3"/>${lab ? `<text y="${y < 60 ? 16 : -7}">${esc(h.city)}</text>` : ''}</g>`; }).join('');
  const dots = L.map((t, i) => { const b = byCode[t.code], r = 3 + 5 * t.score / max;
    return `<g class="wdot${i === wSel ? ' on' : ''}" data-wi="${i}" transform="translate(${wx(b.lo).toFixed(1)},${wy(b.la).toFixed(1)})"><circle class="wpulse" r="${r.toFixed(1)}" style="animation-delay:${(i * 0.3) % 2}s"/><circle r="${r.toFixed(1)}"/>${i === wSel ? `<text class="wlab" y="${(-r - 6).toFixed(1)}">${esc(placeName(b))}</text>` : ''}</g>`; }).join('');
  $('wsvg').innerHTML = `<g>${arcs}</g>${hubs}${dots}`;
  renderTrendMini();
  const h = typHi(a), from = sel.hubs.map(c => hubBy[c] ? hubBy[c].city : c);
  $('wdet').innerHTML = `<p class="wkick">#${wSel + 1} trending</p><h3>${esc(placeName(a))}<small>${esc(a.country)}</small></h3>
    <p>Searched from ${from.length} of ${world.hubs.length} hubs: ${esc(from.join(', '))}.</p>
    ${h != null ? `<p>${esc(climText(a).replace(/^t/, 'T'))}.</p>` : ''}
    ${visaBadge(a)}
    <div class="wact">${a.c !== st.oa ? `<button type="button" class="btn go" data-wgo="${a.c}">Fares from ${esc(o.city)}</button>` : ''}<button type="button" class="btn swap" data-plan="${a.c}">Plan the days</button></div>`;
  $('wlist').innerHTML = L.map((t, i) => {
    const b = byCode[t.code], on = i === wSel;
    return `<li class="${on ? 'on' : ''}"><button type="button" class="wbtn" data-wi="${i}" aria-pressed="${on}"><span class="wrk">${i + 1}</span><span class="wnm"><b>${esc(placeName(b))}</b><small>${esc(b.country)}</small></span><span class="wbar" aria-hidden="true"><i style="width:${Math.round(100 * t.score / max)}%"></i></span></button></li>`;
  }).join('');
  $('worldSub').textContent = `What travellers are searching for right now, from ${world.hubs.map(h => h.city).join(', ')}.`;
  $('wNote').textContent = `Ranked by how often Aviasales users searched routes from these ${world.hubs.length} hubs this month and next, with domestic routes left out${world.checkedAt ? '; updated ' + new Date(world.checkedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''}. Popularity, not price: tap “Fares from ${o.city}” for indicative fares from your airport.`;
}
// Compact version beside the search form: top 5, tap for fares from your airport.
function renderTrendMini() {
  const T = $('tmini'); if (!T) return;
  if (world.state !== 'ok' || !world.list.length) { T.hidden = true; return; }
  T.hidden = false;
  const L = world.list.slice(0, 5), o = origin(), max = world.list[0].score;
  $('tminiSub').textContent = `Most-searched from ${world.hubs.length} big airports worldwide`;
  const lab = [];
  $('tmsvg').innerHTML = world.list.map((t, i) => { const b = byCode[t.code], r = 4 + 9 * t.score / max, x = wx(b.lo), y = wy(b.la);
    const show = i < 4 && !lab.some(([lx, ly]) => Math.abs(lx - x) < 170 && Math.abs(ly - y) < 45); if (show) lab.push([x, y]);
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><circle class="wpulse" r="${r.toFixed(1)}" style="animation-delay:${(i * 0.35) % 2}s"/><circle class="tmd${i < 5 ? ' top' : ''}" r="${r.toFixed(1)}"/>${show ? `<text class="tml" y="${(-r - 6).toFixed(1)}">${esc(placeName(b))}</text>` : ''}</g>`; }).join('');
  $('tmlist').innerHTML = L.map((t, i) => { const b = byCode[t.code], h = typHi(b);
    const go = b.c !== st.oa ? ` data-wgo="${b.c}"` : '';
    return `<li><button type="button" class="tmrow"${go} title="${go ? 'See fares from ' + esc(o.city) : ''}"><span class="wrk">${i + 1}</span><span class="wnm"><b>${esc(placeName(b))}</b><small>${esc(b.country)}${h != null ? ' · ' + h + '°C' : ''}</small></span><span class="tmh2">${t.hubs.length}/${world.hubs.length}<small>hubs</small></span></button></li>`; }).join('');
}
function startWorldCycle() {
  clearInterval(wTimer); if (reduced() || world.state !== 'ok') return;
  wTimer = setInterval(() => {
    if (wUser || document.hidden) return;
    const r = $('worldS').getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    wSel = (wSel + 1) % Math.min(6, world.list.length); renderWorld();
  }, 5000);
}
document.addEventListener('click', e => {
  const w = e.target.closest('[data-wi]'); if (w) { wUser = true; wSel = +w.dataset.wi; renderWorld(); return; }
  const g = e.target.closest('[data-wgo]'); if (g) { const c = g.dataset.wgo, b = byCode[c]; if (!b) return; st.mode = 'direct'; st.xa = c; st.xc = b.iso; render(); openOffers(c); }
});
// Sections fade in as they scroll into view (not for visitors who prefer reduced motion).
if (!reduced() && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(es => { for (const x of es) if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }, { threshold: 0.08 });
  for (const el of document.querySelectorAll('.reveal')) io.observe(el);
} else for (const el of document.querySelectorAll('.reveal')) el.classList.add('in');

// ---------------- Language ----------------
// The site is written in English. Other languages open the same page through Google's website
// translation (machine translation); choosing English returns to the original site.
const LANGS = [['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['fr', 'Français'], ['it', 'Italiano'], ['nl', 'Nederlands'], ['pl', 'Polski'], ['pt', 'Português'], ['tr', 'Türkçe'], ['ar', 'العربية'], ['hi', 'हिन्दी'], ['zh-CN', '中文'], ['ja', '日本語']];
const SITE = 'https://holidayflightfinder.com', TR_HOST = 'holidayflightfinder-com.translate.goog';
const curLang = () => (location.hostname === TR_HOST && new URLSearchParams(location.search).get('_x_tr_tl')) || 'en';
(function fillLang() {
  const cur = curLang();
  $('lang').innerHTML = LANGS.map(([c, n]) => `<option value="${c}" lang="${c}">${esc(n)}</option>`).join('');
  $('lang').value = LANGS.some(l => l[0] === cur) ? cur : 'en';
  $('lang').onchange = e => {
    const to = e.target.value, q = new URLSearchParams(location.search);
    for (const k of [...q.keys()]) if (k.startsWith('_x_tr_')) q.delete(k);
    const path = location.pathname + (q.toString() ? '?' + q : '');
    if (to === 'en') { location.href = SITE + path; return; }
    q.set('_x_tr_sl', 'en'); q.set('_x_tr_tl', to); q.set('_x_tr_hl', to);
    location.href = `https://${TR_HOST}${location.pathname}?${q}`;
  };
})();

// ---------------- Views: Search, Results, Trip (with tabs) and Explore ----------------
const VIEWS = ['search', 'results', 'trip', 'explore'], TABS = ['flights', 'visa', 'stay', 'plan'];
let view = 'search', tripTab = 'flights';
function applyView() {
  document.body.dataset.view = view;
  for (const el of document.querySelectorAll('[data-view]')) el.classList.toggle('v-off', el.dataset.view !== view);
  for (const el of document.querySelectorAll('#offerS [data-tab], #planS[data-tab], #moreS[data-tab]')) el.classList.toggle('t-off', el.dataset.tab !== tripTab);
  for (const a of document.querySelectorAll('#views a[data-v]')) { if (a.dataset.v === view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  for (const b of document.querySelectorAll('.ttabs [data-t]')) { const on = b.dataset.t === tripTab; b.setAttribute('aria-selected', on); b.classList.toggle('on', on); }
  const open = !!offDest && !$('offerS').hidden;
  $('tripEmpty').hidden = open;
  $('vTripL').textContent = offDest && byCode[offDest] ? placeName(byCode[offDest]) : 'Trip';
  if (tripTab === 'plan' && offDest && planDest !== offDest && view === 'trip') openPlan(offDest);
}
window.goView = (v, t, fromHash) => {
  if (!VIEWS.includes(v)) v = 'search';
  if (t && TABS.includes(t)) tripTab = t;
  const changed = v !== view, tabChanged = !!t && v === 'trip'; view = v; applyView();
  if (changed || tabChanged) enterAnim(changed ? '[data-view="' + v + '"]:not(.v-off):not([hidden])' : '#offerS [data-tab="' + tripTab + '"]:not(.t-off), #planS[data-tab="' + tripTab + '"]:not(.t-off), #moreS[data-tab="' + tripTab + '"]:not(.t-off)');
  const h = '#' + v + (v === 'trip' && tripTab !== 'flights' ? '/' + tripTab : '');
  if (!fromHash && location.hash !== h) history.pushState(null, '', location.pathname + location.search + h);
  if (changed && fromHash) window.scrollTo({ top: 0, behavior: 'auto' });
};
function fromHash() { const [v, t] = location.hash.replace(/^#/, '').split('/'); if (VIEWS.includes(v)) window.goView(v, t, true); else if (!location.hash) window.goView('search', null, true); }
window.addEventListener('hashchange', fromHash); window.addEventListener('popstate', fromHash);
document.addEventListener('click', e => {
  const b = e.target.closest('.ttabs [data-t]'); if (!b) return;
  window.goView('trip', b.dataset.t); $('offerS').scrollIntoView({ behavior: 'auto', block: 'start' });
});

// ---------------- Events ----------------
for (const b of document.querySelectorAll('.entry-btn')) b.onclick = () => { st.mode = b.dataset.mode; if (st.mode === 'direct') st.exp = st.exp; render(); showStep(1, true); };
$('prog').onclick = e => { const b = e.target.closest('button[data-go]'); if (b) showStep(+b.dataset.go, true); };
$('wBack').onclick = () => showStep(step - 1, true);
$('wNext').onclick = () => { if (step < NSTEP) showStep(step + 1, true); else { render(); loadDiscovery(); if (st.mode === 'direct' && st.xa) openOffers(st.xa); else scrollTo($('results')); } };
for (const b of document.querySelectorAll('[data-edit]')) b.onclick = () => { showStep(+b.dataset.edit, true); scrollTo($('f')); };
$('oc').onchange = e => { if (!e.target.value) return; needFrom = ''; st.fromOk = true; originTouched = true; st.autoFrom = null; st.oc = e.target.value; st.cur = CURBY[st.oc] || 'EUR'; st.curSet = false; fillOA(); fillXA(); render(); };
$('oa').onchange = e => { needFrom = ''; st.fromOk = true; originTouched = true; st.autoFrom = null; st.oa = e.target.value; st.near = []; fillOA(); fillXA(); render(); };
$('near').onchange = () => { st.near = [...$('near').querySelectorAll('input:checked')].map(i => i.value); render(); };
$('mCont').onclick = () => { if (st.rmode === 'cont') return; st.rmode = 'cont'; st.dc = byIso[st.dc]?.cont || 'ANY'; fillDC(); render(); };
$('mCountry').onclick = () => { if (st.rmode === 'country') return; st.rmode = 'country'; st.dc = C.find(c => c.cont === (st.dc === 'ANY' ? origin().cont : st.dc) && c.iso !== st.oc)?.iso || 'ES'; fillDC(); render(); };
$('goFrom').onclick = e => { e.preventDefault(); if (window.goView) window.goView('search'); showStep(1, true); setTimeout(() => $('oc').focus(), 50); };
$('dc').onchange = e => { regionTouched = true; st.dc = e.target.value; render(); };
$('xc').onchange = e => { st.xc = e.target.value; st.xa = ''; fillXA(); render(); };
$('xa').onchange = e => { st.xa = e.target.value; render(); };
$('exp').onclick = e => { const b = e.target.closest('button[data-e]'); if (!b) return; const k = b.dataset.e;
  if (k === 'mixed') st.exp = []; else st.exp = st.exp.includes(k) ? st.exp.filter(x => x !== k) : [...st.exp, k]; render(); };
$('hol').onclick = e => { const b = e.target.closest('button[data-h]'); if (!b) return; const h = holidays().find(x => x[0] === b.dataset.h); st.hol = h[0]; st.datesSet = true; st.d1 = K.ymd(h[2][0]); st.d2 = K.ymd(h[2][1]); st.trip = 'rt'; render(); };
for (const k of ['trip', 'd1', 'd2', 'cab', 'maxh', 'sort']) $(k).onchange = e => { st[k] = e.target.value; if (k === 'd1' && rt() && st.d2 < st.d1) st.d2 = K.addDaysStr(st.d1, 7); if (k === 'd1' || k === 'd2') { st.hol = ''; st.datesSet = true; } render(); };
$('pax').onchange = e => { st.adults = +e.target.value; render(); };
$('addKid').onclick = () => { st.kids = [...st.kids, { age: 6, seat: true }]; render(); $('kids').querySelector(`[data-k="${st.kids.length - 1}"]`)?.focus(); };
$('kids').onchange = e => { const s = e.target.closest('select[data-k]'); if (!s) return; const i = +s.dataset.k; if (s.dataset.f === 'age') { st.kids[i].age = +s.value; st.kids[i].seat = st.kids[i].age >= 2 ? true : false; } else st.kids[i].seat = s.value === '1'; render(); };
$('kids').onclick = e => { const b = e.target.closest('button[data-rm]'); if (!b) return; st.kids = st.kids.filter((_, i) => i !== +b.dataset.rm); render(); $('addKid').focus(); };
$('bud').oninput = e => { st.bud = e.target.value; save(); renderPass(); renderResults(); };
$('cur').onchange = $('cur2').onchange = $('curTop').onchange = e => { st.cur = e.target.value; st.curSet = true; render(); };
for (const b of document.querySelectorAll('[data-scope]')) b.onclick = () => { st.scope = b.dataset.scope; render(); };
$('prio').onclick = e => { const b = e.target.closest('button[data-p]'); if (!b) return; st.prio = b.dataset.p; st.sort = b.dataset.p; render(); };
$('bags').onchange = e => { st.bags = +e.target.value; render(); };
$('nonstop').onchange = e => { st.nonstop = e.target.checked; render(); };
$('seats').onchange = e => { st.seats = e.target.checked; render(); };
$('more').onclick = () => { showAll = !showAll; renderResults(); };
document.addEventListener('click', e => {
  const pl = e.target.closest('[data-plan]'); if (pl && pl.dataset.plan) { openPlan(pl.dataset.plan); return; }
  const o = e.target.closest('[data-off]'); if (o) { openOffers(o.dataset.off); return; }
  const g = e.target.closest('[data-go-off]'); if (g) { handoff(g.dataset.goOff); }
});
$('cards').onchange = e => { const c = e.target.closest('input[data-cmp]'); if (!c) return; c.checked ? cmp.add(c.dataset.cmp) : cmp.delete(c.dataset.cmp); renderResults(); };
$('cmpGo').onclick = () => { $('cmpOut').dataset.open = '1'; renderResults(); scrollTo($('cmpOut')); };
$('cmpClr').onclick = () => { cmp.clear(); delete $('cmpOut').dataset.open; renderResults(); };
$('al').innerHTML = [['', 'All'], ...Object.entries(ALN)].map(([k, v]) => `<button type="button" data-k="${k}" aria-pressed="${k === ''}">${v}</button>`).join('');
$('al').onclick = e => { const b = e.target.closest('button'); if (!b) return; alF = b.dataset.k; for (const x of $('al').children) x.setAttribute('aria-pressed', x === b); renderAir(); };
$('aq').oninput = renderAir;
for (const id of ['cL', 'cF', 'fB', 'fS']) $(id).addEventListener('input', calc);
for (const l of document.querySelectorAll('.step legend')) l.tabIndex = -1;
$('f').onsubmit = e => e.preventDefault();

// ---------------- Affiliate tagging (settings in affiliates.js) ----------------
const AFF = window.AFFILIATES || {};
const affFor = h => { for (const k in AFF) if (h === k || h.endsWith('.' + k)) return AFF[k]; return null; };
const affUrl = u => { try { const x = new URL(u), a = affFor(x.hostname); if (!a) return null; if (typeof a.wrap === 'string' && a.wrap.includes('{url}')) return a.wrap.replace('{url}', encodeURIComponent(u)); let ch = false; for (const [k, v] of Object.entries(a.params || {})) if (v) { x.searchParams.set(k, v); ch = true; } return ch ? x.href : null; } catch (e) { return null; } };
const affOn = Object.values(AFF).some(a => (typeof a.wrap === 'string' && a.wrap.includes('{url}')) || Object.values(a.params || {}).some(Boolean));
const tagLinks = () => { for (const a of document.querySelectorAll('a[target=_blank]:not([data-aff])')) { a.dataset.aff = '1'; const n = affUrl(a.href); if (n) { a.href = n; a.rel = 'sponsored noopener'; } } };
$('affNote').hidden = false;
if (affOn) new MutationObserver(tagLinks).observe(document.body, { childList: true, subtree: true });

// ---------------- Start ----------------
fillStatic(); syncParty(); if (!st.cur) st.cur = CURBY[st.oc] || 'EUR';
fillOA(); fillDC(); fillXA(); showStep(0);
const start = () => { render(); if (affOn) tagLinks(); };
if (demoAllowed()) {
  const s = document.createElement('script'); s.src = 'js/fixtures.js';
  s.onload = () => { FX = window.FFFIX; $('demoBanner').hidden = false; $('demoBanner').textContent = 'DEMO MODE: ' + FX.label + ' Remove ?demo=1 to leave.'; if (st.cur !== 'EUR') st.cur = 'EUR'; if (FX.dates[0] >= K.ymd(today())) { st.d1 = FX.dates[0]; st.d2 = FX.dates[1]; st.trip = 'rt'; st.hol = ''; } start(); };
  s.onerror = start; document.head.appendChild(s);
} else start();
loadPassports(); loadWorld(); fromHash();
if (!st.fromOk) locate(); else if (QP.has('from')) originTouched = true;
if (DEEP) setTimeout(() => {
  if (st.mode === 'direct' && byCode[st.xa]) { if (QP.get('plan') === '1') openPlan(st.xa); else openOffers(st.xa); }
  else scrollTo($('results'));
}, 50);

// ---------------- Cookie consent + Travelpayouts Drive (public site only) ----------------
const CK = 'ff-consent', DRIVE = 'https://emrldtp.com/NjE4Mjg4.js?t=618288';
const onSite = PROD || /\.github\.io$/.test(location.hostname);
const getC = () => { try { return localStorage.getItem(CK); } catch (e) { return null; } };
const setC = v => { try { localStorage.setItem(CK, v); } catch (e) {} };
let driveOn = false;
const loadDrive = () => { if (driveOn) return; driveOn = true; const sc = document.createElement('script'); sc.async = true; sc.setAttribute('data-cmp-ab', '2'); sc.src = DRIVE; document.head.appendChild(sc); };
if (onSite) {
  $('ccOpen').hidden = false;
  const c = getC(); if (c === 'yes') loadDrive(); else if (!c) $('cc').hidden = false;
  $('ccYes').onclick = () => { setC('yes'); $('cc').hidden = true; loadDrive(); };
  $('ccNo').onclick = () => { const was = driveOn; setC('no'); $('cc').hidden = true; if (was) location.reload(); };
  $('ccOpen').onclick = () => { $('cc').hidden = false; $('ccYes').focus(); };
}
}

// ---------------- Installable app (offline support and "Install the app") ----------------
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  let swDone = false;
  const swV = (document.querySelector('script[src*="app.js"]')?.src.split('?')[1]) || '';
  const swReg = () => { if (swDone) return; swDone = true; navigator.serviceWorker.register('/sw.js' + (swV ? '?' + swV : '')).catch(() => {}); };
  if (document.readyState === 'complete') swReg(); else { addEventListener('load', swReg, { once: true }); setTimeout(swReg, 5000); }
}
let installEv = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEv = e; const b = document.getElementById('appInstall'); if (b) b.hidden = false; });
addEventListener('appinstalled', () => { installEv = null; const b = document.getElementById('appInstall'); if (b) b.hidden = true; });
document.getElementById('appInstall')?.addEventListener('click', async () => { if (!installEv) return; installEv.prompt(); await installEv.userChoice.catch(() => null); installEv = null; document.getElementById('appInstall').hidden = true; });

// ---------------- Motion: view changes, cards revealed on scroll, prices counting up ----------------
// Subtle and quick; nothing moves for people who asked their device for reduced motion.
function noMotion() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }
function enterAnim(sel) {
  if (noMotion()) return;
  for (const el of document.querySelectorAll(sel)) { el.classList.remove('v-enter'); void el.offsetWidth; el.classList.add('v-enter'); }
}
(() => {
  if (noMotion() || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('motion');
  const SEL = '.rcard, .dcard, .wstrip > *, .lfares, .stease, .wxdays li, .pday, .livebox, .tripmap, .wxnow, .ftab tbody tr, .entry > *, .around > *, .lcc > *, .needbox';
  const seen = new Set();
  const keyOf = el => { const par = el.parentElement; return (par ? (par.id || par.className) + ':' + [...par.children].indexOf(el) : '') + '|' + el.className.split(' ')[0] + '|' + (el.querySelector('h3, b, small') || el).textContent.trim().slice(0, 60); };
  const io = new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); seen.add(e.target.dataset.rk); if (seen.size > 3000) seen.clear(); countUp(e.target); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  const prep = root => {
    const els = root.matches && root.matches(SEL) ? [root] : [...(root.querySelectorAll ? root.querySelectorAll(SEL) : [])];
    let i = 0;
    for (const el of els) {
      if (el.classList.contains('rv')) continue;
      const k = keyOf(el);
      el.classList.add('rv');
      if (seen.has(k)) { el.classList.add('in'); continue; } // same card re-rendered: no replay
      el.dataset.rk = k;
      el.style.setProperty('--rd', Math.min(i++, 6) * 55 + 'ms');
      io.observe(el);
    }
  };
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) prep(n); }).observe(document.body, { childList: true, subtree: true });
  prep(document.body);
  // Prices count up the first time each one appears.
  function countUp(root) {
    for (const b of root.querySelectorAll('.pb b, .livebox td.p')) {
      const tn = [...b.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.nodeValue));
      if (!tn) continue;
      const txt = tn.nodeValue, m = /^(\D*)([\d.,\s\u00a0\u202f]+?)(\D*)$/.exec(txt.trim());
      if (!m) continue;
      const digits = m[2].replace(/\D/g, ''), target = +digits;
      if (!target || digits.length > 7) continue;
      const fmt = v => { const s = String(Math.round(v)).padStart(digits.length, ' ').trimStart(); let out = '', j = s.length - 1; for (let i = m[2].length - 1; i >= 0; i--) { const c = m[2][i]; if (/\d/.test(c)) { out = (j >= 0 ? s[j--] : '') + out; } else if (j >= 0) out = c + out; } return m[1] + out + m[3]; };
      const t0 = performance.now(), dur = 650;
      const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); if (tn.isConnected) tn.nodeValue = p < 1 ? fmt(target * e) : txt; if (p < 1 && tn.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }
  }
})();
