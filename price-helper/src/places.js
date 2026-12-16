// GET /places?code=LCA[&kids=1]  -> things to do at a destination, from Google Places API (New) Text Search.
// Key: npx wrangler secret put GOOGLE_PLACES_KEY  (a Google Cloud API key restricted to the Places API (New)).
// Only destinations the site knows are accepted, so the endpoint can't be used for arbitrary searches.
// Google's content is not stored here (no server cache); each result links to its Google Maps page.
import DATA from '../../js/data.js';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
// Name, type, Maps link and location only: these stay on the Text Search Pro tier (no ratings).
const FIELDS = 'places.id,places.displayName,places.primaryType,places.types,places.googleMapsUri,places.businessStatus,places.location';
const SKIP = new Set(['lodging', 'hotel', 'resort_hotel', 'restaurant', 'cafe', 'bar_and_grill', 'travel_agency', 'tour_agency', 'tourist_information_center', 'airport', 'car_rental', 'real_estate_agency', 'parking', 'bus_station', 'train_station', 'transit_station', 'store', 'grocery_store', 'supermarket']);

// Turn Google place types into the plan's activity flags (see js/places.js for the letters).
export function flagsFor(types, name) {
  const t = new Set(types || []), n = String(name || '').toLowerCase(), f = new Set();
  const any = (...k) => k.some(x => t.has(x));
  if (any('amusement_park', 'water_park', 'zoo', 'aquarium', 'wildlife_park', 'amusement_center')) { f.add('p'); f.add('k'); }
  if (any('amusement_park', 'water_park', 'national_park', 'ski_resort', 'state_park')) f.add('d');
  if (t.has('water_park')) f.add('o');
  if (any('museum', 'art_gallery', 'planetarium', 'performing_arts_theater', 'aquarium', 'shopping_mall')) f.add('i');
  if (any('museum', 'art_gallery', 'historical_landmark', 'historical_place', 'monument', 'church', 'place_of_worship', 'cultural_landmark', 'castle', 'tourist_attraction', 'planetarium', 'observation_deck')) f.add('s');
  if (any('beach')) { f.add('b'); f.add('k'); }
  if (any('national_park', 'park', 'hiking_area', 'garden', 'botanical_garden', 'state_park', 'nature_preserve', 'wildlife_refuge', 'scenic_spot')) f.add('n');
  if (any('park', 'playground', 'botanical_garden')) f.add('k');
  if (any('ski_resort')) { f.add('w'); f.add('k'); }
  if (any('shopping_mall', 'market', 'plaza', 'marina', 'farmers_market')) f.add('c');
  if (any('night_club', 'bar', 'wine_bar', 'casino')) { f.add('a'); f.add('e'); }
  if (/science|natural history|children|kids|dinosaur|toy|lego|miniatur/.test(n)) f.add('k');
  if (!f.size) f.add('s');
  return [...f].join('');
}
// "Heraklion (Crete)" -> "Heraklion, Crete"; airport-style names -> the place people search for.
export function placeName(a) {
  const fix = { MLE: 'Maldives', TFS: 'Tenerife', LHR: 'London', LGW: 'London', HHN: 'Hunsrück' };
  return fix[a.c] || a.city.replace(/\s*\((.*)\)/, ', $1');
}
const km = (a, b) => { const r = Math.PI / 180, x = (b.lo - a.lo) * r * Math.cos((a.la + b.la) * r / 2), y = (b.la - a.la) * r; return Math.sqrt(x * x + y * y) * 6371; };

export async function places(env, params) {
  if (!env.GOOGLE_PLACES_KEY) return { status: 503, body: { error: 'not_configured' } };
  const a = DATA.byCode[(params.get('code') || '').toUpperCase()];
  if (!a) return { status: 400, body: { error: 'bad_request', detail: 'code' } };
  const where = `${placeName(a)}, ${a.country}`;
  const queries = [`top tourist attractions in ${where}`];
  if (params.get('kids') === '1') queries.push(`things to do with kids in ${where}`);
  if (a.tags.includes('b')) queries.push(`best beaches near ${where}`);
  if (a.tags.includes('n')) queries.push(`nature and parks near ${where}`);
  let results;
  try {
    results = await Promise.all(queries.map(textQuery => fetch(ENDPOINT, {
      method: 'POST', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env.GOOGLE_PLACES_KEY, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify({ textQuery, pageSize: 20, languageCode: 'en', locationBias: { circle: { center: { latitude: a.la, longitude: a.lo }, radius: 50000 } } })
    }).then(async r => { if (!r.ok) throw new Error('http_' + r.status); return (await r.json()).places || []; })));
  } catch (e) { return { status: 502, body: { error: 'provider_unavailable', detail: String(e.message || e) } }; }
  const seen = new Set(), out = [];
  for (const list of results) for (const p of list) {
    const name = p.displayName && p.displayName.text;
    if (!p.id || !name || seen.has(p.id)) continue; seen.add(p.id);
    if (p.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
    const types = p.types || [];
    if (SKIP.has(p.primaryType) || (!p.primaryType && types.some(t => SKIP.has(t)))) continue;
    if (p.location && km(a, { la: p.location.latitude, lo: p.location.longitude }) > 90) continue;
    out.push({ id: p.id, name, f: flagsFor(types, name), url: /^https:\/\/maps\.google\.com\/|^https:\/\/www\.google\.com\/maps/.test(p.googleMapsUri || '') ? p.googleMapsUri : '' });
  }
  return { status: 200, body: { places: out.slice(0, 40), source: 'Google Maps', checkedAt: new Date().toISOString() } };
}
