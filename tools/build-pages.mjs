// Builds the static guide pages that search engines can index:
//   destinations/<city>.html, destinations/index.html, when/<month>.html, when/index.html,
//   cheap-flights-from/<city>.html, last-minute-flights.html, best-flight-fares.html, sitemap.xml
// Run from the repository root:  node tools/build-pages.mjs
// Everything comes from js/data.js (airports, climate), js/places.js (activity notes) and js/core.js
// (plans, flight-time estimates), so the pages always agree with the finder itself.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const D = require('../js/data.js'), K = require('../js/core.js'), P = require('../js/places.js');

const SITE = 'https://holidayflightfinder.com';
const VER = (readFileSync('index.html', 'utf8').match(/\?v=(\d+)/) || [])[1] || '1';
const today = new Date().toISOString().slice(0, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const MONTHS = K.MONTHS, SHORT = MONTHS.map(m => m.slice(0, 3));
const msl = i => MONTHS[i].toLowerCase();
const dests = D.ALL.filter(a => a.c !== 'HHN');
const pageOf = a => `/destinations/${K.slug(a.city)}.html`;
const slugs = new Set(); for (const a of dests) { const s = K.slug(a.city); if (slugs.has(s)) throw new Error('duplicate slug ' + s); slugs.add(s); }
const TAG = { b: 'Beach', s: 'Sightseeing', c: 'City break', n: 'Nature', p: 'Theme parks', w: 'Snow & winter' };
const FLAG = { k: 'Kids love it', i: 'Indoors', d: 'Full day', e: 'Evening', o: 'Warm weather only', a: 'Best for adults' };
// Departure airports with a "Cheap flights from" page, worldwide. Each must exist in js/data.js.
const HUBS = ('FRA MUC BER DUS HAM STR CGN LHR MAN EDI DUB AMS CDG NCE LYS BRU ZRH GVA VIE CPH OSL ARN HEL MAD BCN AGP LIS OPO FCO MXP NAP VCE ATH IST WAW KRK PRG BUD ' +
  'DXB AUH DOH RUH JED MCT ' +
  'DEL BOM BLR MAA HYD CCU COK GOI KHI LHE DAC CMB KTM SIN KUL BKK HKG HND ICN PEK PVG CAN TPE MNL CGK DPS SGN HAN ' +
  'CAI CMN RAK LOS ACC ADD NBO JNB CPT ' +
  'JFK LAX ORD ATL DFW MIA SFO YYZ YVR MEX GRU EZE BOG LIM SCL ' +
  'SYD MEL BNE PER AKL').split(' ');
for (const o of HUBS) if (!D.byCode[o]) throw new Error('hub not in data: ' + o);
const MIDEAST = new Set(['AE', 'QA', 'SA', 'OM', 'KW', 'BH', 'JO', 'IL', 'LB', 'IQ', 'IR', 'YE']);
const REGIONS = [['EU', 'Europe'], ['ME', 'Middle East'], ['AS', 'Asia'], ['AF', 'Africa'], ['AM', 'The Americas'], ['OC', 'Australia & the Pacific']];
const regionOf = a => MIDEAST.has(a.iso) ? 'ME' : (a.cont === 'NA' || a.cont === 'SA') ? 'AM' : a.cont;
const fromPage = o => `/cheap-flights-from/${K.slug(D.byCode[o].city)}.html`;
const hubLinks = list => `<ul class="links">${list.map(o => `<li><a href="${fromPage(o)}">${esc(D.byCode[o].city)} (${o})</a></li>`).join('')}</ul>`;
const hubsByRegion = () => REGIONS.map(([r, n]) => { const l = HUBS.filter(o => regionOf(D.byCode[o]) === r); return l.length ? `<h3>${n}</h3>${hubLinks(l)}` : ''; }).join('');
const hi = (a, m) => D.CLIM[a.c].hi[m];
const wet = (a, m) => D.CLIM[a.c].wet.includes(m + 1);
const beachOk = (a, m) => a.tags.includes('b') && hi(a, m) >= 24 && !wet(a, m);
const beachMild = (a, m) => a.tags.includes('b') && hi(a, m) >= 22 && hi(a, m) < 24 && !wet(a, m);
const snowOk = (a, m) => a.tags.includes('w') && hi(a, m) <= 6;
const cityOk = (a, m) => /[cs]/.test(a.tags) && hi(a, m) >= 12 && hi(a, m) <= 30 && !wet(a, m);
const flight = (o, a) => K.fmtDur(K.estMinutes(K.km(D.byCode[o], a)));
const ranges = ok => { // [true,false,...] -> "May–Oct" style text
  const idx = MONTHS.map((_, i) => i).filter(i => ok[i]); if (!idx.length) return ''; if (idx.length === 12) return 'all year';
  const runs = []; let s = idx[0], p = idx[0];
  for (const i of idx.slice(1)) { if (i === p + 1) p = i; else { runs.push([s, p]); s = p = i; } } runs.push([s, p]);
  if (runs.length > 1 && runs[0][0] === 0 && runs.at(-1)[1] === 11) { runs[0][0] = runs.at(-1)[0]; runs.pop(); }
  return runs.map(([x, y]) => x === y ? SHORT[x] : `${SHORT[x]}–${SHORT[y]}`).join(', ');
};
const nextDate = m => { const now = new Date(), y = now.getUTCMonth() > m ? now.getUTCFullYear() + 1 : now.getUTCFullYear(); return `${y}-${String(m + 1).padStart(2, '0')}-10`; };

const NAV = `<nav class="top"><a class="brand" href="/">Holiday Flight Finder</a><a href="/last-minute-flights.html">Last-minute</a><a href="/when/">Where's warm</a><a href="/destinations/">Destinations</a><a href="/cheap-flights-from/">From your airport</a><a href="/best-flight-fares.html">Best fares guide</a></nav>`;
function page({ path, title, desc, h1, lead, crumbs = [], body, ld = [], scripts = '' }) {
  const url = SITE + path;
  const bc = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ name: 'Home', path: '/' }, ...crumbs].map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: SITE + c.path })) };
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<link rel="icon" href="/img/logo.svg" type="image/svg+xml">
<link rel="icon" href="/img/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/icon-180.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#1557d6">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Holiday Flight Finder"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700..800&family=Barlow+Condensed:wght@700&family=Barlow:wght@400;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/pages.css?v=${VER}">
${[bc, ...ld].map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
<header><div class="wrap">${NAV}
<div class="crumbs"><a href="/">Home</a>${crumbs.map(c => ` › ${c.path === path ? esc(c.name) : `<a href="${c.path}">${esc(c.name)}</a>`}`).join('')}</div>
<h1>${esc(h1)}</h1>${lead ? `<p>${lead}</p>` : ''}</div></header>
<main class="wrap">
${body}
<footer><a href="/">Flight finder</a><a href="/last-minute-flights.html">Last-minute flights</a><a href="/when/">Where's warm by month</a><a href="/destinations/">Destinations A–Z</a><a href="/privacy.html">Privacy</a><a href="/affiliate-disclosure.html">Affiliate disclosure</a>
<p>Temperatures are long-term averages (typical daily highs), not forecasts. Flight times are estimates from distance for a nonstop flight. Fares shown are indicative prices for one adult and change all the time.</p></footer>
</main>
${scripts}
</body>
</html>
`;
}
const out = [];
const write = (path, html, pri = '0.6') => { const f = path.endsWith('/') ? path.slice(1) + 'index.html' : path.slice(1); mkdirSync(f.split('/').slice(0, -1).join('/') || '.', { recursive: true }); writeFileSync(f, html); out.push([path, pri]); };
const liveScripts = `<script src="/affiliates.js?v=${VER}"></script><script src="/js/data.js?v=${VER}"></script><script src="/js/live.js?v=${VER}"></script>`;

// ---------- Destination pages ----------
for (const a of dests) {
  const cl = D.CLIM[a.c], acts = P.placeActs(a.c), tags = [...a.tags].map(t => TAG[t]).filter(Boolean);
  const beachM = ranges(MONTHS.map((_, m) => beachOk(a, m))), snowM = ranges(MONTHS.map((_, m) => snowOk(a, m))), cityM = ranges(MONTHS.map((_, m) => cityOk(a, m)));
  const best = a.tags.includes('b') && beachM ? cl.hi.map((h, m) => [m, beachOk(a, m) ? h : -99]).sort((x, y) => y[1] - x[1])[0][0]
    : a.tags.includes('w') && snowM ? cl.hi.indexOf(Math.min(...cl.hi))
    : cl.hi.map((h, m) => [m, wet(a, m) ? 99 : Math.abs(h - 22)]).sort((x, y) => x[1] - y[1])[0][0];
  const plan = K.buildAgenda({ acts, city: a.city, tags: a.tags, nights: 5, rt: true, party: { adults: 2, kids: [{ age: 4, seat: true }, { age: 9, seat: true }] }, exp: a.tags.includes('b') && beachM ? ['beach'] : [], month: best + 1, clim: cl });
  const adultPlan = K.buildAgenda({ acts, city: a.city, tags: a.tags, nights: 3, rt: true, party: { adults: 2, kids: [] }, exp: [], month: best + 1, clim: cl });
  const planHtml = r => `<ol class="plan">${r.days.map(d => `<li class="d"><b>Day ${d.n}</b>${d.items.map(i => `<span>${esc(i.when)}: ${esc(i.name)}</span>`).join('')}</li>`).join('')}</ol>`;
  const goodFor = [beachM && `a beach holiday in ${beachM}`, snowM && `snow and winter trips in ${snowM}`, cityM && /[cs]/.test(a.tags) && `sightseeing in ${cityM}`].filter(Boolean);
  const fromOk = h => h !== a.c && D.byCode[h].iso !== a.iso;
  const from = [...new Set([...HUBS.filter(fromOk).sort((x, y) => K.km(D.byCode[x], a) - K.km(D.byCode[y], a)).slice(0, 5), ...['LHR', 'DXB', 'SIN', 'JFK', 'SYD', 'JNB'].filter(fromOk)])].slice(0, 9);
  const same = D.ALL.filter(x => x.iso === a.iso && x.c !== a.c && x.c !== 'HHN');
  const desc = `${a.city}, ${a.country}: ${goodFor.length ? 'best for ' + goodFor.join('; ') + '. ' : ''}Weather by month, ${acts.length ? 'things to do with kids, ' : ''}a day-by-day family plan and flight times from airports worldwide.`;
  write(pageOf(a), page({
    path: pageOf(a),
    title: `${a.city} holidays: weather by month, things to do & family plan | Holiday Flight Finder`,
    desc: desc.slice(0, 300),
    h1: `${a.city} holidays: weather, things to do and a family plan`,
    lead: `${esc(a.country)} · ${esc(tags.join(' · ') || 'Holiday destination')}.${goodFor.length ? ' Best for ' + esc(goodFor.join('; ')) + '.' : ''}`,
    crumbs: [{ name: 'Destinations', path: '/destinations/' }, { name: a.city, path: pageOf(a) }],
    ld: [{ '@context': 'https://schema.org', '@type': 'TouristDestination', name: a.city, address: { '@type': 'PostalAddress', addressCountry: a.iso }, geo: { '@type': 'GeoCoordinates', latitude: a.la, longitude: a.lo }, ...(acts.length ? { includesAttraction: acts.slice(0, 8).map(x => ({ '@type': 'TouristAttraction', name: x.name })) } : {}) }],
    body: `<div class="cta"><a class="btn go" href="/?to=${a.c}">Find flights to ${esc(a.city)}</a><a class="btn alt" href="/?to=${a.c}&plan=1">Plan the days with your dates</a></div>
<h2>${esc(a.city)} weather by month</h2>
<p class="note">Typical daytime high in °C (a long-term average, not a forecast). ${cl.wet.length ? 'Rainiest months are marked. ' : ''}${a.tags.includes('b') ? '✓ beach weather (24°C or more); ~ mild winter sun (22–23°C): warm enough for the beach, but the sea can feel cool.' : ''}</p>
<div class="tbl"><table class="clim"><thead><tr><th></th>${SHORT.map(m => `<th>${m}</th>`).join('')}</tr></thead><tbody>
<tr><td>High °C</td>${cl.hi.map(h => `<td>${h}</td>`).join('')}</tr>
${cl.wet.length ? `<tr><td>Rainy</td>${MONTHS.map((_, m) => `<td>${wet(a, m) ? 'yes' : ''}</td>`).join('')}</tr>` : ''}
${a.tags.includes('b') ? `<tr><td>Beach weather</td>${MONTHS.map((_, m) => `<td class="${beachOk(a, m) ? 'yes' : ''}">${beachOk(a, m) ? '✓' : beachMild(a, m) ? '~' : ''}</td>`).join('')}</tr>` : ''}
${a.tags.includes('w') ? `<tr><td>Winter season</td>${MONTHS.map((_, m) => `<td class="${snowOk(a, m) ? 'yes' : ''}">${snowOk(a, m) ? '✓' : ''}</td>`).join('')}</tr>` : ''}
</tbody></table></div>
${acts.length ? `<h2>Things to do in ${esc(a.city)}</h2><ul class="acts">${acts.map(x => `<li>${esc(x.name)} <span class="note">${[...x.f].map(f => FLAG[f]).filter(Boolean).join(' · ')}</span></li>`).join('')}</ul><p class="note">Well-known places from our notes. Opening times and seasonal closures change: check before you go.</p>` : ''}
<h2>A 5-night family plan for ${esc(a.city)} in ${MONTHS[best]}</h2>
<p class="note">For two adults and children aged 4 and 9. ${esc(plan.notes.join(' '))} <a href="/?to=${a.c}&plan=1&d1=${nextDate(best)}">Make one for your own dates and travellers</a>.</p>
${planHtml(plan)}
<h2>3 nights in ${esc(a.city)} without children</h2>
${planHtml(adultPlan)}
<h2>Flights to ${esc(a.city)}</h2>
<p class="note">Estimated nonstop flying time. Not every route has a nonstop flight: the finder shows real options and prices.</p>
<div class="grid">${from.map(o => `<div class="card"><h3>From ${esc(D.byCode[o].city)}</h3><p>About ${flight(o, a)} flying</p><p><a href="/?from=${o}&to=${a.c}">Compare flights ${o} → ${a.c}</a></p></div>`).join('')}</div>
${same.length ? `<h2>More in ${esc(a.country)}</h2><ul class="links">${same.map(x => `<li><a href="${pageOf(x)}">${esc(x.city)}</a></li>`).join('')}</ul>` : ''}
<h2>When to go</h2><ul class="links">${MONTHS.map((m, i) => `<li><a href="/when/${msl(i)}.html">Where's warm in ${m}</a></li>`).join('')}</ul>`
  }), acts.length ? '0.7' : '0.5');
}

// Destinations hub
const byCont = Object.entries(D.CONT).map(([k, v]) => [v, dests.filter(a => a.cont === k).sort((x, y) => x.city.localeCompare(y.city))]);
write('/destinations/', page({
  path: '/destinations/', title: 'Holiday destinations A–Z: weather, things to do and family plans | Holiday Flight Finder',
  desc: `Guides to ${dests.length} holiday destinations: typical weather by month, beach and snow seasons, things to do with children and ready-made day-by-day plans.`,
  h1: 'Holiday destinations A–Z', lead: 'Weather by month, things to do with children and a day-by-day plan for each place.',
  crumbs: [{ name: 'Destinations', path: '/destinations/' }],
  body: byCont.map(([n, l]) => `<h2>${esc(n)}</h2><ul class="links">${l.map(a => `<li><a href="${pageOf(a)}">${esc(a.city)}</a> <span class="note">${esc(a.country)}</span></li>`).join('')}</ul>`).join('')
}), '0.8');

// ---------- Where's warm by month ----------
// Worldwide: places are grouped by region, not measured from one departure airport. The finder
// works out flight times from the visitor's own airport.
const ideal = (a, m) => Math.abs(hi(a, m) - 29);
const byRegion = (list, cap) => REGIONS.map(([r, n]) => [n, list.filter(a => regionOf(a) === r).slice(0, cap)]).filter(([, l]) => l.length);
for (let m = 0; m < 12; m++) {
  const M = MONTHS[m];
  const card = a => `<div class="card"><h3><a href="${pageOf(a)}">${esc(a.city)}</a></h3><p>${esc(a.country)} · typically <b>${hi(a, m)}°C</b></p><p><a href="/?to=${a.c}&d1=${nextDate(m)}">Compare flights</a></p></div>`;
  const beach = dests.filter(a => beachOk(a, m)).sort((x, y) => ideal(x, m) - ideal(y, m));
  const mild = dests.filter(a => beachMild(a, m)).sort((x, y) => x.city.localeCompare(y.city));
  const city = dests.filter(a => cityOk(a, m) && a.tags.includes('s')).sort((x, y) => Math.abs(hi(x, m) - 22) - Math.abs(hi(y, m) - 22));
  const snow = dests.filter(a => snowOk(a, m)).sort((x, y) => hi(x, m) - hi(y, m));
  const parks = dests.filter(a => a.tags.includes('p') && hi(a, m) >= 8 && !wet(a, m)).sort((x, y) => x.city.localeCompare(y.city));
  const sec = (h, l, note, cap = 12) => { const g = byRegion(l, cap); return g.length ? `<h2>${h}</h2>${note ? `<p class="note">${note}</p>` : ''}${g.map(([n, x]) => `<h3>${esc(n)}</h3><div class="grid">${x.map(card).join('')}</div>`).join('')}` : ''; };
  const top = byRegion(beach, 1).map(([, x]) => x[0].city);
  write(`/when/${msl(m)}.html`, page({
    path: `/when/${msl(m)}.html`,
    title: `Where is warm in ${M}? Beach, city and ${[11, 0, 1, 2, 5, 6, 7].includes(m) ? 'snow' : 'family'} holidays worldwide | Holiday Flight Finder`,
    desc: `Where to go in ${M}: beach weather in ${top.slice(0, 5).join(', ')}${top.length ? ' and more' : ''}, plus city breaks${snow.length ? ', snow trips' : ''} and theme parks in Europe, the Middle East, Asia, Africa, the Americas and the Pacific, with typical temperatures.`,
    h1: `Where's warm in ${M}?`, lead: `Holiday ideas for ${M} around the world, matched to typical weather: beach weather means a typical high of 24°C or more outside the rainy season. The finder shows flight times and fares from your own airport.`,
    crumbs: [{ name: "Where's warm", path: '/when/' }, { name: M, path: `/when/${msl(m)}.html` }],
    body: `<div class="cta"><a class="btn go" href="/?region=ANY&exp=beach&d1=${nextDate(m)}">Find beach holidays in ${M} from your airport</a><a class="btn alt" href="/last-minute-flights.html">Last-minute fares</a></div>
${sec(`Beach weather in ${M}`, beach, 'Closest to about 29°C first.')}${!beach.length ? `<p class="note">No destination we list is typically 24°C or warmer outside its rainy season in ${M}.</p>` : ''}
${sec('Mild winter sun (22–23°C)', mild, 'Warm enough for the beach and the pool; the sea can feel cool for children.')}
${sec('City breaks with pleasant weather', city, 'Typical highs between 12°C and 30°C and outside the rainy season.', 8)}
${sec('Snow and winter holidays', snow)}
${sec('Theme parks and big days out', parks)}
<h2>Other months</h2><ul class="links">${MONTHS.map((x, i) => `<li><a href="/when/${msl(i)}.html">${x}</a></li>`).join('')}</ul>`
  }), '0.8');
}
write('/when/', page({
  path: '/when/', title: "Where's warm by month: holiday ideas for every month | Holiday Flight Finder",
  desc: 'Month-by-month holiday ideas around the world: where it is warm enough for the beach, the best city breaks and when to go for snow, with typical temperatures.',
  h1: "Where's warm by month", crumbs: [{ name: "Where's warm", path: '/when/' }],
  body: `<div class="grid">${MONTHS.map((M, m) => { const b = byRegion(dests.filter(a => beachOk(a, m)).sort((x, y) => ideal(x, m) - ideal(y, m)), 1).map(([n, x]) => `${x[0].city} (${n})`); return `<div class="card"><h3><a href="/when/${msl(m)}.html">${M}</a></h3><p class="note">Beach weather: ${esc(b.join(', '))}</p></div>`; }).join('')}</div>`
}), '0.8');

