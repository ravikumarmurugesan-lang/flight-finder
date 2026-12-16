// Builds visa/<PASSPORT>.json from the Passport Index dataset (MIT licence):
//   https://github.com/imorte/passport-index-data  (scraped from passportindex.org)
// Usage: node tools/build-visa.mjs <path to passport-index-tidy-iso2.csv> <as-of date YYYY-MM-DD>
// Only destinations the site lists are kept. Codes: F<days>|F visa-free, A on arrival, T electronic travel
// authorisation, E e-visa, R visa required, N no admission, H own country.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../js/data.js');
const [csvPath, asOf] = process.argv.slice(2);
if (!csvPath || !/^\d{4}-\d{2}-\d{2}$/.test(asOf || '')) { console.error('usage: node tools/build-visa.mjs <tidy-iso2.csv> <YYYY-MM-DD>'); process.exit(1); }
const dests = new Set(D.C.map(c => c.iso));
const code = v => /^\d+$/.test(v) ? 'F' + v : { 'visa free': 'F', 'visa on arrival': 'A', eta: 'T', 'e-visa': 'E', 'visa required': 'R', 'no admission': 'N', '-1': 'H' }[v] || '';
const by = {};
for (const line of readFileSync(csvPath, 'utf8').trim().split('\n').slice(1)) {
  const [p, d, req] = line.split(',').map(s => s.trim());
  if (!/^[A-Z]{2}$/.test(p) || !dests.has(d)) continue;
  const c = code(req); if (!c) continue;
  (by[p] ||= {})[d] = c;
}
rmSync('visa', { recursive: true, force: true }); mkdirSync('visa');
const list = Object.keys(by).sort();
for (const p of list) writeFileSync(`visa/${p}.json`, JSON.stringify({ asOf, source: 'Passport Index data (passportindex.org)', d: by[p] }));
writeFileSync('visa/index.json', JSON.stringify({ asOf, passports: list }));
console.log('passports', list.length, 'destinations', dests.size, 'as of', asOf);
