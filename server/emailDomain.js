/**
 * Whether the domain of an e-mail address can receive mail (specs/site/suspicious-site-requests.md rules 1-5). A request is
 * refused only on a certain answer: the domain does not exist, or it publishes a null MX (RFC 7505). No database.
 */

const dns = require('dns');
const { domainToASCII } = require('url');
const sdk = require('../sdk');
const { emailOf, isValidGuestEmail } = require('./publicInputValidation');

const TIMEOUT_MS = 2000;
const TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 500;
const MAX_EMAIL = 254;

const SENTENCE = Object.freeze({
  fr: 'Ce domaine d’e-mail ne reçoit pas de courrier : vérifiez l’adresse.',
  en: 'This email domain does not receive mail: please check the address.',
});

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('timeout')), ms); }),
  ]).finally(() => clearTimeout(timer));
}

function createEmailDomainCheck({ resolveMx = (domain) => dns.promises.resolveMx(domain), now = () => Date.now() } = {}) {
  const cache = new Map();

  async function unreachable(email) {
    // An international domain is asked in its ASCII form: the raw one could come back « does not exist ».
    const domain = domainToASCII(String(email || '').slice(String(email || '').lastIndexOf('@') + 1).toLowerCase());
    if (!domain) return false;
    const hit = cache.get(domain);
    if (hit && hit.until > now()) return hit.refused;
    let refused;
    try {
      const records = await withTimeout(Promise.resolve(resolveMx(domain)), TIMEOUT_MS);
      if (!Array.isArray(records) || !records.length) return false;
      refused = records.length === 1 && ['', '.'].includes(records[0]?.exchange);
    } catch (err) {
      // ENODATA is an answer (the domain has no MX record); anything else but these two is a doubt, not remembered.
      if (err?.code !== 'ENOTFOUND' && err?.code !== 'ENODATA') return false;
      refused = err.code === 'ENOTFOUND';
    }
    cache.delete(domain);
    while (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(domain, { until: now() + TTL_MS, refused });
    return refused;
  }

  return { unreachable };
}

const { unreachable } = createEmailDomainCheck();

/**
 * The route middleware, after the proof and before the controller. A filled honeypot keeps its fake success, and a missing or
 * malformed address is the controller's to refuse.
 */
function requireReachableEmail({ field, read, honeypot, langOf, messageKey }) {
  return async (req, res, next) => {
    const body = req.body ?? {};
    const trap = body[honeypot];
    if (typeof trap === 'string' ? trap.trim() !== '' : Boolean(trap)) return next();
    const email = emailOf(read(body));
    if (email.length > MAX_EMAIL || !isValidGuestEmail(email) || !(await unreachable(email))) return next();
    const lang = langOf(req);
    const { fail } = sdk.coreModule('publicHttp');
    const { errorMessage } = sdk.coreModule('publicLabels');
    return fail(res, 422, 'VALIDATION_FAILED', errorMessage(lang, messageKey), [
      { field, issue: 'domain receives no mail', reason: 'emailUnreachable', message: SENTENCE[lang] || SENTENCE.fr },
    ]);
  };
}

module.exports = { createEmailDomainCheck, requireReachableEmail, TIMEOUT_MS };
