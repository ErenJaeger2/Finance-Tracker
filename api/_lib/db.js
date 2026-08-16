import mysql from 'mysql2/promise';

// ── Connection ───────────────────────────────────────────────
// Cached on globalThis so a warm serverless invocation reuses the pool
// instead of opening a fresh one every request.

function buildConfig() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set.');

  const url = new URL(raw);
  return {
    host: url.hostname,
    port: Number(url.port || 4000),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, ''),
    ssl: { minVersion: 'TLSv1.2' },
    connectionLimit: 5,
    // DATETIME/DATE columns come back as plain strings rather than
    // locale-shifted Date objects. The app compares dates as strings.
    dateStrings: true,
  };
}

function getPool() {
  if (!globalThis.__ftPool) {
    globalThis.__ftPool = mysql.createPool(buildConfig());
  }
  return globalThis.__ftPool;
}

export async function query(text, params = []) {
  const [rows] = await getPool().execute(text, params);
  return rows;
}

export async function exec(text, params = []) {
  const [result] = await getPool().execute(text, params);
  return result;
}

export function isDuplicateKeyError(err) {
  return err?.code === 'ER_DUP_ENTRY' || err?.errno === 1062;
}

// ── Request helpers ──────────────────────────────────────────

export function readBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body || '{}'); } catch { return null; }
  }
  return req.body;
}

export function methodGuard(req, res, ...allowed) {
  if (allowed.includes(req.method)) return true;
  res.setHeader('Allow', allowed.join(', '));
  res.status(405).json({ error: 'Method not allowed.' });
  return false;
}

export const str = v => (typeof v === 'string' ? v.trim() : '');
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const TYPES = ['income', 'expense'];

// ── Shaping ──────────────────────────────────────────────────

export function publicUser(row) {
  if (!row) return null;
  return { id: row.id, firstName: row.first_name, lastName: row.last_name, email: row.email };
}

export function shapeTx(r) {
  return {
    id: r.id,
    amount: Number(r.amount),
    type: r.type,
    category: r.category,
    note: r.note || null,
    date: r.occurred_on,
    createdAt: r.created_at,
  };
}