// ---------- Cheap flights from <hub> ----------
for (const o of HUBS) {
  const a = D.byCode[o], p = `/cheap-flights-from/${K.slug(a.city)}.html`;
  const pick = m => dests.filter(x => x.iso !== a.iso && beachOk(x, m)).sort((x, y) => K.km(a, x) - K.km(a, y)).slice(0, 3);
  write(p, page({
    path: p, title: `Cheap flights from ${a.city} (${o}): lowest fares now & where to go | Holiday Flight Finder`,
    desc: `The lowest recent fares from ${a.city} ${o} for the next few weeks, plus where's warm each month and how long the flights take. Compare booking sites and plan your days.`,
    h1: `Cheap flights from ${a.city}`, lead: `Recent lowest fares from ${esc(a.city)} (${o}) for trips starting in the next few days, and sunny ideas for every month.`,
    crumbs: [{ name: 'Cheap flights from', path: '/cheap-flights-from/' }, { name: a.city, path: p }],
    body: `<div class="live" data-live data-origin="${o}" data-start="3" data-len="7"><p class="note">Loading recent fares… (needs JavaScript)</p></div>
<div class="cta"><a class="btn go" href="/?from=${o}">Search all destinations from ${esc(a.city)}</a></div>
<h2>Nearest beach weather from ${esc(a.city)}, month by month</h2>
<div class="tbl"><table><thead><tr><th>Month</th><th>Closest places with beach weather</th></tr></thead><tbody>${MONTHS.map((M, m) => `<tr><td><a href="/when/${msl(m)}.html">${M}</a></td><td>${pick(m).map(x => `<a href="${pageOf(x)}">${esc(x.city)}</a> ${hi(x, m)}°C, ~${flight(o, x)}`).join(' · ') || '—'}</td></tr>`).join('')}</tbody></table></div>
<p class="note">Flight times are distance estimates for a nonstop flight. <a href="/best-flight-fares.html">How to find the best fare for a family</a>.</p>
<h2>Other airports near ${esc(a.city)}</h2>${hubLinks(HUBS.filter(x => x !== o).sort((x, y) => K.km(a, D.byCode[x]) - K.km(a, D.byCode[y])).slice(0, 6))}
<p><a href="/cheap-flights-from/">All departure airports worldwide</a></p>`,
    scripts: liveScripts
  }), '0.8');
}
write('/cheap-flights-from/', page({
  path: '/cheap-flights-from/', title: 'Cheap flights from your airport: Europe, Middle East, Asia, Africa, Americas | Holiday Flight Finder',
  desc: `Lowest recent fares and holiday ideas from ${HUBS.length} airports worldwide, in your local currency: Europe, the Middle East, Asia, Africa, the Americas and Australia.`,
  h1: 'Cheap flights from your airport', lead: `Pick your airport to see the lowest recent fares from it, in your local currency, and where's warm each month. ${HUBS.length} airports worldwide.`,
  crumbs: [{ name: 'Cheap flights from', path: '/cheap-flights-from/' }],
  body: hubsByRegion() + `<div class="cta"><a class="btn go" href="/">Or search from any airport</a></div>`
}), '0.9');

