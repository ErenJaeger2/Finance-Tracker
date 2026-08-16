import { exec, methodGuard } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'DELETE')) return;
  const session = requireAuth(req, res);
  if (!session) return;

  const id = Number.parseInt(req.query?.id, 10);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ error: 'Unknown transaction.' });
  }

  try {
    // user_id is in the WHERE clause, so one person cannot delete another's
    // row by guessing an id.
    const result = await exec(
      'DELETE FROM transactions WHERE id = ? AND user_id = ?',
      [id, session.uid]
    );
    if (!result.affectedRows) return res.status(404).json({ error: 'Transaction not found.' });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('transaction delete:', err.message);
    return res.status(500).json({ error: 'Could not delete that transaction.' });
  }
}
