import { methodGuard } from '../_lib/db.js';
import { clearSessionCookie } from '../_lib/auth.js';

export default function handler(req, res) {
  if (!methodGuard(req, res, 'POST')) return;
  clearSessionCookie(res);
  return res.status(200).json({ ok: true });
}
