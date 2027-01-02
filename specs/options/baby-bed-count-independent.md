# Baby-bed count — chosen freely, bounded by the cot stock only

| Field | Value |
|---|---|
| **Status** | Implemented |
| **Split with** | `guestFlow`: rules 1-5, 8-10 |
| **Branch** | `feature/baby-bed-count-independent` |
| **Created** | 2026-12-07 |
| **Author** | Adrien |
| **Related PR** | (link once opened) |
| **Mock-up** | [docs/specs/2026-12-07-baby-bed-count-independent.html](https://github.com/adn-dev-adrien/guestFlow/blob/master/docs/specs/2026-12-07-baby-bed-count-independent.html) |

---

## 1. Context

A cot is sold (5 € per cot for the stay, `specs/options/baby-bed-supplement.md`) and held from a shared
stock: the « Lit bébé » rows of the resources catalogue, global or scoped to properties, minus the cots
other bookings hold on the same nights (`resourcesModel.getBabyBedAvailability`, `utils/stockPeak.js`).
That stock check already runs on every save: one-property fiche, composed fiche (summed over its
properties), devis held-stock check on a site request (`reservationsModel.heldStockRefusal`).

On top of the stock, the number of cots is tied to the party in three places:

| Surface | Counter shown when | Bound today |
|---|---|---|
| One-property fiche, « Voyageurs » card ([ReservationPage.jsx](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/pages/ReservationPage.jsx) `maxBabyBedsByRule`, [GuestsBedsSection.jsx](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/components/reservation/GuestsBedsSection.jsx)) | `babies > 0` | `min(babies + children, free cots)` — server refuses above `babies + children` ([reservationsController.js](https://github.com/adn-dev-adrien/guestFlow/blob/master/server/src/domains/reservations/controllers/reservationsController.js) `checkBabyBeds`) |
| Site widget ([view.js](https://github.com/adn-dev-adrien/guestflow-wordpress/blob/main/guestflow-booking/blocks/booking/view.js) `renderBabyBeds`) | `babies > 0` | `babies` — the public API clamps to `babies` ([publicInputValidation.js](https://github.com/adn-dev-adrien/guestflow-plugin-website-booking/blob/main/server/publicInputValidation.js)) |
| Composed fiche, per property ([placement.js](https://github.com/adn-dev-adrien/guestflow-plugin-domain-privatization/blob/main/server/placement.js) `cotBound`) | babies or children placed there | `min(maxBabies, babies + children placed there)` |

Adrien (2026-12-07): the operator must be able to **choose a number of cots**, not derive it from the
number of babies. The only ceiling is the number of cots the domain owns, all properties together —
which the stock check already enforces.

## 2. Goal

On the fiche and on the site, the operator or the visitor chooses how many cots they want, up to the
cots still free for the stay, as long as the party includes a baby or a child.

## 3. Functional rules

6. **Site — the widget's bound comes from the server.** The `/public/v1/quote` response gains
   `babyBeds: { available }` — the free cots for the requested property and dates. The widget's stepper
   is bounded by it once a quote has answered; before any date is chosen, by the property's cot stock
   exposed on the cot resource (`stock`, scoped like `getBabyBedAvailability`). No figure is computed in
   the plugin.
7. **Site — the API clamps instead of refusing.** `/quote` and `/booking-requests` clamp `babyBeds` to
   `available` (and to 0 when the party has no baby and no child), as they clamp to `babies` today: a
   visitor never meets a validation error the stepper did not let them make. The devis held-stock check
   at confirmation (`heldStockRefusal`) is unchanged.
## 4. Architecture

### 4.1 Server side (`server/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/publicInputValidation.js` | T | Stops clamping to `babies`; clamps to 0 on a party with no baby and no child |
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/controllers/publicQuoteController.js` | T | Computes `available` for the property + dates, clamps `babyBeds` to it, returns `babyBeds: { available }` |
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/controllers/publicBookingRequestController.js` | T | Same clamp before the devis is written |
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/manifest.json` | T | Version bump + French changelog line |

## 5. Data model

See the other half.

## 6. UI / UX

See the other half.

## 7. Test plan

**Server** — `server/src/tests/baby-bed-count-independent.unit.test.js` (items 1-3, 7; 5 tests),
`server/src/plugins/website-booking/tests/baby-bed-count-independent.public.unit.test.js` (items 4-5, mocked
quote controller; 4 tests), `…/baby-bed-count-independent.catalog.unit.test.js` (rule 6 `stock` summed over
global + scoped cots, rule 1 `maxBabies = 0` → 0; 3 tests, real database), item 6 in
`domain-privatization/tests/multi-property-stays-typed-baby-beds.unit.test.js`:
1. `checkBabyBeds`: 1 baby, 3 cots, 3 free → accepted; 4 → stock refusal.
2. 0 baby, 1 child, 1 cot → accepted.
3. 0 baby, 0 child, 1 cot → refused with the rule-4 message.
4. Public validation: `babyBeds` above `babies` kept; party without baby/child → 0.
5. Public quote: `babyBeds.available` served for the dates; a request above it clamped to it.
6. Placement: per-property bound = pool free cots; 1 baby there may type 2.
7. Supplement bills the chosen count (2 cots, 1 baby → 10 €).

## 8. Out of scope

See the other half.

## 9. Open questions

See the other half.
