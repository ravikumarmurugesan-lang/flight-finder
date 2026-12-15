# Flight finder

Pick a departure country and airport, then a destination country or continent, and get one-click searches on Google Flights, Skyscanner, Kayak, Kiwi and about 50 other booking sites, plus low-cost airlines for the route and school-holiday date presets (Christmas, Easter, summer, winter).

The live "Find fares" search works only when the page is opened inside Claude; everywhere else the booking-site links give live prices.

## Adding your affiliate IDs

All affiliate settings live in [`affiliates.js`](affiliates.js). After a program approves you:

1. Open `affiliates.js` on GitHub and click the pencil (Edit) icon.
2. Paste your ID into the matching line, e.g. `aid: '1234567'` for Booking.com or `marker: '123456'` for Aviasales.
   For programs that give you a tracking-link template, paste it as `wrap`, with `{url}` where the destination address goes.
3. Click **Commit changes**. The live site updates in about a minute.

When at least one ID is filled in, the page shows a short affiliate notice and marks those links `rel="sponsored"`.

Legal pages: [privacy.html](privacy.html) and [affiliate-disclosure.html](affiliate-disclosure.html).

## Live prices (price helper)

The results screen ranks fares and recommends one to book. Fares come from the Travelpayouts flight price feed through a small Cloudflare Worker in [`price-helper/`](price-helper), which keeps the API token secret. Until it is set up (`window.PRICE_API` in `affiliates.js` is empty), the page recommends the best site to search instead.
