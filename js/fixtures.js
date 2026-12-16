// DEMO / DEVELOPMENT ONLY. Fictional sellers and prices used to show the comparison layout.
// Loaded only with ?demo=1 and never on the production domain (see app.js: demoAllowed()).
(function (root) {
const fx = {
  dates: ['2026-12-23', '2026-12-27'],
  label: 'Demo data: every seller, flight and price below is fictional.',
  capability: { party: true, ages: true, bags: true, seats: true, sellers: true, refresh: true },
  // Same fictional itinerary sold by three sellers (prices in EUR minor units)
  itinerary: {
    segments: [
      { carrier: 'XD', number: '101', from: 'FRA', to: 'LCA', dep: '2026-12-23T07:10', arr: '2026-12-23T11:40' },
      { carrier: 'XD', number: '102', from: 'LCA', to: 'FRA', dep: '2026-12-27T12:40', arr: '2026-12-27T15:30' }
    ]
  },
  offers(cur) {
    if (cur !== 'EUR') return [];
    const it = fx.itinerary, base = { source: 'demo', airline: 'Example Air (fictional)', stops: 0, durMin: 270, dep: '2026-12-23', ret: '2026-12-27', dest: 'LCA', destAirport: 'LCA', originAirport: 'FRA', itinerary: it, fareBundle: 'standard', lowCost: false };
    return [
      { ...base, id: 'd1', seller: 'Example airline direct', channel: 'Airline', fare: { minor: 92000, basis: 'party' }, bags: { included: true, minor: 0 }, seats: { included: false, minor: 6000 }, link: null },
      { ...base, id: 'd2', seller: 'Example agency A', channel: 'Agency', fare: { minor: 88000, basis: 'party' }, bags: { included: false, minor: 10000 }, seats: { included: false, minor: 6000 }, link: null },
      { ...base, id: 'd3', seller: 'Example agency B', channel: 'Agency', fare: { minor: 85000, basis: 'party' }, bags: { included: null, minor: null }, seats: { included: null, minor: null }, link: null }
    ];
  },
  // Simulates a provider refresh before hand-off: the airline offer has expired and comes back higher.
  async refresh(offer) {
    await new Promise(r => setTimeout(r, 300));
    if (offer.id === 'd1') return { ...offer, fare: { minor: 98000, basis: 'party' } };
    return offer;
  },
  // Indicative discovery fares (one adult) for a few destinations from FRA.
  discover(cur) {
    if (cur !== 'EUR') return { cheapest: [], popular: [] };
    const row = (dest, price, stops, durMin, airline) => ({ dest, destAirport: dest, price, stops, durMin, airlineName: airline + ' (fictional)', lowCost: null, dep: '2026-12-23', ret: '2026-12-27', link: '' });
    const cheapest = [row('LCA', 189, 0, 270, 'Example Air'), row('PMI', 149, 0, 140, 'Demo Jet'), row('TFS', 259, 0, 300, 'Demo Jet'), row('HRG', 239, 0, 285, 'Sample Wings'), row('AGP', 205, 1, 330, 'Sample Wings'), row('VIE', 99, 0, 75, 'Demo Jet')];
    return { cheapest, popular: [row('PMI', 149, 0, 140, 'Demo Jet'), row('TFS', 259, 0, 300, 'Demo Jet'), row('LCA', 189, 0, 270, 'Example Air')].map((r, i) => ({ rank: i + 1, ...r })) };
  }
};
if (typeof module === 'object' && module.exports) module.exports = fx; else root.FFFIX = fx;
})(typeof window !== 'undefined' ? window : globalThis);
