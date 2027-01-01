require('./isolatedDb');
// specs/site/suspicious-site-requests.md rules 7-12 — a request the browser did not send from a page of the site is stored like
// any other, but answers nothing to pay from, arms no mail and never changes an open devis.
const test = require('node:test');
const assert = require('node:assert/strict');

const sdk = require('../../sdk');

const db = sdk.coreModule('database');
sdk.coreModule('reservationHelpers').getTodayIsoDate = () => '2027-01-01';
require('../settings').termsSettings = () => ({ requireTermsAcceptance: false });
sdk.coreModule('notificationService').notifyNewSiteDevis = async () => {};
const quoteMail = require('../quoteMail');
const armed = [];
quoteMail.arm = (id) => armed.push(id);
const bookingCtl = require('../controllers/publicBookingRequestController');
const { SET_ASIDE_NOTE } = require('../requestTrust');

const pid = Number(db.prepare("INSERT INTO properties (name, maxGuests) VALUES ('Gîte', 6)").run().lastInsertRowid);
db.prepare(`INSERT INTO pricing_rules (propertyId, label, pricePerNight, dateRanges, minNights) VALUES (?, 'An', 100, ?, 1)`)
  .run(pid, JSON.stringify([{ startDate: '2027-01-01', endDate: '2027-12-31' }]));

let day = 0;
function stay(email) {
  day += 3;
  return {
    propertyId: pid,
    startDate: new Date(Date.UTC(2027, 7, day)).toISOString().slice(0, 10),
    endDate: new Date(Date.UTC(2027, 7, day + 2)).toISOString().slice(0, 10),
    adults: 2,
    guest: { firstName: 'Marie', lastName: 'Durand', email, phone: '+33612345678' },
  };
}
function send(body, fetchSite) {
  const res = { status() { return this; }, json(b) { this.body = b; return this; } };
  const headers = fetchSite === undefined ? {} : { 'x-guestflow-visitor-fetch-site': fetchSite };
  bookingCtl.create({ body, headers, query: {}, visitor: { ip: '81.250.12.4' } }, res);
  return res.body.data;
}
const rows = () => db.prepare('SELECT * FROM reservations ORDER BY id').all();
const last = () => rows().at(-1);

test('rules 7-8: « missing » and « cross-site » are set aside — stored, but no id, no token, no mail, note first', () => {
  for (const site of ['missing', 'cross-site', 'same-site', 'none']) {
    const before = armed.length;
    const data = send({ ...stay(`${site}@example.fr`), message: 'Bonjour' }, site);
    assert.equal(data.publicToken, undefined, site);
    assert.equal(data.requestId, undefined, site);
    assert.equal(data.reference, last().devisNumber);
    assert.equal(armed.length, before);
    assert.ok(last().notes.startsWith(`${SET_ASIDE_NOTE}\n\nBonjour`), last().notes);
  }
});

test('rule 7: « same-origin » and no header at all are handled as before', () => {
  for (const [i, site] of ['same-origin', undefined].entries()) {
    const data = send(stay(`plain${i}@example.fr`), site);
    assert.ok(data.publicToken);
    assert.equal(data.requestId, last().id);
    assert.equal(armed.at(-1), last().id);
    assert.doesNotMatch(last().notes || '', /À vérifier/);
  }
});

test('rule 11: an open untouched devis only gains the message, even when the request carries its token', () => {
  const s = stay('open@example.fr');
  const first = send(s, 'same-origin');
  const before = last();
  const total = rows().length;
  for (const publicToken of [undefined, first.publicToken]) {
    const data = send({ ...s, adults: 5, message: `Rappelez-moi ${publicToken ? 'vite' : 'svp'}`, publicToken }, 'missing');
    assert.equal(data.messageAdded, true);
    assert.equal(data.publicToken, undefined);
    assert.equal(data.requestId, undefined);
  }
  assert.equal(rows().length, total);
  assert.equal(last().adults, 2);
  assert.equal(last().finalPrice, before.finalPrice);
  assert.match(last().notes, /Message ajouté depuis le site le .*\nRappelez-moi svp/);
  assert.match(last().notes, /À vérifier, devis non modifié\. Demandé : Adultes : 5, ados : 0/);

  const data = send({ ...s, adults: 5, message: 'Rappelez-moi vite', publicToken: first.publicToken }, 'same-origin');
  assert.equal(data.updated, true, 'the same request from a browser is applied, not read as a double click');
  assert.equal(last().adults, 5);
});

test('rule 11: the same request sent again does not answer the token either', () => {
  const s = stay('twice@example.fr');
  const first = send(s, 'same-origin');
  const data = send({ ...s, publicToken: first.publicToken }, 'missing');
  assert.equal(data.publicToken, undefined);
  assert.equal(data.requestId, undefined);
});

test('rule 12: an ordinary request for a set-aside stay follows the same-stay rules and arms no mail', () => {
  const s = stay('later@example.fr');
  send(s, 'missing');
  const before = armed.length;
  const data = send({ ...s, adults: 3 }, 'same-origin');
  assert.equal(data.updated, true);
  assert.equal(last().adults, 3);
  assert.equal(armed.length, before);
});
