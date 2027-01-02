# Specs — index

The specs of what this repository does: the spec answers *why*, the code answers *what*. Paths and method are those of
GuestFlow ([specs/README.md](https://github.com/adn-dev-adrien/guestFlow/blob/master/specs/README.md)); a spec cited but absent here is one of GuestFlow.
Paths `server/src/plugins/…` and `client/src/plugins/…` are where GuestFlow lays this repository.

## emails

- `site-quote-email` — a website request gets its devis PDF by mail 15 min later, with the acompte (or single-payment) link and a « trois fois » line when possible; skipped if paid, deleted or expired. Code: `server/src/plugins/website-booking/quoteMail.js`.

## options

- `property-default-option-applicability` — A property's default options always apply to it (bed-linen card on every Gîte reservation), regardless of scope links. Code: `server/src/domains/catalogue/models/propertyOptionDefaultsModel.js`, `client/src/pages/ReservationPage.jsx`.
- `baby-bed-count-independent` — the cots count is chosen freely (shown for a baby or a child) and bounded only by the cots free for the dates; fiche, composed fiche, site widget. Code: `server/src/domains/reservations/controllers/reservationsController.js` (`checkBabyBeds`), `server/src/plugins/website-booking/controllers/publicQuoteController.js` (`clampBabyBeds`), `server/src/plugins/domain-privatization/placement.js` (`cotBound`).

## plugins

- `roostview-api-key` — second read-only public-API key for Roostview (reads and `/quote` only, 403 elsewhere). Code: `server/src/plugins/website-booking/requirePublicApiKey.js`.

## reservations

- `property-capacity-single-total` — capacity is `maxGuests` (over 2 years) plus separate `maxBabies`; back-office warning can be forced, public API refuses. Code: `server/src/domains/reservations/utils/capacity.js`, `server/src/plugins/website-booking/controllers/publicBookingRequestController.js`.
- `terms-acceptance-record` — CGV written and versioned in GuestFlow, published to the site, acceptance recorded per request; unaccepted public requests refused. Code: `server/src/domains/settings/controllers/termsController.js`, `client/src/pages/settings/TermsSettingsPage.jsx`.

## site

- `public-api` — read-only catalogue, quote and booking-request endpoints under `/public/v1`, API-key auth, devis created as `requestOrigin='public'`, bilingual refusals, stay-rule checks. Code: `server/src/plugins/website-booking/routes/index.js`, `server/src/plugins/website-booking/publicProjections.js`.
- `public-request-abuse-and-grouping` — bot-proof requests without a global lockout (challenge, per-visitor limits, purge) and one quote per stay. Code: `server/src/plugins/website-booking/challenge.js`, `server/src/plugins/website-booking/requestStore.js`, `server/src/plugins/website-booking/requestPurge.js`.
- `suspicious-site-requests` — an e-mail domain that receives no mail is refused, a request that did not come from a browser page is set aside (no payment link, no automatic mail) and marked « À vérifier » in the devis notes. Code: `server/src/plugins/website-booking/controllers/publicBookingRequestController.js`, `server/src/plugins/website-booking/routes/bookingRequests.js`.
