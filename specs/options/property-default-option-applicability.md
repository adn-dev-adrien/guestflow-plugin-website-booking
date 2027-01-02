# Property default options always apply to their property (bed-linen card on every Gîte reservation)

| Field | Value |
|---|---|
| **Status** | Implemented |
| **Split with** | `guestFlow`: rules 1-3, 5 |
| **Branch** | `fix/property-default-option-applicability` _(user-managed)_ |
| **Created** | 2026-06-11 |
| **Author** | Adrien |
| **Related PR** | (link once opened) |

> **Reviewed 2026-11-26 (spec reorganization).** Code paths refreshed to the current plugin layout (linen/sas/hourly-resources plugins, .jsx files); no behaviour change found.

---

## 1. Context

At **Le Gîte** (propertyId 1), the bed-linen option (« Linge de lits », option id 8) is configured
as a **default, offered** option (`property_option_defaults` row `(1, 8, offered=1)`). The bed
**configuration card** (single/double/baby bed counters, used by the weekly laundry feature) lives
**inside the bed-linen option card** on the reservation page
([ExtrasSection.js:238-244](https://github.com/adn-dev-adrien/guestFlow/blob/master/client/src/components/reservation/ExtrasSection.jsx#L238)): it renders
only when an *enabled* `countsAsBedLinen = 1` option is present on the reservation.

**Reported bug** (Zulu Hotel, reservation #22200, Gîte, iCal/Greengo): the bed-config card is
absent on the reservation page. Investigation on prod shows it is **systemic — 22/22 Gîte
reservations have no bed-linen option attached**, so none ever shows the card.

**Root cause.** Option 8 is **only applicable to the Aventura lodge** (`property_options` row
`(2, 8)`), not to the Gîte. The `property_option_defaults` table is *documented as decoupled* from
that applicability filter ("a row here means auto-add this option on every reservation for that
property" — [propertyOptionDefaultsModel.js:5](https://github.com/adn-dev-adrien/guestFlow/blob/master/server/src/domains/catalogue/models/propertyOptionDefaultsModel.js#L5)),
but the **pricing engine still filters by applicability**: `getApplicableOptions`
([pricing.js:647](https://github.com/adn-dev-adrien/guestFlow/blob/master/server/src/domains/pricing/utils/pricing.js#L647)) drops option 8 for the Gîte, so:

- `devisModel.mergePropertyDefaultsIntoPayload` adds option 8 to the payload, but the engine then
  drops it (`optionsById.get(8)` is undefined for the Gîte → line skipped) → never persisted.
- The iCal import *does* insert offered defaults directly (raw INSERT), but #22200 predates that
  follow-up; and re-saving such a reservation would drop option 8 again via the engine.

So the Gîte's offered bed-linen default is **effectively dead**: it never survives a quote, the card
never appears, and the operator cannot set the bed counts the laundry feature needs.

**WordPress constraint.** The public booking form lists selectable options via
`publicCatalogController.listOptions` → `optionsModel.listForProperty` (applicability-filtered, a
**separate** path from the engine). The public quote endpoint calls `calculateReservationQuote`
**without merging defaults** ([publicQuoteController.js:49](https://github.com/adn-dev-adrien/guestflow-plugin-website-booking/blob/main/server/controllers/publicQuoteController.js#L49)).
So an **engine-side** fix does **not** expose the linen option on the WordPress site — which is what
Adrien requires (the option is included; the client must not see/select it).

## 2. Goal

Every reservation of a property whose defaults include an **offered** bed-linen option shows the
**bed-configuration card** on the reservation page — for new and existing reservations alike — while
the WordPress public booking flow continues **not** to show that included option.

> **Amended 2026-06-14 (specs/reservations/reservation-option-immutability.md).** "Applies to existing
> reservations" is now scoped to **displaying what they already carry** (including the one-time
> backfill that already ran in prod). Going forward an existing reservation is **frozen**: the
> bed-linen default is no longer *force-added* on the reservation form nor *re-merged* on save for a
> reservation that doesn't already carry it. The default is force-applied on **new** reservations
> only. This reverses the original "force it onto existing reservations on edit" behaviour (former
> rule 4.bis of `bed-config-in-linen-card.md`).

## 3. Functional rules

4. **WordPress stays clean.** Because rule 1 now makes the linen option *applicable* to the Gîte, it
   would otherwise start showing on the public booking form. So `listOptions` explicitly filters out
   **any option that is an *offered default*** for the property (it's included in the price, not a
   client choice). The public quote endpoint never merges defaults, so it's unaffected.
## 4. Architecture

### 4.1 Server side (`server/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `server/src/domains/catalogue/controllers/` | `server/src/plugins/website-booking/controllers/publicCatalogController.js` | T | `listOptions` filters out options that are *offered defaults* for the property (rule 4). |

## 5. Data model

See the other half.

## 6. UI / UX

See the other half.

## 7. Test plan

See the other half.

## 8. Out of scope

See the other half.

## 9. Open questions — resolved 2026-06-11

See the other half.
