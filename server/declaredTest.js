/**
 * A booking request that names itself an intrusion test is dropped (specs/site/suspicious-site-requests.md rules 15-19).
 * The words are matched whole, so that a real name is never caught by a fragment of it.
 */

const sdk = require('../sdk');

// Past any name or local part the validation accepts, which refuses the longer ones itself.
const MAX_READ = 320;

const TEST = 'test(?:s|ers?|eurs?|ing)?';
const DECLARED = new RegExp(`(?<![^ ])(?:pen ?${TEST}|penetration ?${TEST}|${TEST} ?(?:d ?intrusions?|de ?penetrations?))(?![^ ])`);

// Invisible characters go before the cut: the validation strips them too, so padding with them must not push a word out of reach.
const visible = (value) => (typeof value === 'string'
  ? value.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/\p{Cc}/gu, ' ').trim()
  : '');

const words = (value) => value.slice(0, MAX_READ)
  .normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\P{L}+/gu, ' ').trim();

function isDeclaredTest(guest) {
  const first = words(visible(guest?.firstName));
  const last = words(visible(guest?.lastName));
  const email = visible(guest?.email);
  // The domain is not read: a guest may work in security.
  const localPart = words(email.slice(0, Math.max(email.lastIndexOf('@'), 0)));
  return [first, last, `${first} ${last}`, `${last} ${first}`, localPart].some((text) => DECLARED.test(text));
}

/** The route middleware, after the proof: it answers what a filled honeypot answers, so the sender learns nothing. */
function dropDeclaredTest(req, res, next) {
  if (!isDeclaredTest(req.body?.guest)) return next();
  console.warn('[website-booking] booking request dropped: it names itself a test');
  const { ok } = sdk.coreModule('publicHttp');
  return ok(res, { status: 'pending' }, 201);
}

module.exports = { isDeclaredTest, dropDeclaredTest };
