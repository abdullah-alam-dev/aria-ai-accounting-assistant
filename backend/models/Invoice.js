import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';


const Invoice = sequelize.define('Invoice', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  user_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    }
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'customers',
      key: 'id'
    }
  },
  invoice_number: {
    type: DataTypes.STRING(100),
    allowNull: false
    // Unique per company (composite index below), not globally:
    // every company numbers its own invoices from INV-0001.
  },
  invoice_date: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    defaultValue: DataTypes.NOW
  },
  due_date: {
    type: DataTypes.DATEONLY,
    allowNull: false
  },
  status: {
    type: DataTypes.ENUM('draft', 'sent', 'partial', 'paid', 'overdue', 'cancelled'),
    defaultValue: 'draft'
  },
  total_amount: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  amount_paid: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  balance_due: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  terms: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  updated_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'invoices',
  timestamps: false,
  hooks: {
    beforeUpdate: (invoice) => {
      invoice.updated_at = new Date();
      
      // Auto-update status based on balance (issued invoices only: drafts
      // and cancelled invoices keep the status they were given).
      if (['sent', 'partial', 'overdue', 'paid'].includes(invoice.status)) {
        const today = new Date().toISOString().split('T')[0];
        if (parseFloat(invoice.balance_due) <= 0) {
          invoice.status = 'paid';
        } else if (String(invoice.due_date) < today) {
          invoice.status = 'overdue';
        }
      }
    },
    // beforeValidate (not beforeCreate): due_date is NOT NULL, so the
    // default has to be filled in before validation runs.
    beforeValidate: (invoice) => {
      // Set due date if not provided (default to 30 days)
      if (!invoice.due_date) {
        const invoiceDate = new Date(invoice.invoice_date || Date.now());
        invoiceDate.setDate(invoiceDate.getDate() + 30);
        invoice.due_date = invoiceDate.toISOString().split('T')[0];
      }
    }
  },
  indexes: [
    {
      fields: ['user_id']
    },
    {
      fields: ['customer_id']
    },
    {
      unique: true,
      fields: ['user_id', 'invoice_number']
    },
    {
      fields: ['status']
    }
  ]
});

// Static method to generate next invoice number
Invoice.generateInvoiceNumber = async function(userId) {
  const lastInvoice = await this.findOne({
    where: { user_id: userId },
    order: [['created_at', 'DESC']]
  });

  if (!lastInvoice) {
    return 'INV-0001';
  }

  const lastNumber = parseInt(lastInvoice.invoice_number.split('-')[1]);
  return `INV-${String(lastNumber + 1).padStart(4, '0')}`;
};

// Instance method to recalculate totals from this invoice's line items.
//
// Semantics (matching the InvoiceItem model):
// - each line's total comes from the beforeValidate hook on InvoiceItem
//   (quantity × unit_price, discount applied, rounded to cents; tax is NOT
//   part of the line total), and
// - tax is split out per item by InvoiceItem.calculateTotalWithTax()
//   (tax_amount = line_total × tax_rate%, rounded to cents per item).
// So: total_amount = Σ line totals + Σ per-item tax, and
// balance_due = total_amount − amount_paid. The result is persisted via
// update() and the invoice instance is returned.
Invoice.prototype.recalculateTotals = async function(options = {}) {
  // Dynamic import, the same pattern InvoiceItem uses for ProductService,
  // to avoid a static circular import between the two models.
  const { default: InvoiceItem } = await import('./InvoiceItem.js');

  const findOptions = { where: { invoice_id: this.id } };
  if (options.transaction) findOptions.transaction = options.transaction;
  const items = await InvoiceItem.findAll(findOptions);

  const round2 = (n) => Math.round(n * 100) / 100;
  let subtotal = 0;
  let taxTotal = 0;

  for (const item of items) {
    if (typeof item.calculateTotalWithTax === 'function') {
      const split = item.calculateTotalWithTax();
      subtotal += split.subtotal;
      taxTotal += split.tax_amount;
    } else {
      // Plain row (no model methods): recompute from the stored fields,
      // mirroring the InvoiceItem hook (discount applied, tax excluded).
      let line = parseFloat(item.line_total);
      if (!Number.isFinite(line)) {
        const qty = parseFloat(item.quantity || 0);
        const price = parseFloat(item.unit_price || 0);
        const discountRate = parseFloat(item.discount_rate || 0);
        line = qty * price * (1 - discountRate / 100);
      }
      line = round2(line);
      subtotal += line;
      taxTotal += round2(line * (parseFloat(item.tax_rate || 0) / 100));
    }
  }

  const totalAmount = round2(subtotal + taxTotal);
  const amountPaid = parseFloat(this.amount_paid || 0);
  const balanceDue = round2(totalAmount - amountPaid);

  const updateOptions = options.transaction ? { transaction: options.transaction } : {};
  await this.update(
    { total_amount: totalAmount, balance_due: balanceDue },
    updateOptions
  );

  return this;
};

export default Invoice;
