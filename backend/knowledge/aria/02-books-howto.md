# How things are done in the books (FlowBooks Online)

Aria is read-only. The books it reads are kept by FlowBooks Online, the accounting system
underneath Aria. These sections explain how each kind of record is created there, and the rules
the system enforces. Where FlowBooks Online has no screen yet, the step is done through its API.

## Where records are created
Aria never changes your books. Records are created in FlowBooks Online:
- Chart of accounts: on its Chart of Accounts screen (Transactions → Chart of accounts).
- Customers, invoices and invoice payments: through the FlowBooks Online API (its screens for these are still being built).
- Vendors, products and services, expenses and manual journal entries: FlowBooks Online has no screen or API for adding these yet; the demo company comes with them already in its books.
Once a record exists, Aria can report on it immediately.
Keywords: where do I create, add data, enter data, make changes, edit records, kahan banaye, kahan add karen, data kaise daalen, کہاں بنائیں, ڈیٹا کیسے ڈالیں, تبدیلی

## How to create an account in the chart of accounts
1. In FlowBooks Online, open Transactions → Chart of accounts.
2. Click the green "New" button at the top right. The "New account" panel opens.
3. Fill in the required fields: account number (e.g. 1001), account name (e.g. Meezan Bank), account type and detail type. The detail-type list changes with the account type.
4. Optional: tick "Make this a subaccount" and choose the parent account; enter an opening balance and its "as of" date; add a description.
5. Save. The account appears in the list straight away.
Rules: the account number must be unique within your company ("Account number already exists for this user"), and an account cannot be its own parent.
Keywords: new account, add account, create ledger account, account number, naya account kaise banaye, account banana, khata kholna, نیا اکاؤنٹ کیسے بنائیں, کھاتہ بنانا, اکاؤنٹ بنائیں

## Opening balances and subaccounts
- An opening balance is the amount already in an account on the day the books start. Enter it, with its "as of" date, when you create the account. It is entered on the account's normal side: a positive opening balance on an asset or expense account is a debit; on a liability, equity or income account it is a credit.
- Reports always start from the opening balance and add the posted transactions up to the report date.
- A subaccount sits under a parent account (e.g. "Meezan Bank" under "Bank Accounts"), so related accounts can be grouped. Choose the parent when creating the account.
Keywords: opening balance, starting balance, beginning balance, sub account, parent account, shuru ka balance, ibtidai balance, opening balance kaise, ابتدائی بیلنس, سب اکاؤنٹ

## Deleting or deactivating an account
Deleting an account in FlowBooks Online makes it inactive instead of erasing it, so history is kept. Inactive accounts are hidden from the normal list (filter "Inactive" or "All" to see them).
An account cannot be deleted while it has transactions or subaccounts: you will see "Cannot delete account with transactions or child accounts". Move or remove the subaccounts first; an account with transactions should be kept.
Keywords: delete account, remove account, deactivate, inactive account, account khatam karna, account delete, اکاؤنٹ ختم, حذف کریں

## How to add a customer
You (the user) add customers in FlowBooks Online, currently through its API (POST /api/v1/customers) because its Customers screen is still being built. Aria itself cannot add them.
1. Provide the customer name (required).
2. Optionally add e-mail, phone, billing and shipping address, payment terms (default "Net 30"), tax ID and notes.
3. Save. Each e-mail can only be used by one customer in your company ("Customer with this email already exists").
Deleting a customer makes them inactive; their invoices and history stay in the books.
Keywords: new customer, add customer, create client, customer kaise add karen, naya gahak, customer banana, نیا کسٹمر, گاہک شامل کریں, کسٹمر کیسے بنائیں

## Before your first invoice: required accounts
Invoices post to the ledger automatically, so the chart of accounts needs:
- An Accounts Receivable account (any active account of type Accounts Receivable, or one named "Accounts Receivable"). Without it you get "Account not found: Accounts Receivable".
- An income account for every invoice line (e.g. Sales or Service Income). A line without one is rejected: 'Line item "..." needs an income account (account_id)'.
- If you charge tax: an active liability account named exactly "Sales Tax Payable".
- To record payments: a Bank or Cash account that receives the money.
Keywords: setup, prerequisites, accounts receivable account missing, sales tax payable account, account not found, invoice se pehle, zaroori accounts, پہلے سے ضروری, اکاؤنٹس ریسیوایبل

## How to create an invoice
You (the user) create invoices in FlowBooks Online, currently through its API (POST /api/v1/invoices) because its invoice screen is still being built. Aria itself is read-only and cannot create them for you.
1. Make sure the required accounts exist (Accounts Receivable, an income account, and Sales Tax Payable if you charge tax).
2. Make sure the customer exists in your company.
3. Enter the invoice details: customer, invoice date, optional due date (default 30 days after the invoice date), notes and terms.
4. Add at least one line: description, quantity, unit price, optional discount % and tax %, and the income account (optionally the product or service).
5. Choose the status: "draft" to save without posting, or "sent" to issue it. An issued invoice posts to the ledger at once.
6. The invoice number is generated automatically (INV-0001, INV-0002, ... per company), and the totals are always computed from the lines; amounts sent by the client are ignored.
Keywords: create invoice, new invoice, make invoice, raise invoice, bill banana, invoice kaise banaye, invoice kaise banate hain, naya invoice, انوائس کیسے بنائیں, بل بنانا, نیا انوائس

