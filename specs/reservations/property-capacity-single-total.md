# Property capacity — one total instead of three additive buckets

| Field | Value |
|---|---|
| **Status** | Implemented |
| **Split with** | `guestFlow`: rules 1-6, 8-10 |
| **Branch** | `feature/property-capacity-single-total` |
| **Created** | 2026-08-14 |
| **Author** | Adrien |
| **Related PR** | (link once opened) |

> **Reviewed 2026-11-26 (spec reorganization).** Verified current (`server/src/domains/reservations/utils/capacity.js`, `maxGuests` migration in `server/src/database.js`). The public booking controller now lives at `server/src/plugins/website-booking/controllers/publicBookingRequestController.js` (the `controllers/public/` path in §4 is the pre-plugin one).

---

## 1. Context

A property declares its capacity as **three independent maxima** — `maxAdults`, `maxChildren`
(2–18 years), `maxBabies` (0–2 years) — and every guard treats them as separate buckets **whose sum
is the total capacity**:

- `server/src/domains/reservations/controllers/reservationsController.js:158` (`checkCapacity`) — one check per bucket,
  `totalMax = maxAdults + maxChildren + maxBabies`.
- `client/src/pages/ReservationPage.jsx:1246-1278` — the same formula, mirrored client-side.
- `server/src/controllers/public/publicBookingRequestController.js:20` — same buckets, hard 409.
- `integrations/wordpress/guestflow-booking/blocks/properties/view.js:40` — the public property card
  advertises `maxAdults + maxChildren + maxBabies` as "capacité".

This model is wrong in both directions and it bit in production:

1. **False rejections.** `Aventura lodge` is configured `maxAdults 5 / maxChildren 0 / maxBabies 1`
   — "5 personnes" as the operator understands it. Booking **1 adult + 1 child** trips the children
   bucket (`1 > 0`): the back-office turns the field red and demands a "Forcer l'enregistrement",
   and the **public site refuses the request outright** with `409 OVER_CAPACITY` — no override
   possible, the guest simply cannot book. Two people in a five-person lodge.
2. **False acceptances / wrong advertising.** For `Gite` (`10 / 8 / 3`) the additive total is **21
   people**, which is what the WordPress property card currently advertises and what the back-office
   would accept without a warning.

Nobody can configure "5 people, whatever their age" with three buckets: any per-age split either
blocks legitimate mixes or inflates the total.

## 2. Goal

An operator declares **one number** — how many people the property sleeps — plus a separate baby
allowance, and any age mix that fits under that number is accepted everywhere (back-office, public
site, WordPress widget) without a forced override.

## 3. Functional rules

7. **Public API (`POST /public/v1/booking-requests`)** — exceeding capacity stays a hard
   `409 OVER_CAPACITY`, no override.
11. The public property payload exposes `maxGuests` and `maxBabies`. `maxAdults` is kept as a
    **deprecated alias equal to `maxGuests`** so the manually-deployed `gf-seo-*` mu-plugins keep
    reporting the right `capacite` until they are redeployed. `maxChildren` is **removed** from the
    payload: under the new model it has no correct value, and its only consumer is fixed here.
12. The WordPress property card advertises `maxGuests` (+ babies mentioned separately), not a sum.
13. The WordPress booking widget **caps its guest steppers** at `maxGuests` (adults + teens +
    children combined) and `maxBabies`, so a visitor can no longer compose an occupancy the API will
    reject at submit time.

## 4. Architecture

### 4.1 Server side (`server/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `server/src/domains/payments/controllers/public/` | `server/src/plugins/website-booking/controllers/publicBookingRequestController.js` | T | Local `checkCapacity` replaced by the shared util; still answers `409 OVER_CAPACITY`. |
| `server/src/domains/reservations/utils/` | `server/src/plugins/website-booking/publicProjections.js` | T | `toPublicProperty` exposes `maxGuests`, keeps `maxAdults` as deprecated alias, drops `maxChildren`. |

## 5. Data model

See the other half.

## 6. UI / UX

See the other half.

## 7. Test plan

See the other half.

## 8. Out of scope

See the other half.

## 9. Open questions

See the other half.
