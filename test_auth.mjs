import {
  hashPassword, verifyPassword, createSession, readSession, parseCookies,
} from '/home/claude/ft2v/api/_lib/auth.js';

let pass = 0, fail = 0;
const check = (label, cond) => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`);
};

// ── passwords
const hash = await hashPassword('correct horse battery');
check('hash is scrypt-formatted with salt', /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(hash));
check('correct password verifies', await verifyPassword('correct horse battery', hash));
check('wrong password rejected', !(await verifyPassword('wrong horse battery', hash)));
check('empty password rejected', !(await verifyPassword('', hash)));

const hash2 = await hashPassword('correct horse battery');
check('same password yields different hash (unique salt)', hash !== hash2);
check('both hashes still verify', await verifyPassword('correct horse battery', hash2));

check('garbage stored value rejected', !(await verifyPassword('x', 'not-a-hash')));
check('null stored value rejected', !(await verifyPassword('x', null)));
check('md5-style value rejected', !(await verifyPassword('x', 'md5$abc$def')));

// ── sessions
const SECRET = 'test-secret-value';
const token = createSession({ id: 42, role: 'doctor' }, SECRET);
const session = readSession(token, SECRET);
check('session round-trips uid', session?.uid === 42);
check('session round-trips role', session?.role === 'doctor');

check('wrong secret rejected', readSession(token, 'other-secret') === null);
check('empty token rejected', readSession('', SECRET) === null);
check('null token rejected', readSession(null, SECRET) === null);
check('malformed token rejected', readSession('abc', SECRET) === null);

// tampering: escalate role to doctor and re-sign with the original signature
const [payload, sig] = token.split('.');
const forgedPayload = Buffer.from(
  JSON.stringify({ uid: 1, role: 'doctor', exp: Date.now() + 100000 })
).toString('base64url');
check('forged payload with old signature rejected',
  readSession(`${forgedPayload}.${sig}`, SECRET) === null);

// flipped signature byte
const flipped = Buffer.from(sig, 'base64url');
flipped[0] ^= 0xff;
check('flipped signature byte rejected',
  readSession(`${payload}.${flipped.toString('base64url')}`, SECRET) === null);

// truncated signature (length mismatch path)
check('truncated signature rejected',
  readSession(`${payload}.${sig.slice(0, 10)}`, SECRET) === null);

// expiry
const expiredPayload = Buffer.from(
  JSON.stringify({ uid: 5, role: 'patient', exp: Date.now() - 1000 })
).toString('base64url');
const { createHmac } = await import('node:crypto');
const validSigForExpired = createHmac('sha256', SECRET).update(expiredPayload).digest().toString('base64url');
check('correctly signed but expired token rejected',
  readSession(`${expiredPayload}.${validSigForExpired}`, SECRET) === null);

// ── cookies
const cookies = parseCookies({ headers: { cookie: 'a=1; telemed_session=xyz%3D; b=2' } });
check('cookie parsed and url-decoded', cookies.telemed_session === 'xyz=');
check('no cookie header is safe', Object.keys(parseCookies({ headers: {} })).length === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
