// Security hardening: headers, CORS, JSON errors, input validation, sign-in
// throttling, sign-out revocation, titles and the thinking-level fallback.
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError } from 'sequelize';
import { stub, closeDb } from './helpers.js';

process.env.JWT_SECRET ??= 'test-secret-for-hardening-tests';
const { createApp } = await import('../app.js');
const { default: User } = await import('../models/User.js');
const { tokenRevocation } = await import('../services/tokenRevocation.js');
const { generateToken } = await import('../controllers/userController.js');
const { createLoginThrottle } = await import('../services/loginThrottle.js');
const { clientIp } = await import('../middlewares/security.js');
const { cleanTitle } = await import('../controllers/ariaController.js');
const { thinkingConfigFor, relaxThinking } = await import('../services/aria/geminiClient.js');

const serve = async (env = { NODE_ENV: 'test' }) => {
  const server = createApp({ env, websiteDir: 'no-website-here' }).listen(0);
  await new Promise((r) => server.once('listening', r));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
};
const post = (base, path, body, headers = {}) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('HTTP hardening', () => {
  let server; let base;
  before(async () => ({ server, base } = await serve()));
  after(async () => { server.close(); await closeDb(); });

  it('sends security headers and hides x-powered-by', async () => {
    const res = await fetch(`${base}/api/v1/nope`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get('x-powered-by'), null);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /script-src 'self'(;|$)/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /frame-ancestors 'self' https:\/\/huggingface\.co/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(res.headers.get('referrer-policy'));
    assert.ok(res.headers.get('permissions-policy'));
  });

  it('does not allow other origins (and never credentials)', async () => {
    const res = await fetch(`${base}/api/v1/nope`, { headers: { Origin: 'https://evil.example' } });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
  });

  it('allows only origins listed in CORS_ORIGIN', async () => {
    const { server: s2, base: b2 } = await serve({ NODE_ENV: 'test', CORS_ORIGIN: 'https://ok.example, https://two.example' });
    try {
      const ok = await fetch(`${b2}/api/v1/nope`, { headers: { Origin: 'https://two.example' } });
      assert.equal(ok.headers.get('access-control-allow-origin'), 'https://two.example');
      assert.equal(ok.headers.get('access-control-allow-credentials'), null);
      const bad = await fetch(`${b2}/api/v1/nope`, { headers: { Origin: 'https://evil.example' } });
      assert.equal(bad.headers.get('access-control-allow-origin'), null);
    } finally { s2.close(); }
  });

  it('answers malformed JSON and oversized bodies with JSON errors', async () => {
    let res = await post(base, '/api/v1/users/login', '{"email": ');
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { success: false, error: 'Invalid JSON body' });
    res = await post(base, '/api/v1/users/login', { email: 'x'.repeat(200_000), password: 'y' });
    assert.equal(res.status, 413);
    assert.deepEqual(await res.json(), { success: false, error: 'Request body too large' });
  });

  it('rejects invalid e-mails at registration with 400 (no database error leaks)', async () => {
    for (const email of ['notmail', '<script>alert(1)</script>@x.com', 'a@b', { $ne: null }]) {
      const res = await post(base, '/api/v1/users/register', { email, password: 'Passw0rd!x' });
      const body = await res.json();
      assert.equal(res.status, 400, JSON.stringify(email));
      assert.doesNotMatch(body.error, /Validation|isEmail|Sequelize/);
    }
  });

  it('maps database validation errors to 400', async () => {
    const restore = [
      stub(User, 'findOne', async () => null),
      stub(User, 'create', async () => { throw new ValidationError('Validation isEmail on email failed', [{ path: 'email' }]); }),
    ];
    try {
      const res = await post(base, '/api/v1/users/register', { email: 'ok@example.com', password: 'Passw0rd!x' });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).error, 'Invalid email');
    } finally { restore.forEach((r) => r()); }
  });

  it('rejects non-string sign-in fields with 400', async () => {
    for (const body of [{ email: { $ne: null }, password: 'x' }, { email: 'a@b.com', password: ['x'] }, {}]) {
      const res = await post(base, '/api/v1/users/login', body);
      assert.equal(res.status, 400);
    }
  });

  it('throttles repeated failed sign-ins per IP + e-mail, without locking out others', async () => {
    const restore = stub(User, 'findOne', async () => null);
    try {
      const attempt = (ip, email = 'victim@example.com') =>
        post(base, '/api/v1/users/login', { email, password: 'wrong-password' }, { 'X-Forwarded-For': ip });
      for (let i = 0; i < 5; i += 1) assert.equal((await attempt('198.51.100.1')).status, 401);
      const blocked = await attempt('198.51.100.1');
      assert.equal(blocked.status, 429);
      assert.ok(Number(blocked.headers.get('retry-after')) > 0);
      assert.equal((await attempt('198.51.100.1', 'VICTIM@example.com ')).status, 429, 'same e-mail, other spelling');
      assert.equal((await attempt('203.0.113.50')).status, 401, 'the real user on another network is not locked out');
      assert.equal((await attempt('198.51.100.1', 'other@example.com')).status, 401, 'other accounts are not affected');
    } finally { restore(); }
  });

  it('signs out for real: the token stops working', async () => {
    const revoked = new Set();
    const fakeUser = { id: 42, email: 'me@example.com', toJSON() { return { id: 42, email: 'me@example.com' }; } };
    const restore = [
      stub(tokenRevocation, 'revoke', async (jti) => { revoked.add(jti); }),
      stub(tokenRevocation, 'isRevoked', async (jti) => revoked.has(jti)),
      stub(User, 'findByPk', async () => fakeUser),
    ];
    try {
      const auth = { Authorization: `Bearer ${generateToken(42)}` };
      assert.equal((await fetch(`${base}/api/v1/users/me`, { headers: auth })).status, 200);
      assert.equal((await post(base, '/api/v1/users/logout', {}, auth)).status, 200);
      const after = await fetch(`${base}/api/v1/users/me`, { headers: auth });
      assert.equal(after.status, 401);
      assert.equal((await fetch(`${base}/api/v1/aria/conversations`, { headers: auth })).status, 401);
      // A second token for the same user is unaffected
      assert.equal((await fetch(`${base}/api/v1/users/me`, { headers: { Authorization: `Bearer ${generateToken(42)}` } })).status, 200);
    } finally { restore.forEach((r) => r()); }
  });

  it('rejects tokens without an id (they could not be signed out)', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const legacy = jwt.sign({ id: 42 }, process.env.JWT_SECRET, { expiresIn: '7d' });
    assert.equal((await fetch(`${base}/api/v1/users/me`, { headers: { Authorization: `Bearer ${legacy}` } })).status, 401);
  });
});

