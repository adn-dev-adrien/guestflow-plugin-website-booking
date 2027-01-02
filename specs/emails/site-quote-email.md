# Site quote e-mail — the visitor receives their devis as a PDF

| Field | Value |
|---|---|
| **Status** | Implemented |
| **Split with** | `guestFlow`: rules 1, 5-14, 14b, 14c, 14d, 14e, 14ebis, 14f, 14g, 14h, 15-18, 20, 21 |
| **Branch** | `feature/site-quote-email` |
| **Created** | 2026-11-28 |
| **Author** | Adrien |
| **Related PR** | (link once opened) |
| **Summary for review** | [docs/specs/2026-11-28-site-quote-email.html](https://github.com/adn-dev-adrien/guestFlow/blob/master/docs/specs/2026-11-28-site-quote-email.html) |

---

## 1. Context

A visitor who asks for a stay on the website (`POST /public/v1/booking-requests`, plugin
`website-booking`) gets a **draft devis** (`kind='devis'`, `requestOrigin='public'`) and, on the
site, a one-line acknowledgement: « Demande envoyée ! Référence : %s. Nous vous recontactons
rapidement. » The site then offers to pay the deposit (or the full stay) online.

Nothing reaches the visitor's mailbox. The operator gets a notification
([site-booking-notifications.md](https://github.com/adn-dev-adrien/guestFlow/blob/master/specs/site/site-booking-notifications.md) rule 6, grouped per 15-minute
window by [public-request-abuse-and-grouping.md](../site/public-request-abuse-and-grouping.md)
rules 9 and 16); the visitor gets nothing to keep, forward to the people travelling with them, or
come back to. If they leave the page without paying, the only trace of the quote is the reference
shown once on screen.

What the trade does with a quote request (sources in §11):

- **An immediate, written answer** with the quote attached as a PDF: the guest keeps a document
  they can share with the people they travel with.
- **A recap of what was asked** (lodging, dates, party, total) so the guest checks it at a glance
  without opening the attachment.
- **The validity date**, and the plain statement that **the dates are not held** until the deposit
  is paid — the usual French practice (« la réservation devient ferme à réception de l'acompte »).
- **One clear next step** to confirm.
- **An open ending**: questions and special requests welcome, by a reply to the same mail or by
  phone. Warm, personal, short; no sales pressure.
- A follow-up a few days later if the guest stays silent (J+2 to J+5 in the sources) — not part of
  this spec (§8).

GuestFlow already has every piece: the devis PDF (`utils/devisPdf.generateDevisPdf`, the one the app
downloads), bilingual templates, the branded guest mail (`utils/guestEmailHtml`), attachments in
`utils/emailService.send`, the per-template send mode (`utils/autoSendPolicy`) and the « à valider »
queue (`email_manual_queue`).

## 2. Goal

Every visitor who asks for a stay on the website receives, in their language, a mail that carries
their devis as a PDF, recaps it, says how to confirm, and invites them to write or call for any
question or extra request.

## 3. Functional rules

### Which devis, when
2. **The mail leaves at the end of the request's 15-minute window**, the same window as the
   operator's grouped notification — not at the instant of the request. One reason: most visitors
   who pay do it within minutes, and a paid request is already answered by the « Confirmation de
   réservation ». _(Arbitrage A1 — the alternative is « immediately ».)_
3. **A request updated in place** (« demande mise à jour », same stay, same e-mail) *before the mail left* starts
   the window again: the mail leaves 15 minutes after the last update and carries the devis as it stands then.
   A visitor who changes their request three times receives one mail, not three. *(Reread 2026-11-29, rule 23: it
   postpones, it never arms — nothing once the mail left or was given up.)*
4. ~~An update that arrives after the mail left arms a new mail.~~ **Superseded 2026-11-29 (Adrien, rule 23):** an update
   after the mail left sends nothing more. « Votre devis mis à jour » remains the subject of an operator's manual send
   once a first mail left (`isQuoteUpdate`).
### Delivery, trace, failures
19. Best effort, never in the way: the booking-request response never waits for the mail and never
    fails because of it. ~~A send that fails is retried by the same tick, at most 3 attempts.~~ **Superseded 2026-11-29 (Adrien,
    rule 23):** a send that fails (SMTP down, refused) is logged `failed` and given up; the operator is not mailed about it.
### On the site

22. **The site is unchanged** (decided 2026-11-28, A4): the acknowledgement keeps « Demande envoyée !
    Référence : %s. Nous vous recontactons rapidement. » No change to the WordPress connector nor to
    the public API.

### Once per devis

23. *(Added 2026-11-29, loop r3 RL3-1 / RL3-2, Adrien.)* **The automatic quote mail goes out ONCE per site request.**
    - It is armed by the request that creates the devis and by nothing else: a later request for the stay (a message, a change of
      party, a message past the cap of the abuse spec) never sends another — it only postpones a mail that has not left yet
      (rule 3). The `site_quote_mails` row stays after the send, so nothing re-arms it.
    - A failed delivery (SMTP down or refused, SMTP not configured) is logged `failed` and given up: no retry, nothing queued.
    - An address receives **at most one automatic quote mail per 24 h**; the next is dropped (logged `failed`, `RECIPIENT_CAP`),
      not queued, and mints no link. The address is not verified, and that is accepted: the cost of a stranger using the form is one
      mail a day to an address of their choice, under the establishment's brand, with the visitor's own first name in the greeting.
    - The operator's manual send (« Emails à envoyer ») is not capped: it is a deliberate act. It is counted, though: a quote
      the operator sent from GuestFlow uses the address's daily automatic mail up (a « marked as sent » row is no mail and does not).
      The history shows the dropped one as « Non envoyé : un devis a déjà été envoyé à cette adresse dans les dernières 24 h. ».
    - Which request of an address goes when several wait is rule 24 (the most recent one that can still be sent).

24. *(Added 2026-11-29, loop r4 emails-r4-1 / wordpress-site-8, Adrien; rewritten 2026-11-29, loop r5 emails-r5-2 / wordpress-site-10, Adrien.)*
    **When several requests from the same address are waiting for their quote mail, only the MOST RECENT ONE THAT CAN STILL BE SENT
    is sent.** A visitor who corrects their dates, or asks for the other lodging, gets the quote they want now, not the superseded
    one. The tick looks at every unsent `site_quote_mails` row of an address (lower-cased, trimmed), not only the due ones.
    - A request counts as newer only when its devis can still be sent (`sendable`: not converted, not handled by the operator, not
      expired, dates still bookable, an address): a refused newest request never makes an older, sendable one be given up. Newer =
      later `dueAt` (ties: the higher devis id). A throw while judging one row makes that row not sendable; it never aborts the tick.
    - The due entries of an address are judged newest first. An older one is given up (deleted, its devis logs `failed` /
      `SUPERSEDED`, « Non envoyé : une demande plus récente de cette adresse a remplacé celle-ci. », nothing minted or queued; the
      operator still answers it by hand from the fiche) only once a newer sendable one has LEFT (sent or queued).
    - While a newer sendable request is still inside its window, the older due ones stay pending, neither sent nor deleted; if the
      newer one then drops out (refused, deleted, failed delivery), the older becomes the newest and leaves in the same tick.
    - In `manual` mode nothing is superseded and nothing waits: every devis is queued for the operator at its own due time, whatever
      newer request of its address is still inside its window (`siteQuoteMail.autoSends`).
    The 24 h cap and once-per-request (rule 23) are unchanged.
25. *(Added 2026-11-29, loop r4 wordpress-site-9, decided by the dev, no owner call needed.)* **The cap and the grouping of rule 24
    are per literal address** (lower-cased, trimmed). `visitor+1@…` and `visitor+2@…`, or two addresses of a catch-all domain,
    are separate addresses although they reach one inbox. Accepted: normalising a `+tag` is a partial answer (it does nothing
    for catch-all domains or Gmail dots) and would change the grouping of the abuse spec's rule 7; the IP limiter and the proof of
    work still bound the rate, and no money is at stake.

    > **Sans test** — a documented limit of the cap, not a behaviour to assert.

**Edge cases:**
- A crash between the SMTP acceptance and the moment the entry is settled can send the mail once more after the restart (accepted).
- Visitor pays 4 minutes after the request → devis converted → no quote mail (rule 5); the
  confirmation is the mail they receive.
- Visitor pays 40 minutes after the request → they received the quote at +15 min, then the
  confirmation. Expected.
- Operator edits the devis in the app inside the window → the mail carries the edited devis (rule
  11: the PDF of the moment).
- Operator deletes a spam request inside the window → nothing sent, no link minted.
- Visitor clicked « Payer » on the site, did not pay, link 10 min old → the mail reuses it (24 h+
  left). Link 20 h old → retired, a fresh 36 h link goes in the mail.
- Visitor pays through the link of the mail → the existing paid-link effect converts the devis and
  sends the confirmation; nothing new.
- Link lapsed, visitor replies → the operator sends « Envoyer la demande d'acompte » as today.
- Arrival in 6 days, solde due 30 days before → single payment, `full` link, no « trois fois »
  sentence.
- Template in `manual` and the operator never clicks → the queue row stays until the devis is
  converted, deleted or expired, then disappears (rule 5 applies to the queue too).
- *(2026-11-29, loop r3 RL3-20)* The preview of the manual send shows the placeholders of the link and its validity in French on an
  English mail (`(lien de paiement créé à l'envoi)`): they are replaced at the send, and a hard guard refuses any send that still
  holds one. Accepted, as for every manual e-mail.
- Server restart inside the window → the pending entry is in the database; the next tick sends it.
- English visitor, template without English text (operator emptied it) → no mail, per
  [email-language-fr-en.md](https://github.com/adn-dev-adrien/guestFlow/blob/master/specs/emails/email-language-fr-en.md); logged.

## 4. Architecture

### 4.1 Server side (`server/src/`)

| Layer | File | T/C | Responsibility in this change |
|---|---|---|---|
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/quoteMail.js` | C | The clock: table `site_quote_mails` (created by the plugin migration `site_quote_mails_v1`, `ON DELETE CASCADE` on the devis), `arm(devisId)` (rules 2, 23: insert-or-ignore `dueAt = now + 15 min`, called only by the request that created the devis), `postpone(devisId)` (rules 3, 23: `dueAt = now + 15 min` on an unsent row only), `flushDue()` (one pass per tick: due entries → the core's `dispatch`, flagging those superseded by a later request of the same address — rule 24; sent or queued → `sentAt` set, anything else deletes the row: no retry — rules 19-20, 23). |
| `server/src/plugins/website-booking/` | `server/src/plugins/website-booking/index.js` | T | Migration, the `site-quote-mail` job (every minute, first pass 50 s after boot) and the table in `ctx.data`. |
| `server/src/plugins/website-booking/controllers/` | `server/src/plugins/website-booking/controllers/publicBookingRequestController.js` | T | Calls `quoteMail.arm` after a devis is created and `quoteMail.postpone` after a request changed it in place (never for a message appended to a touched devis); `email_log` rows of `site_quote` no longer count as « touched » when a later request looks for the open quote of the same stay. Receipt unchanged (rule 22). |

## 5. Data model

See the other half.

## 6. UI / UX

See the other half.

## 7. Test plan

Server unit tests in `server/src/plugins/website-booking/tests/site-quote-email.unit.test.js` (the plugin's own folder: the suite runs only while the plugin ships):

## 8. Out of scope

See the other half.

## 9. Open questions

See the other half.

## 10. Implementation progress

Implemented on `feature/site-quote-email`.

- Server: the clock and the plugin wiring (`quoteMail.js`), the core module `siteQuoteMail` and the payment-link pieces shared with `/pay`
  (`publicDevisPaymentLink.js`), the template, the context, the manual path (preview, send, queue), the attachment, SDK 2.39.0.
- Client: only the name mirror `constants/emailNames.js`; the template, its section and its mode selector appear in the existing pages.
  The queue and the history do not show a « PDF joint » badge (the preview API answers `attachments: ['Devis-….pdf']`, nothing draws it yet).
- Review fixes: links of the mail carry `origin` (new column `payment_links.origin`, idempotent); rule 14d reads the stay over its devis; no mail for dates that cannot be booked or a devis already sent/accepted; English check before the mint; no confirm sentence for a covered quote (`asksToReply`); manual send mints only if the text carries the link and re-renders the unedited preview with the fallback.
- Tests: 27 in `site-quote-email.unit.test.js` and 1 client test (`EmailTemplatesPage.site-quote-row.test.jsx`); five existing assertions were updated (the plugin's job and migration counts, the `paymentLinkValidUntil` scope, the rollback-floor list of `auto` templates) and the context builder declares the three flags the send turns on.
- Deviations from the first draft of the spec: the new tests live in the plugin's folder (not `server/src/tests/`);
  `canOfferInstallments(stay, { count, today })` takes an options object; the three sentences of rule 14 are three sequential blocks
  (`hasDepositLink`, `hasFullLink`, `hasPaymentLink` else) because the template renderer has no nested conditions; `sentAt` also
  marks a quote handed to the queue.
- Queue rows of a devis open the devis fiche (the row model now carries `kind`). The row's date column still reads the stay's arrival date: the row model has no due date for a devis.
- On a brand-new database the one-time settings migration sets every `auto` template to `manual` after the seed, `site_quote` included,
  exactly as for `balance_received`; an existing installation gets the template in `auto`.

## 11. Sources

- Holidu, *Conseils et exemples pour la communication par email avec les clients* —
  https://www.holidu.fr/magazine/conseils-communication-email-clients
- Le français des affaires, *Rédiger un courriel de réponse à une demande de réservation* —
  https://www.lefrancaisdesaffaires.fr/wp-content/uploads/2025/11/fiche-dfp-thr-a2-rediger-un-courriel-de-reponse-a-une-demande-de-reservation.pdf
- Gîtes de France, *Conditions générales de vente* (juin 2024) — booking firm on deposit —
  https://www.gites-de-france.com/sites/default/files/pdf/Conditions%20G%C3%A9n%C3%A9rales%20de%20Vente%20G%C3%AEtes%20de%20France%C2%AE%20-%20juin2024.pdf
- Slope, *How to create quotes for hotel stays that convert* —
  https://www.slope.it/en/2020/03/13/how-to-create-quotes-for-hotel-stays-that-convert/
- TourMaG, *Comment relancer efficacement un client qui réfléchit* —
  https://www.tourmag.com/Comment-relancer-efficacement-un-client-qui-reflechit-ABO_a132062.html
