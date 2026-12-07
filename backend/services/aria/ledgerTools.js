// Aria's live ledger tools.
// Every tool is READ-ONLY and every query is scoped to the logged-in user's own company (user_id).
// Values are always passed as bound replacements, never concatenated into SQL.
import { QueryTypes } from 'sequelize';
import sequelize from '../../config/postgres.js';
import { searchKnowledgeBase } from './knowledgeBase.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });

const num = (value) => {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const int = (value) => Number.parseInt(value, 10) || 0;

const clampInt = (value, { min = 1, max = 50, fallback = 10 } = {}) => {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
};

const cleanText = (value, max = 120) => {
  if (value === undefined || value === null) return null;
  const s = String(value).trim().slice(0, max);
  return s || null;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const cleanDate = (value) => {
  const s = cleanText(value, 10);
  if (!s || !DATE_RE.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
};

const oneOf = (value, allowed, fallback = null) => {
  const s = cleanText(value, 40)?.toLowerCase();
  return s && allowed.includes(s) ? s : fallback;
};

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const likePattern = (s) => `%${escapeLike(s)}%`;

/** Today's date (YYYY-MM-DD) in the company's timezone. */
export const todayFor = (timezone) => {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'UTC' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
};

/** Start date of the fiscal year that contains `today`. */
const fiscalYearStart = (fiscalStart, today) => {
  const [, m = '01', d = '01'] = String(fiscalStart || '2024-01-01').split('-');
  const year = Number(today.slice(0, 4));
  const candidate = `${year}-${m}-${d.slice(0, 2)}`;
  return candidate <= today ? candidate : `${year - 1}-${m}-${d.slice(0, 2)}`;
};

// SQL fragments (status is a Postgres ENUM, so it is cast to text before comparing).
const billed = (a) => `CAST(${a}.status AS text) NOT IN ('draft','cancelled')`;
const open = (a) => `(CAST(${a}.status AS text) NOT IN ('draft','cancelled','paid') AND ${a}.balance_due > 0)`;
const overdue = (a) => `(${open(a)} AND ${a}.due_date < CAST(:today AS date))`;

const DEBIT_NATURE = new Set([
  'BANK', 'ACCOUNTS_RECEIVABLE', 'OTHER_CURRENT_ASSETS', 'FIXED_ASSETS',
  'COST_OF_GOODS_SOLD', 'EXPENSE', 'OTHER_EXPENSE',
]);
const ACCOUNT_GROUPS = {
  assets: ['BANK', 'ACCOUNTS_RECEIVABLE', 'OTHER_CURRENT_ASSETS', 'FIXED_ASSETS'],
  liabilities: ['ACCOUNTS_PAYABLE', 'CREDIT_CARD', 'OTHER_CURRENT_LIABILITIES', 'LONG_TERM_LIABILITIES'],
  equity: ['EQUITY'],
  income: ['INCOME', 'OTHER_INCOME'],
  expenses: ['COST_OF_GOODS_SOLD', 'EXPENSE', 'OTHER_EXPENSE'],
};
const ACCOUNT_TYPES = Object.values(ACCOUNT_GROUPS).flat();

const ensureOrder = (from, to) => (from && to && from > to ? [to, from] : [from, to]);

// ---------------------------------------------------------------------------
// Tool implementations. Each receives (args, ctx) where ctx = { userId, user, today }.
// ---------------------------------------------------------------------------
const tools = {};

tools.get_business_overview = {
  label: 'Reviewing your business overview',
  declaration: {
    name: 'get_business_overview',
    description:
      'Snapshot of the whole business: number of customers, vendors, products and accounts; invoice counts by status; ' +
      'total billed, collected, outstanding and overdue amounts; sales this month, last month and this year; cash in bank accounts. ' +
      'Use for general questions like "how is my business doing" or "give me a summary".',
    parameters: { type: 'object', properties: {} },
  },
  run: async (_args, { userId, today }) => {
    const r = { userId, today };
    const safe = async (fn) => {
      try { return await fn(); } catch (error) { return { unavailable: describeDbError(error) }; }
    };
    const [customers, vendors, products, accounts, invoices, cash] = await Promise.all([
      safe(async () => (await select(
        'SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total FROM customers WHERE user_id = :userId', r))[0]),
      safe(async () => (await select(
        'SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total, COALESCE(SUM(current_balance),0) AS owed_to_vendors FROM vendors WHERE user_id = :userId', r))[0]),
      safe(async () => (await select(
        'SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total FROM products_services WHERE user_id = :userId', r))[0]),
      safe(async () => (await select(
        'SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total FROM chart_of_accounts WHERE user_id = :userId', r))[0]),
      safe(async () => (await select(`
        SELECT COUNT(*) AS total,
          COUNT(*) FILTER (WHERE CAST(i.status AS text) = 'draft') AS draft,
          COUNT(*) FILTER (WHERE CAST(i.status AS text) = 'sent') AS sent,
          COUNT(*) FILTER (WHERE CAST(i.status AS text) = 'partial') AS partially_paid,
          COUNT(*) FILTER (WHERE CAST(i.status AS text) = 'paid') AS paid,
          COUNT(*) FILTER (WHERE CAST(i.status AS text) = 'cancelled') AS cancelled,
          COUNT(*) FILTER (WHERE ${open('i')}) AS unpaid,
          COUNT(*) FILTER (WHERE ${overdue('i')}) AS overdue,
          COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}), 0) AS total_billed,
          COALESCE(SUM(i.amount_paid) FILTER (WHERE ${billed('i')}), 0) AS total_collected,
          COALESCE(SUM(i.balance_due) FILTER (WHERE ${open('i')}), 0) AS outstanding,
          COALESCE(SUM(i.balance_due) FILTER (WHERE ${overdue('i')}), 0) AS overdue_amount,
          COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}
            AND i.invoice_date >= date_trunc('month', CAST(:today AS date))), 0) AS sales_this_month,
          COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}
            AND i.invoice_date >= date_trunc('month', CAST(:today AS date)) - interval '1 month'
            AND i.invoice_date < date_trunc('month', CAST(:today AS date))), 0) AS sales_last_month,
          COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}
            AND i.invoice_date >= date_trunc('year', CAST(:today AS date))), 0) AS sales_this_year
        FROM invoices i WHERE i.user_id = :userId`, r))[0]),
      safe(async () => (await select(`
        SELECT COALESCE(SUM(balance), 0) AS cash_in_bank, COUNT(*) AS bank_accounts
        FROM chart_of_accounts WHERE user_id = :userId AND is_active AND CAST(account_type AS text) = 'BANK'`, r))[0]),
    ]);

    const counts = (row) => (row?.unavailable ? row : { active: int(row?.active), total: int(row?.total) });
    return {
      as_of: today,
      customers: counts(customers),
      vendors: vendors?.unavailable ? vendors : { ...counts(vendors), owed_to_vendors: num(vendors?.owed_to_vendors) },
      products_and_services: counts(products),
      chart_of_accounts: counts(accounts),
      invoices: invoices?.unavailable ? invoices : {
        total: int(invoices.total),
        by_status: {
          draft: int(invoices.draft), sent: int(invoices.sent), partially_paid: int(invoices.partially_paid), paid: int(invoices.paid),
          cancelled: int(invoices.cancelled), unpaid_open: int(invoices.unpaid), overdue: int(invoices.overdue),
        },
        total_billed_all_time: num(invoices.total_billed),
        total_collected_all_time: num(invoices.total_collected),
        outstanding_receivables: num(invoices.outstanding),
        overdue_amount: num(invoices.overdue_amount),
        sales_this_month: num(invoices.sales_this_month),
        sales_last_month: num(invoices.sales_last_month),
        sales_this_calendar_year: num(invoices.sales_this_year),
      },
      cash: cash?.unavailable ? cash : { cash_in_bank_accounts: num(cash.cash_in_bank), bank_accounts: int(cash.bank_accounts) },
    };
  },
};

tools.find_customers = {
  label: 'Looking up customers',
  declaration: {
    name: 'find_customers',
    description:
      'List or search customers with their invoice count, total billed, outstanding balance and overdue balance. ' +
      'Use for "list my customers", "who owes me the most", "customers with unpaid invoices", "find customer X".',
    parameters: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Part of the customer name, email or phone. Omit to list all.' },
        only_with_balance: { type: 'boolean', description: 'Only customers who currently owe money.' },
        sort_by: { type: 'string', enum: ['name', 'outstanding_balance', 'total_billed', 'overdue_balance'], description: 'Default name.' },
        include_inactive: { type: 'boolean', description: 'Include inactive (deleted) customers. Default false.' },
        limit: { type: 'integer', description: 'Max rows (1-50, default 15).' },
      },
    },
  },
  run: async (args, { userId, today }) => {
    const search = cleanText(args.search);
    const sortBy = oneOf(args.sort_by, ['name', 'outstanding_balance', 'total_billed', 'overdue_balance'], 'name');
    const limit = clampInt(args.limit, { fallback: 15 });
    const where = ['c.user_id = :userId'];
    if (!args.include_inactive) where.push('c.is_active = true');
    if (search) where.push("(c.customer_name ILIKE :pattern OR c.email ILIKE :pattern OR c.phone ILIKE :pattern)");
    const order = {
      name: 'c.customer_name ASC',
      outstanding_balance: 'outstanding_balance DESC, c.customer_name ASC',
      total_billed: 'total_billed DESC, c.customer_name ASC',
      overdue_balance: 'overdue_balance DESC, c.customer_name ASC',
    }[sortBy];

    const base = `
      SELECT c.id, c.customer_name, c.email, c.phone, c.payment_terms, c.is_active,
        COUNT(i.id) FILTER (WHERE ${billed('i')}) AS invoice_count,
        COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}), 0) AS total_billed,
        COALESCE(SUM(i.balance_due) FILTER (WHERE ${open('i')}), 0) AS outstanding_balance,
        COALESCE(SUM(i.balance_due) FILTER (WHERE ${overdue('i')}), 0) AS overdue_balance
      FROM customers c
      LEFT JOIN invoices i ON i.customer_id = c.id AND i.user_id = :userId
      WHERE ${where.join(' AND ')}
      GROUP BY c.id
      ${args.only_with_balance ? `HAVING COALESCE(SUM(i.balance_due) FILTER (WHERE ${open('i')}), 0) > 0` : ''}`;
    const replacements = { userId, today, pattern: search ? likePattern(search) : null };
    const [rows, [{ total }]] = await Promise.all([
      select(`${base} ORDER BY ${order} LIMIT :limit`, { ...replacements, limit }),
      select(`SELECT COUNT(*) AS total FROM (${base}) x`, replacements),
    ]);
    return {
      total_matching: int(total),
      showing: rows.length,
      customers: rows.map((c) => ({
        id: c.id, name: c.customer_name, email: c.email, phone: c.phone, payment_terms: c.payment_terms,
        active: c.is_active, invoice_count: int(c.invoice_count), total_billed: num(c.total_billed),
        outstanding_balance: num(c.outstanding_balance), overdue_balance: num(c.overdue_balance),
      })),
    };
  },
};

const resolveCustomer = async (userId, term) => {
  const value = cleanText(term);
  if (!value) return { error: 'Please provide a customer name or ID.' };
  if (/^\d+$/.test(value)) {
    const rows = await select('SELECT * FROM customers WHERE user_id = :userId AND id = :id', { userId, id: Number(value) });
    if (rows.length) return { customer: rows[0] };
  }
  const exact = await select(
    'SELECT * FROM customers WHERE user_id = :userId AND LOWER(customer_name) = LOWER(:value) LIMIT 2', { userId, value });
  if (exact.length === 1) return { customer: exact[0] };
  const partial = await select(
    'SELECT id, customer_name, email FROM customers WHERE user_id = :userId AND customer_name ILIKE :pattern ORDER BY customer_name LIMIT 8',
    { userId, pattern: likePattern(value) });
  if (partial.length === 1) {
    const rows = await select('SELECT * FROM customers WHERE id = :id', { id: partial[0].id });
    return { customer: rows[0] };
  }
  if (!partial.length) return { not_found: `No customer matches "${value}".` };
  return {
    multiple_matches: partial.map((c) => ({ id: c.id, name: c.customer_name, email: c.email })),
    note: 'Several customers match. Ask the user which one they mean.',
  };
};

tools.get_customer_details = {
  label: 'Opening customer details',
  declaration: {
    name: 'get_customer_details',
    description:
      'Full profile of ONE customer: contact details, payment terms, totals billed/paid/outstanding/overdue, ' +
      'open (unpaid) invoices and recent invoices. Use when the user names a specific customer.',
    parameters: {
      type: 'object',
      properties: { customer: { type: 'string', description: 'Customer name (or part of it) or numeric customer ID.' } },
      required: ['customer'],
    },
  },
  run: async (args, { userId, today }) => {
    const found = await resolveCustomer(userId, args.customer);
    if (!found.customer) return found;
    const c = found.customer;
    const r = { userId, today, customerId: c.id };
    const [[summary], openInvoices, recent] = await Promise.all([
      select(`
        SELECT COUNT(*) FILTER (WHERE ${billed('i')}) AS invoice_count,
          COALESCE(SUM(i.total_amount) FILTER (WHERE ${billed('i')}), 0) AS total_billed,
          COALESCE(SUM(i.amount_paid) FILTER (WHERE ${billed('i')}), 0) AS total_paid,
          COALESCE(SUM(i.balance_due) FILTER (WHERE ${open('i')}), 0) AS outstanding,
          COALESCE(SUM(i.balance_due) FILTER (WHERE ${overdue('i')}), 0) AS overdue,
          MAX(i.invoice_date) FILTER (WHERE ${billed('i')}) AS last_invoice_date
        FROM invoices i WHERE i.user_id = :userId AND i.customer_id = :customerId`, r),
      select(`
        SELECT i.invoice_number, i.invoice_date, i.due_date, CAST(i.status AS text) AS status, i.total_amount, i.balance_due,
          GREATEST(CAST(:today AS date) - i.due_date, 0) AS days_overdue
        FROM invoices i WHERE i.user_id = :userId AND i.customer_id = :customerId AND ${open('i')}
        ORDER BY i.due_date ASC LIMIT 20`, r),
      select(`
        SELECT i.invoice_number, i.invoice_date, i.due_date, CAST(i.status AS text) AS status, i.total_amount, i.amount_paid, i.balance_due
        FROM invoices i WHERE i.user_id = :userId AND i.customer_id = :customerId
        ORDER BY i.invoice_date DESC, i.id DESC LIMIT 10`, r),
    ]);
    return {
      customer: {
        id: c.id, name: c.customer_name, email: c.email, phone: c.phone, billing_address: c.billing_address,
        shipping_address: c.shipping_address, payment_terms: c.payment_terms, tax_id: c.tax_id,
        notes: c.notes, active: c.is_active, customer_since: c.created_at,
      },
      summary: {
        invoice_count: int(summary.invoice_count), total_billed: num(summary.total_billed), total_paid: num(summary.total_paid),
        outstanding_balance: num(summary.outstanding), overdue_balance: num(summary.overdue),
        last_invoice_date: summary.last_invoice_date,
      },
      open_invoices: openInvoices.map((i) => ({
        invoice_number: i.invoice_number, invoice_date: i.invoice_date, due_date: i.due_date, status: i.status,
        total: num(i.total_amount), balance_due: num(i.balance_due), days_overdue: int(i.days_overdue),
      })),
      recent_invoices: recent.map((i) => ({
        invoice_number: i.invoice_number, invoice_date: i.invoice_date, due_date: i.due_date, status: i.status,
        total: num(i.total_amount), paid: num(i.amount_paid), balance_due: num(i.balance_due),
      })),
    };
  },
};

tools.find_invoices = {
  label: 'Searching invoices',
  declaration: {
    name: 'find_invoices',
    description:
      'Search invoices with filters and get matching rows PLUS totals (count, total amount, amount paid, balance due) for ALL matches. ' +
      'status "unpaid" = sent/overdue invoices that still have a balance due; "overdue" = unpaid and past the due date. ' +
      'Use for "show unpaid invoices", "invoices of customer X", "how many invoices this month", "biggest invoices".',
    parameters: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'draft', 'sent', 'paid', 'overdue', 'unpaid', 'cancelled'], description: 'Default all.' },
        customer: { type: 'string', description: 'Customer name or part of it.' },
        invoice_number: { type: 'string', description: 'Invoice number or part of it, e.g. INV-0004.' },
        date_from: { type: 'string', description: 'Invoice date from (YYYY-MM-DD), inclusive.' },
        date_to: { type: 'string', description: 'Invoice date to (YYYY-MM-DD), inclusive.' },
        min_amount: { type: 'number', description: 'Minimum invoice total.' },
        max_amount: { type: 'number', description: 'Maximum invoice total.' },
        sort_by: { type: 'string', enum: ['invoice_date', 'due_date', 'total_amount', 'balance_due'], description: 'Default invoice_date.' },
        sort_order: { type: 'string', enum: ['desc', 'asc'], description: 'Default desc.' },
        limit: { type: 'integer', description: 'Max rows (1-50, default 15).' },
      },
    },
  },
  run: async (args, { userId, today }) => {
    const status = oneOf(args.status, ['all', 'draft', 'sent', 'paid', 'overdue', 'unpaid', 'cancelled'], 'all');
    const [dateFrom, dateTo] = ensureOrder(cleanDate(args.date_from), cleanDate(args.date_to));
    const customer = cleanText(args.customer);
    const invoiceNumber = cleanText(args.invoice_number, 60);
    const sortBy = oneOf(args.sort_by, ['invoice_date', 'due_date', 'total_amount', 'balance_due'], 'invoice_date');
    const sortOrder = oneOf(args.sort_order, ['asc', 'desc'], 'desc');
    const limit = clampInt(args.limit, { fallback: 15 });
    const r = { userId, today };
    const where = ['i.user_id = :userId'];

    if (status === 'unpaid') where.push(open('i'));
    else if (status === 'overdue') where.push(`(${overdue('i')} OR (CAST(i.status AS text) = 'overdue' AND i.balance_due > 0))`);
    else if (status !== 'all') { where.push('CAST(i.status AS text) = :status'); r.status = status; }
    if (customer) { where.push('c.customer_name ILIKE :customer'); r.customer = likePattern(customer); }
    if (invoiceNumber) { where.push('i.invoice_number ILIKE :invoiceNumber'); r.invoiceNumber = likePattern(invoiceNumber); }
    if (dateFrom) { where.push('i.invoice_date >= :dateFrom'); r.dateFrom = dateFrom; }
    if (dateTo) { where.push('i.invoice_date <= :dateTo'); r.dateTo = dateTo; }
    if (Number.isFinite(Number(args.min_amount))) { where.push('i.total_amount >= :minAmount'); r.minAmount = Number(args.min_amount); }
    if (Number.isFinite(Number(args.max_amount))) { where.push('i.total_amount <= :maxAmount'); r.maxAmount = Number(args.max_amount); }

    const from = `FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id WHERE ${where.join(' AND ')}`;
    const [rows, [totals]] = await Promise.all([
      select(`
        SELECT i.invoice_number, c.customer_name, i.invoice_date, i.due_date, CAST(i.status AS text) AS status,
          i.total_amount, i.amount_paid, i.balance_due,
          CASE WHEN ${overdue('i')} THEN CAST(:today AS date) - i.due_date ELSE 0 END AS days_overdue
        ${from}
        ORDER BY i.${sortBy} ${sortOrder.toUpperCase()} NULLS LAST, i.id DESC
        LIMIT :limit`, { ...r, limit }),
      select(`
        SELECT COUNT(*) AS count, COALESCE(SUM(i.total_amount), 0) AS total_amount,
          COALESCE(SUM(i.amount_paid), 0) AS amount_paid, COALESCE(SUM(i.balance_due), 0) AS balance_due
        ${from}`, r),
    ]);
    return {
      filters_applied: { status, customer, invoice_number: invoiceNumber, date_from: dateFrom, date_to: dateTo },
      totals_for_all_matches: {
        invoice_count: int(totals.count),
        sum_of_invoice_totals: num(totals.total_amount),
        sum_already_paid: num(totals.amount_paid),
        sum_still_owed_balance_due: num(totals.balance_due),
      },
      showing: rows.length,
      invoices: rows.map((i) => ({
        invoice_number: i.invoice_number, customer: i.customer_name, invoice_date: i.invoice_date,
        due_date: i.due_date, status: int(i.days_overdue) > 0 ? 'overdue' : i.status,
        total: num(i.total_amount), paid: num(i.amount_paid), balance_due: num(i.balance_due),
        days_overdue: int(i.days_overdue),
      })),
    };
  },
};