// ---------- Last-minute ----------
write('/last-minute-flights.html', page({
  path: '/last-minute-flights.html', title: 'Last-minute flights & holiday destinations: cheapest fares this week | Holiday Flight Finder',
  desc: "Last-minute holiday ideas: the cheapest recent fares from your airport for trips starting in the next few days, and where's warm right now. Compare booking sites, then plan the days.",
  h1: 'Last-minute flights and holiday ideas', lead: 'The cheapest fares people found recently for trips starting in the next few days, from the airport you choose.',
  crumbs: [{ name: 'Last-minute flights', path: '/last-minute-flights.html' }],
  ld: [{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: [
    ['Are last-minute flights cheaper?', 'Sometimes, but not reliably. Airlines usually raise fares as seats sell, so the cheapest last-minute fares tend to be on less popular routes and days. Being flexible about where you go matters more than when you book.'],
    ['How do I find the cheapest last-minute destination?', 'Start from your airport and compare destinations rather than one route: the list on this page shows the lowest recent fares for trips starting in the next few days. Then check the real price for your whole party, bags included, on the booking site.'],
    ['Are these prices guaranteed?', 'No. They are indicative fares for one adult that other travellers found recently. Always confirm the final price, including bags and seats, before you book.']
  ].map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }],
  body: `<div class="live" data-live data-origins="${HUBS.join(',')}" data-nearest data-start="2" data-len="7"><p class="note">Loading recent fares… (needs JavaScript)</p></div>
<h2>Where's warm right now</h2><p><a href="/when/${msl(new Date().getUTCMonth())}.html">This month</a> · <a href="/when/${msl((new Date().getUTCMonth() + 1) % 12)}.html">Next month</a> · <a href="/when/">All months</a></p>
<h2>Tips for last-minute family trips</h2>
<ul class="acts"><li><b>Be flexible on the place, not just the date.</b> Comparing several destinations from your airport finds better fares than waiting for one route to drop.</li>
<li><b>Check nearby airports.</b> A second airport (for example Frankfurt-Hahn instead of Frankfurt) can be cheaper but further away: count the transfer time and cost.</li>
<li><b>Price the whole party.</b> A cheap fare for one adult can look very different once children's seats, checked bags and seats together are added.</li>
<li><b>Look at the weather for the month.</b> “Beach” in winter in southern Europe often means 17–19°C: fine for walks, too cool for most children to swim.</li>
<li><b>Book soon once you've decided.</b> Last-minute fares change by the hour.</li></ul>
<h2>Cheap flights from your airport</h2>${hubsByRegion()}`,
  scripts: liveScripts
}), '0.9');

