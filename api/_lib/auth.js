import {
  scrypt, randomBytes, timingSafeEqual, createHmac,
} from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);

const KEYLEN = 64;
const SESSION_DAYS = 7;
export const COOKIE_NAME = 'telemed_session';

// ── Passwords ────────────────────────────────────────────────
// scrypt is deliberately slow and memory-hard, which is what you want against
// offline cracking. Each user gets their own salt, stored alongside the hash.

export async function hashPassword(plain) {
  const salt = randomBytes(16).toString('hex');
  const derived = await scryptAsync(plain, salt, KEYLEN);
  return `scrypt$${salt}$${derived.toString('hex')}`;
}

export async function verifyPassword(plain, stored) {
  try {
    const [scheme, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;

    const derived = await scryptAsync(plain, salt, KEYLEN);
    const expected = Buffer.from(hash, 'hex');

    // Length must match before timingSafeEqual, which throws on mismatch.
    if (expected.length !== derived.length) return false;
    return timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}

// ── Sessions ─────────────────────────────────────────────────
// A compact signed token: base64url(payload).base64url(hmac). The payload is
// readable but not forgeable, which is all a session identifier needs to be.

function b64url(buf) {
  return Buffer.from(buf).toString('base64url');
}

function sign(data, secret) {
  return createHmac('sha256', secret).update(data).digest();
}

export function createSession(user, secret) {
  const payload = b64url(JSON.stringify({
    uid: user.id,
    role: user.role,
    exp: Date.now() + SESSION_DAYS * 86400_000,
  }));
  return `${payload}.${b64url(sign(payload, secret))}`;
}

export function readSession(token, secret) {
  if (!token || typeof token !== 'string') return null;

  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;

  const expected = sign(payload, secret);
  const given = Buffer.from(signature, 'base64url');
  if (expected.length !== given.length) return null;
  if (!timingSafeEqual(expected, given)) return null;

  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

// ── Cookies ──────────────────────────────────────────────────

export function parseCookies(req) {
  const header = req.headers?.cookie;
  if (!header) return {};
  return Object.fromEntries(
    header.split(';').map(part => {
      const i = part.indexOf('=');
      return i < 0
        ? [part.trim(), '']
        : [part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim())];
    })
  );
}

export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}`);
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie',
    `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`);
}

// ── Guard ────────────────────────────────────────────────────
// Returns the session, or null after having already sent a 401. Every protected
// route re-checks the role server-side; the client is never trusted for it.

export function requireAuth(req, res, role = null) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    res.status(500).json({ error: 'Server is missing SESSION_SECRET.' });
    return null;
  }

  const session = readSession(parseCookies(req)[COOKIE_NAME], secret);
  if (!session) {
    res.status(401).json({ error: 'Please sign in.' });
    return null;
  }
  if (role && session.role !== role) {
    res.status(403).json({ error: 'You do not have access to this.' });
    return null;
  }
  return session;
}