describe('login throttle', () => {
  it('blocks after 5 failures, resets on success and after the window', () => {
    let clock = 0;
    const t = createLoginThrottle({ max: 5, windowMs: 1000, now: () => clock });
    for (let i = 0; i < 4; i += 1) t.fail('1.1.1.1', 'a@b.com');
    assert.equal(t.retryAfter('1.1.1.1', 'a@b.com'), 0);
    t.fail('1.1.1.1', 'a@b.com');
    assert.ok(t.retryAfter('1.1.1.1', 'a@b.com') > 0);
    clock = 1001;
    assert.equal(t.retryAfter('1.1.1.1', 'a@b.com'), 0, 'window passed');
    for (let i = 0; i < 4; i += 1) t.fail('1.1.1.1', 'a@b.com');
    t.succeed('1.1.1.1', 'a@b.com');
    t.fail('1.1.1.1', 'a@b.com');
    assert.equal(t.retryAfter('1.1.1.1', 'a@b.com'), 0, 'success cleared earlier failures');
  });

  it('uses the proxy-added (last) X-Forwarded-For entry as the client IP', () => {
    assert.equal(clientIp({ headers: { 'x-forwarded-for': '6.6.6.6, 10.0.0.1' } }), '10.0.0.1');
    assert.equal(clientIp({ headers: {}, ip: '127.0.0.1' }), '127.0.0.1');
  });
});

describe('conversation titles', () => {
  const question = 'میں اپنے کسٹمر کو پیمنٹ ریمائنڈر کیسے بھیجوں؟';
  it('keeps a generated Urdu title', () => assert.equal(cleanTitle('کسٹمر کو پیمنٹ ریمائنڈر', question), 'کسٹمر کو پیمنٹ ریمائنڈر'));
  it('strips quotes and question marks', () => assert.equal(cleanTitle('"Overdue invoices?"', 'x'), 'Overdue invoices'));
  it('falls back to the question without its question mark when the model echoes it or fails', () => {
    assert.equal(cleanTitle(`${question}`, question), 'میں اپنے کسٹمر کو پیمنٹ ریمائنڈر کیسے بھیجوں');
    assert.equal(cleanTitle(null, 'Which invoices are overdue?'), 'Which invoices are overdue');
  });
});

describe('thinking level per model', () => {
  it('starts with the least thinking and relaxes on a 400', () => {
    const model = 'gemini-3.9-flash-lite-test';
    assert.deepEqual(thinkingConfigFor(model), { thinkingLevel: 'minimal' });
    assert.equal(relaxThinking(model), true);
    assert.deepEqual(thinkingConfigFor(model), { thinkingLevel: 'low' });
    assert.equal(relaxThinking(model), true);
    assert.equal(thinkingConfigFor(model), undefined);
    assert.equal(relaxThinking(model), false);
    assert.deepEqual(thinkingConfigFor('gemini-2.5-flash'), { thinkingBudget: 0 });
    assert.equal(thinkingConfigFor('gemini-2.5-flash-lite'), undefined);
  });
});