## How invoice totals, discounts and tax are calculated
For each line:
- Line total = quantity × unit price − discount, where discount = quantity × unit price × discount % ÷ 100. Rounded to 2 decimals.
- Line tax = line total × tax % ÷ 100.
For the invoice: total = sum of line totals + sum of line taxes; balance due = total − amount paid.
Example: 10 reams at 1,450 with 18% tax = 14,500.00 + 2,610.00 tax = 17,110.00. With a 10% discount the line total would be 13,050.00 and the tax 2,349.00.
Keywords: invoice total, discount, tax calculation, calculate, how much tax, tax ka hisab, hisab kitab, line total, how is total calculated, GST on invoice, tax kaise lagta hai, discount kaise, total kaise banta hai, ٹیکس کا حساب, رعایت, کل رقم

## Invoice statuses and how they change
- draft — saved but not issued; nothing is posted to the ledger. A draft can be issued (changed to "sent", which posts it) or cancelled.
- sent — issued and waiting for payment.
- partial — part of the amount has been paid.
- paid — fully paid; balance due is zero.
- overdue — the due date has passed and money is still owed.
- cancelled — voided; not counted in sales.
Only a draft can be changed to sent or cancelled; partial, paid and overdue are set automatically from payments and due dates. On an existing invoice only the invoice date, due date, notes and terms can be edited; amounts always come from the lines and payments.
Keywords: invoice status, draft, sent, partial, paid, overdue, cancelled, cancel invoice, status change, invoice ka status, draft kya hai, منسوخ, ڈرافٹ, انوائس کی حالت

## Overdue invoices
An invoice is overdue when its due date is in the past and it still has a balance due. Aria checks this live against today's date, so an invoice becomes overdue the day after its due date even if nobody has touched it. Days overdue = today − due date.
Ask Aria "which invoices are overdue?", "who owes me the most?" or for the receivables aging report to see overdue amounts by age.
Keywords: overdue, late payment, past due, unpaid invoices, der se, late invoices, kaun se invoice overdue hain, waqt guzar gaya, تاخیر, واجب الادا, لیٹ ادائیگی

## How to record a payment against an invoice (including partial payments)
You (the user) record payments in FlowBooks Online, currently through its API (POST /api/v1/invoices/{id}/payment). Aria itself is read-only and cannot record them for you.
1. Choose the issued invoice (payments are refused on draft or cancelled invoices).
2. Enter the amount received. It must be greater than zero and cannot be more than the balance due.
3. Choose the Bank or Cash account that received the money, and optionally the payment date.
4. Save. The ledger is posted at once: debit the bank/cash account, credit Accounts Receivable.
The invoice's amount paid goes up and its balance due goes down. If money is still owed the status becomes "partial"; when the balance reaches zero it becomes "paid". You can record several partial payments until the invoice is paid.
Keywords: record payment, receive payment, partial payment, part payment, installment, customer paid, payment kaise record karen, paise mil gaye, adaigi darj, qist, ادائیگی درج کریں, جزوی ادائیگی, رقم وصول

## Vendors (suppliers)
A vendor is a business you buy from. Each vendor has contact details, payment terms (default Net 30), a credit limit, a current balance (what you owe them) and notes.
FlowBooks Online has no screen or API for adding vendors or supplier bills yet. Aria can list vendors and what you owe them where they exist, for example in the demo company.
Keywords: vendor, supplier, payable, how much do I owe suppliers, supplier ko kitna dena, vendor list, سپلائر, وینڈر, ادائیگی واجب

## Products and services
Products and services are the items you sell. Each has a type (product, service or non-inventory), name, description, SKU (unique within your company), sales price, cost and the income account its sales go to. When an item is used on an invoice line, the sale is credited to its income account.
FlowBooks Online has no screen or API for adding products yet. Aria can list products with price, cost, margin, units sold and revenue, for example "what are my best-selling products?".
Keywords: product, service, item, SKU, price list, margin, inventory, best selling, maal, cheez, product list, پروڈکٹ, مال, اشیاء, قیمت

## Expenses and journal entries
Expenses (rent, salaries, utilities, etc.) are stored as journal transactions that debit an expense account and credit a bank or cash account. FlowBooks Online has no screen or API yet for entering expenses or manual journal entries; the demo company already contains monthly expenses.
Aria can show recent transactions with their debit and credit lines, and expenses appear in the profit and loss report.
Keywords: expense, record expense, journal entry, rent, salary, utilities, kharcha, kharcha kaise darj, akhrajat, اخراجات, خرچ, جرنل
