require('./isolatedDb');
// specs/site/suspicious-site-requests.md rules 3, 5, 13 — both forms refuse an address whose domain receives no mail, behind the
// real routes, limiters and controllers. The DNS is a stand-in.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const API_KEY = 'email-domain-routes-key';
process.env.PUBLIC_API_KEY = API_KEY;
process.env.PUBLIC_API_RATELIMIT_MAX = '100';
delete process.env.BOOKING_REQUEST_RATELIMIT_MAX;

const asked = [];
require('dns').promises.resolveMx = async (domain) => {
  asked.push(domain);
  if (domain === 'gone.test') throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' });
  return [{ exchange: domain === 'null.test' ? '' : 'mx.test', priority: 0 }];
};

const sdk = require('../../sdk');

const db = sdk.coreModule('database');
require('../settings').termsSettings = () => ({ requireTermsAcceptance: false });
const challenge = require('../challenge');
// Creates the store's tables: the proof log is emptied before each send so that every proof stays at the base difficulty.
const requestStore = require('../requestStore');
requestStore.countRecent({ windowMs: 1, now: Date.now() });
requestStore.countContact('none');
const notificationService = sdk.coreModule('notificationService');
const sent = [];
notificationService.notifySiteContactMessage = async (mail) => { sent.push(mail); return { sent: true }; };
notificationService.notifyNewSiteDevis = async () => {};

// The proof of work is solved for real; only the minimum fill time is skipped.
let clock = Date.now();
Date.now = () => clock;

const propertyId = db.prepare("INSERT INTO properties (name, maxGuests) VALUES ('Gîte', 6)").run().lastInsertRowid;
const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;

let server;
let baseUrl;

before(async () => {
  const express = require('express');
  const app = express();
  app.use(express.json());
  require('../routes').buildPublicMounts().forEach(({ path, router }) => app.use(path, router));
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

function proofFor(ip) {
  let issued;
  require('../controllers/publicChallengeController').issueChallenge({ visitor: { ip }, body: {}, query: {} }, {
    set() {}, status() { return this; }, json(b) { issued = b; },
  });
  clock += challenge.MIN_FILL_MS + 50;
  return { challenge: issued.data, nonce: challenge.solve(issued.data) };
}

async function post(path, body, ip) {
  db.exec('DELETE FROM public_request_log');
  const res = await fetch(`${baseUrl}/public/v1/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}`, 'x-guestflow-visitor-ip': ip, 'x-guestflow-plugin': '1.29.0' },
    body: JSON.stringify({ ...body, ...proofFor(ip) }),
  });
  return { status: res.status, body: await res.json() };
}

const inDays = (n) => new Date(clock + n * 86400000).toISOString().slice(0, 10);
const booking = (email, more = {}) => ({
  propertyId, startDate: inDays(30), endDate: inDays(32), adults: 2, guest: { firstName: 'Zoé', lastName: 'Martin', email, phone: '0612345678' }, ...more,
});
const contact = (email, more = {}) => ({ subject: 'question', firstName: 'Zoé', lastName: 'Martin', email, message: 'Bonjour à vous', ...more });
const FR = 'Ce domaine d’e-mail ne reçoit pas de courrier : vérifiez l’adresse.';
const EN = 'This email domain does not receive mail: please check the address.';

for (const [path, field, make, langKey] of [
  ['booking-requests', 'guest.email', booking, 'lang'],
  ['contact-messages', 'email', contact, 'language'],
]) {
  test(`rule 3: ${path} answers 422 on ${field}, in the page's language, and creates nothing`, async () => {
    const fr = await post(path, make('a@gone.test'), '198.51.100.1');
    assert.equal(fr.status, 422);
    assert.equal(fr.body.error.code, 'VALIDATION_FAILED');
    assert.deepEqual(fr.body.error.details, [{ field, issue: 'domain receives no mail', reason: 'emailUnreachable', message: FR }]);
    const en = await post(path, make('a@null.test', { [langKey]: 'en' }), '198.51.100.1');
    assert.equal(en.body.error.details[0].message, EN);
    assert.equal(count('reservations'), 0);
    assert.equal(count('clients'), 0);
    assert.equal(count('public_contact_log'), 0);
    assert.equal(sent.length, 0);
  });

  test(`rule 3: ${path} gives the visitor's hourly hit back`, async () => {
    const ip = path === 'booking-requests' ? '198.51.100.2' : '198.51.100.3';
    for (let i = 0; i < 8; i += 1) assert.equal((await post(path, make('a@gone.test'), ip)).status, 422, `try ${i}`);
  });

  test(`rule 5: ${path} leaves a malformed address to the existing sentence, without a lookup`, async () => {
    const before = asked.length;
    const r = await post(path, make('jo@'), '198.51.100.4');
    assert.equal(r.status, 422);
    assert.equal(r.body.error.details[0].field, field);
    assert.notEqual(r.body.error.details[0].message, FR);
    assert.equal(asked.length, before);
  });
}

test('the honeypot keeps its fake success, without a lookup', async () => {
  const before = asked.length;
  assert.equal((await post('booking-requests', booking('a@gone.test', { _hp: 'x' }), '198.51.100.5')).status, 201);
  assert.equal((await post('contact-messages', contact('a@gone.test', { website: 'x' }), '198.51.100.5')).status, 201);
  assert.equal(asked.length, before);
});

test('rule 13: a contact message from a script still reaches the operator when its domain receives mail', async () => {
  const r = await post('contact-messages', contact('a@mail.test'), '198.51.100.6');
  assert.equal(r.status, 201);
  assert.equal(sent.length, 1);
});
