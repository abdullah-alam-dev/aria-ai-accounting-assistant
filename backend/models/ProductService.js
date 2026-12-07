import { DataTypes } from 'sequelize';
import sequelize from '../config/postgres.js';


const ProductService = sequelize.define('ProductService', {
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
  item_type: {
    type: DataTypes.ENUM('product', 'service', 'non-inventory'),
    allowNull: false
  },
  item_name: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  sku: {
    type: DataTypes.STRING(100),
    allowNull: true
    // Unique per company (composite index below), not across all companies
  },
  price: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  cost: {
    type: DataTypes.DECIMAL(15, 2),
    defaultValue: 0.00,
    validate: {
      min: 0
    }
  },
  income_account_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'chart_of_accounts',
      key: 'id'
    }
  },
  expense_account_id: {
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
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  updated_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'products_services',
  timestamps: false,
  hooks: {
    beforeUpdate: (item) => {
      item.updated_at = new Date();
    }
  },
  indexes: [
    {
      fields: ['user_id']
    },
    {
      fields: ['item_type']
    },
    {
      unique: true,
      fields: ['user_id', 'sku']
    }
  ]
});

export default ProductService;