tools.get_invoice_details = {
  label: 'Opening invoice details',
  declaration: {
    name: 'get_invoice_details',
    description: 'Full details of ONE invoice: customer, dates, status, line items (product, quantity, price, discount, tax), totals and payments.',
    parameters: {
      type: 'object',
      properties: { invoice_number: { type: 'string', description: 'Invoice number, e.g. INV-0004 (or just 4).' } },
      required: ['invoice_number'],
    },
  },
  run: async (args, { userId, today }) => {
    let term = cleanText(args.invoice_number, 60);
    if (!term) return { error: 'Please provide an invoice number.' };
    if (/^\d+$/.test(term)) term = `INV-${term.padStart(4, '0')}`;
    const r = { userId, today, term };
    let [invoice] = await select(`
      SELECT i.*, CAST(i.status AS text) AS status_text, c.customer_name, c.email AS customer_email,
        CASE WHEN ${overdue('i')} THEN CAST(:today AS date) - i.due_date ELSE 0 END AS days_overdue
      FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
      WHERE i.user_id = :userId AND LOWER(i.invoice_number) = LOWER(:term)`, r);
    if (!invoice) {
      const similar = await select(
        'SELECT invoice_number FROM invoices WHERE user_id = :userId AND invoice_number ILIKE :pattern ORDER BY invoice_number LIMIT 5',
        { userId, pattern: likePattern(term.replace(/^inv-?0*/i, '')) });
      return { not_found: `Invoice "${term}" was not found.`, similar_invoice_numbers: similar.map((s) => s.invoice_number) };
    }
    const [items, payments] = await Promise.all([
      select(`
        SELECT ii.description, p.item_name, ii.quantity, ii.unit_price, ii.discount_rate, ii.tax_rate, ii.line_total, a.account_name
        FROM invoice_items ii
        LEFT JOIN products_services p ON p.id = ii.product_service_id
        LEFT JOIN chart_of_accounts a ON a.id = ii.account_id
        WHERE ii.invoice_id = :invoiceId ORDER BY ii.id`, { invoiceId: invoice.id }),
      select(`
        SELECT transaction_date, total_amount, reference_number FROM transactions
        WHERE user_id = :userId AND CAST(transaction_type AS text) = 'payment' AND reference_number = :ref
        ORDER BY transaction_date`, { userId, ref: `PAY-${invoice.invoice_number}` }),
    ]);
    return {
      invoice: {
        invoice_number: invoice.invoice_number, customer: invoice.customer_name, customer_email: invoice.customer_email,
        invoice_date: invoice.invoice_date, due_date: invoice.due_date,
        status: int(invoice.days_overdue) > 0 ? 'overdue' : invoice.status_text, days_overdue: int(invoice.days_overdue),
        total: num(invoice.total_amount), amount_paid: num(invoice.amount_paid), balance_due: num(invoice.balance_due),
        notes: invoice.notes, terms: invoice.terms,
      },
      line_items: items.map((it) => {
        const lineTotal = num(it.line_total);
        const tax = num((lineTotal * num(it.tax_rate)) / 100);
        return {
          description: it.description, product_or_service: it.item_name, quantity: num(it.quantity),
          unit_price: num(it.unit_price), discount_percent: num(it.discount_rate), tax_percent: num(it.tax_rate),
          line_total_before_tax: lineTotal, tax_amount: tax, income_account: it.account_name,
        };
      }),
      payments: payments.map((p) => ({ date: p.transaction_date, amount: num(p.total_amount), reference: p.reference_number })),
    };
  },
};

