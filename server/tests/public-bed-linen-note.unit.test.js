// specs/site/public-api.md rule 26 — the property detail says when the bed linen is included, as the guest e-mails read it.
require('./isolatedDb');
const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../../sdk').coreModule('database');
const { bedLinenIncluded } = require('../publicSelectableOptions');
const { toPublicPropertyDetail } = require('../publicProjections');

function property({ offered = null, ...fields } = {}) {
  const id = Number(db.prepare("INSERT INTO properties (name) VALUES ('Gîte')").run().lastInsertRowid);
  if (offered !== null) {
    const option = db.prepare("SELECT id FROM options WHERE autoOptionType = 'bed_linen'").get()
      || { id: Number(db.prepare("INSERT INTO options (title, priceType, price, autoOptionType) VALUES ('Linge de lit', 'per_stay', 10, 'bed_linen')").run().lastInsertRowid) };
    db.prepare('INSERT OR REPLACE INTO property_option_defaults (propertyId, optionId, offered) VALUES (?, ?, ?)').run(id, option.id, offered);
  }
  return { id, bedLinenProvided: null, pendingFacts: '', ...fields };
}

test('rule 26: an offered default includes the linen, a billed default or none does not', () => {
  assert.equal(bedLinenIncluded(db, property({ offered: 1 })), true);
  assert.equal(bedLinenIncluded(db, property({ offered: 0 })), false);
  assert.equal(bedLinenIncluded(db, property()), false);
});

test("rule 26: the owner's answer wins over the option, a pending fact says nothing", () => {
  assert.equal(bedLinenIncluded(db, property({ bedLinenProvided: 1 })), true);
  assert.equal(bedLinenIncluded(db, property({ offered: 1, bedLinenProvided: 0 })), false);
  assert.equal(bedLinenIncluded(db, property({ offered: 1, pendingFacts: 'caution,linen' })), false);
});

test('rule 26: the sentence is written by the server, in the language of the page', () => {
  const row = { id: 1, name: 'Gîte' };
  assert.equal(toPublicPropertyDetail(row, 'fr', { bedLinenIncluded: true }).bedLinenNote, 'Linge de lit compris');
  assert.equal(toPublicPropertyDetail(row, 'en', { bedLinenIncluded: true }).bedLinenNote, 'Bed linen included');
  assert.equal(toPublicPropertyDetail(row).bedLinenNote, null);
});

test('rule 26: GET /properties/:id carries the sentence', () => {
  const { getProperty } = require('../controllers/publicCatalogController');
  const read = (id, lang) => {
    const res = { set() { return this; }, status() { return this; }, json(body) { this.body = body; return this; } };
    getProperty({ params: { id: String(id) }, query: { lang }, headers: {}, get: () => undefined }, res);
    return res.body.data.bedLinenNote;
  };
  const included = property({ offered: 1 }).id;
  assert.equal(read(included, 'fr'), 'Linge de lit compris');
  assert.equal(read(included, 'en'), 'Bed linen included');
  assert.equal(read(property().id, 'fr'), null);
});
