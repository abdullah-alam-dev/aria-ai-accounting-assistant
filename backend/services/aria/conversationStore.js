// Persists Aria conversations and messages in PostgreSQL.
// Tables are created automatically on startup (CREATE TABLE IF NOT EXISTS) — no manual migration needed.
import crypto from 'node:crypto';
import { QueryTypes } from 'sequelize';
import sequelize from '../../config/postgres.js';

const select = (sql, replacements) => sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidConversationId = (id) => typeof id === 'string' && UUID_RE.test(id);

export const DEFAULT_TITLE = 'New chat';

// If the database does not use UTF-8 (e.g. a Windows WIN1252 database), Urdu text and symbols cannot be
// stored directly. In that case text is saved in an escaped ASCII form (\u{...}) and decoded when read.
let escapeText = false;
const NON_ASCII = /[^\u0000-\u007F]/gu;
const ESCAPED = /\\(\\|u\{([0-9a-f]+)\})/g;

const encode = (text) => {
  const s = String(text);
  if (!escapeText) return s;
  return s.replace(/\\/g, '\\\\').replace(NON_ASCII, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);
};
const decode = (text, encoded) => {
  if (!encoded) return text;
  return String(text).replace(ESCAPED, (_match, _body, hex) => (hex ? String.fromCodePoint(parseInt(hex, 16)) : '\\'));
};
const decodeRow = (row, field) => {
  if (!row) return row;
  const { encoded, ...rest } = row;
  return { ...rest, [field]: decode(row[field], encoded) };
};

export const ensureAriaTables = async () => {
  const [{ server_encoding: encoding }] = await select('SHOW server_encoding');
  escapeText = String(encoding).toUpperCase() !== 'UTF8';
  if (escapeText) console.warn(`[Aria] database encoding is ${encoding}; Urdu text will be stored in escaped form.`);

  await sequelize.query(`
    CREATE TABLE IF NOT EXISTS aria_conversations (
      id UUID PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(1000) NOT NULL DEFAULT '${DEFAULT_TITLE}',
      encoded BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS aria_conversations_user_updated_idx ON aria_conversations (user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS aria_messages (
      id BIGSERIAL PRIMARY KEY,
      conversation_id UUID NOT NULL REFERENCES aria_conversations(id) ON DELETE CASCADE,
      role VARCHAR(16) NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      encoded BOOLEAN NOT NULL DEFAULT FALSE,
      meta JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS aria_messages_conversation_idx ON aria_messages (conversation_id, id);

    -- Upgrades for tables created by earlier versions of Aria.
    ALTER TABLE aria_conversations ADD COLUMN IF NOT EXISTS encoded BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE aria_conversations ALTER COLUMN title TYPE VARCHAR(1000);
    ALTER TABLE aria_messages ADD COLUMN IF NOT EXISTS encoded BOOLEAN NOT NULL DEFAULT FALSE;
  `);
};

export const listConversations = async (userId) => {
  const rows = await select(`
    SELECT c.id, c.title, c.encoded, c.created_at, c.updated_at,
      (SELECT COUNT(*) FROM aria_messages m WHERE m.conversation_id = c.id) AS message_count
    FROM aria_conversations c WHERE c.user_id = :userId
    ORDER BY c.updated_at DESC LIMIT 100`, { userId });
  return rows.map((r) => ({ ...decodeRow(r, 'title'), message_count: Number(r.message_count) }));
};

export const getConversation = async (userId, id) => {
  if (!isValidConversationId(id)) return null;
  const [row] = await select(
    'SELECT id, title, encoded, created_at, updated_at FROM aria_conversations WHERE id = :id AND user_id = :userId',
    { id, userId });
  return row ? decodeRow(row, 'title') : null;
};

export const getMessages = async (conversationId, limit = 200) => {
  const rows = await select(`
    SELECT id, role, content, encoded, meta, created_at FROM (
      SELECT * FROM aria_messages WHERE conversation_id = :conversationId ORDER BY id DESC LIMIT :limit
    ) m ORDER BY id ASC`, { conversationId, limit });
  return rows.map((r) => ({ ...decodeRow(r, 'content'), id: Number(r.id) }));
};

export const createConversation = async (userId, title = DEFAULT_TITLE) => {
  const [row] = await select(`
    INSERT INTO aria_conversations (id, user_id, title, encoded) VALUES (:id, :userId, :title, :encoded)
    RETURNING id, title, encoded, created_at, updated_at`,
  { id: crypto.randomUUID(), userId, title: encode(title), encoded: escapeText });
  return decodeRow(row, 'title');
};

export const addMessage = async (conversationId, role, content, meta = null) => {
  const [row] = await select(`
    INSERT INTO aria_messages (conversation_id, role, content, encoded, meta)
    VALUES (:conversationId, :role, :content, :encoded, CAST(:meta AS jsonb))
    RETURNING id, role, content, encoded, meta, created_at`,
  {
    conversationId, role, content: encode(content), encoded: escapeText,
    // Metadata (language, model, tool names, page path) is ASCII; anything else is dropped so it works with any DB encoding.
    meta: meta ? JSON.stringify(meta).replace(NON_ASCII, '') : null,
  });
  await sequelize.query('UPDATE aria_conversations SET updated_at = NOW() WHERE id = :conversationId', {
    replacements: { conversationId },
  });
  return { ...decodeRow(row, 'content'), id: Number(row.id) };
};

export const renameConversation = async (userId, id, title) => {
  if (!isValidConversationId(id)) return null;
  const [row] = await select(`
    UPDATE aria_conversations SET title = :title, encoded = :encoded WHERE id = :id AND user_id = :userId
    RETURNING id, title, encoded, created_at, updated_at`,
  { id, userId, title: encode(title), encoded: escapeText });
  return row ? decodeRow(row, 'title') : null;
};

export const deleteConversation = async (userId, id) => {
  if (!isValidConversationId(id)) return false;
  const rows = await select(
    'DELETE FROM aria_conversations WHERE id = :id AND user_id = :userId RETURNING id', { id, userId });
  return rows.length > 0;
};

export const deleteAllConversations = async (userId) => {
  const rows = await select('DELETE FROM aria_conversations WHERE user_id = :userId RETURNING id', { userId });
  return rows.length;
};