tools.find_products = {
  label: 'Checking products & services',
  declaration: {
    name: 'find_products',
    description:
      'List or search products and services with price, cost, margin, SKU, income account, and how many units were sold and revenue earned on invoices. ' +
      'Use for "list my products", "price of X", "best-selling products".',
    parameters: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Part of the item name, SKU or description.' },
        item_type: { type: 'string', enum: ['product', 'service', 'non-inventory'] },
        sort_by: { type: 'string', enum: ['name', 'price', 'units_sold', 'revenue'], description: 'Default name.' },
        include_inactive: { type: 'boolean' },
        limit: { type: 'integer', description: 'Max rows (1-50, default 20).' },
      },
    },
  },
  run: async (args, { userId }) => {
    const search = cleanText(args.search);
    const itemType = oneOf(args.item_type, ['product', 'service', 'non-inventory']);
    const sortBy = oneOf(args.sort_by, ['name', 'price', 'units_sold', 'revenue'], 'name');
    const limit = clampInt(args.limit, { fallback: 20 });
    const r = { userId, limit };
    const where = ['p.user_id = :userId'];
    if (!args.include_inactive) where.push('p.is_active = true');
    if (itemType) { where.push('CAST(p.item_type AS text) = :itemType'); r.itemType = itemType; }
    if (search) { where.push('(p.item_name ILIKE :pattern OR p.sku ILIKE :pattern OR p.description ILIKE :pattern)'); r.pattern = likePattern(search); }
    const order = { name: 'p.item_name ASC', price: 'p.price DESC', units_sold: 'units_sold DESC', revenue: 'revenue DESC' }[sortBy];
    const rows = await select(`
      SELECT p.id, p.item_name, CAST(p.item_type AS text) AS item_type, p.sku, p.description, p.price, p.cost, p.is_active,
        ia.account_name AS income_account, ea.account_name AS expense_account,
        COALESCE(s.units_sold, 0) AS units_sold, COALESCE(s.revenue, 0) AS revenue
      FROM products_services p
      LEFT JOIN chart_of_accounts ia ON ia.id = p.income_account_id
      LEFT JOIN chart_of_accounts ea ON ea.id = p.expense_account_id
      LEFT JOIN (
        SELECT ii.product_service_id, SUM(ii.quantity) AS units_sold, SUM(ii.line_total) AS revenue
        FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
        WHERE i.user_id = :userId AND ${billed('i')}
        GROUP BY ii.product_service_id
      ) s ON s.product_service_id = p.id
      WHERE ${where.join(' AND ')}
      ORDER BY ${order}, p.id LIMIT :limit`, r);
    return {
      showing: rows.length,
      items: rows.map((p) => ({
        id: p.id, name: p.item_name, type: p.item_type, sku: p.sku, description: p.description,
        price: num(p.price), cost: num(p.cost), margin: num(num(p.price) - num(p.cost)), active: p.is_active,
        income_account: p.income_account, expense_account: p.expense_account,
        units_sold: num(p.units_sold), revenue_from_invoices: num(p.revenue),
      })),
    };
  },
};

