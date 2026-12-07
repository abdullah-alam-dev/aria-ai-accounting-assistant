// Invoice creation end-to-end (Phase 4): InvoiceService.createInvoice and
// the Invoice#recalculateTotals model method it depends on. Persistence is
// stubbed exactly as in the other suites (helpers.js); the Invoice and
// InvoiceItem instances are REAL model builds, so the line-total hook and
// the tax split that recalculateTotals relies on are the production code.
import { describe, it, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  Invoice,
  InvoiceItem,
  AccountingService,
  InvoiceService,
  stub,
  makeFakeDbTransaction,
  stubSequelizeTransaction,
  models,
  closeDb
} from './helpers.js';

after(closeDb);

// A real Invoice instance whose update() is captured instead of persisted.
function fakeInvoiceInstance(fields = {}) {
  const invoice = Invoice.build({
    id: 42,
    user_id: 1,
    customer_id: 1,
    invoice_number: 'INV-0001',
    invoice_date: '2026-12-01',
    due_date: '2026-12-31',
    status: 'sent',
    total_amount: 0,
    amount_paid: 0,
    balance_due: 0,
    ...fields
  });
  invoice.updates = [];
  invoice.update = async (vals) => {
    invoice.updates.push(vals);
    Object.assign(invoice, vals);
    return invoice;
  };
  return invoice;
}

async function buildItem(fields) {
  const item = InvoiceItem.build({ invoice_id: 42, description: 'Item', line_total: 0, ...fields });
  await item.validate(); // runs the real beforeValidate line-total hook
  return item;
}

describe('InvoiceService.createInvoice', () => {
  function setup({ status = 'sent', itemError = null, customer = { id: 1, user_id: 1 } } = {}) {
    const fake = makeFakeDbTransaction();
    const createdItems = [];
    const accountingCalls = [];
    let createdInvoice = null;

    const restores = [
      stubSequelizeTransaction(fake),
      // No previous invoice -> generateInvoiceNumber returns INV-0001.
      stub(Invoice, 'findOne', async () => null),
      // The customer lookup is scoped to the invoicing company
      stub(models.Customer, 'findOne', async () => customer),
      stub(Invoice, 'create', async (data) => {
        createdInvoice = fakeInvoiceInstance(data);
        return createdInvoice;
      }),
      stub(InvoiceItem, 'create', async (data) => {
        if (itemError) throw itemError;
        const item = InvoiceItem.build(data);
        await item.validate(); // line_total computed by the real hook
        createdItems.push(item);
        return item;
      }),
      stub(InvoiceItem, 'findAll', async () => createdItems),
      stub(AccountingService, 'createInvoiceTransaction', async (...args) => {
        accountingCalls.push(args);
      })
    ];
    return {
      fake,
      createdItems,
      accountingCalls,
      get createdInvoice() {
        return createdInvoice;
      },
      restores,
      status
    };
  }

  const lineItems = [
    // 2 x 50, 10% discount -> line 90.00; 5% tax -> 4.50
    { description: 'Consulting', quantity: 2, unit_price: 50, discount_rate: 10, tax_rate: 5, account_id: 11 },
    // 1 x 200 -> line 200.00; 17% tax -> 34.00
    { description: 'Hosting', quantity: 1, unit_price: 200, tax_rate: 17, account_id: 12 }
  ];

  it('creates a non-draft invoice with totals = line totals + per-item tax', async () => {
    const ctx = setup();
    try {
      const invoice = await InvoiceService.createInvoice(
        { user_id: 1, customer_id: 1, status: 'sent', invoice_date: '2026-12-01', due_date: '2026-12-31' },
        lineItems
      );
      assert.equal(invoice.invoice_number, 'INV-0001'); // generated
      assert.equal(Number(invoice.total_amount), 328.5); // 90 + 4.50 + 200 + 34
      assert.equal(Number(invoice.balance_due), 328.5); // nothing paid yet
      assert.equal(Number(invoice.amount_paid), 0);
      assert.equal(ctx.createdItems.length, 2);
      // Accounting transaction is created from the recalculated total.
      assert.equal(ctx.accountingCalls.length, 1);
      assert.equal(Number(ctx.accountingCalls[0][1].total_amount), 328.5);
      // Posting uses the created items (server-computed line totals), not the raw request
      assert.deepEqual(ctx.accountingCalls[0][2].map((i) => Number(i.line_total)), [90, 200]);
      assert.equal(ctx.fake.calls.commit, 1);
      assert.equal(ctx.fake.calls.rollback, 0);
    } finally {
      ctx.restores.forEach((r) => r());
    }
  });

  it("rejects another company's customer and creates nothing", async () => {
    const ctx = setup({ customer: null });
    try {
      await assert.rejects(
        InvoiceService.createInvoice(
          { user_id: 1, customer_id: 99, status: 'sent', invoice_date: '2026-12-01', due_date: '2026-12-31' },
          lineItems
        ),
        /Customer not found/
      );
      assert.equal(ctx.createdInvoice, null);
      assert.equal(ctx.fake.calls.rollback, 1);
    } finally {
      ctx.restores.forEach((r) => r());
    }
  });

  it('rejects an invoice without line items', async () => {
    await assert.rejects(
      InvoiceService.createInvoice({ user_id: 1, customer_id: 1, status: 'sent' }, []),
      /at least one line item/
    );
  });

  it('ignores client-supplied amounts', async () => {
    const ctx = setup();
    try {
      const invoice = await InvoiceService.createInvoice(
        { user_id: 1, customer_id: 1, status: 'sent', invoice_date: '2026-12-01', due_date: '2026-12-31', total_amount: 1, amount_paid: 999, balance_due: 0 },
        [{ description: 'Free?', quantity: 2, unit_price: 0, line_total: 500, account_id: 11 }]
      );
      assert.equal(Number(invoice.amount_paid), 0);
      assert.equal(Number(invoice.total_amount), 0); // 2 x 0, not the client's 500
    } finally {
      ctx.restores.forEach((r) => r());
    }
  });

  it('recalculates totals for a draft but creates no accounting transaction', async () => {
    const ctx = setup({ status: 'draft' });
    try {
      const invoice = await InvoiceService.createInvoice(
        { user_id: 1, customer_id: 1, status: 'draft', invoice_number: 'INV-0007', invoice_date: '2026-12-01', due_date: '2026-12-31' },
        [{ description: 'Draft item', quantity: 1, unit_price: 100, tax_rate: 0, account_id: 11 }]
      );
      assert.equal(Number(invoice.total_amount), 100);
      assert.equal(Number(invoice.balance_due), 100);
      assert.equal(ctx.accountingCalls.length, 0);
      assert.equal(ctx.fake.calls.commit, 1);
    } finally {
      ctx.restores.forEach((r) => r());
    }
  });

  it('rolls back and rethrows when a line item cannot be created', async () => {
    const ctx = setup({ itemError: new Error('item insert failed') });
    try {
      await assert.rejects(
        InvoiceService.createInvoice(
          { user_id: 1, customer_id: 1, status: 'sent', invoice_number: 'INV-0009', invoice_date: '2026-12-01', due_date: '2026-12-31' },
          lineItems
        ),
        /item insert failed/
      );
      assert.equal(ctx.fake.calls.rollback, 1);
      assert.equal(ctx.fake.calls.commit, 0);
      assert.equal(ctx.accountingCalls.length, 0);
    } finally {
      ctx.restores.forEach((r) => r());
    }
  });
});

