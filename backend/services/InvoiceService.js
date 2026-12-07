import { Invoice, InvoiceItem, Customer, sequelize } from '../models/index.js';
import AccountingService from './AccountingService.js';

const round2 = (n) => Math.round(n * 100) / 100;

// Creates invoices and records payments, posting both to the double-entry
// ledger. Used by the demo seed to build a realistic set of books.
class InvoiceService {
  // Create a new invoice
  async createInvoice(invoiceData, lineItems) {
    if (!Array.isArray(lineItems) || lineItems.length === 0) {
      throw new Error('An invoice needs at least one line item');
    }
    // Totals are always computed from the line items, never taken from the client
    const { id: _id, total_amount: _total, amount_paid: _paid, balance_due: _balance, ...cleanInvoiceData } = invoiceData;
    invoiceData = cleanInvoiceData;

    const transaction = await sequelize.transaction();

    try {
      // The customer must belong to the same company
      const customer = await Customer.findOne({
        where: { id: invoiceData.customer_id, user_id: invoiceData.user_id },
        transaction
      });
      if (!customer) {
        throw new Error('Customer not found');
      }

      // Generate invoice number if not provided
      if (!invoiceData.invoice_number) {
        invoiceData.invoice_number = await Invoice.generateInvoiceNumber(invoiceData.user_id);
      }

      // Create invoice
      const invoice = await Invoice.create(invoiceData, { transaction });

      // Create line items
      const itemPromises = lineItems.map(({ id: _itemId, ...item }) =>
        InvoiceItem.create({
          ...item,
          invoice_id: invoice.id
        }, { transaction })
      );

      const createdItems = await Promise.all(itemPromises);

      // Recalculate totals (inside the same transaction, so the
      // recalculation reads the line items just created above)
      await invoice.recalculateTotals({ transaction });

      // Post to the ledger (in the same DB transaction) unless it is a draft.
      // The created items carry the computed line totals the entries need.
      if (invoice.status !== 'draft') {
        await AccountingService.createInvoiceTransaction(
          invoiceData.user_id,
          invoice,
          createdItems,
          { transaction }
        );
      }

      await transaction.commit();
      return invoice;

    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  // Record invoice payment
  async recordPayment(invoiceId, userId, paymentData) {
    const transaction = await sequelize.transaction();

    try {
      const invoice = await Invoice.findOne({
        where: { id: invoiceId, user_id: userId },
        transaction,
        lock: true
      });

      if (!invoice) {
        throw new Error('Invoice not found');
      }

      if (['draft', 'cancelled'].includes(invoice.status)) {
        throw new Error(`Cannot record a payment on a ${invoice.status} invoice`);
      }

      const paymentAmount = round2(parseFloat(paymentData.amount));
      if (!Number.isFinite(paymentAmount) || paymentAmount <= 0) {
        throw new Error('Payment amount must be greater than 0');
      }

      if (paymentAmount > parseFloat(invoice.balance_due)) {
        throw new Error('Payment amount cannot exceed balance due');
      }

      const newAmountPaid = round2(parseFloat(invoice.amount_paid) + paymentAmount);
      const newBalanceDue = round2(parseFloat(invoice.total_amount) - newAmountPaid);

      // Update invoice
      await invoice.update({
        amount_paid: newAmountPaid,
        balance_due: newBalanceDue,
        status: newBalanceDue <= 0 ? 'paid' : 'partial'
      }, { transaction });

      // Create payment transaction (same DB transaction as the invoice update)
      await AccountingService.createPaymentTransaction(
        userId,
        invoice,
        paymentData,
        { transaction }
      );

      await transaction.commit();
      return invoice;

    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

}

export default new InvoiceService();
