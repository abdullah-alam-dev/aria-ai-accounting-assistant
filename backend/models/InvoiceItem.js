import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';

const InvoiceItem = sequelize.define('InvoiceItem', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  invoice_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'invoices',
      key: 'id'
    }
  },
  product_service_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'products_services',
      key: 'id'
    }
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  quantity: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 1,
    validate: {
      min: 0.01
    }
  },
  unit_price: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
    validate: {
      min: 0
    }
  },
  tax_rate: {
    type: DataTypes.DECIMAL(5, 2),
    defaultValue: 0.00,
    validate: {
      min: 0,
      max: 100
    }
  },
  discount_rate: {
    type: DataTypes.DECIMAL(5, 2),
    defaultValue: 0.00,
    validate: {
      min: 0,
      max: 100
    }
  },
  line_total: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
    validate: {
      min: 0
    }
  },
  account_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'chart_of_accounts',
      key: 'id'
    }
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
  tableName: 'invoice_items',
  timestamps: false,
  hooks: {
    beforeValidate: (item) => {
      // Calculate line total before saving
      // Always computed server-side (a unit price of 0 is valid), so a
      // client-supplied line_total is never trusted.
      if (item.quantity != null && item.unit_price != null) {
        const quantity = parseFloat(item.quantity);
        const unitPrice = parseFloat(item.unit_price);
        const discountRate = parseFloat(item.discount_rate || 0);
        const taxRate = parseFloat(item.tax_rate || 0);
        
        // Calculate subtotal (before tax and after discount)
        let subtotal = quantity * unitPrice;
        
        // Apply discount if any
        if (discountRate > 0) {
          const discountAmount = subtotal * (discountRate / 100);
          subtotal -= discountAmount;
        }
        
        // Note: Tax is usually calculated on the invoice level, not per item
        // But we store tax rate per item for detailed reporting
        item.line_total = Math.round(subtotal * 100) / 100; // Round to 2 decimal places
      }
    },
    beforeUpdate: (item) => {
      item.updated_at = new Date();
    }
  },
  indexes: [
    {
      fields: ['invoice_id']
    },
    {
      fields: ['product_service_id']
    },
    {
      fields: ['account_id']
    }
  ]
});

// Instance method to calculate item total with tax
InvoiceItem.prototype.calculateTotalWithTax = function() {
  const lineTotal = parseFloat(this.line_total);
  const taxRate = parseFloat(this.tax_rate || 0);
  const taxAmount = lineTotal * (taxRate / 100);
  
  return {
    subtotal: lineTotal,
    tax_amount: Math.round(taxAmount * 100) / 100,
    total: Math.round((lineTotal + taxAmount) * 100) / 100
  };
};

export default InvoiceItem;
