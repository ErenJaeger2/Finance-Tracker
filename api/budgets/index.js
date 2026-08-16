import { query, exec, readBody, methodGuard, str } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET', 'POST')) return;
  const session = requireAuth(req, res);
  if (!session) return;

  return req.method === 'GET' ? list(req, res, session) : upsert(req, res, session);
}

// Each budget comes back with what has actually been spent against it this
// month, so the client never has to work that out itself.
async function list(req, res, session) {
  try {
    const rows = await query(
      `SELECT b.id, b.category, b.amount,
              COALESCE((
                SELECT SUM(t.amount) FROM transactions t
                WHERE t.user_id = b.user_id
                  AND t.category = b.category
                  AND t.type = 'expense'
                  AND DATE_FORMAT(t.occurred_on, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')
              ), 0) AS spent
       FROM budgets b WHERE b.user_id = ? ORDER BY b.category`,
      [session.uid]
    );
    return res.status(200).json({
      budgets: rows.map(r => ({
        id: r.id, category: r.category, amount: Number(r.amount), spent: Number(r.spent),
      })),
    });
  } catch (err) {
    console.error('budgets list:', err.message);
    return res.status(500).json({ error: 'Could not load your budgets.' });
  }
}

async function upsert(req, res, session) {
  const body = readBody(req);
  if (!body) return res.status(400).json({ error: 'Malformed request.' });

  const amount   = Number(body.amount);
  const category = str(body.category);

  if (!Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Enter a budget greater than zero.' });
  }
  if (!category) return res.status(400).json({ error: 'Pick a category.' });

  try {
    // One budget per category per user. Setting it again updates the amount
    // rather than stacking a duplicate row.
    await exec(
      `INSERT INTO budgets (user_id, category, amount) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE amount = VALUES(amount)`,
      [session.uid, category, amount]
    );
    return res.status(201).json({ ok: true });
  } catch (err) {
    console.error('budget upsert:', err.message);
    return res.status(500).json({ error: 'Could not save that budget.' });
  }
}