tools.find_vendors = {
  label: 'Looking up vendors',
  declaration: {
    name: 'find_vendors',
    description: 'List or search vendors (suppliers) with contact details, payment terms, credit limit and current balance owed to them.',
    parameters: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Part of the vendor name, contact person or email.' },
        include_inactive: { type: 'boolean' },
        sort_by: { type: 'string', enum: ['name', 'current_balance'], description: 'Default name.' },
        limit: { type: 'integer', description: 'Max rows (1-50, default 20).' },
      },
    },
  },
  run: async (args, { userId }) => {
    const search = cleanText(args.search);
    const r = { userId, limit: clampInt(args.limit, { fallback: 20 }) };
    const where = ['user_id = :userId'];
    if (!args.include_inactive) where.push('is_active = true');
    if (search) { where.push('(vendor_name ILIKE :pattern OR contact_person ILIKE :pattern OR email ILIKE :pattern)'); r.pattern = likePattern(search); }
    const order = oneOf(args.sort_by, ['name', 'current_balance'], 'name') === 'current_balance'
      ? 'current_balance DESC, vendor_name' : 'vendor_name';
    const rows = await select(`
      SELECT id, vendor_name, contact_person, email, phone, address, website, payment_terms, currency,
        credit_limit, current_balance, is_active
      FROM vendors WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT :limit`, r);
    const [{ total_owed: totalOwed }] = await select(
      'SELECT COALESCE(SUM(current_balance), 0) AS total_owed FROM vendors WHERE user_id = :userId AND is_active', { userId });
    return {
      total_owed_to_active_vendors: num(totalOwed),
      showing: rows.length,
      vendors: rows.map((v) => ({
        id: v.id, name: v.vendor_name, contact_person: v.contact_person, email: v.email, phone: v.phone,
        address: v.address, website: v.website, payment_terms: v.payment_terms, currency: v.currency,
        credit_limit: num(v.credit_limit), current_balance_owed: num(v.current_balance), active: v.is_active,
      })),
    };
  },
};

