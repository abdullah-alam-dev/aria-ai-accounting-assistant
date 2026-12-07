// Signed-out tokens. Every token carries a unique id (jti); signing out stores
// that id until the token would have expired anyway, and authenticate() rejects
// it. The table is Aria's own (created if missing); no shared table is touched.
import { QueryTypes } from 'sequelize';
import sequelize from '../config/postgres.js';

export const ensureRevocationTable = async () => {
  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS aria_revoked_tokens (
      jti VARCHAR(64) PRIMARY KEY,
      expires_at TIMESTAMPTZ NOT NULL
    )`);
};

export const tokenRevocation = {
  async revoke(jti, expiresAtSeconds) {
    await sequelize.query(
      `INSERT INTO aria_revoked_tokens (jti, expires_at) VALUES (:jti, to_timestamp(:exp))
       ON CONFLICT (jti) DO NOTHING`,
      { replacements: { jti, exp: expiresAtSeconds } },
    );
    // Housekeeping: forget entries whose tokens have expired anyway.
    await sequelize.query('DELETE FROM aria_revoked_tokens WHERE expires_at < NOW()');
  },
  async isRevoked(jti) {
    const rows = await sequelize.query('SELECT 1 FROM aria_revoked_tokens WHERE jti = :jti LIMIT 1', {
      replacements: { jti }, type: QueryTypes.SELECT,
    });
    return rows.length > 0;
  },
};
