import { query, methodGuard, publicUser } from '../_lib/db.js';
import { requireAuth } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'GET')) return;
  const session = requireAuth(req, res);
  if (!session) return;

  try {
    const [user] = await query(
      `SELECT id, first_name, last_name, email FROM users WHERE id = ? LIMIT 1`,
      [session.uid]
    );
    if (!user) return res.status(401).json({ error: 'Please sign in.' });
    return res.status(200).json({ user: publicUser(user) });
  } catch (err) {
    console.error('me:', err.message);
    return res.status(500).json({ error: 'Could not load your account.' });
  }
}