// ---------- Best fares guide ----------
write('/best-flight-fares.html', page({
  path: '/best-flight-fares.html', title: 'How to find the best flight fare for a family holiday | Holiday Flight Finder',
  desc: 'A practical guide to finding the best flight fare for a family: compare total prices not headline fares, use nearby airports, be flexible on dates and destination, and watch bag and seat fees.',
  h1: 'How to find the best flight fare for a family', lead: 'The lowest headline fare is often not the cheapest trip. Here is how to compare properly.',
  crumbs: [{ name: 'Best fares guide', path: '/best-flight-fares.html' }],
  ld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: 'How to find the best flight fare for a family', dateModified: today, author: { '@type': 'Organization', name: 'Holiday Flight Finder' } }],
  body: `<h2>1. Compare the total for everyone</h2><p>Fares are usually advertised for one adult. Children's fares, babies on a lap, checked bags and paying to sit together can add a lot. Compare the total for your whole party with the same bags on each site.</p>
<h2>2. Compare several sites for the same flight</h2><p>Comparison sites (Google Flights, Skyscanner, Kayak), travel agencies and the airline itself can show different prices for the same flight. Agencies are sometimes cheaper but can be harder to deal with when plans change. <a href="/">The flight finder</a> opens each site with your route, dates and travellers filled in.</p>
<h2>3. Be flexible on dates</h2><p>Flying midweek, or a day either side of school holidays, is often cheaper. Holiday weekends and the first day of school breaks are usually the most expensive.</p>
<h2>4. Consider nearby airports</h2><p>A second airport can be cheaper, but count the journey there, parking and the time with tired children. Frankfurt and Frankfurt-Hahn, for example, are about 120 km apart.</p>
<h2>5. Be flexible on where you go</h2><p>Comparing destinations from your airport usually saves more than waiting for one route to drop. See <a href="/last-minute-flights.html">the cheapest recent fares from your airport</a> and <a href="/when/">where's warm each month</a>.</p>
<h2>6. Check what is included</h2><p>Low-cost fares often include only a small under-seat bag. Check bag allowances, seat fees and change rules before you compare.</p>
<h2>7. Prices shown on this site</h2><p>Where we show a price, it is an indicative fare for one adult that travellers found recently, labelled with its source and time. It is never a quote: always confirm the final price on the booking site.</p>
<div class="cta"><a class="btn go" href="/">Start a search</a></div>`
}), '0.7');

// ---------- Sitemap ----------
const urls = [['/', '1.0'], ['/claude.html', '0.6'], ...out];
writeFileSync('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([p, pr]) => `<url><loc>${SITE}${p}</loc><lastmod>${today}</lastmod><priority>${pr}</priority></url>`).join('\n')}\n</urlset>\n`);
writeFileSync('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log('pages', out.length);
