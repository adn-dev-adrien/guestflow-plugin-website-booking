const test = require('node:test');
const assert = require('node:assert/strict');

const { __test } = require('../controllers/pluginUpdateController');

// specs/site/wordpress-connector-repository.md rule 3 — the newest connector may come from its own repository, with its own notes.

const URL_OF = 'https://github.com/adn-dev-adrien/guestflow-wordpress/releases/download/v1.46.0/guestflow-booking-1.46.0.zip';
const state = (plugin) => ({
  latestVersion: '1.1.0',
  latestPublishedAt: null,
  releases: [{ version: '1.1.0', notes: [{ title: 'Corrections', items: ['Notes de GuestFlow'] }] }],
  latestPlugin: { version: '1.46.0', url: URL_OF, ...plugin },
});

test('the connector\'s own notes and date are shown when the published version carries them', () => {
  const published = new Date().toISOString();
  const manifest = __test.buildManifest(state({ publishedAt: published, notes: [{ version: '1.46.0', lines: ['Ligne du connecteur'] }] }));
  // An older GuestFlow refuses no address of github.com, a newer one accepts this repository.
  assert.equal(manifest.download_url, URL_OF);
  assert.equal(manifest.last_updated, published);
  assert.equal(manifest.sections.changelog, '<h4>1.46.0</h4><ul><li>Ligne du connecteur</li></ul>');
});

test('without them (older GuestFlow) the release notes are shown, as before', () => {
  assert.match(__test.buildManifest(state()).sections.changelog, /Notes de GuestFlow/);
});