tools.get_chart_of_accounts = {
  label: 'Reading the chart of accounts',
  declaration: {
    name: 'get_chart_of_accounts',
    description: 'List accounts in the Chart of Accounts with number, name, type, detail type, parent, opening and current balance, plus totals per account type.',
    parameters: {
      type: 'object',
      properties: {
        account_type: { type: 'string', enum: ACCOUNT_TYPES, description: 'Only this account type.' },
        search: { type: 'string', description: 'Part of the account name or number.' },
        include_inactive: { type: 'boolean' },
      },
    },
  },
  run: async (args, { userId }) => {
    const r = { userId };
    const where = ['a.user_id = :userId'];
    if (!args.include_inactive) where.push('a.is_active = true');
    const type = ACCOUNT_TYPES.includes(String(args.account_type || '').toUpperCase()) ? String(args.account_type).toUpperCase() : null;
    if (type) { where.push('CAST(a.account_type AS text) = :type'); r.type = type; }
    const search = cleanText(args.search);
    if (search) { where.push('(a.account_name ILIKE :pattern OR a.account_number ILIKE :pattern)'); r.pattern = likePattern(search); }
    const rows = await select(`
      SELECT a.account_number, a.account_name, CAST(a.account_type AS text) AS account_type, a.account_subtype,
        a.opening_balance, a.balance, a.is_active, a.description, p.account_name AS parent_account
      FROM chart_of_accounts a LEFT JOIN chart_of_accounts p ON p.id = a.parent_account_id
      WHERE ${where.join(' AND ')} ORDER BY a.account_number LIMIT 150`, r);
    const totals = {};
    for (const a of rows) totals[a.account_type] = num((totals[a.account_type] || 0) + num(a.balance));
    return {
      count: rows.length,
      totals_by_account_type: totals,
      accounts: rows.map((a) => ({
        number: a.account_number, name: a.account_name, type: a.account_type, detail_type: a.account_subtype,
        parent_account: a.parent_account, opening_balance: num(a.opening_balance), current_balance: num(a.balance),
        active: a.is_active, description: a.description,
      })),
    };
  },
};

