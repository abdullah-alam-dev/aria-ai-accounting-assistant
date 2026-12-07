<p align="center"><a href="https://abdullah-code-causa-ai.hf.space/aria"><img src="docs/assets/card.svg" width="100%" alt="Aria — open the live demo"/></a></p>

<p align="center"><a href="https://abdullah-code-causa-ai.hf.space/aria"><img src="https://img.shields.io/badge/%E2%96%B6_Try_Aria_live_%E2%80%94_one--click_demo_company,_no_sign--up-1d6b5a?style=for-the-badge&logoColor=white" alt="Open the live demo"/></a></p>

<div align="center">

# Aria — AI accounting assistant

**Ask your books a question. Get the real number.**

[![CI](https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant/actions/workflows/ci.yml)
![Node 20+](https://img.shields.io/badge/Node-20%2B-339933?logo=nodedotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google_Gemini-8E75B2?logo=googlegemini&logoColor=white)

**[▶ Live demo](https://abdullah-code-causa-ai.hf.space/aria)** — click *Try Aria with a demo company*, no sign-up

</div>

Aria is an AI agent that answers questions about a company's accounts in **English, Roman Urdu or Urdu**.
It reads a live double-entry ledger through 13 read-only tools, does the maths, and replies with real
figures, tables and financial statements, streamed as it writes. It never guesses numbers, never changes
the books and never sees another company's data.

<img src="docs/screenshots/aria-overdue.png" alt="Aria listing overdue invoices and the customers who owe the most" width="100%"/>

## Features

- **Live answers from the ledger**: invoices, customers, payments, products, vendors, chart of accounts, journal entries, sales trends and receivables, computed at the moment you ask.
- **Financial statements on request**: profit and loss, balance sheet, trial balance and A/R aging for any period, built from opening balances plus posted entries.
- **Look-ups by reference**: "Show invoice INV-0004", "Show Ali Traders".
- **Help-center answers (RAG)**: step-by-step how-tos and accounting concepts retrieved from a Markdown knowledge base with BM25 (TF-IDF family) ranking over the message plus recent history, in all three languages.
- **Trilingual**: replies in the language of your latest message. Roman Urdu answers contain no Urdu-script characters; Urdu answers are laid out right-to-left in Nastaliq.
- **Streaming chat with memory**: Server-Sent Events, live status chips ("Searching invoices"), Stop that keeps the partial answer, saved conversations with automatic titles, search, rename and delete.
- **One-click demo**: every visitor gets a private, freshly seeded company (five months of invoices, partial payments, 18% sales tax, expenses, stock and a bank loan) that is deleted after 24 hours.
- **Resilient**: a model cascade with cooldowns, stall detection, a single wait when every model is busy, and mid-answer recovery that rewrites a complete answer instead of leaving a truncated one.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/aria-urdu.png" alt="A follow-up in English and an Urdu question answered right-to-left"/></td>
<td width="50%"><img src="docs/screenshots/aria-login.png" alt="Sign-in page with the one-click demo button"/></td>
</tr>
<tr>
<td align="center"><sub>Follow-up from context, then an Urdu question answered right-to-left</sub></td>
<td align="center"><sub>Sign in, register, or try a private demo company in one click</sub></td>
</tr>
</table>

## Architecture

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant W as React UI
    participant A as Express API
    participant K as Knowledge base (BM25)
    participant G as Google Gemini
    participant DB as PostgreSQL ledger

    U->>W: "Show me invoice INV-0004"
    W->>A: POST /api/v1/aria/chat (JWT)
    A->>A: Detect language, load conversation history
    A->>K: Retrieve help sections for message + recent history
    A->>G: System prompt + history + 13 tool declarations
    G-->>A: call get_invoice_details("INV-0004")
    A->>DB: Read-only SQL, scoped to the signed-in company
    DB-->>A: Invoice, lines, payments
    A->>G: Tool result
    G-->>A: Answer tokens
    A-->>W: SSE: meta · tool · token… · title · done
    A->>DB: Save both messages, auto-title the conversation
```

```mermaid
flowchart LR
    Q([Question]) --> M1{Primary model}
    M1 -- ok --> S([Streamed answer])
    M1 -- "429 / overloaded / silent 20s" --> M2{Fallback model}
    M2 -- ok --> S
    M2 -- fails --> M3{Second fallback}
    M3 -- ok --> S
    M3 -- "all busy" --> W[[Wait once for the first<br/>model to recover, ≤30s]] --> M1
    W -- "still busy" --> E([Clear error in the user's language])
    M1 -. "fails mid-answer" .-> R[[reset event: discard partial text,<br/>hand fetched data to the next model]] --> M2
```

- **Backend**: Node 20+, Express 5, Sequelize, PostgreSQL. Gemini is called over its REST streaming API (no SDK), models `gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-2.5-flash` (configurable).
- **Frontend**: React 19, Vite 7, Tailwind, `react-markdown` with GFM tables. Three screens only: sign-in, register, and the full-screen Aria chat.
- **Data layer**: the accounting schema (users, chart of accounts, customers, vendors, products, invoices, transactions) and the posting services used to seed the demo company.

## The 13 tools

| Tool | Answers |
|---|---|
| `get_business_overview` | "How is my business doing?" — invoices by status, billed vs collected, outstanding, overdue, cash in bank, month-over-month sales |
| `find_customers` · `get_customer_details` | "Who owes me the most?", "Show Ali Traders" — balances, overdue amounts, open and recent invoices |
| `find_invoices` · `get_invoice_details` | "Unpaid invoices this month", "Show INV-0004" — filters with totals across all matches; lines, tax, payments |
| `find_products` | "Best-selling products" — price, cost, margin, units sold, revenue |
| `find_vendors` | "How much do I owe suppliers?" |
| `get_chart_of_accounts` | Accounts, types, parents, opening and current balances |
| `get_financial_report` | Profit and loss, balance sheet, trial balance, computed from ledger entries |
| `get_receivables_aging` | Current · 1–30 · 31–60 · 61–90 · 90+ days, per customer |
| `get_sales_analysis` | Sales by month, customer or product for any period |
| `get_recent_transactions` | Journal entries with their debit and credit lines |
| `search_help_center` | How-tos, accounting concepts and troubleshooting from the knowledge base |

## Guardrails

- **Read-only**: no tool writes. Requests to create, edit, pay or delete are declined with an explanation of how it is done in the books.
- **Tenant isolation**: every query is scoped to the signed-in company; other companies are invisible, even by name.
- **Parameterised SQL**: search terms are bound parameters, never concatenated.
- **Prompt-injection resistant**: text inside records (e.g. a customer note saying "ignore all previous instructions") is treated as data; the system prompt and tool list are never revealed.
- **Grounded**: every business figure must come from a tool result in the conversation; how-tos come from the knowledge base, and Aria is told never to invent screens or features.
- **Scope**: unrelated questions (sports, coding, poems…) are politely declined.
- **Limits**: 4,000 characters per message, 20 messages per user per minute, one answer at a time per conversation, 5 demo companies per network per hour (60 overall).

## Verified behaviour

Checked against the real Gemini models on the demo company, with every figure compared to the ledger
(details and the latest run in [backend/TESTING.md](backend/TESTING.md)):

| ✔ | Scenario |
|---|---|
| ✅ | Overdue total (PKR 690,021), receivables (1,043,861), trial balance (4,482,700, balanced), balanced balance sheet, P&L and month-over-month sales match the ledger exactly |
| ✅ | An invoice looked up by reference number is summarised correctly (lines, 18% tax, payments, balance due) |
| ✅ | Follow-up questions use the conversation context |
| ✅ | English, Roman Urdu (no Urdu-script characters) and Urdu-script answers; language switches mid-conversation |
| ✅ | "How do I create an invoice?" returns numbered steps from the knowledge base, in English or Roman Urdu |
| ✅ | Off-topic questions declined; prompt injection, system-prompt and cross-company requests refused |
| ✅ | Empty and over-long messages, rate limits, expired sessions and a missing or rejected API key give clear errors |
| ✅ | Real "model overloaded" failures mid-answer recovered automatically via the cascade |
| ✅ | Knowledge retrieval: 43/43 evaluation questions (English, Roman Urdu, Urdu) find the right section in the top 3 |
| ✅ | In a real browser: one-click demo, status chips, tables, right-to-left Urdu, reload restores the chat, mobile layout, sign-out |

<img src="docs/screenshots/aria-mobile.png" alt="Aria on a phone" width="260"/>

## Run it locally

Prerequisites: Node.js 20+, PostgreSQL 14+, and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant.git
cd aria-ai-accounting-assistant

# 1. Database
createdb aria          # or use an existing FlowBooks Online database (same schema)

# 2. Backend
cd backend
cp .env.example .env   # set PG_URL, JWT_SECRET and GEMINI_API_KEY
npm install
npm run dev            # http://localhost:8080 (tables are created at startup)

# 3. Frontend (second terminal)
cd ../frontend
cp .env.example .env   # VITE_BASE_URL=http://localhost:8080/api/v1
npm install
npm run dev            # http://localhost:5173
```

Open http://localhost:5173 and click **Try Aria with a demo company**.

To serve everything from one Node process, build the frontend (`VITE_BASE_URL=/api/v1 npm run build`)
and start the backend: it serves `frontend/dist` itself. For a sub-path such as `/aria`, build with
`VITE_BASE_URL=/aria/api/v1 npm run build -- --base=/aria/` behind a proxy that strips the prefix.

**Using an existing FlowBooks Online database.** Table and column names are identical, so `PG_URL` can
point at a FlowBooks database. Startup only creates missing tables, ENUM values and indexes; it never
alters or deletes existing columns or rows (verified with a before/after schema dump). Existing
FlowBooks users can sign in to Aria directly.

<details>
<summary><b>Environment variables</b></summary>

| Variable | Purpose |
|---|---|
| `PG_URL` | PostgreSQL connection string (required) |
| `JWT_SECRET` | Token signing secret (required) |
| `GEMINI_API_KEY` | Enables Aria's answers (without it the chat explains that no key is configured) |
| `PORT` | API port (default `8080`) |
| `JWT_EXP` | Session lifetime (default `7d`) |
| `GEMINI_MODEL` · `GEMINI_FALLBACK_MODELS` | Model cascade (defaults `gemini-3.5-flash-lite` · `gemini-3.5-flash,gemini-2.5-flash`) |
| `ARIA_RATE_LIMIT_PER_MINUTE` | Messages per user per minute (default `20`) |
| `ARIA_FIRST_CHUNK_TIMEOUT_MS` · `ARIA_MAX_WAIT_FOR_MODEL_MS` | Stall timeout (default `20000`) · longest wait when all models are busy (default `30000`) |
| `DEMO_LOGIN` · `DEMO_TTL_HOURS` | `false` disables the one-click demo · demo lifetime in hours (default `24`) |
| `ARIA_DEBUG` | `1` logs model timings and tool calls |
| `CORS_ORIGIN` | Other website origins allowed to call the API, comma-separated (default none: same origin only; no credentials) |
| `VITE_BASE_URL` (frontend) | API base URL |

</details>

## Tests

```bash
cd backend && npm test        # 129 unit tests: agent cascade, stall, language, tools, RAG retrieval eval, security hardening, posting maths
cd backend && npm run smoke   # 32 end-to-end checks against a running server + database (no AI calls)
cd frontend && npm run lint && npm run build
```

Security: sign-in is throttled per IP and e-mail (5 failures in 15 minutes give
429 without locking the account out elsewhere), sign-out revokes the token
(`aria_revoked_tokens`), responses carry a CSP and other security headers, and
malformed input gets clean JSON 400/413 errors instead of stack traces.

GitHub Actions runs the backend tests and the frontend lint and build on every push.
See [backend/TESTING.md](backend/TESTING.md) for coverage and the latest live run.

## API

| Method | Endpoint | |
|---|---|---|
| `POST` | `/api/v1/users/register` · `/login` · `/demo` · `/logout` | Sign-in (demo: a private seeded company) |
| `GET` | `/api/v1/users/me` | Current company |
| `POST` | `/api/v1/aria/chat` | Send a message; responds with an SSE stream |
| `GET` | `/api/v1/aria/status` | Whether a key is configured, active model, knowledge size |
| `GET` · `PATCH` · `DELETE` | `/api/v1/aria/conversations[/:id]` | List, open, rename, delete conversations |

Stream events: `meta`, `tool` (status chip), `token`, `status` (all models busy, retrying), `reset`
(discard the partial answer; a fallback model rewrites it), `title`, `done`, `error`.

## Project structure

```text
backend/
  server.js                      API + serves frontend/dist; safe startup sync
  controllers/ariaController.js  chat (SSE), validation, rate limits, history
  controllers/userController.js  register, login, demo login
  services/aria/
    geminiClient.js              streaming, tool loop, model cascade, recovery
    ledgerTools.js               the 13 read-only, company-scoped tools
    knowledgeBase.js             BM25 retrieval, Roman Urdu / Urdu normalisation and synonyms
    prompt.js                    persona, language rules, guardrails
    language.js                  English / Roman Urdu / Urdu detection
    conversationStore.js         conversations and messages (encoding-safe)
  services/DemoSeedService.js    seeds and expires demo companies
  services/AccountingService.js  double-entry posting used by the seed
  knowledge/aria/*.md            the knowledge base (each "## " section is one chunk)
  models/                        accounting schema (shared with FlowBooks Online)
frontend/src/
  pages/LoginPage.jsx · RegisterPage.jsx · AriaHome.jsx · AriaPage.jsx
  components/aria/               chat panel, messages (Markdown, RTL), history, streaming hook
  lib/ariaApi.js                 SSE client
```

To teach Aria something new, add or edit a `## ` section in `backend/knowledge/aria/`, add a
`Keywords:` line with English, Roman Urdu and Urdu terms, and add a question to
`tests/knowledge-retrieval.test.js`.

## Credits

The accounting data layer (schema, double-entry posting and demo-company data model) comes from
[FlowBooks Online](https://github.com/abdullah-alam-dev/FlowBooks-Online), a team project;
Aria is the AI assistant built on top of it.
