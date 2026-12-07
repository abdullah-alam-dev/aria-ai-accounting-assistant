// End-to-end smoke test against a RUNNING backend and its PostgreSQL database.
//   npm run dev                                       # terminal 1
//   PG_URL=... npm run smoke -- http://localhost:8080/api/v1   # terminal 2 (same PG_URL as the server)
// Part 1 checks the HTTP API (auth, demo login, Aria validation, isolation).
// Part 2 runs Aria's ledger tools directly (no AI calls) against a fresh demo
// company and checks the figures, so the numbers Aria quotes are verified.
// It creates throwaway companies, so point it at a development database.
import 'dotenv/config';

const API = (process.argv[2] || 'http://localhost:8080/api/v1').replace(/[/]$/, '');
const results = [];
const check = (name, cond, detail) => results.push([cond ? 'PASS' : 'FAIL', name, cond ? '' : JSON.stringify(detail).slice(0, 300)]);
async function call(method, path, token, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json; try { json = await res.json(); } catch { json = null; }
  return { status: res.status, json };
}
// First value of `key` anywhere inside a tool result
const pick = (obj, key) => {
  if (!obj || typeof obj !== 'object') return undefined;
  if (key in obj) return obj[key];
  for (const value of Object.values(obj)) { const found = pick(value, key); if (found !== undefined) return found; }
  return undefined;
};

// ---- Part 1: HTTP API ----
const stamp = Date.now();
const email = `smoke-${stamp}@example.com`;
let r = await call('POST', '/users/register', null, { email, password: 'Passw0rd!x', company_name: 'Smoke Co' });
check('register', r.status === 201 && r.json?.data?.token, r);
const A = r.json?.data?.token;
r = await call('POST', '/users/login', null, { email, password: 'Passw0rd!x' }); check('login', r.status === 200 && r.json.data.token, r);
r = await call('POST', '/users/login', null, { email, password: 'wrong' }); check('wrong password -> 401', r.status === 401, r);
r = await call('POST', '/users/register', null, { email: `x-${stamp}@example.com` }); check('register without password -> 400', r.status === 400, r);
r = await call('POST', '/users/register', null, { email: `x-${stamp}@demo.flowbooks.example.com`, password: 'Passw0rd!x' }); check('demo e-mail domain reserved -> 400', r.status === 400, r);
r = await call('GET', '/users/me', A); check('me', r.status === 200 && r.json.data.user.email === email && !('password_hash' in r.json.data.user), r);
r = await call('PUT', '/users/me', A, { company_name: 'x' }); check('no profile update route', r.status === 404, r);
r = await call('GET', '/users', A); check('user list not exposed', r.status === 404, r);
r = await call('GET', '/accounts', A); check('no ERP routes (JSON 404)', r.status === 404 && r.json?.success === false, r);
r = await call('GET', '/aria/conversations', null); check('Aria requires a token', r.status === 401, r);
r = await call('GET', '/aria/status', A); check('Aria status', r.status === 200 && typeof r.json?.data?.enabled === 'boolean' && r.json.data.knowledge_chunks > 40, r);
r = await call('GET', '/aria/conversations', A); check('new company has no conversations', r.status === 200 && r.json.data.length === 0, r);
r = await call('GET', '/aria/conversations/00000000-0000-4000-8000-000000000000', A); check('unknown conversation -> 404', r.status === 404, r);
r = await call('POST', '/aria/chat', A, { message: '   ' }); check('empty message -> 400', r.status === 400 && r.json?.code === 'EMPTY_MESSAGE', r);
r = await call('POST', '/aria/chat', A, { message: 'x'.repeat(4001) }); check('over-long message -> 400', r.status === 400, r);
r = await call('POST', '/users/demo'); check('demo login', r.status === 201 && r.json.data.token && r.json.data.user.is_demo === true, r);
const D = r.json?.data?.token;
r = await call('POST', '/users/demo'); check('second demo company', r.status === 201, r);
r = await call('GET', '/users/me', D); const demoUser = r.json?.data?.user;
check('demo company profile', demoUser?.company_name === 'Al-Noor Office Supplies (demo)' && demoUser?.currency === 'PKR', demoUser);
r = await call('POST', '/users/login', null, { email, password: 'Passw0rd!x' }); const L = r.json?.data?.token;
r = await call('POST', '/users/logout', L); check('logout', r.status === 200, r);
r = await call('GET', '/users/me', L); check('token rejected after logout', r.status === 401, r);
r = await call('GET', '/users/me', A); check('other sessions stay signed in', r.status === 200, r);
r = await call('POST', '/users/register', null, { email: 'not-an-email', password: 'Passw0rd!x' }); check('invalid e-mail -> 400', r.status === 400, r);

// ---- Part 2: Aria's ledger tools on the demo company (no AI calls) ----
const { executeTool, todayFor } = await import('../services/aria/ledgerTools.js');
const ctxFor = (user) => ({ userId: user.id, user, today: todayFor(user.timezone) });
const ctx = ctxFor(demoUser);
const run = (name, args = {}) => executeTool(name, args, ctx);

let t = await run('get_financial_report', { report: 'trial_balance' });
check('trial balance balanced (4,482,700)', pick(t, 'is_balanced') === true && pick(t, 'total_debits') === 4482700, t);
t = await run('get_financial_report', { report: 'balance_sheet' });
check('balance sheet balanced', pick(t, 'is_balanced') === true, pick(t, 'total_liabilities_and_equity'));
t = await run('get_receivables_aging');
check('A/R aging total 1,043,861', pick(t, 'total_outstanding') === 1043861, pick(t, 'total_outstanding'));
t = await run('get_business_overview');
check('overview overdue 690,021', pick(t, 'overdue_amount') === 690021, pick(t, 'overdue_amount'));
t = await run('get_invoice_details', { invoice_number: 'INV-0002' });
check('invoice INV-0002 by number (Ali Traders, 155,440 due)', pick(t, 'customer') === 'Ali Traders' && pick(t, 'balance_due') === 155440, t);
t = await run('get_customer_details', { customer: 'Ali Traders' });
check('customer Ali Traders outstanding 359,580', pick(t, 'outstanding_balance') === 359580, t);
t = await run('find_products', { sort_by: 'revenue' });
check('products listed', JSON.stringify(t).includes('Toner'), t);
t = await run('search_help_center', { query: 'create invoice' });
check('help center search', pick(t, 'topic') === 'How to create an invoice', t);
const other = (await call('GET', '/users/me', A)).json.data.user;
t = await executeTool('find_customers', { search: 'Ali' }, ctxFor(other));
check("another company cannot see the demo's customers", !JSON.stringify(t).includes('Ali Traders'), t);
t = await run('find_customers', { search: "x' OR '1'='1" });
check('SQL injection in search is plain text', !JSON.stringify(t).includes('Ali Traders'), t);

for (const [s, n, d] of results) console.log(`${s}  ${n}${d ? '  -> ' + d : ''}`);
console.log(`${results.filter((x) => x[0] === 'PASS').length}/${results.length} passed`);
process.exit(results.every((x) => x[0] === 'PASS') ? 0 : 1);
