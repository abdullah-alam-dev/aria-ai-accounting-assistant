import { DataTypes } from 'sequelize';
import bcrypt from 'bcrypt'
import sequelize from '../config/postgres.js';

const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  email: {
    type: DataTypes.STRING(255),
    allowNull: false,
    unique: true,
    validate: {
      isEmail: true
    }
  },
  password_hash: {
    type: DataTypes.STRING(255),
    allowNull: false
  },
  company_name: {
    type: DataTypes.STRING(255),
    allowNull: true
  },
  accounting_method: {
    type: DataTypes.ENUM('cash', 'accrual'),
    defaultValue: 'accrual'
  },
  fiscal_year_start: {
    type: DataTypes.DATEONLY,
    defaultValue: '2024-01-01'
  },
  currency: {
    type: DataTypes.STRING(10),
    defaultValue: 'USD'
  },
  timezone: {
    type: DataTypes.STRING(50),
    defaultValue: 'UTC'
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
  tableName: 'users',
  timestamps: false,
  hooks: {
    beforeCreate: async (user) => {
      if (user.password_hash) {
        user.password_hash = await bcrypt.hash(user.password_hash, 12);
      }
    },
    beforeUpdate: (user) => {
      user.updated_at = new Date();
    }
  }
});

// Instance method to check password
User.prototype.checkPassword = async function(password) {
  return await bcrypt.compare(password, this.password_hash);
};

// Instance method to sanitize user data (remove password)
User.prototype.toSafeObject = function() {
  const values = { ...this.get() };
  delete values.password_hash;
  return values;
};

export default User;