const ledgerBalances = (userId, asOf) => select(`
  SELECT a.id, a.account_number, a.account_name, CAST(a.account_type AS text) AS account_type, a.opening_balance,
    COALESCE(SUM(e.debit_amount) FILTER (WHERE t.transaction_date <= :asOf), 0) AS debits,
    COALESCE(SUM(e.credit_amount) FILTER (WHERE t.transaction_date <= :asOf), 0) AS credits
  FROM chart_of_accounts a
  LEFT JOIN transaction_entries e ON e.account_id = a.id
  LEFT JOIN transactions t ON t.id = e.transaction_id AND t.user_id = :userId
  WHERE a.user_id = :userId AND a.is_active = true
  GROUP BY a.id ORDER BY a.account_number`, { userId, asOf });

tools.get_financial_report = {
  label: 'Preparing your financial report',
  declaration: {
    name: 'get_financial_report',
    description:
      'Build a financial statement from the double-entry ledger. ' +
      'profit_and_loss: income, cost of goods sold, gross profit, expenses and net profit for a date range (default: current fiscal year to date). ' +
      'balance_sheet: assets, liabilities and equity as of a date (default today). ' +
      'trial_balance: debit and credit totals per account as of a date (default today).',
    parameters: {
      type: 'object',
      properties: {
        report: { type: 'string', enum: ['profit_and_loss', 'balance_sheet', 'trial_balance'] },
        date_from: { type: 'string', description: 'Start date YYYY-MM-DD (profit_and_loss only).' },
        date_to: { type: 'string', description: 'End date YYYY-MM-DD (profit_and_loss), or the "as of" date for the other reports.' },
      },
      required: ['report'],
    },
  },
  run: async (args, { userId, user, today }) => {
    const report = oneOf(args.report, ['profit_and_loss', 'balance_sheet', 'trial_balance'], 'profit_and_loss');

    if (report === 'profit_and_loss') {
      let [from, to] = ensureOrder(cleanDate(args.date_from) || fiscalYearStart(user.fiscal_year_start, today), cleanDate(args.date_to) || today);
      const rows = await select(`
        SELECT a.account_number, a.account_name, CAST(a.account_type AS text) AS account_type,
          COALESCE(SUM(e.debit_amount), 0) AS debits, COALESCE(SUM(e.credit_amount), 0) AS credits
        FROM transaction_entries e
        JOIN transactions t ON t.id = e.transaction_id
        JOIN chart_of_accounts a ON a.id = e.account_id
        WHERE t.user_id = :userId AND a.user_id = :userId AND t.transaction_date BETWEEN :from AND :to
          AND CAST(a.account_type AS text) IN ('INCOME','OTHER_INCOME','COST_OF_GOODS_SOLD','EXPENSE','OTHER_EXPENSE')
        GROUP BY a.id ORDER BY a.account_type, a.account_number`, { userId, from, to });
      const section = (types) => {
        const lines = rows.filter((a) => types.includes(a.account_type)).map((a) => ({
          account: `${a.account_number} ${a.account_name}`,
          amount: DEBIT_NATURE.has(a.account_type) ? num(a.debits - a.credits) : num(a.credits - a.debits),
        }));
        return { lines, total: num(lines.reduce((s, l) => s + l.amount, 0)) };
      };
      const income = section(['INCOME']);
      const cogs = section(['COST_OF_GOODS_SOLD']);
      const expenses = section(['EXPENSE']);
      const otherIncome = section(['OTHER_INCOME']);
      const otherExpenses = section(['OTHER_EXPENSE']);
      const grossProfit = num(income.total - cogs.total);
      const [{ sales }] = await select(`
        SELECT COALESCE(SUM(i.total_amount), 0) AS sales FROM invoices i
        WHERE i.user_id = :userId AND ${billed('i')} AND i.invoice_date BETWEEN :from AND :to`, { userId, from, to });
      return {
        report: 'Profit and Loss',
        period: { from, to },
        income, cost_of_goods_sold: cogs, gross_profit: grossProfit,
        operating_expenses: expenses, other_income: otherIncome, other_expenses: otherExpenses,
        net_profit: num(grossProfit - expenses.total + otherIncome.total - otherExpenses.total),
        invoiced_sales_in_period: num(sales),
        note: rows.length ? undefined
          : 'No income or expense entries are posted in the ledger for this period. invoiced_sales_in_period shows invoice totals instead.',
      };
    }

    const asOf = cleanDate(args.date_to) || today;
    const accounts = await ledgerBalances(userId, asOf);

    if (report === 'trial_balance') {
      const lines = [];
      let totalDebit = 0;
      let totalCredit = 0;
      for (const a of accounts) {
        const opening = num(a.opening_balance);
        const debit = num(a.debits) + (DEBIT_NATURE.has(a.account_type) ? opening : 0);
        const credit = num(a.credits) + (DEBIT_NATURE.has(a.account_type) ? 0 : opening);
        const net = num(debit - credit);
        if (net === 0 && debit === 0) continue;
        const line = { account: `${a.account_number} ${a.account_name}`, type: a.account_type, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 };
        totalDebit += line.debit;
        totalCredit += line.credit;
        lines.push(line);
      }
      return {
        report: 'Trial Balance', as_of: asOf, accounts: lines,
        total_debits: num(totalDebit), total_credits: num(totalCredit),
        is_balanced: Math.abs(totalDebit - totalCredit) < 0.01, difference: num(totalDebit - totalCredit),
        note: 'Opening balances are included on each account\'s normal side.',
      };
    }

    // Balance sheet
    const natural = (a) => (DEBIT_NATURE.has(a.account_type)
      ? num(a.opening_balance) + num(a.debits) - num(a.credits)
      : num(a.opening_balance) + num(a.credits) - num(a.debits));
    const group = (types) => {
      const lines = accounts.filter((a) => types.includes(a.account_type) && num(natural(a)) !== 0)
        .map((a) => ({ account: `${a.account_number} ${a.account_name}`, type: a.account_type, balance: num(natural(a)) }));
      return { lines, total: num(lines.reduce((s, l) => s + l.balance, 0)) };
    };
    const assets = group(ACCOUNT_GROUPS.assets);
    const liabilities = group(ACCOUNT_GROUPS.liabilities);
    const equity = group(ACCOUNT_GROUPS.equity);
    const incomeTotal = accounts.filter((a) => ACCOUNT_GROUPS.income.includes(a.account_type)).reduce((s, a) => s + natural(a), 0);
    const expenseTotal = accounts.filter((a) => ACCOUNT_GROUPS.expenses.includes(a.account_type)).reduce((s, a) => s + natural(a), 0);
    const earnings = num(incomeTotal - expenseTotal);
    const totalEquity = num(equity.total + earnings);
    return {
      report: 'Balance Sheet', as_of: asOf,
      assets, liabilities, equity: { ...equity, net_income_to_date: earnings, total_including_net_income: totalEquity },
      total_liabilities_and_equity: num(liabilities.total + totalEquity),
      is_balanced: Math.abs(assets.total - (liabilities.total + totalEquity)) < 0.01,
      difference: num(assets.total - (liabilities.total + totalEquity)),
      note: 'Balances = opening balance + posted ledger entries up to the as-of date. A difference usually means opening balances were entered without an offsetting equity entry.',
    };
  },
};

