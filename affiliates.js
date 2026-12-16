// ============================================================
//  AFFILIATE SETTINGS — the only file you need to edit.
// ============================================================
// Once a program approves you, paste your ID into the matching
// line below, save, and push (or edit this file on github.com).
// Anything left as '' keeps that site's links plain.
//
// NOTE: Travelpayouts Drive is installed (after cookie consent) and
// already tags links for Travelpayouts brands (Aviasales, Kiwi.com,
// Trip.com, Wego, ...). Leave those lines blank here so links are not
// tagged twice; use this file for programs outside Travelpayouts.
//
// Two kinds of setting:
//   params: extra values added to the end of each link,
//           e.g. Booking.com's  aid  or Aviasales' marker.
//   wrap:   a tracking-link template from the program's dashboard.
//           Put {url} where the destination address goes; the page
//           fills it in (URL-encoded). Example shape:
//           'https://tracking.example.net/click?id=12345&url={url}'
//
// Parameter names below are the usual ones for each program, but
// always copy the exact format your program's dashboard gives you.
// ------------------------------------------------------------
window.AFFILIATES = {
  // Travelpayouts network (Aviasales, Kiwi.com, Trip.com, Wego, ...)
  'aviasales.com':    { params: { marker: '' } },
  'kiwi.com':         { wrap: '' },
  'wego.com':         { wrap: '' },

  // Trip.com Affiliate Program
  'trip.com':         { params: { Allianceid: '', SID: '' } },

  // Booking.com Affiliate Partner Program
  'booking.com':      { params: { aid: '' } },

  // Skyscanner affiliate program
  'skyscanner.net':   { wrap: '' },

  // KAYAK affiliate network (Kayak, Momondo, Cheapflights)
  'kayak.com':        { wrap: '' },
  'momondo.com':      { wrap: '' },
  'cheapflights.com': { wrap: '' },

  // Expedia Group affiliate program
  'expedia.com':      { wrap: '' },
  'orbitz.com':       { wrap: '' },
  'travelocity.com':  { wrap: '' },
  'cheaptickets.com': { wrap: '' },
  'ebookers.com':     { wrap: '' },
  'wotif.com':        { wrap: '' },

  // Others on the page — add IDs if you join their programs
  'priceline.com':    { wrap: '' },
  'agoda.com':        { wrap: '' },
  'opodo.com':        { wrap: '' },
  'edreams.com':      { wrap: '' },
  'makemytrip.com':   { wrap: '' },
  'cleartrip.com':    { wrap: '' },
  'yatra.com':        { wrap: '' },
  'traveloka.com':    { wrap: '' },
  'despegar.com':     { wrap: '' }
};

// ------------------------------------------------------------
//  LIVE PRICES — address of your price helper (Cloudflare Worker).
//  Leave '' until the helper is set up; the page then recommends
//  the best site to search instead of showing prices.
// ------------------------------------------------------------
window.PRICE_API = 'https://holidayflightfinder-prices.ravikumarmurugesan.workers.dev';
