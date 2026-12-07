// Invoice mathematics: InvoiceItem line-total hook, tax calculation,
// invoice numbering, and InvoiceService.recordPayment rules.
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
  closeDb
} from './helpers.js';

after(closeDb);

async function buildItem(fields) {
  const item = InvoiceItem.build({ invoice_id: 1, description: 'Item', line_total: 0, ...fields });
  await item.validate(); // triggers the real beforeValidate line-total hook
  return item;
}

describe('InvoiceItem line_total hook (beforeValidate)', () => {
  it('computes quantity × unit price', async () => {
    const item = await buildItem({ quantity: 3, unit_price: 25 });
    assert.equal(Number(item.line_total), 75);
  });

  it('applies the discount rate before storing the line total', async () => {
    const item = await buildItem({ quantity: 2, unit_price: 50, discount_rate: 10 });
    assert.equal(Number(item.line_total), 90);
  });

  it('rounds the line total to cents', async () => {
    const item = await buildItem({ quantity: 3, unit_price: 9.99 });
    assert.equal(Number(item.line_total), 29.97);
  });

  it('does not add tax into the line total (tax is reported separately)', async () => {
    const item = await buildItem({ quantity: 1, unit_price: 200, tax_rate: 17 });
    assert.equal(Number(item.line_total), 200);
  });
});

describe('InvoiceItem.calculateTotalWithTax', () => {
  it('splits subtotal, tax, and total', async () => {
    const item = await buildItem({ quantity: 2, unit_price: 50, discount_rate: 10, tax_rate: 5 });
    const result = item.calculateTotalWithTax();
    assert.deepEqual(result, { subtotal: 90, tax_amount: 4.5, total: 94.5 });
  });

  it('handles zero tax', async () => {
    const item = await buildItem({ quantity: 1, unit_price: 49.99, tax_rate: 0 });
    const result = item.calculateTotalWithTax();
    assert.deepEqual(result, { subtotal: 49.99, tax_amount: 0, total: 49.99 });
  });

  it('rounds tax to cents', async () => {
    const item = await buildItem({ quantity: 1, unit_price: 99.99, tax_rate: 17 });
    const result = item.calculateTotalWithTax();
    assert.equal(result.tax_amount, 17);
    assert.equal(result.total, 116.99);
  });
});

describe('Invoice.generateInvoiceNumber', () => {
  it('starts at INV-0001 for a user with no invoices', async () => {
    const restore = stub(Invoice, 'findOne', async () => null);
    try {
      assert.equal(await Invoice.generateInvoiceNumber(1), 'INV-0001');
    } finally {
      restore();
    }
  });

  it('increments the previous number, zero-padded to 4 digits', async () => {
    const restore = stub(Invoice, 'findOne', async () => ({ invoice_number: 'INV-0009' }));
    try {
      assert.equal(await Invoice.generateInvoiceNumber(1), 'INV-0010');
    } finally {
      restore();
    }
  });

  it('rolls past 0999 correctly', async () => {
    const restore = stub(Invoice, 'findOne', async () => ({ invoice_number: 'INV-0999' }));
    try {
      assert.equal(await Invoice.generateInvoiceNumber(1), 'INV-1000');
    } finally {
      restore();
    }
  });
});

describe('InvoiceService.recordPayment', () => {
  function setupInvoice(invoiceFields) {
    const fake = makeFakeDbTransaction();
    const invoice = {
      invoice_number: 'INV-0001',
      amount_paid: '0.00',
      total_amount: '200.00',
      balance_due: '200.00',
      ...invoiceFields,
      updates: [],
      async update(vals) {
        this.updates.push(vals);
        Object.assign(this, vals);
      }
    };
    const paymentTxCalls = [];
    const restores = [
      stubSequelizeTransaction(fake),
      stub(Invoice, 'findOne', async () => invoice),
      stub(AccountingService, 'createPaymentTransaction', async (...args) => {
        paymentTxCalls.push(args);
      })
    ];
    return { invoice, restores, paymentTxCalls, fake };
  }

  it('marks the invoice paid when the payment covers the full balance', async () => {
    const { invoice, restores, paymentTxCalls, fake } = setupInvoice({});
    try {
      await InvoiceService.recordPayment(1, 1, { amount: 200, account_id: 3 });
      assert.equal(invoice.status, 'paid');
      assert.equal(Number(invoice.balance_due), 0);
      assert.equal(paymentTxCalls.length, 1);
      assert.equal(fake.calls.commit, 1);
    } finally {
      restores.forEach((r) => r());
    }
  });

  it('marks the invoice partial for a part payment and tracks the remainder', async () => {
    const { invoice, restores } = setupInvoice({});
    try {
      await InvoiceService.recordPayment(1, 1, { amount: 80, account_id: 3 });
      assert.equal(invoice.status, 'partial');
      assert.equal(Number(invoice.amount_paid), 80);
      assert.equal(Number(invoice.balance_due), 120);
    } finally {
      restores.forEach((r) => r());
    }
  });

  it('adds to an existing partial payment', async () => {
    const { invoice, restores } = setupInvoice({ amount_paid: '80.00', balance_due: '120.00' });
    try {
      await InvoiceService.recordPayment(1, 1, { amount: 20, account_id: 3 });
      assert.equal(Number(invoice.amount_paid), 100);
      assert.equal(Number(invoice.balance_due), 100);
      assert.equal(invoice.status, 'partial');
    } finally {
      restores.forEach((r) => r());
    }
  });

  it('rejects a payment larger than the balance due', async () => {
    const { restores, fake } = setupInvoice({});
    try {
      await assert.rejects(
        InvoiceService.recordPayment(1, 1, { amount: 200.01, account_id: 3 }),
        /cannot exceed balance due/
      );
      assert.equal(fake.calls.rollback, 1);
    } finally {
      restores.forEach((r) => r());
    }
  });

  it('rejects zero and negative payments', async () => {
    const { restores } = setupInvoice({});
    try {
      await assert.rejects(
        InvoiceService.recordPayment(1, 1, { amount: 0, account_id: 3 }),
        /greater than 0/
      );
      await assert.rejects(
        InvoiceService.recordPayment(1, 1, { amount: -5, account_id: 3 }),
        /greater than 0/
      );
    } finally {
      restores.forEach((r) => r());
    }
  });

  it('throws when the invoice does not exist', async () => {
    const fake = makeFakeDbTransaction();
    const restores = [
      stubSequelizeTransaction(fake),
      stub(Invoice, 'findOne', async () => null)
    ];
    try {
      await assert.rejects(
        InvoiceService.recordPayment(999, 1, { amount: 10, account_id: 3 }),
        /Invoice not found/
      );
    } finally {
      restores.forEach((r) => r());
    }
  });
});
