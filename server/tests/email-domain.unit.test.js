require('./isolatedDb');
// specs/site/suspicious-site-requests.md rules 1, 2, 4 — an address is refused only on a certain DNS answer. No real lookup.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEmailDomainCheck, TIMEOUT_MS } = require('../emailDomain');

const dnsError = (code) => async () => { throw Object.assign(new Error(code), { code }); };
const answers = (value) => async () => value;
const check = (resolveMx) => createEmailDomainCheck({ resolveMx }).unreachable('a@domain.fr');

test('rule 1: a domain that does not exist, or publishes a null MX, is refused', async () => {
  assert.equal(await check(dnsError('ENOTFOUND')), true);
  assert.equal(await check(answers([{ exchange: '', priority: 0 }])), true);
  assert.equal(await check(answers([{ exchange: '.', priority: 0 }])), true);
});

test('rule 2: no MX record, a resolver error and an odd answer are accepted', async () => {
  for (const resolveMx of [
    dnsError('ENODATA'), dnsError('ESERVFAIL'), dnsError('EREFUSED'), async () => { throw new Error('boom'); },
    answers([]), answers(undefined), answers([null]),
    answers([{ exchange: 'mx.domain.fr', priority: 10 }]), answers([{ exchange: '', priority: 0 }, { exchange: 'mx.domain.fr', priority: 10 }]),
  ]) {
    assert.equal(await check(resolveMx), false);
  }
});

test('rule 2: a lookup with no answer is accepted after 2 seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const verdict = check(() => new Promise(() => {}));
  t.mock.timers.tick(TIMEOUT_MS);
  assert.equal(await verdict, false);
  assert.equal(TIMEOUT_MS, 2000);
});

test('rule 4: a certain answer is remembered one hour; only the domain is asked', async () => {
  const asked = [];
  let clock = 0;
  const { unreachable } = createEmailDomainCheck({
    resolveMx: async (domain) => { asked.push(domain); return [{ exchange: '', priority: 0 }]; }, now: () => clock,
  });
  assert.equal(await unreachable('Jean@Example.COM'), true);
  clock = 60 * 60 * 1000 - 1;
  assert.equal(await unreachable('marie@example.com'), true);
  assert.deepEqual(asked, ['example.com']);
  clock = 60 * 60 * 1000 + 1;
  await unreachable('marie@example.com');
  assert.equal(asked.length, 2);
});

test('rule 4: an uncertain answer is not remembered', async () => {
  let calls = 0;
  const { unreachable } = createEmailDomainCheck({
    resolveMx: async () => { calls += 1; throw Object.assign(new Error('ETIMEOUT'), { code: 'ETIMEOUT' }); },
  });
  await unreachable('a@slow.fr');
  await unreachable('a@slow.fr');
  assert.equal(calls, 2);
});

test('rule 4: at most 500 domains are remembered, the oldest goes first', async () => {
  let calls = 0;
  const { unreachable } = createEmailDomainCheck({ resolveMx: async () => { calls += 1; return [{ exchange: 'mx', priority: 1 }]; } });
  for (let i = 0; i <= 500; i += 1) await unreachable(`a@d${i}.fr`);
  await unreachable('a@d500.fr');
  assert.equal(calls, 501);
  await unreachable('a@d0.fr');
  assert.equal(calls, 502);
});

test('an international domain is asked in its ASCII form', async () => {
  let asked;
  await createEmailDomainCheck({ resolveMx: async (d) => { asked = d; return []; } }).unreachable('a@société.fr');
  assert.equal(asked, 'xn--socit-esab.fr');
});
