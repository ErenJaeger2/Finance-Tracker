import { query, readBody, methodGuard, str, publicUser } from '../_lib/db.js';
import { verifyPassword, createSession, setSessionCookie } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;

  const body = readBody(req);
  if (!body) return res.status(400).json({ error: 'Malformed request.' });

  const email    = str(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  try {
    const [user] = await query(
      `SELECT id, first_name, last_name, email, password_hash FROM users WHERE email = ? LIMIT 1`,
      [email]
    );
    // Same message and comparable work whether or not the account exists, so
    // this endpoint can't be used to discover which emails are registered.
    const ok = user ? await verifyPassword(password, user.password_hash) : false;
    if (!ok) return res.status(401).json({ error: 'Email or password is incorrect.' });

    setSessionCookie(res, createSession({ id: user.id }, process.env.SESSION_SECRET));
    return res.status(200).json({ user: publicUser(user) });
  } catch (err) {
    console.error('login:', err.message);
    return res.status(500).json({ error: 'Could not sign you in.' });
  }
}
