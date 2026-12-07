// Shared test setup.
//
// The models are bound to a Sequelize instance configured for
// PostgreSQL (config/postgres.js). The pure accounting/invoice
// logic under test never needs a live database: these tests stub the model
// persistence methods (create/findOne/findAll/findByPk) and the Sequelize
// transaction factory, then exercise the REAL service and model code.
//
// PG_URL only needs to be a syntactically valid URL so the Sequelize
// constructor succeeds; no connection is ever made to it.
process.env.PG_URL ??=
  'postgres://aria:aria@localhost:5432/aria_test';

export const models = await import('../models/index.js');
export const { sequelize, Invoice, InvoiceItem, Transaction, TransactionEntry, ChartOfAccount } =
  models;

export const AccountingService = (await import('../services/AccountingService.js')).default;
export const InvoiceService = (await import('../services/InvoiceService.js')).default;

// Replace obj[key] with impl; returns a restore function.
export function stub(obj, key, impl) {
  const original = obj[key];
  obj[key] = impl;
  return () => {
    obj[key] = original;
  };
}

// A fake Sequelize managed transaction that records commit/rollback.
export function makeFakeDbTransaction() {
  const calls = { commit: 0, rollback: 0 };
  return {
    calls,
    tx: {
      commit: async () => {
        calls.commit += 1;
      },
      rollback: async () => {
        calls.rollback += 1;
      }
    }
  };
}

// Stub sequelize.transaction() to hand out the fake transaction.
export function stubSequelizeTransaction(fake) {
  return stub(sequelize, 'transaction', async () => fake.tx);
}

export async function closeDb() {
  await sequelize.close();
}
