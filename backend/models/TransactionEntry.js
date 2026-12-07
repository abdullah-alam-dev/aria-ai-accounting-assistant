import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';

const TransactionEntry = sequelize.define('TransactionEntry', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  transaction_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'transactions',
      key: 'id'
    }
  },
  account_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'chart_of_accounts',
      key: 'id'
    }
  },
  debit_amount: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  credit_amount: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'transaction_entries',
  timestamps: false,
  hooks: {
    beforeCreate: (entry) => {
      // Ensure only one amount is set
      if (entry.debit_amount > 0 && entry.credit_amount > 0) {
        throw new Error('Transaction entry cannot have both debit and credit amounts');
      }
    }
  },
  indexes: [
    {
      fields: ['transaction_id']
    },
    {
      fields: ['account_id']
    }
  ]
});

export default TransactionEntry;
