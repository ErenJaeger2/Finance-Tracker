import { query, exec, readBody, methodGuard, str, TYPES, shapeTx } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET', 'POST')) return;
  const session = requireAuth(req, res);
  if (!session) return;

  return req.method === 'GET' ? list(req, res, session) : create(req, res, session);
}

async function list(req, res, session) {
  try {
    const rows = await query(
      `SELECT * FROM transactions WHERE user_id = ?
       ORDER BY occurred_on DESC, id DESC LIMIT 500`,
      [session.uid]
    );
    return res.status(200).json({ transactions: rows.map(shapeTx) });
  } catch (err) {
    console.error('transactions list:', err.message);
    return res.status(500).json({ error: 'Could not load your transactions.' });
  }
}

async function create(req, res, session) {
  const body = readBody(req);
  if (!body) return res.status(400).json({ error: 'Malformed request.' });

  const amount   = Number(body.amount);
  const type     = str(body.type).toLowerCase();
  const category = str(body.category);
  const note     = str(body.note);
  const date     = str(body.date) || new Date().toISOString().slice(0, 10);

  const errors = [];
  if (!Number.isFinite(amount) || amount <= 0) errors.push('Enter an amount greater than zero.');
  if (amount > 1_000_000_000) errors.push('That amount is too large.');
  if (!TYPES.includes(type)) errors.push('Type must be income or expense.');
  if (!category) errors.push('Pick a category.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push('Date must look like YYYY-MM-DD.');
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });

  try {
    const result = await exec(
      `INSERT INTO transactions (user_id, amount, type, category, note, occurred_on)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [session.uid, amount, type, category, note || null, date]
    );
    const [row] = await query(`SELECT * FROM transactions WHERE id = ?`, [result.insertId]);
    return res.status(201).json({ transaction: shapeTx(row) });
  } catch (err) {
    console.error('transaction create:', err.message);
    return res.status(500).json({ error: 'Could not save that transaction.' });
  }
}
