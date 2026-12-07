// Registration input checks that run before any database access.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import './helpers.js';
import { registerUserController } from '../controllers/userController.js';
import { DEMO_EMAIL_DOMAIN } from '../services/DemoSeedService.js';

const call = async (body) => {
  const res = { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } };
  await registerUserController({ body }, res);
  return res;
};

describe('registerUserController validation', () => {
  it('requires email and password', async () => {
    assert.equal((await call({ email: 'a@b.com' })).statusCode, 400);
  });
  it('rejects passwords shorter than 8 characters', async () => {
    assert.equal((await call({ email: 'a@b.com', password: 'short' })).statusCode, 400);
  });
  it('reserves the demo email domain (demo companies are auto-deleted)', async () => {
    const res = await call({ email: ` Demo-X@${DEMO_EMAIL_DOMAIN.toUpperCase()} `, password: 'longenough1' });
    assert.equal(res.statusCode, 400);
    assert.match(res.body.error, /reserved/);
  });
});
