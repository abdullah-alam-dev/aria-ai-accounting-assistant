import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';

const ChartOfAccount = sequelize.define('ChartOfAccount', {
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
  account_number: {
    type: DataTypes.STRING(20),
    allowNull: false
  },
  account_name: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  account_type: {
    type: DataTypes.ENUM(
      'BANK',
  'ACCOUNTS_RECEIVABLE',
  'OTHER_CURRENT_ASSETS',
  'FIXED_ASSETS', 
  'ACCOUNTS_PAYABLE',
  'CREDIT_CARD',
  'OTHER_CURRENT_LIABILITIES',
  'LONG_TERM_LIABILITIES',
  'EQUITY',
  'INCOME',
  'COST_OF_GOODS_SOLD',
  'EXPENSE',
  'OTHER_INCOME',
  'OTHER_EXPENSE'
    ),
    allowNull: false
  },
  account_subtype: {
    type: DataTypes.STRING(100),
    allowNull: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  parent_account_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'chart_of_accounts',
      key: 'id'
    }
  },
  is_active: {
    type: DataTypes.BOOLEAN,
    defaultValue: true
  },
  balance: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      isDecimal: true
    }
  },
  opening_balance: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      isDecimal: true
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
  tableName: 'chart_of_accounts',
  timestamps: false,
  hooks: {
    beforeUpdate: (account) => {
      account.updated_at = new Date();
    }
  },
  indexes: [
    {
      unique: true,
      fields: ['user_id', 'account_number']
    },
    {
      fields: ['user_id', 'account_type']
    },
    {
      fields: ['parent_account_id']
    }
  ]
});

export default ChartOfAccount;
