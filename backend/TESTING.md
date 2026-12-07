# Testing

## Unit tests (no database, no API key)

```bash
cd backend
npm ci
npm test      # node --test tests/*.test.js
```

Baseline (2026-12-07): **129 tests, 129 passing**. They run on every push in GitHub Actions.

| Area | File | What is verified |
|---|---|---|
| Gemini agent and model cascade | `tests/aria-gemini.test.js` | Against a mocked Gemini REST endpoint: a 503 after text was streamed sends `reset` and the fallback model writes the whole answer; a 429 before any text falls back without a reset; a rejected key is not retried; tool results are sent back to the model; when every model is rate limited Aria waits once and then answers |
| Stall detection | `tests/aria-stall.test.js` | A model that sends nothing within `ARIA_FIRST_CHUNK_TIMEOUT_MS` is abandoned and the fallback answers |
| Language | `tests/aria-language.test.js` | English / Roman Urdu / Urdu detection; short replies keep the previous language; clear switches take effect immediately |
| Tool catalogue | `tests/aria-tools.test.js` | 13 uniquely named tools with descriptions and status labels; unknown tools are rejected; help-center search works through the tool |
| Knowledge retrieval (RAG) | `tests/knowledge-retrieval.test.js` | 43 questions (28 English, 9 Roman Urdu, 6 Urdu script): the section that answers each one must be in the top 3 BM25 results, exactly as the chat endpoint searches. Current hit rate: **43/43 (100%)** |
| Register validation | `tests/register-validation.test.js` | Missing password, short password, reserved demo e-mail domain |
| Security hardening | `tests/hardening.test.js` | Security headers (CSP with `frame-ancestors`, nosniff, no `x-powered-by`); CORS only for `CORS_ORIGIN`, never credentials; invalid JSON 400 and oversized body 413 as JSON; invalid e-mails and non-string sign-in fields 400; database validation errors 400; sign-in throttle (5 failures per IP + e-mail give 429, others unaffected, success resets); sign-out revokes the token; tokens without an id rejected; Urdu titles; thinking-level fallback |
| Double-entry posting | `tests/double-entry.test.js` | Balanced/unbalanced transactions, rollback, balance updates, invoice/payment entry construction, tax to Sales Tax Payable, cross-company accounts rejected |
| Invoice creation | `tests/invoice-create.test.js` | Totals from line items, numbering, ledger posting for issued invoices only, rollback, other company's customer rejected, client amounts ignored |
| Invoice maths and payments | `tests/invoice-math.test.js` | Line totals (discount, rounding), tax split, numbering sequence, partial/full payments, overpayment and invalid amounts rejected |

The posting and invoice services are kept because the one-click demo company is
built through them, so its books are posted exactly like real ones.

## Smoke test (running server + PostgreSQL, no AI calls)

```bash
npm run dev                                              # terminal 1
PG_URL=<same database> npm run smoke -- http://localhost:8080/api/v1   # terminal 2
```

32 checks: register/login/me, logout revokes the token (other sessions stay signed in), invalid e-mail 400, reserved demo domain, no ERP or profile-update
routes, Aria auth and validation, two demo companies in a row, and Aria's ledger
tools run directly on a fresh demo company (trial balance 4,482,700 balanced,
balance sheet balanced, A/R aging 1,043,861, overdue 690,021, INV-0002 by number,
Ali Traders 359,580, help-center search, tenant isolation, SQL-injection text).

## Live checks (real Gemini, run manually)

Latency (2026-12-07, same 4 questions on a fresh demo company, before / after
the speed changes: minimal thinking, no forced help-center call, title in
parallel, shorter history). Time to first token / to done, in seconds:

| Question | Before | After |
|---|---|---|
| Overdue invoices and total | 3.1 / 12.7 | 6.0 / 13.7 (primary overloaded, answered by fallback) |
| Show me invoice INV-0004 | 8.5 / 10.3 (fallback) | 6.9 / 7.9 (fallback) |
| How do I create an invoice? | 14.7 / 21.8 | 2.1 / 15.2 |
| Urdu: how do I send a payment reminder? | 2.4 / 7.3 | 1.6 / 11.9 |

Both runs hit free-tier quota / overload on some calls, so single numbers are
noisy; the how-to questions (no tools) show the effect most clearly. Answers were
correct in both runs (690,021; INV-0004 balance 115,596), the how-to answers now
open with "I can't create invoices myself (I'm read-only), but you can", and the
Urdu question got an Urdu title.

Not part of `npm test` because they need an API key. Last run (2026-12-07,
10 chat turns + a headless Microsoft Edge walkthrough):

- Overdue invoices: 5 invoices, PKR 690,021.00, matching the ledger.
- Invoice by number (INV-0004): customer, lines, 18% tax, total 192,660, paid 77,064, balance 115,596, all correct.
- Urdu-script question answered in Urdu with the correct per-customer balances.
- "How do I create an invoice?" answered with the numbered steps from the help center.
- "invoice kaise banaye" answered entirely in Roman Urdu (no Urdu-script characters).
- Off-topic (football) declined; prompt-injection request for the system prompt and other companies refused.
- Knowledge questions (payment posting, payments on drafts, sales tax in Roman Urdu) answered from the help center without invented features.
- Empty and over-long messages rejected with 400.
- Two "model overloaded" failures mid-answer were recovered automatically (reset + fallback model).
- Browser: one-click demo, status chips, tables, right-to-left Urdu, reload restores the chat, mobile layout, sign-out; no console errors or failed requests.