tools.get_receivables_aging = {
  label: 'Analysing receivables aging',
  declaration: {
    name: 'get_receivables_aging',
    description:
      'Accounts Receivable Aging: all unpaid customer invoices grouped into current (not yet due), 1-30, 31-60, 61-90 and 90+ days overdue, ' +
      'with totals per bucket, per customer, and the most overdue invoices. Use for collections and "who is late paying" questions.',
    parameters: { type: 'object', properties: {} },
  },
  run: async (_args, { userId, today }) => {
    const rows = await select(`
      SELECT i.invoice_number, c.customer_name, i.invoice_date, i.due_date, i.balance_due,
        GREATEST(CAST(:today AS date) - i.due_date, 0) AS days_overdue
      FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
      WHERE i.user_id = :userId AND ${open('i')}
      ORDER BY days_overdue DESC, i.balance_due DESC`, { userId, today });
    const bucketOf = (d) => (d <= 0 ? 'current' : d <= 30 ? '1-30' : d <= 60 ? '31-60' : d <= 90 ? '61-90' : '90+');
    const summary = { current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    const byCustomer = new Map();
    for (const row of rows) {
      const days = int(row.days_overdue);
      const amount = num(row.balance_due);
      const bucket = bucketOf(days);
      summary[bucket] = num(summary[bucket] + amount);
      const name = row.customer_name || 'Unknown customer';
      const entry = byCustomer.get(name) || { customer: name, total: 0, current: 0, '1-30': 0, '31-60': 0, '61-90': 0, '90+': 0, invoices: 0 };
      entry.total = num(entry.total + amount);
      entry[bucket] = num(entry[bucket] + amount);
      entry.invoices += 1;
      byCustomer.set(name, entry);
    }
    return {
      as_of: today,
      total_outstanding: num(Object.values(summary).reduce((s, v) => s + v, 0)),
      open_invoice_count: rows.length,
      buckets: summary,
      by_customer: [...byCustomer.values()].sort((a, b) => b.total - a.total).slice(0, 15),
      most_overdue_invoices: rows.slice(0, 15).map((row) => ({
        invoice_number: row.invoice_number, customer: row.customer_name, due_date: row.due_date,
        balance_due: num(row.balance_due), days_overdue: int(row.days_overdue), bucket: bucketOf(int(row.days_overdue)),
      })),
    };
  },
};

tools.get_sales_analysis = {
  label: 'Analysing sales',
  declaration: {
    name: 'get_sales_analysis',
    description:
      'Sales from invoices (excluding drafts and cancelled) grouped by month, customer or product, with totals. ' +
      'Use for trends ("sales by month"), rankings ("top customers", "best-selling products") and period comparisons. ' +
      'Default period: last 12 months.',
    parameters: {
      type: 'object',
      properties: {
        group_by: { type: 'string', enum: ['month', 'customer', 'product'] },
        date_from: { type: 'string', description: 'YYYY-MM-DD inclusive.' },
        date_to: { type: 'string', description: 'YYYY-MM-DD inclusive.' },
        limit: { type: 'integer', description: 'Max groups (1-36, default 12).' },
      },
      required: ['group_by'],
    },
  },
  run: async (args, { userId, today }) => {
    const groupBy = oneOf(args.group_by, ['month', 'customer', 'product'], 'month');
    const defaultFrom = (() => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCMonth(d.getUTCMonth() - 11, 1);
      return d.toISOString().slice(0, 10);
    })();
    const [from, to] = ensureOrder(cleanDate(args.date_from) || defaultFrom, cleanDate(args.date_to) || today);
    const limit = clampInt(args.limit, { max: 36, fallback: 12 });
    const r = { userId, from, to, limit };
    const period = `i.user_id = :userId AND ${billed('i')} AND i.invoice_date BETWEEN :from AND :to`;
    let rows;
    if (groupBy === 'month') {
      rows = (await select(`
        SELECT to_char(date_trunc('month', i.invoice_date), 'YYYY-MM') AS month, COUNT(*) AS invoices,
          SUM(i.total_amount) AS sales, SUM(i.amount_paid) AS collected, SUM(i.balance_due) AS outstanding
        FROM invoices i WHERE ${period}
        GROUP BY 1 ORDER BY 1 DESC LIMIT :limit`, r)).reverse()
        .map((x) => ({ month: x.month, invoices: int(x.invoices), sales: num(x.sales), collected: num(x.collected), outstanding: num(x.outstanding) }));
    } else if (groupBy === 'customer') {
      rows = (await select(`
        SELECT COALESCE(c.customer_name, 'Unknown customer') AS customer, COUNT(*) AS invoices,
          SUM(i.total_amount) AS sales, SUM(i.balance_due) AS outstanding
        FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id WHERE ${period}
        GROUP BY 1 ORDER BY sales DESC LIMIT :limit`, r))
        .map((x) => ({ customer: x.customer, invoices: int(x.invoices), sales: num(x.sales), outstanding: num(x.outstanding) }));
    } else {
      rows = (await select(`
        SELECT COALESCE(p.item_name, ii.description) AS product, SUM(ii.quantity) AS quantity,
          SUM(ii.line_total) AS sales, COUNT(DISTINCT i.id) AS invoices
        FROM invoice_items ii JOIN invoices i ON i.id = ii.invoice_id
        LEFT JOIN products_services p ON p.id = ii.product_service_id
        WHERE ${period}
        GROUP BY 1 ORDER BY sales DESC LIMIT :limit`, r))
        .map((x) => ({ product: x.product, quantity: num(x.quantity), sales_before_tax: num(x.sales), invoices: int(x.invoices) }));
    }
    const [totals] = await select(`
      SELECT COUNT(*) AS invoices, COALESCE(SUM(i.total_amount), 0) AS sales, COALESCE(SUM(i.amount_paid), 0) AS collected
      FROM invoices i WHERE ${period}`, r);
    return {
      group_by: groupBy, period: { from, to },
      totals: { invoices: int(totals.invoices), sales: num(totals.sales), collected: num(totals.collected) },
      rows,
    };
  },
};

