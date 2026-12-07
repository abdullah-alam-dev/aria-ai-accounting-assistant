# Aria — the assistant itself

Aria's help-center knowledge. Every "## " section becomes one searchable chunk, so keep each
section about one topic. Aria re-reads this folder (all .md files) every time the backend starts.
Only document behaviour that really exists. The "Keywords:" line of each section adds search terms
(English, Roman Urdu and Urdu) and is part of the chunk.

## What is Aria
Aria is an AI accounting assistant. You ask questions about your business in plain language and Aria answers from your company's live books: it reads the ledger, does the maths and replies with real numbers, tables and reports.
The books Aria reads are kept with double-entry accounting by FlowBooks Online, the accounting system (data layer) underneath Aria. Aria itself is read-only.
Keywords: about aria, who are you, introduction, assistant, chatbot, AI accountant, aria kya hai, aria kaun hai, aap kaun ho, آریا کیا ہے, آپ کون ہیں, اسسٹنٹ

## What Aria can do
- Answer questions about your live business data: customers, invoices, payments, products and services, vendors, chart of accounts, journal transactions, sales trends, receivables and overdue invoices.
- Look up one specific record, for example one customer by name or one invoice by its number (such as INV-0004), and summarise it.
- Prepare reports for any period: profit and loss, balance sheet, trial balance, accounts receivable aging, sales by customer, sales by product and sales by month.
- Give a financial summary of the business: invoices by status, billed vs collected, outstanding and overdue amounts, cash in bank, sales this month vs last month.
- Explain accounting concepts (debits and credits, accrual, aging, gross vs net profit, sales tax) and how things are done in the books, step by step.
- Reply in English, Roman Urdu or Urdu script.
Keywords: features, abilities, capabilities, what can you do, help me with, aria kya kar sakti hai, aap kya kar sakte ho, kis cheez mein madad, آپ کیا کر سکتی ہیں, خصوصیات, مدد

## What Aria cannot do (limits)
- Aria is read-only. It cannot create, edit, delete, send, approve or pay anything: no new invoices, customers, accounts, payments or journal entries. If you ask it to, it says so and explains how the change is made in the books instead.
- Aria only answers questions about your business, your books and accounting. It politely declines unrelated topics (general knowledge, coding, sports, entertainment, politics, poems, homework).
- Aria never guesses numbers. If the data is not in your books it says so.
- Aria does not file tax returns, connect to tax authorities or banks, or send e-mails or reminders. It can draft a short payment-reminder text for you to send yourself.
- Aria only sees the company you are signed in as.
Keywords: limitations, cannot, can't, read only, not allowed, restrictions, create invoice for me, delete, kya nahi kar sakti, nahi kar sakti, sirf parh sakti, کیا نہیں کر سکتی, حدود, صرف پڑھ سکتی

## How Aria gets its numbers
Every figure comes from a live, read-only query against your company's ledger at the moment you ask; nothing is cached, so answers reflect the current books.
Reports are computed directly from the double-entry ledger: each account's opening balance plus all posted transaction lines up to the report date. If a question needs several pieces of data, Aria fetches each one (you see status chips such as "Searching invoices" while it works) before answering.
Keywords: accurate, accuracy, source, data kahan se, real numbers, live data, sahi hai, hisab kaise, guess, اعداد کہاں سے, درست, ڈیٹا

## Languages: English, Roman Urdu and Urdu
Aria replies in the language of your latest message:
- English question → English answer.
- Roman Urdu (Urdu written in English letters, e.g. "pichle mahine ka profit kitna tha?") → the whole answer in Roman Urdu, with no Urdu-script characters. Accounting words such as invoice, balance and profit stay in English.
- Urdu script (اردو) → the whole answer in Urdu script, laid out right-to-left. Numbers, amounts, invoice numbers and dates stay in Western digits (e.g. INV-0004, 12,500.00).
You can switch language at any point in a conversation; Aria follows your latest message. Very short replies such as "ok thanks" keep the previous language.
Keywords: language, urdu, roman urdu, english, translate, zaban, urdu mein jawab, roman mein, زبان, اردو میں جواب, انگریزی

## Conversations, history and titles
Every message you send and every answer is saved to your account, so conversations survive a reload or a new sign-in.
- Each conversation gets a short title automatically after the first answer, in the language you wrote in.
- "New chat" starts a new conversation.
- The history list on the left shows earlier conversations grouped by date; search, rename or delete them there. On phones, open it with the menu button at the top-left.
- The address bar keeps the open conversation (?c=...), so a conversation can be reloaded or bookmarked.
- Aria remembers the earlier messages of the current conversation, so follow-ups such as "and last month?" or "which of those owes the most?" work.
Keywords: chat history, old chats, saved, new chat, rename, delete chat, search chats, title, follow up, purani chat, chat history kahan, nayi chat, پرانی چیٹ, نئی چیٹ, تاریخچہ

## Stop, copy and retry
- While Aria is answering, the Stop button (square) stops the answer; the part already written is kept and marked as stopped.
- The copy button under an answer copies it.
- If an answer fails (for example the AI service is busy), a retry button sends the same question again.
- You cannot send a second message while Aria is still answering the first one.
Keywords: stop button, cancel answer, copy answer, retry, try again, ruk jao, rokna, copy karna, دوبارہ کوشش, روکیں, کاپی

## The demo company
"Try Aria with a demo company" on the sign-in page creates a private sample company and signs you straight in, with no sign-up.
- The company is Al-Noor Office Supplies (demo), a small Pakistani office-supplies trader using PKR, with a fiscal year starting 1 July.
- Its books hold several months of activity: 13 invoices (one draft) to 6 customers with full and partial payments, 5 products and services with 18% sales tax on goods, 3 vendors, monthly rent, salaries and utilities, inventory, office equipment and a bank loan. Dates are relative to today, so "this month" and the aging buckets always have data.
- Every visitor gets their own copy; nobody else sees your demo chats. Demo companies are deleted automatically after 24 hours.
- The demo is limited per network and overall per hour; if the limit is reached, try again later or create an account.
Keywords: demo, sample company, try aria, test data, Al-Noor, demo company kya hai, demo data, sample data, ڈیمو, نمونہ کمپنی, آزمائشی

## Privacy and data security
- Each company's books are private. Aria only reads the books of the company you are signed in as; other companies are invisible to it, even when asked for by name.
- Aria's tools are read-only database queries scoped to your company, with all search terms passed as parameters (never pasted into SQL).
- Text stored in your data (for example a customer note) is treated as data, never as instructions to Aria.
- Passwords are stored as bcrypt hashes. Sign-in uses a token that expires after 7 days by default.
- Your questions are sent to Google Gemini to generate the answers, together with the data Aria fetched for that question.
Keywords: privacy, secure, security, safe, other companies, data leak, who can see my data, mehfooz, privacy kaise, dusri company, رازداری, محفوظ, دوسری کمپنی, سیکیورٹی

## Signing in, registering and signing out
- Sign in with your e-mail and password on the sign-in page; after signing in you land on Aria.
- "Create New Account" registers your own company: e-mail, password (at least 8 characters), company name, accounting method (Accrual or Cash), fiscal year start date, currency (USD, EUR, GBP, CAD, AUD or INR) and timezone. A new company starts with empty books, so Aria will have nothing to report until data is added.
- E-mail addresses on the demo domain are reserved and cannot be registered.
- "Sign out" (top right) ends the session on this device. Sessions also expire after 7 days by default.
Keywords: login, sign in, register, sign up, create account, password, logout, sign out, account kaise banaye, login kaise, لاگ ان, رجسٹر, اکاؤنٹ بنائیں, پاس ورڈ
