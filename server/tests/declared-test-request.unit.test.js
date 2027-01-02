require('./isolatedDb');
// specs/site/suspicious-site-requests.md rules 15-19 — a booking request that names itself a test is dropped, behind the real
// route, limiter and controller. The DNS is a stand-in.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const API_KEY = 'declared-test-request-key';
const LIMIT = 3;
process.env.PUBLIC_API_KEY = API_KEY;
process.env.PUBLIC_API_RATELIMIT_MAX = '100';
process.env.BOOKING_REQUEST_RATELIMIT_MAX = String(LIMIT);

const asked = [];
require('dns').promises.resolveMx = async (domain) => {
  asked.push(domain);
  return [{ exchange: 'mx.test', priority: 0 }];
};

const sdk = require('../../sdk');

const db = sdk.coreModule('database');
const stored = new Map([['requireTermsAcceptance', '0'], ['proofEnforcedSince', new Date().toISOString()]]);
require('../settings').bindStore({ get: (key) => stored.get(key), set: (key, value) => stored.set(key, value) });
const challenge = require('../challenge');
const requestStore = require('../requestStore');
requestStore.countRecent({ windowMs: 1, now: Date.now() });
const notified = [];
sdk.coreModule('notificationService').notifyNewSiteDevis = async (devis) => { notified.push(devis); };
const armed = [];
require('../quoteMail').arm = (id) => armed.push(id);
const { isDeclaredTest } = require('../declaredTest');

// The proof of work is solved for real; only the minimum fill time is skipped.
let clock = Date.now();
Date.now = () => clock;

const inDays = (n) => new Date(clock + n * 86400000).toISOString().slice(0, 10);
const propertyId = Number(db.prepare("INSERT INTO properties (name, maxGuests) VALUES ('Gîte', 6)").run().lastInsertRowid);
db.prepare(`INSERT INTO pricing_rules (propertyId, label, pricePerNight, dateRanges, minNights) VALUES (?, 'An', 100, ?, 1)`)
  .run(propertyId, JSON.stringify([{ startDate: inDays(0), endDate: inDays(120) }]));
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

async function post(body, ip, { proof = true } = {}) {
  db.exec('DELETE FROM public_request_log');
  const res = await fetch(`${baseUrl}/public/v1/booking-requests`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}`, 'x-guestflow-visitor-ip': ip, 'x-guestflow-plugin': '1.29.0' },
    body: JSON.stringify({ ...body, ...(proof ? proofFor(ip) : {}) }),
  });
  return { status: res.status, body: await res.json() };
}

const booking = (guest = {}, more = {}) => ({
  propertyId,
  startDate: inDays(30),
  endDate: inDays(32),
  adults: 2,
  guest: { firstName: 'Zoé', lastName: 'Martin', email: 'zoe@example.fr', phone: '0612345678', ...guest },
  ...more,
});

test('rule 15: every wording, accent, separator and ending is recognised in a name, both names or the local part', () => {
  const words = [
    'pentest', 'PenTest', 'pen test', 'pen-test', 'pen_test', 'pen.test', 'pentests', 'pentester', 'pentesters', 'pentesting',
    'pentesteur', 'pentesteurs', 'pentest-2027', 'pentest42', 'péntest', 'pen\u200Btest', 'pen\u200Dtest', 'penetration test',
    'Pénétration-Testing', 'penetration tester', "test d'intrusion", 'Test d’intrusion', 'tests d intrusion',
    'test de pénétration', 'tests_de_penetration', 'test.de.penetration',
    'penetrationtest', 'testdintrusion', 'testdepenetration', "Tests d'intrusions", 'test de pénétrations', 'ｐｅｎｔｅｓｔ',
  ];
  for (const word of words) {
    assert.ok(isDeclaredTest({ firstName: word }), `first name ${word}`);
    assert.ok(isDeclaredTest({ lastName: `Jean ${word}` }), `last name ${word}`);
    assert.ok(isDeclaredTest({ email: `${word}@example.fr` }), `local part ${word}`);
  }
  assert.ok(isDeclaredTest({ firstName: 'Pen', lastName: 'Test' }));
  assert.ok(isDeclaredTest({ firstName: 'Test', lastName: 'Pen' }));
  assert.ok(isDeclaredTest({ firstName: "d'intrusion", lastName: 'Test' }));
  // Padding the validation strips or trims does not push the word past what is read.
  assert.ok(isDeclaredTest({ lastName: `${'\u200B'.repeat(1000)}${' '.repeat(1000)}pentest` }));
});

test('rule 16: a name that only looks like it, « test » alone, the domain and the message pass', () => {
  for (const guest of [
    { firstName: 'Carpen', lastName: 'Testa' },
    { firstName: 'Pen', lastName: 'Testa' },
    { firstName: 'Carpentest' },
    { lastName: 'Test' },
    { firstName: 'Security', lastName: 'Test' },
    { firstName: 'Authorised' },
    { email: 'zoe@pentest-tools.com' },
    { email: 'pentest' },
    { firstName: 'Zoé', message: 'pentest' },
  ]) assert.equal(isDeclaredTest(guest), false, JSON.stringify(guest));
  for (const odd of [undefined, null, 'pentest', 3, [], {}, { firstName: { toString: 1 }, lastName: ['pentest'], email: 7 }]) {
    assert.equal(isDeclaredTest(odd), false, JSON.stringify(odd));
  }
});

test('rule 16: a guest whose domain or message says « pentest » is handled as any other', async () => {
  const r = await post(booking({ email: 'zoe@pentest-tools.test' }, { message: 'Je suis pentester' }), '198.51.100.1');
  assert.equal(r.status, 201);
  assert.ok(r.body.data.reference);
  assert.equal(count('reservations'), 1);
  assert.deepEqual([notified.length, armed.length], [1, 1]);
});

test('rule 17: a dropped request gets the honeypot answer, creates and sends nothing and touches no open devis', async () => {
  const honeypot = await post(booking({}, { _hp: 'x' }), '198.51.100.2');
  const snapshot = () => ({
    reservations: db.prepare('SELECT * FROM reservations ORDER BY id').all(),
    clients: count('clients'),
    notified: notified.length,
    armed: armed.length,
  });
  const before = snapshot();
  // Same address and stay as the open devis of rule 16.
  const dropped = await post(booking({ lastName: 'Pentest', email: 'zoe@pentest-tools.test' }, { adults: 5 }), '198.51.100.2');
  assert.equal(dropped.status, 201);
  assert.deepEqual(dropped.body, honeypot.body);
  assert.deepEqual(dropped.body.data, { status: 'pending' });
  assert.deepEqual(snapshot(), before);
});

test('rule 18: the proof is still required, no DNS query is made and the hit is not given back', async () => {
  const named = booking({ email: 'pentest@nowhere.test' });
  const noProof = await post(named, '198.51.100.3', { proof: false });
  assert.equal(noProof.status, 403);
  const lookups = asked.length;
  for (let i = 1; i < LIMIT; i += 1) assert.equal((await post(named, '198.51.100.3')).status, 201);
  assert.equal((await post(named, '198.51.100.3')).status, 429);
  assert.equal(asked.length, lookups);
});

test('rule 19: one log line per dropped request, with no name nor address', async (t) => {
  const lines = [];
  for (const level of ['log', 'info', 'warn', 'error']) t.mock.method(console, level, (...args) => lines.push(args.join(' ')));
  await post(booking({ firstName: 'Mallory', lastName: 'Pentest', email: 'mallory@nowhere.test' }), '198.51.100.4');
  assert.deepEqual(lines, ['[website-booking] booking request dropped: it names itself a test']);
});
