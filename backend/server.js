// Startup: connect to PostgreSQL, create any missing tables, then listen.
import dotenv from 'dotenv';
dotenv.config();

import sequelize from './config/postgres.js';
import { createApp } from './app.js';
import { initAria } from './controllers/ariaController.js';
import { ensureRevocationTable } from './services/tokenRevocation.js';

const app = createApp();

(async () => {
  try {
    // Login tokens cannot be signed without a secret (register/login would fail)
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET is not set. Add a long random value to backend/.env');
    }

    // Connect to PostgreSQL
    await sequelize.authenticate();
    console.log('PostgreSQL connection established');

    // Create any missing tables. The schema (table and column names) is the same
    // as FlowBooks Online's, so Aria can run on an existing FlowBooks database:
    // sync() never alters or drops existing columns or data; it only adds missing
    // tables, missing ENUM values (such as invoice status 'partial') and indexes.
    const models = await import('./models/index.js');
    for (const name of ['User', 'ChartOfAccount', 'Customer', 'Vendor', 'ProductService', 'Invoice', 'InvoiceItem', 'Transaction', 'TransactionEntry']) {
      await models[name].sync();
    }
    // Databases created by older versions made invoice numbers unique across ALL
    // companies, so a second company could never issue INV-0001. Uniqueness is
    // now per company (index on user_id + invoice_number, created by sync above).
    await sequelize.query('ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_invoice_number_key');
    // Same for product/service SKUs (now unique per company via user_id + sku).
    await sequelize.query('ALTER TABLE products_services DROP CONSTRAINT IF EXISTS products_services_sku_key');

    // Prepare Aria (knowledge base + conversation tables)
    await initAria();
    await ensureRevocationTable();

    // Start the server
    const PORT = process.env.PORT || 8080;
    app.listen(PORT, () => {
      console.log(`Aria is running on port ${PORT}`);
    });
  } catch (err) {
    console.error(`Startup error: ${err.message}`);
    process.exit(1);
  }
})();
