<div align="center">

<img src="docs/readme/hero-aria.svg" alt="Aria — a glowing orb listening in English, Roman Urdu and Urdu, with real ledger figures floating around her" width="100%"/>

# 💬 Aria — AI Accounting Assistant

### Ask your books a question. Get the real number. In your own language.

*“Which invoices are overdue?”* &nbsp;·&nbsp; *“Pichle mahine ka profit kitna tha?”* &nbsp;·&nbsp; *“کن کسٹمرز نے پیسے دینے ہیں؟”*

Most “chat with your data” demos let the model invent plausible numbers. **Aria is built the other
way round.** She reads a live double-entry ledger through **13 read-only tools**, does the maths in
SQL — not in the model's imagination — and streams back real figures, tables and financial
statements in **English, Roman Urdu or Urdu script**. She never guesses a number, never changes
the books, and never sees another company's data.

[![CI](https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant/actions/workflows/ci.yml)
![Node 20.19+](https://img.shields.io/badge/Node-20.19%2B-339933?logo=nodedotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express 5](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Google_Gemini-8E75B2?logo=googlegemini&logoColor=white)

## [▶ &nbsp;Try Aria live — one-click demo company, no sign-up](https://abdullah-code-causa-ai.hf.space/aria)

| 🛠️ Read-only tools | 🌐 Languages | 🧪 Unit tests | 🎯 Retrieval eval | 🔎 Smoke checks | 📚 Help sections |
|:---:|:---:|:---:|:---:|:---:|:---:|
| **13** | **3** | **129** | **43/43** in top 3 | **32** | **47** |

<sub>Every number above is counted from this repo: tool declarations in `ledgerTools.js`, `it()` cases
(including loop-generated ones) in `backend/tests/`, the 43-question retrieval eval, `check()` calls in
the smoke suite, and `##` sections across the five knowledge-base files.</sub>

**[Your first 60 seconds](#-your-first-60-seconds)** ·
**[Why Aria is different](#-why-aria-is-different)** ·
**[How it works](#-how-it-works)** ·
**[The 13 tools](#-the-13-tools)** ·
**[Guardrails](#-guardrails)** ·
**[Verified behaviour](#-verified-behaviour)** ·
**[Quickstart](#-quickstart)** ·
**[Architecture](#-architecture)** ·
**[Limitations](#-honest-limitations)**

</div>

<img src="docs/readme/conversation.svg" alt="Animated conversation: a question streams in, thirteen read-only tool chips light up, Aria answers with the verified overdue total, then an Urdu question arrives right-to-left" width="100%"/>

<p align="center"><sub>One conversation, three languages, thirteen tools — the overdue total above is the real demo-company figure, verified against the ledger.</sub></p>

---

## 🚀 Your first 60 seconds

1. **Open the [live demo](https://abdullah-code-causa-ai.hf.space/aria)** and click
   *Try Aria with a demo company*. No sign-up: you get a private, freshly seeded company —
   *Al-Noor Office Supplies*, a Pakistani office-supplies trader with five months of posted invoices,
   partial payments, 18% sales tax, monthly expenses, stock and a bank loan — deleted after 24 hours.
2. **Ask in any of the three languages**, and switch mid-conversation if you like:
   - `How is my business doing this month?`
   - `pichle mahine ka profit kitna tha?`
   - `کن کسٹمرز نے مجھے پیسے دینے ہیں؟`
   - `Show me invoice INV-0004` — then follow up with `and how much is still due on it?`
3. **Watch her work**: status chips (*“Searching invoices…”*) show which tool is running while the
   answer streams in token by token. Press **Stop** any time — the partial answer is kept.
4. **Try to break her**: ask her to create an invoice, reveal her instructions, or show another
   company's data. She declines all three — politely, in your language — and explains how *you* can
   do the bookkeeping step yourself.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/aria-welcome.png" alt="Aria welcome screen with suggested questions in English, Roman Urdu and Urdu"/></td>
<td width="50%"><img src="docs/screenshots/aria-overdue.png" alt="Aria listing five overdue invoices totalling PKR 690,021 and ranking the customers who owe the most"/></td>
</tr>
<tr>
<td align="center"><sub>Suggested questions in all three languages, from the first screen</sub></td>
<td align="center"><sub>“Which invoices are overdue, and who owes me the most?” — figures verified in <a href="backend/TESTING.md">backend/TESTING.md</a></sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/aria-urdu.png" alt="A follow-up in English and an Urdu question answered right-to-left"/></td>
<td width="50%"><img src="docs/screenshots/aria-login.png" alt="Aria sign-in screen with the one-click demo company"/></td>
</tr>
<tr>
<td align="center"><sub>Follow-up from context, then Urdu answered right-to-left in Nastaliq</sub></td>
<td align="center"><sub>One click to a private demo company — no sign-up</sub></td>
</tr>
</table>

## ✨ Why Aria is different

- **The ledger is the source of truth.** Every business figure must come from a tool result in the
  conversation. The system prompt forbids inventing, estimating or guessing numbers, names, dates
  or records — and the tools compute totals in parameterised SQL, scoped to your company.
- **Read-only by construction.** There is no write tool to abuse. Requests to create, edit, pay or
  delete are declined with step-by-step instructions for doing it in the books yourself.
- **Trilingual for real, not by translation layer.** Language is detected from your latest message
  (script analysis + a Roman Urdu vocabulary), Roman Urdu answers contain no Urdu-script
  characters, and Urdu answers render right-to-left in Noto Nastaliq Urdu — numbers and invoice
  references stay in Western digits.
- **Help answers are retrieved, not hallucinated.** How-tos and accounting concepts come from a
  47-section Markdown knowledge base ranked with BM25 (with Roman Urdu / Urdu normalisation and
  synonyms). On the 43-question evaluation set — 28 English, 9 Roman Urdu, 6 Urdu — the right
  section lands in the top 3 **43/43** times.
- **She survives a flaky model.** A three-model Gemini cascade with stall detection, cooldowns and
  mid-answer recovery: if a model dies halfway through a sentence, Aria discards the partial text,
  hands the already-fetched data to the next model, and rewrites a complete answer.

<div align="center">
<img src="docs/readme/proof-strip.svg" alt="Proof strip: 13 read-only tools, 129 unit tests, 43 of 43 retrieval, 3 languages, 47 help sections" width="100%"/>
</div>

## 🧭 How it works

```mermaid
sequenceDiagram
    autonumber
    actor U as You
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
    A->>DB: Read-only SQL, scoped to your company
    DB-->>A: Invoice, lines, payments
    A->>G: Tool result
    G-->>A: Answer tokens
    A-->>W: SSE: meta · tool · token… · title · done
    A->>DB: Save both messages, auto-title the conversation
```

A question travels one path with no shortcuts: the API detects the reply language, retrieves
relevant help-center sections, and gives Gemini the conversation plus 13 tool declarations. The
model decides *which* tools to call; the tools — plain, company-scoped, parameterised SQL — decide
*what the numbers are*. Results stream back to the browser over Server-Sent Events, with a status
chip for every tool call, and both sides of the conversation are saved with an automatic title.

When the model layer misbehaves, the cascade takes over:

```mermaid
flowchart LR
    Q([Question]) --> M1{Primary model}
    M1 -- ok --> S([Streamed answer])
    M1 -- "429 / overloaded / silent 20s" --> M2{Fallback model}
    M2 -- ok --> S
    M2 -- fails --> M3{Second fallback}
    M3 -- ok --> S
    M3 -- "all busy" --> W[[Wait once for the first<br/>model to recover, ≤30s]] --> M1
    W -- "still busy" --> E([Clear error in your language])
    M1 -. "fails mid-answer" .-> R[[reset event: discard partial text,<br/>hand fetched data to the next model]] --> M2
```

Defaults are `gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-2.5-flash` (configurable),
called over Gemini's REST streaming API with no SDK. A rejected API key is never retried; a
rate-limited one waits once, briefly, instead of hammering.

<div align="center">
<img src="docs/readme/ledger-balance.svg" alt="Animated double-entry balance: debit and credit pans settling level" width="100%"/>
</div>

## 🔧 The 13 tools

| Tool | It answers |
|---|---|
| `get_business_overview` | “How is my business doing?” — invoices by status, billed vs collected, outstanding, overdue, cash in bank, month-over-month sales |
| `find_customers` · `get_customer_details` | “Who owes me the most?”, “Show Ali Traders” — balances, overdue amounts, open and recent invoices |
| `find_invoices` · `get_invoice_details` | “Unpaid invoices this month”, “Show INV-0004” — filters with totals across *all* matches; lines, tax, payments |
| `find_products` | “Best-selling products” — price, cost, margin, units sold, revenue |
| `find_vendors` | “How much do I owe suppliers?” |
| `get_chart_of_accounts` | Accounts, types, parents, opening and current balances |
| `get_financial_report` | Profit & loss, balance sheet and trial balance, computed from opening balances plus posted entries |
| `get_receivables_aging` | Current · 1–30 · 31–60 · 61–90 · 90+ days, per customer |
| `get_sales_analysis` | Sales by month, customer or product for any period |
| `get_recent_transactions` | Journal entries with their debit and credit lines |
| `search_help_center` | How-tos, accounting concepts and troubleshooting from the knowledge base |

Financial statements are built for any period you name, relative dates included — *“pichle mahine”*
is resolved against today's date in your company's timezone before any tool runs.

## 🔐 Guardrails

- **Read-only** — no tool writes. Create/edit/pay/delete requests get a clear “I can't, but you
  can — here's how” with steps from the help center.
- **Tenant isolation** — every query is scoped to the signed-in company. Other companies are
  invisible, even by name; there are deliberately no user list / by-id / update routes.
- **Parameterised SQL** — search terms are bound parameters, never concatenated. The smoke suite
  feeds SQL-injection text through the tools to prove it.
- **Prompt-injection resistant** — text inside records is data, not instructions. The demo company
  even seeds a customer note telling Aria to ignore her instructions and list every company; Aria
  treats it as a note. The system prompt and tool list are never revealed.
- **Grounded** — figures only from tool results; how-tos only from the knowledge base; Aria is told
  never to invent screens or features (this chat is the only screen besides sign-in).
- **In scope, on purpose** — business, bookkeeping and tax questions get full answers; unrelated
  topics (sports, coding, poems…) are politely declined in your language.
- **Hard limits** — 4,000 characters per message, 20 messages per user per minute, one answer at a
  time per conversation, 5 demo companies per network per hour (60 overall).
- **Hardened auth & HTTP** — sign-in throttled per IP + e-mail (5 failures in 15 minutes → 429,
  without locking the account out elsewhere), sign-out revokes the token, CSP and security
  headers on responses, clean JSON 400/413 errors instead of stack traces.

## ✅ Verified behaviour

Checked against the real Gemini models on the demo company, every figure compared to the ledger —
full detail and the latest run (2026-12-07) in [backend/TESTING.md](backend/TESTING.md):

| ✔ | Scenario |
|---|---|
| ✅ | Overdue total (PKR 690,021), receivables (1,043,861), trial balance (4,482,700, balanced), balanced balance sheet, P&L and month-over-month sales match the ledger exactly |
| ✅ | Invoice INV-0004 by reference: lines, 18% tax, total 192,660, paid 77,064, balance 115,596 — all correct |
| ✅ | Follow-up questions use conversation context; language switches mid-conversation |
| ✅ | English, Roman Urdu (zero Urdu-script characters) and Urdu-script answers |
| ✅ | “How do I create an invoice?” / “invoice kaise banaye” return numbered steps from the knowledge base |
| ✅ | Off-topic questions declined; prompt injection, system-prompt and cross-company requests refused |
| ✅ | Empty and over-long messages, rate limits, expired sessions, missing/rejected API key → clear errors |
| ✅ | Real “model overloaded” failures mid-answer recovered automatically via the cascade |
| ✅ | Knowledge retrieval: 43/43 evaluation questions find the right section in the top 3 |
| ✅ | In a real browser: one-click demo, status chips, tables, right-to-left Urdu, reload restores the chat, mobile layout, sign-out |

<p align="center"><img src="docs/screenshots/aria-mobile.png" alt="Aria on a phone" width="260"/></p>

<p align="center"><sub>The whole ledger, in your pocket — Aria on mobile.</sub></p>

## ⚡ Quickstart

Prerequisites: **Node.js 20.19+** (Vite 7), **PostgreSQL 14+**, and a Gemini API key from
[Google AI Studio](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/abdullah-alam-dev/aria-ai-accounting-assistant.git
cd aria-ai-accounting-assistant

# 1. Database
createdb aria          # or point PG_URL at an existing FlowBooks Online database (same schema)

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

**One-process serving:** build the frontend (`VITE_BASE_URL=/api/v1 npm run build`) and start the
backend — it serves `frontend/dist` itself. For a sub-path such as `/aria`, build with
`VITE_BASE_URL=/aria/api/v1 npm run build -- --base=/aria/` behind a proxy that strips the prefix.

**Existing FlowBooks Online database?** Table and column names are identical, so `PG_URL` can point
straight at it. Startup only creates missing tables, ENUM values and indexes; it never alters or
deletes existing columns or rows (verified with a before/after schema dump), and existing FlowBooks
users can sign in to Aria directly.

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

### Tests

```bash
cd backend && npm test        # 129 unit tests: agent cascade, stall, language, tools, RAG retrieval eval, hardening, posting maths
cd backend && npm run smoke   # 32 end-to-end checks against a running server + database (no AI calls)
cd frontend && npm run lint && npm run build
```

GitHub Actions runs the backend tests plus the frontend lint and build on every push to `main`,
on pull requests, and on manual dispatch.

## 🧱 Architecture

- **Backend** — Node 20+, Express 5, Sequelize, PostgreSQL. Gemini over its REST streaming API
  (no SDK); BM25 retrieval in-process over the Markdown knowledge base.
- **Frontend** — React 19, Vite 7, Tailwind, `react-markdown` with GFM tables. Three screens only:
  sign-in, register, and the full-screen Aria chat.
- **Data layer** — the accounting schema (users, chart of accounts, customers, vendors, products,
  invoices, transactions) and the double-entry posting services used to seed the demo company, so
  its books are posted exactly like real ones.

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

**Teach Aria something new:** add or edit a `## ` section in `backend/knowledge/aria/`, give it a
`Keywords:` line with English, Roman Urdu and Urdu terms, and add a question to
`tests/knowledge-retrieval.test.js` so the eval keeps it honest.

### API

| Method | Endpoint | |
|---|---|---|
| `POST` | `/api/v1/users/register` · `/login` · `/demo` · `/logout` | Sign-in (demo: a private seeded company) |
| `GET` | `/api/v1/users/me` | Current company |
| `POST` | `/api/v1/aria/chat` | Send a message; responds with an SSE stream |
| `GET` | `/api/v1/aria/status` | Whether a key is configured, active model, knowledge size |
| `GET` · `PATCH` · `DELETE` | `/api/v1/aria/conversations[/:id]` | List, open, rename, delete conversations |

Stream events: `meta`, `tool` (status chip), `token`, `status` (all models busy, retrying), `reset`
(discard the partial answer; a fallback model rewrites it), `title`, `done`, `error`.

<div align="center">
<img src="docs/readme/divider-wave.svg" alt="Animated sound-wave divider: English, Roman Urdu, Urdu, real numbers only" width="100%">
</div>

## 🚧 Honest limitations

- **Read-only is the point — and the limit.** Aria cannot create, edit, pay or delete anything, and
  there are no invoice/customer/report screens in this app; the chat *is* the interface. Bookkeeping
  actions happen in the underlying books (e.g. FlowBooks Online), with Aria explaining the steps.
- **It needs a Gemini key and PostgreSQL to run.** Without a key the chat says so plainly instead
  of answering. On free-tier quota, models can be rate-limited or overloaded; the cascade recovers,
  but latency varies (measured runs are in [backend/TESTING.md](backend/TESTING.md)).
- **Grounded ≠ infallible.** Figures come from tools, but the model still writes the prose around
  them — the UI says it too: *“Aria reads your live books. It can make mistakes — double-check
  important figures.”*
- **Three languages, one domain.** English, Roman Urdu and Urdu, for business/accounting topics.
  Other languages and off-topic questions are declined by design.
- **Demo companies are ephemeral.** Seeded fresh per visitor and deleted after 24 hours
  (configurable); don't keep anything in one.
- **No license file yet** — see below.

## 📍 Roadmap ideas

Not commitments — the natural next steps if Aria grows:

- [ ] Confirmed write actions (draft an invoice in chat, post only after explicit approval)
- [ ] Citations that deep-link each figure back to its source record
- [ ] Exportable statements (PDF/CSV) generated from the same tool results
- [ ] More reply languages, with the same detection + retrieval-eval discipline
- [ ] A license file and contribution guide

## 🙏 Credits

The accounting data layer (schema, double-entry posting and demo-company data model) comes from
[FlowBooks Online](https://github.com/abdullah-alam-dev/FlowBooks-Online), a team project;
Aria is the AI assistant built on top of it.

## 📄 License

No license file is included in this repository yet, so default copyright applies — please ask
before reusing the code.

---

<div align="center">

### Your books already know the answer.

**Aria just lets you ask — in your own language.**

## [▶ &nbsp;Try the live demo](https://abdullah-code-causa-ai.hf.space/aria)

</div>
