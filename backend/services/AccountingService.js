import { Op } from 'sequelize';
import { Transaction, TransactionEntry, ChartOfAccount, sequelize } from '../models/index.js';

// Well-known accounts used by the automatic postings. They are matched by
// account name first; Accounts Receivable also falls back to the canonical
// account type, so any A/R account the company created is found.
const SYSTEM_ACCOUNT_TYPES = {
  'Accounts Receivable': 'ACCOUNTS_RECEIVABLE'
};

const round2 = (n) => Math.round(n * 100) / 100;

class AccountingService {
  // Create a transaction with double-entry accounting
  // Pass options.transaction to post inside a caller's DB transaction (the
  // caller then commits/rolls back); otherwise a new one is used.
  async createTransaction(transactionData, entries, options = {}) {
    const outerTransaction = options.transaction;
    const transaction = outerTransaction || await sequelize.transaction();

    try {
      // Validate double-entry principle
      if (!Transaction.validateDoubleEntry(entries)) {
        throw new Error('Debits and credits must be equal for double-entry accounting');
      }

      // Every line must post to an active account owned by the same company,
      // or one company could move balances in another company's books.
      await this.assertAccountsBelongToUser(transactionData.user_id, entries, transaction);

      // Create the main transaction
      const newTransaction = await Transaction.create(transactionData, { transaction });

      // Create transaction entries
      const entryPromises = entries.map(entry => 
        TransactionEntry.create({
          ...entry,
          transaction_id: newTransaction.id
        }, { transaction })
      );

      await Promise.all(entryPromises);

      // Update account balances
      await this.updateAccountBalances(entries, transaction);

      if (!outerTransaction) await transaction.commit();
      return newTransaction;

    } catch (error) {
      if (!outerTransaction) await transaction.rollback();
      throw error;
    }
  }

  async assertAccountsBelongToUser(userId, entries, dbTransaction) {
    const accountIds = [...new Set(entries.map((entry) => entry.account_id))];
    if (accountIds.some((id) => id === undefined || id === null || id === '')) {
      throw new Error('Every journal line needs an account');
    }

    const owned = await ChartOfAccount.count({
      where: { id: { [Op.in]: accountIds }, user_id: userId, is_active: true },
      transaction: dbTransaction
    });
    if (owned !== accountIds.length) {
      throw new Error('Account not found');
    }
  }

  // Update account balances based on transaction entries
  async updateAccountBalances(entries, dbTransaction) {
    for (const entry of entries) {
      const account = await ChartOfAccount.findByPk(entry.account_id, { transaction: dbTransaction });
      
      if (account) {
        const newBalance = parseFloat(account.balance) + 
                         parseFloat(entry.debit_amount) - 
                         parseFloat(entry.credit_amount);
        
        await account.update({ balance: newBalance }, { transaction: dbTransaction });
      }
    }
  }

  // Create an invoice transaction: debit A/R for the invoice total, credit
  // each line's income account with its (discounted) line total, and credit
  // the sales tax to the "Sales Tax Payable" liability account.
  async createInvoiceTransaction(userId, invoice, lineItems, options = {}) {
    const totalAmount = parseFloat(invoice.total_amount);

    const transactionData = {
      user_id: userId,
      transaction_date: invoice.invoice_date,
      transaction_type: 'invoice',
      reference_number: invoice.invoice_number,
      description: `Invoice ${invoice.invoice_number}`,
      total_amount: totalAmount
    };

    const entries = [
      // Debit Accounts Receivable
      {
        account_id: await this.getAccountIdByType(userId, 'Accounts Receivable'),
        debit_amount: totalAmount,
        credit_amount: 0,
        description: `Invoice ${invoice.invoice_number}`
      }
    ];

    // Credit revenue accounts for each line item (line totals exclude tax)
    let taxTotal = 0;
    for (const item of lineItems) {
      if (!item.account_id) {
        throw new Error(`Line item "${item.description}" needs an income account (account_id)`);
      }
      const lineTotal = round2(parseFloat(item.line_total || 0));
      taxTotal += round2(lineTotal * (parseFloat(item.tax_rate || 0) / 100));
      entries.push({
        account_id: item.account_id,
        debit_amount: 0,
        credit_amount: lineTotal,
        description: item.description
      });
    }

    // Credit the tax collected to a liability account
    taxTotal = round2(taxTotal);
    if (taxTotal > 0) {
      entries.push({
        account_id: await this.getAccountIdByType(userId, 'Sales Tax Payable'),
        debit_amount: 0,
        credit_amount: taxTotal,
        description: `Sales tax on invoice ${invoice.invoice_number}`
      });
    }

    return await this.createTransaction(transactionData, entries, options);
  }

  // Create a payment transaction
  async createPaymentTransaction(userId, invoice, paymentData, options = {}) {
    const paymentAmount = parseFloat(paymentData.amount);

    const transactionData = {
      user_id: userId,
      transaction_date: paymentData.payment_date || new Date(),
      transaction_type: 'payment',
      reference_number: `PAY-${invoice.invoice_number}`,
      description: `Payment for invoice ${invoice.invoice_number}`,
      total_amount: paymentAmount
    };

    const entries = [
      // Debit Bank/Cash account
      {
        account_id: paymentData.account_id,
        debit_amount: paymentAmount,
        credit_amount: 0,
        description: `Payment for invoice ${invoice.invoice_number}`
      },
      // Credit Accounts Receivable
      {
        account_id: await this.getAccountIdByType(userId, 'Accounts Receivable'),
        debit_amount: 0,
        credit_amount: paymentAmount,
        description: `Payment for invoice ${invoice.invoice_number}`
      }
    ];

    return await this.createTransaction(transactionData, entries, options);
  }

  // Get the id of a well-known account (e.g. 'Accounts Receivable') for a user
  async getAccountIdByType(userId, accountType) {
    const canonicalType = SYSTEM_ACCOUNT_TYPES[accountType];
    const account = await ChartOfAccount.findOne({
      where: {
        user_id: userId,
        is_active: true,
        ...(canonicalType
          ? { [Op.or]: [{ account_name: accountType }, { account_type: canonicalType }] }
          : { account_name: accountType })
      },
      // An exact name match wins over a type match
      order: [[sequelize.literal(`CASE WHEN account_name = ${sequelize.escape(accountType)} THEN 0 ELSE 1 END`), 'ASC'], ['account_number', 'ASC']]
    });

    if (!account) {
      throw new Error(`Account not found: ${accountType}`);
    }

    return account.id;
  }
}

export default new AccountingService();