describe('Invoice.recalculateTotals', () => {
  it('sums line totals plus per-item tax and nets off amount_paid', async () => {
    const invoice = fakeInvoiceInstance({ id: 7, amount_paid: '30.00' });
    const items = [await buildItem({ quantity: 2, unit_price: 50, discount_rate: 10, tax_rate: 5 })];
    const restore = stub(InvoiceItem, 'findAll', async () => items);
    try {
      const result = await invoice.recalculateTotals();
      assert.equal(result, invoice);
      assert.equal(Number(invoice.total_amount), 94.5); // 90 + 4.50 tax
      assert.equal(Number(invoice.balance_due), 64.5); // 94.50 - 30 paid
    } finally {
      restore();
    }
  });

  it('rounds per-item tax to cents', async () => {
    const invoice = fakeInvoiceInstance({ id: 8 });
    // 3 x 9.99 -> line 29.97; 17% tax -> 5.0949 -> 5.09; total 35.06
    const items = [await buildItem({ quantity: 3, unit_price: 9.99, tax_rate: 17 })];
    const restore = stub(InvoiceItem, 'findAll', async () => items);
    try {
      await invoice.recalculateTotals();
      assert.equal(Number(invoice.total_amount), 35.06);
      assert.equal(Number(invoice.balance_due), 35.06);
    } finally {
      restore();
    }
  });

  it('handles plain item rows without model methods (stored line_total, or recomputed)', async () => {
    const invoice = fakeInvoiceInstance({ id: 9 });
    const plainItems = [
      { line_total: '90.00', tax_rate: '5' }, // tax 4.50
      { quantity: 3, unit_price: 9.99, tax_rate: 17 } // line 29.97, tax 5.09
    ];
    const restore = stub(InvoiceItem, 'findAll', async () => plainItems);
    try {
      await invoice.recalculateTotals();
      assert.equal(Number(invoice.total_amount), 129.56); // 119.97 + 9.59
      assert.equal(Number(invoice.balance_due), 129.56);
    } finally {
      restore();
    }
  });

  it('zeroes totals when the invoice has no line items, and forwards the transaction', async () => {
    const invoice = fakeInvoiceInstance({ id: 10, total_amount: '500.00', balance_due: '500.00' });
    const fakeTx = { id: 'tx-1' };
    let seenOptions;
    const restore = stub(InvoiceItem, 'findAll', async (options) => {
      seenOptions = options;
      return [];
    });
    try {
      await invoice.recalculateTotals({ transaction: fakeTx });
      assert.equal(Number(invoice.total_amount), 0);
      assert.equal(Number(invoice.balance_due), 0);
      assert.equal(seenOptions.where.invoice_id, 10);
      assert.equal(seenOptions.transaction, fakeTx);
    } finally {
      restore();
    }
  });
});
