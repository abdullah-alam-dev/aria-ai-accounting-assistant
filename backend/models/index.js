import sequelize from '../config/postgres.js';
import User from './User.js';
import ChartOfAccount from './ChartOfAccount.js';
import Vendor from './Vendor.js';
import ProductService from './ProductService.js';
import Invoice from './Invoice.js';
import InvoiceItem from './InvoiceItem.js';
import Transaction from './Transaction.js';
import TransactionEntry from './TransactionEntry.js';
import Customer from './Customer.js';


// Associations setup
const defineAssociations = () => {
  User.hasMany(ChartOfAccount, { foreignKey: 'user_id', onDelete: 'CASCADE' });
  User.hasMany(Customer, { foreignKey: 'user_id', onDelete: 'CASCADE' });
  User.hasMany(Vendor, { foreignKey: 'user_id', onDelete: 'CASCADE' });
  User.hasMany(ProductService, { foreignKey: 'user_id', onDelete: 'CASCADE' });
  User.hasMany(Invoice, { foreignKey: 'user_id', onDelete: 'CASCADE' });
  User.hasMany(Transaction, { foreignKey: 'user_id', onDelete: 'CASCADE' });

  ChartOfAccount.belongsTo(User, { foreignKey: 'user_id' });
  ChartOfAccount.hasMany(TransactionEntry, { foreignKey: 'account_id' });
  ChartOfAccount.hasMany(ChartOfAccount, { as: 'ChildAccounts', foreignKey: 'parent_account_id' });
  ChartOfAccount.belongsTo(ChartOfAccount, { as: 'ParentAccount', foreignKey: 'parent_account_id' });

  Customer.belongsTo(User, { foreignKey: 'user_id' });
  Customer.hasMany(Invoice, { foreignKey: 'customer_id' });

  Invoice.belongsTo(User, { foreignKey: 'user_id' });
  Invoice.belongsTo(Customer, { foreignKey: 'customer_id' });
  Invoice.hasMany(InvoiceItem, { foreignKey: 'invoice_id', onDelete: 'CASCADE' });

  InvoiceItem.belongsTo(Invoice, { foreignKey: 'invoice_id' });
  InvoiceItem.belongsTo(ProductService, { foreignKey: 'product_service_id' });
  InvoiceItem.belongsTo(ChartOfAccount, { foreignKey: 'account_id' });

  Transaction.belongsTo(User, { foreignKey: 'user_id' });
  Transaction.hasMany(TransactionEntry, { foreignKey: 'transaction_id', onDelete: 'CASCADE' });
  TransactionEntry.belongsTo(Transaction, { foreignKey: 'transaction_id' });
  TransactionEntry.belongsTo(ChartOfAccount, { foreignKey: 'account_id' });
};

defineAssociations();

export {
  sequelize,
  User,
  ChartOfAccount,
  Customer,
  Vendor,
  ProductService,
  Invoice,
  InvoiceItem,
  Transaction,
  TransactionEntry
};