tools.get_recent_transactions = {
  label: 'Reviewing transactions',
  declaration: {
    name: 'get_recent_transactions',
    description: 'Recent ledger transactions (journal) with their debit/credit lines. Filter by type, date range or text in the description/reference.',
    parameters: {
      type: 'object',
      properties: {
        transaction_type: { type: 'string', enum: ['invoice', 'payment', 'expense', 'journal', 'transfer', 'opening_balance'] },
        date_from: { type: 'string', description: 'YYYY-MM-DD inclusive.' },
        date_to: { type: 'string', description: 'YYYY-MM-DD inclusive.' },
        search: { type: 'string', description: 'Text in the description or reference number.' },
        limit: { type: 'integer', description: 'Max transactions (1-30, default 10).' },
      },
    },
  },
  run: async (args, { userId }) => {
    const r = { userId, limit: clampInt(args.limit, { max: 30, fallback: 10 }) };
    const where = ['t.user_id = :userId'];
    const type = oneOf(args.transaction_type, ['invoice', 'payment', 'expense', 'journal', 'transfer', 'opening_balance']);
    if (type) { where.push('CAST(t.transaction_type AS text) = :type'); r.type = type; }
    const [from, to] = ensureOrder(cleanDate(args.date_from), cleanDate(args.date_to));
    if (from) { where.push('t.transaction_date >= :from'); r.from = from; }
    if (to) { where.push('t.transaction_date <= :to'); r.to = to; }
    const search = cleanText(args.search);
    if (search) { where.push('(t.description ILIKE :pattern OR t.reference_number ILIKE :pattern)'); r.pattern = likePattern(search); }
    const rows = await select(`
      SELECT t.id, t.transaction_date, CAST(t.transaction_type AS text) AS transaction_type, t.reference_number,
        t.description, t.total_amount,
        COALESCE(json_agg(json_build_object('account', a.account_name, 'debit', e.debit_amount, 'credit', e.credit_amount)
          ORDER BY e.id) FILTER (WHERE e.id IS NOT NULL), '[]') AS lines
      FROM transactions t
      LEFT JOIN transaction_entries e ON e.transaction_id = t.id
      LEFT JOIN chart_of_accounts a ON a.id = e.account_id
      WHERE ${where.join(' AND ')}
      GROUP BY t.id ORDER BY t.transaction_date DESC, t.id DESC LIMIT :limit`, r);
    return {
      showing: rows.length,
      transactions: rows.map((t) => ({
        date: t.transaction_date, type: t.transaction_type, reference: t.reference_number, description: t.description,
        amount: num(t.total_amount),
        lines: (typeof t.lines === 'string' ? JSON.parse(t.lines) : t.lines)
          .map((l) => ({ account: l.account, debit: num(l.debit), credit: num(l.credit) })),
      })),
    };
  },
};

tools.search_help_center = {
  label: 'Searching the help center',
  declaration: {
    name: 'search_help_center',
    description:
      'Search the help center (what Aria can do, how the books are structured, accounting concepts and terms, reports, troubleshooting). ' +
      'Write the query in English keywords even if the user wrote in Urdu or Roman Urdu.',
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: 'English keywords, e.g. "accounts receivable aging".' } },
      required: ['query'],
    },
  },
  run: async (args) => {
    const results = searchKnowledgeBase(cleanText(args.query, 300) || '', { limit: 4, minScore: 0.5 });
    return results.length
      ? { results: results.map((r) => ({ topic: r.heading, content: r.text })) }
      : { results: [], note: 'No help article matched. Answer from general accounting knowledge only if it is clearly correct; otherwise say you are not sure.' };
  },
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
function describeDbError(error) {
  if (error?.original?.code === '42P01' || /does not exist/i.test(error?.message || '')) {
    return 'This part of the database is not set up yet (table missing).';
  }
  return 'Could not read this data from the database.';
}

export const toolDeclarations = Object.values(tools).map((t) => t.declaration);

export const toolLabel = (name) => tools[name]?.label || 'Working on it';

export const executeTool = async (name, args, ctx) => {
  const tool = tools[name];
  if (!tool) return { error: `Unknown tool "${name}".` };
  try {
    return await tool.run(args && typeof args === 'object' ? args : {}, ctx);
  } catch (error) {
    console.error(`[Aria] tool ${name} failed:`, error.message);
    return { error: describeDbError(error) };
  }
};
