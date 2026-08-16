import { query, methodGuard } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

// Totals are computed in SQL rather than by pulling every row into the
// function and summing in JavaScript.
export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  const session = requireAuth(req, res);
  if (!session) return;
  const userId = session.uid;

  try {
    const [totals] = await query(
      `SELECT
         COALESCE(SUM(CASE WHEN type = 'income'  THEN amount END), 0) AS income,
         COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense
       FROM transactions WHERE user_id = ?`,
      [userId]
    );

    const byCategory = await query(
      `SELECT category, SUM(amount) AS total
       FROM transactions WHERE user_id = ? AND type = 'expense'
       GROUP BY category ORDER BY total DESC LIMIT 8`,
      [userId]
    );

    const monthly = await query(
      `SELECT DATE_FORMAT(occurred_on, '%Y-%m') AS month,
              COALESCE(SUM(CASE WHEN type = 'income'  THEN amount END), 0) AS income,
              COALESCE(SUM(CASE WHEN type = 'expense' THEN amount END), 0) AS expense
       FROM transactions
       WHERE user_id = ? AND occurred_on >= DATE_SUB(CURDATE(), INTERVAL 6 MONTH)
       GROUP BY month ORDER BY month ASC`,
      [userId]
    );

    const income  = Number(totals.income);
    const expense = Number(totals.expense);

    return res.status(200).json({
      income,
      expense,
      balance: income - expense,
      byCategory: byCategory.map(r => ({ category: r.category, total: Number(r.total) })),
      monthly: monthly.map(r => ({
        month: r.month,
        income: Number(r.income),
        expense: Number(r.expense),
      })),
    });
  } catch (err) {
    console.error('summary:', err.message);
    return res.status(500).json({ error: 'Could not load your summary.' });
  }
}
