import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';


const Transaction = sequelize.define('Transaction', {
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
  transaction_date: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    defaultValue: DataTypes.NOW
  },
  transaction_type: {
    type: DataTypes.ENUM(
      'invoice', 
      'payment', 
      'expense', 
      'journal', 
      'transfer',
      'opening_balance'
    ),
    allowNull: false
  },
  reference_number: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  total_amount: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
    validate: {
      min: 0
    }
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'transactions',
  timestamps: false,
  indexes: [
    {
      fields: ['user_id']
    },
    {
      fields: ['transaction_date']
    },
    {
      fields: ['transaction_type']
    }
  ]
});

// Static method to validate double-entry
Transaction.validateDoubleEntry = function(entries) {
  const totalDebits = entries.reduce((sum, entry) => sum + parseFloat(entry.debit_amount || 0), 0);
  const totalCredits = entries.reduce((sum, entry) => sum + parseFloat(entry.credit_amount || 0), 0);
  
  return Math.abs(totalDebits - totalCredits) < 0.01; // Allow for rounding differences
};

export default Transaction;
