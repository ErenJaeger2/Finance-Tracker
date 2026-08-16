import { query, exec, readBody, methodGuard, str, EMAIL_RE, publicUser, isDuplicateKeyError } from '../_lib/db.js';
import { hashPassword, createSession, setSessionCookie } from '../_lib/auth.js';

export default async function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;

  const body = readBody(req);
  if (!body) return res.status(400).json({ error: 'Malformed request.' });

  const firstName = str(body.firstName || body.first_name);
  const lastName  = str(body.lastName || body.last_name);
  const email     = str(body.email).toLowerCase();
  const password  = typeof body.password === 'string' ? body.password : '';

  const errors = [];
  if (firstName.length < 2) errors.push('First name is required.');
  if (lastName.length  < 2) errors.push('Last name is required.');
  if (!EMAIL_RE.test(email)) errors.push('A valid email address is required.');
  if (password.length < 8) errors.push('Password must be at least 8 characters.');
  if (firstName.length > 100 || lastName.length > 100 || email.length > 255) {
    errors.push('One of those fields is too long.');
  }
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });

  try {
    const passwordHash = await hashPassword(password);
    const result = await exec(
      `INSERT INTO users (first_name, last_name, email, password_hash) VALUES (?, ?, ?, ?)`,
      [firstName, lastName, email, passwordHash]
    );
    const userId = result.insertId;
    const [user] = await query(
      `SELECT id, first_name, last_name, email FROM users WHERE id = ?`,
      [userId]
    );

    setSessionCookie(res, createSession({ id: userId }, process.env.SESSION_SECRET));
    return res.status(201).json({ user: publicUser(user) });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return res.status(409).json({ error: 'An account with that email already exists.' });
    }
    console.error('signup:', err.message);
    return res.status(500).json({ error: 'Could not create your account.' });
  }
}
