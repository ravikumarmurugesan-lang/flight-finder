// Live indicative fares for the guide pages (last-minute and "cheap flights from" pages).
// Uses the site's price helper: recent Aviasales fares for ONE ADULT, never a quote.
(function () {
const API = (typeof window.PRICE_API === 'string' ? window.PRICE_API : '').replace(/\/$/, '');
const D = window.FFDATA;
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const fmtD = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(s + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
const safe = u => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)aviasales\.com$/.test(x.hostname) ? x.href : ''; } catch (e) { return ''; } };

for (const el of document.querySelectorAll('[data-live]')) {
  const origins = (el.dataset.origins || el.dataset.origin || 'FRA').split(',').filter(c => D.byCode[c]);
  const start = +(el.dataset.start || 3), len = +(el.dataset.len || 7);
  const ME = ['AE', 'QA', 'SA', 'OM', 'KW', 'BH', 'JO', 'IL', 'LB', 'IQ', 'IR', 'YE'];
  const REG = [['EU', 'Europe'], ['ME', 'Middle East'], ['AS', 'Asia'], ['AF', 'Africa'], ['AM', 'The Americas'], ['OC', 'Australia & New Zealand']];
  const reg = a => ME.includes(a.iso) ? 'ME' : (a.cont === 'NA' || a.cont === 'SA') ? 'AM' : a.cont;
  const opt = c => `<option value="${c}">${esc(D.byCode[c].city)} (${c})</option>`;
  const sel = origins.length > 1
    ? `<label>Flying from <select>${REG.map(([r, n]) => { const l = origins.filter(c => reg(D.byCode[c]) === r); return l.length ? `<optgroup label="${n}">${l.map(opt).join('')}</optgroup>` : ''; }).join('')}</select></label>` : '';
  el.innerHTML = `${sel}<div class="res" aria-live="polite"></div>`;
  const res = el.querySelector('.res'), s = el.querySelector('select');
  let saved = null;
  if (s) { try { saved = localStorage.getItem('ff-live-origin'); if (saved && origins.includes(saved)) s.value = saved; else saved = null; } catch (e) {} }
  const load = async () => {
    const o = s ? s.value : origins[0], a = D.byCode[o], cur = (D.CURBY[a.iso] || 'EUR');
    if (s) try { localStorage.setItem('ff-live-origin', o); } catch (e) {}
    const d1 = inDays(start), d2 = inDays(start + len);
    const finder = `/?from=${o}&d1=${d1}&d2=${d2}`;
    if (!API) { res.innerHTML = `<p class="note">Live fares aren't available right now. <a href="${finder}">Open the flight finder</a> to search.</p>`; return; }
    res.innerHTML = '<p class="note">Checking recent fares…</p>';
    try {
      const q = new URLSearchParams({ origins: o, d1, d2, cur: cur.toLowerCase() });
      const r = await fetch(API + '/discover?' + q);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.status);
      const fmt = v => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(v); } catch (e) { return v + ' ' + cur; } };
      const rows = (j.cheapest || []).filter(x => x.destAirport && x.destAirport !== o && D.byCode[x.destAirport] && D.byCode[x.destAirport].iso !== a.iso).slice(0, 15);
      if (!rows.length) { res.innerHTML = `<p class="note">No recent fares were saved for these dates. <a href="${finder}">Search in the flight finder</a> for live prices from booking sites.</p>`; return; }
      const name = c => D.byCode[c] ? D.byCode[c].city : c;
      const now = new Date(), tday = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
      const age = f => { if (!/^\d{4}-\d{2}-\d{2}$/.test(f || '')) return ''; const n = Math.max(0, Math.round((tday - Date.parse(f + 'T00:00:00Z')) / 864e5)); return `<br><small class="note${n > 3 ? ' old' : ''}">${n === 0 ? 'seen today' : n === 1 ? 'seen yesterday' : 'seen ' + n + ' days ago'}${n > 3 ? ' · may have changed' : ''}</small>`; };
      res.innerHTML = `<p class="note"><span class="qs">Indicative</span> Lowest fares Aviasales users found recently from ${esc(a.city)}, for one adult, leaving ${esc(fmtD(d1))}–${esc(fmtD(inDays(start + 6)))}${j.approx ? ' (some for nearby dates)' : ''}. Each fare shows when a search last saw it; prices change quickly, so always confirm on the booking site.</p>
      <div class="tbl"><table><thead><tr><th>Destination</th><th>From</th><th>Dates</th><th>Stops</th><th></th></tr></thead><tbody>${rows.map(x => {
        const known = D.byCode[x.destAirport], link = safe(x.link);
        return `<tr><td>${known ? `<a href="/destinations/${slug(known.city)}.html">${esc(known.city)}</a>` : esc(name(x.destAirport))}<br><small class="note">${esc(known ? known.country : x.destAirport)}${x.airlineName ? ' · ' + esc(x.airlineName) : ''}</small></td><td data-l="From"><b>${esc(fmt(x.price))}</b>${age(x.foundAt)}</td><td data-l="Dates">${esc(fmtD(x.dep))}${x.ret ? '–' + esc(fmtD(x.ret)) : ''}</td><td data-l="Stops">${x.stops === 0 ? 'Nonstop' : x.stops ? x.stops + ' stop' + (x.stops > 1 ? 's' : '') : ''}</td><td>${link ? `<a href="${esc(link)}" target="_blank" rel="sponsored noopener">See fare ↗</a><br>` : ''}${known ? `<a href="/?from=${o}&to=${x.destAirport}&d1=${esc(x.dep || d1)}${x.ret ? '&d2=' + esc(x.ret) : ''}">Compare &amp; plan</a>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="note">“See fare” opens Aviasales, a partner site (<a href="/affiliate-disclosure.html">how we earn</a>). “Compare &amp; plan” opens our finder with the trip filled in, other booking sites and a day-by-day plan.</p>`;
    } catch (e) {
      res.innerHTML = `<p class="note">The fare service isn't responding right now. <a href="${finder}">Open the flight finder</a> to search booking sites directly.</p>`;
    }
  };
  if (s) s.onchange = load;
  // First visit to a page with many airports: start from the one nearest the visitor (rough location from the price helper).
  if (s && !saved && el.hasAttribute('data-nearest') && API) {
    const km = (w, b) => { const r = Math.PI / 180, x = Math.sin((b.la - w.lat) * r / 2) ** 2 + Math.cos(w.lat * r) * Math.cos(b.la * r) * Math.sin((b.lo - w.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
    fetch(API + '/where').then(r => r.ok ? r.json() : null).then(w => {
      if (w && isFinite(w.lat) && isFinite(w.lon)) { const best = origins.slice().sort((x, y) => km(w, D.byCode[x]) - km(w, D.byCode[y]))[0]; if (best) s.value = best; }
    }).catch(() => {}).finally(load);
  } else load();
}
})();
