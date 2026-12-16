# Holiday Flight Finder

A family holiday finder: choose a departure airport, a region or an exact destination, dates, travellers (with each child's age), a budget and the kind of holiday. The page suggests a shortlist (best family fit, lowest checked fare, shortest journey), lists destinations you can compare side by side, and opens booking sites with the trip filled in.

Plain static site (GitHub Pages), no build step.

| File | What it is |
| --- | --- |
| `index.html`, `css/` | Page and styles |
| `js/data.js` | Airports, editorial trip-type tags, airline directory |
| `js/core.js` | Pure logic: money in minor units, party/age mapping, comparable totals, itinerary grouping, ranking, booking links |
| `js/app.js` | The interface |
| `js/fixtures.js` | Fictional demo offers, loaded only with `?demo=1` and never on holidayflightfinder.com |
| `affiliates.js` | Affiliate IDs and `window.PRICE_API` |
| `price-helper/` | Cloudflare Worker that keeps the fare-data token secret |
| `tests/` | `node --test tests/*.test.*` |

## How prices are shown

Prices are never invented. Each one carries its state:

- **No prices** (default until the price helper is set up): suggestions use trip type and an estimated flight time worked out from distance; every card has a “Check current price” link.
- **Indicative**: fares from the Travelpayouts / Aviasales Data API (prices other travellers found recently, for **one adult**). Shown per adult with a separate, labelled rough guide for your seats. Never shown as a family quote or as “within budget” for certain.
- **Complete comparable total**: only for providers that price your whole party with bags and seats. `comparable total = party fare + requested extras not included + known mandatory fees`; an offer with unpriced extras is marked incomplete and never gets the “lowest” badge.
- **Demo**: open `index.html?demo=1` locally to see the seller-comparison table, refresh-before-booking and badges with fictional data.

As soon as a destination is chosen, its prices start loading with no button to press. With the price helper they come from Aviasales in about a second. Inside Claude, three web searches run in parallel (comparison sites, travel agencies, airlines' own sites), and each one's prices appear as it finishes, usually within 30–60 seconds. The results table shows the cheapest price from each source, cheapest first, with a “Go to site” button: known sites open with your trip filled in, and others open the page where the price was found. Results are cached for 30 minutes, so returning to a destination is instant. All of these are one-adult, indicative prices.

## Turning on the price helper

1. Join Travelpayouts, connect the Aviasales program and copy your API token (Profile → API token).
   Check the current access rules and permitted display of Data API prices before going live.
2. Deploy the Worker:
   ```
   cd price-helper
   npx wrangler login
   npx wrangler secret put TP_TOKEN      # paste the token; it is never stored in the repo
   npx wrangler deploy
   ```
   Settings in `wrangler.toml`: `ALLOWED_ORIGINS` (sites allowed to call it) and optional `MARKER` (your Travelpayouts partner ID for Aviasales links).
3. Put the Worker URL in `affiliates.js`: `window.PRICE_API = 'https://holidayflightfinder-prices.<you>.workers.dev';`

Endpoints: `GET /prices?origins=FRA&dest=LCA&d1=YYYY-MM-DD[&d2=…]&cur=eur` and `GET /discover?origins=FRA&d1=…[&d2=…]&cur=eur[&dests=…]` (cheapest per destination plus most-searched routes). Results are filtered to the exact departure airports chosen, so Frankfurt (FRA) never includes Frankfurt-Hahn (HHN) unless the user ticks it. A provider failure returns `502 provider_unavailable`, which the page shows as “unavailable”, not “no flights”.

Live, bookable family prices (Aviasales Search API, Skyscanner Travel API) need separate partner approval with traffic requirements; see the brief.

## Adding your affiliate IDs

All affiliate settings live in [`affiliates.js`](affiliates.js). Paste your ID into the matching line (e.g. `aid` for Booking.com) or a tracking template as `wrap` with `{url}`. When an ID is filled in, those links are marked `rel="sponsored"`.

Legal pages: [privacy.html](privacy.html) and [affiliate-disclosure.html](affiliate-disclosure.html).
