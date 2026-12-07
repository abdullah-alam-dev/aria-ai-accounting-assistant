# FAQ and troubleshooting

## Frequently asked questions
- Can Aria make mistakes? Aria's figures come straight from your ledger, but it is an AI: double-check important figures against the report it shows.
- Why does Aria say I have no data? A newly registered company has empty books; records must be added in FlowBooks Online first. Try the demo company to see Aria with data.
- Can Aria see other companies? No. It only sees the company you are signed in as.
- Does Aria remember earlier chats? Yes: every conversation is saved, and within a conversation it remembers earlier messages.
- Can Aria send reminders or e-mails? No, but it can draft a short payment-reminder text for you to send.
- Which currency does Aria use? Your company's currency (PKR for the demo company).
- Can I ask in Urdu? Yes: in Urdu script or in Roman Urdu, and Aria answers in the same one.
Keywords: FAQ, common questions, mistake, wrong numbers, no data, empty, currency, aksar puche jane wale sawal, aam sawalat, عام سوالات, غلطی

## Troubleshooting sign-in problems
- "Invalid email or password": check both; passwords are case-sensitive.
- "Password must be at least 8 characters" when registering: choose a longer password.
- "User already exists with this email": that e-mail is already registered; sign in instead.
- "This email domain is reserved for demo companies": use your own e-mail address.
- "Your session has expired. Please log in again.": sign in again (sessions last 7 days by default).
- "Too many demo sessions were started recently": the demo is limited per network and overall per hour; try later or create an account.
Keywords: login problem, cannot sign in, password wrong, session expired, login nahi ho raha, password galat, لاگ ان نہیں ہو رہا, پاس ورڈ غلط

## Troubleshooting Aria errors
- "Aria is not available on this server yet": no Gemini API key (GEMINI_API_KEY) is configured on the server, or the server needs a restart after adding it.
- "The AI service behind Aria is very busy right now": Google's AI service is rate-limited or overloaded. Aria already retries other models and waits briefly; if it still fails, try again in a few seconds.
- "The AI service rejected the API key": the server's Gemini key is invalid or revoked.
- "Aria is still answering in this conversation": Aria answers one message at a time per conversation; wait or press Stop.
- "You are sending messages too quickly": there is a per-user limit of messages per minute (20 by default); wait a moment.
- Messages must not be empty and can be at most 4,000 characters.
- "Cannot reach the Aria server": the backend is not running or the network is down.
Keywords: error, not working, busy, failed, api key, rate limit, too many messages, masla, kaam nahi kar raha, error aa raha hai, خرابی, کام نہیں کر رہا, مسئلہ

## Troubleshooting posting errors in the books
These errors come from FlowBooks Online when records are created:
- "Account not found: Accounts Receivable": add an active Accounts Receivable account.
- "Account not found: Sales Tax Payable": add an active liability account named exactly "Sales Tax Payable", or remove the tax rate.
- 'Line item "..." needs an income account (account_id)': choose an income account for every line.
- "Payment amount cannot exceed balance due" / "Payment amount must be greater than 0": check the amount.
- "Cannot record a payment on a draft invoice": issue the invoice first (change it to sent).
- "Cannot change invoice status from paid to draft": only drafts can change status, to sent or cancelled.
- "Account number already exists for this user": pick another account number.
Keywords: posting error, account not found, cannot record payment, invoice error, payment error, entry fail, invoice nahi ban raha, اندراج کی خرابی, ادائیگی کی خرابی
