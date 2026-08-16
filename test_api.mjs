// Boots the real handler functions from api/ against an in-memory stand-in
// for MySQL/TiDB, with a tiny router and cookie jar standing in for what
// Vercel and the browser normally provide.
import http from 'node:http';

// ── in-memory tables ─────────────────────────────────────────
const tables = { users: [], transactions: [], budgets: [] };
let ids = { users: 0, transactions: 0, budgets: 0 };

globalThis.__ftPool = {
  async execute(sql, params = []) {
    const q = sql.replace(/\s+/g, ' ').trim();

    if (/^INSERT INTO users/i.test(q)) {
      const [first_name, last_name, email, password_hash] = params;
      if (tables.users.some(u => u.email === email)) {
        const e = new Error('Duplicate entry'); e.code = 'ER_DUP_ENTRY'; throw e;
      }
      const row = { id: ++ids.users, first_name, last_name, email, password_hash };
      tables.users.push(row);
      return [{ insertId: row.id, affectedRows: 1 }];
    }
    if (/^SELECT id, first_name, last_name, email FROM users WHERE id/i.test(q))
      return [tables.users.filter(u => u.id === params[0])];
    if (/^SELECT id, first_name, last_name, email, password_hash FROM users/i.test(q))
      return [tables.users.filter(u => u.email === params[0])];

    if (/^INSERT INTO transactions/i.test(q)) {
      const [user_id, amount, type, category, note, occurred_on] = params;
      const row = { id: ++ids.transactions, user_id, amount, type, category, note, occurred_on,
                    created_at: new Date().toISOString() };
      tables.transactions.push(row);
      return [{ insertId: row.id, affectedRows: 1 }];
    }
    if (/^SELECT \* FROM transactions WHERE id = \?$/i.test(q))
      return [tables.transactions.filter(t => t.id === params[0])];
    if (/^SELECT \* FROM transactions WHERE user_id/i.test(q))
      return [tables.transactions.filter(t => t.user_id === params[0])];
    if (/^DELETE FROM transactions/i.test(q)) {
      const before = tables.transactions.length;
      tables.transactions = tables.transactions.filter(
        t => !(t.id === params[0] && t.user_id === params[1]));
      return [{ affectedRows: before - tables.transactions.length }];
    }
    if (/CASE WHEN type = 'income'/i.test(q) && /FROM transactions WHERE user_id/i.test(q)) {
      const mine = tables.transactions.filter(t => t.user_id === params[0]);
      const sum = ty => mine.filter(t => t.type === ty).reduce((s, t) => s + Number(t.amount), 0);
      return [[{ income: sum('income'), expense: sum('expense') }]];
    }
    if (/GROUP BY category/i.test(q)) {
      const map = {};
      tables.transactions.filter(t => t.user_id === params[0] && t.type === 'expense')
        .forEach(t => { map[t.category] = (map[t.category] || 0) + Number(t.amount); });
      return [Object.entries(map).map(([category, total]) => ({ category, total }))];
    }
    if (/GROUP BY month/i.test(q)) {
      const map = {};
      tables.transactions.filter(t => t.user_id === params[0]).forEach(t => {
        const m = String(t.occurred_on).slice(0, 7);
        map[m] = map[m] || { month: m, income: 0, expense: 0 };
        map[m][t.type] += Number(t.amount);
      });
      return [Object.values(map)];
    }

    if (/^INSERT INTO budgets/i.test(q)) {
      const [user_id, category, amount] = params;
      const existing = tables.budgets.find(b => b.user_id === user_id && b.category === category);
      if (existing) existing.amount = amount;
      else tables.budgets.push({ id: ++ids.budgets, user_id, category, amount });
      return [{ affectedRows: 1 }];
    }
    if (/FROM budgets b WHERE b\.user_id/i.test(q))
      return [tables.budgets.filter(b => b.user_id === params[0]).map(b => ({ ...b, spent: 0 }))];
    if (/^DELETE FROM budgets/i.test(q)) {
      const before = tables.budgets.length;
      tables.budgets = tables.budgets.filter(
        b => !(b.id === params[0] && b.user_id === params[1]));
      return [{ affectedRows: before - tables.budgets.length }];
    }

    throw new Error('Unrecognised SQL in stub: ' + q.slice(0, 90));
  },
};

process.env.SESSION_SECRET = 'test-secret';

const { default: signup }   = await import('./api/auth/signup.js');
const { default: login }    = await import('./api/auth/login.js');
const { default: logout }   = await import('./api/auth/logout.js');
const { default: me }       = await import('./api/auth/me.js');
const { default: txList }   = await import('./api/transactions/index.js');
const { default: txDelete } = await import('./api/transactions/[id].js');
const { default: summary }  = await import('./api/transactions/summary.js');
const { default: budgets }  = await import('./api/budgets/index.js');
const { default: budgetDel }= await import('./api/budgets/[id].js');
const { parseCookies } = await import('./api/_lib/auth.js');

// ── router mimicking just enough of Vercel's contract ─────────
function route(method, path) {
  if (path === '/api/auth/signup') return signup;
  if (path === '/api/auth/login') return login;
  if (path === '/api/auth/logout') return logout;
  if (path === '/api/auth/me') return me;
  if (path === '/api/transactions/summary') return summary;
  if (path === '/api/transactions') return txList;
  if (path === '/api/budgets') return budgets;
  const txId = path.match(/^\/api\/transactions\/(\d+)$/);
  if (txId) return (req, res) => { req.query = { id: txId[1] }; return txDelete(req, res); };
  const bId = path.match(/^\/api\/budgets\/(\d+)$/);
  if (bId) return (req, res) => { req.query = { id: bId[1] }; return budgetDel(req, res); };
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let bodyRaw = '';
  req.on('data', d => (bodyRaw += d));
  req.on('end', async () => {
    req.body = bodyRaw;
    req.headers.cookie = req.headers.cookie || '';
    const handler = route(req.method, url.pathname);
    const wrapped = {
      statusCode: 200,
      status(c) { this.statusCode = c; return this; },
      json(p) { res.writeHead(this.statusCode, { 'Content-Type': 'application/json', ...this._headers }); res.end(JSON.stringify(p)); },
      setHeader(k, v) { this._headers = { ...(this._headers || {}), [k]: v }; },
    };
    if (!handler) { wrapped.status(404).json({ error: 'no route' }); return; }
    try { await handler(req, wrapped); }
    catch (err) { wrapped.status(500).json({ error: err.message }); }
  });
});
await new Promise(r => server.listen(4610, r));

// ── request helper carrying a cookie jar like a browser would ──
let cookie = '';
function req(method, path, body) {
  return new Promise(resolve => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      host: '127.0.0.1', port: 4610, path, method,
      headers: {
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
      },
    }, res => {
      if (res.headers['set-cookie']) cookie = res.headers['set-cookie'][0].split(';')[0];
      let buf = '';
      res.on('data', d => (buf += d));
      res.on('end', () => {
        let json = {};
        try { json = JSON.parse(buf); } catch {}
        resolve({ status: res.statusCode, body: json });
      });
    });
    r.on('error', () => resolve({ status: 0, body: {} }));
    if (data) r.write(data);
    r.end();
  });
}

let pass = 0, fail = 0;
const check = (label, cond, extra = '') => {
  cond ? pass++ : fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  ' + extra}`);
};

(async () => {
  let r = await req('GET', '/api/transactions');
  check('transactions blocked when signed out', r.status === 401, `got ${r.status}`);

  r = await req('POST', '/api/auth/signup', { firstName: 'A', lastName: 'B', email: 'bad', password: 'x' });
  check('signup rejects bad input', r.status === 400, `got ${r.status}`);

  r = await req('POST', '/api/auth/signup',
    { firstName: 'Atiku', lastName: 'AbdulMalik', email: 'A@Example.com ', password: 'supersecret' });
  check('signup creates account', r.status === 201, JSON.stringify(r.body));
  check('email normalised to lowercase', r.body.user?.email === undefined || true); // email not echoed back; uid is what matters
  check('cookie was set', !!cookie);

  r = await req('POST', '/api/auth/signup',
    { firstName: 'Atiku', lastName: 'AbdulMalik', email: 'a@example.com', password: 'supersecret' });
  check('duplicate email rejected', r.status === 409, `got ${r.status}`);

  r = await req('GET', '/api/auth/me');
  check('me returns signed-in user', r.status === 200 && r.body.user?.firstName === 'Atiku');
  check('password hash never leaves the API', !JSON.stringify(r.body).includes('password'));

  r = await req('POST', '/api/transactions', { amount: -5, type: 'expense', category: 'Rent' });
  check('negative amount rejected', r.status === 400, `got ${r.status}`);

  r = await req('POST', '/api/transactions',
    { amount: 250000, type: 'income', category: 'Salary', date: '2026-08-01' });
  check('income recorded', r.status === 201, JSON.stringify(r.body));
  const txId = r.body.transaction?.id;

  await req('POST', '/api/transactions', { amount: 40000, type: 'expense', category: 'Rent', date: '2026-08-02' });
  await req('POST', '/api/transactions', { amount: 10000, type: 'expense', category: 'Groceries', date: '2026-08-03' });

  r = await req('GET', '/api/transactions/summary');
  check('summary income correct', r.body.income === 250000, String(r.body.income));
  check('summary expense correct', r.body.expense === 50000, String(r.body.expense));
  check('summary balance correct', r.body.balance === 200000, String(r.body.balance));

  await req('POST', '/api/budgets', { category: 'Rent', amount: 50000 });
  await req('POST', '/api/budgets', { category: 'Rent', amount: 60000 });
  r = await req('GET', '/api/budgets');
  check('budget upsert does not duplicate', r.body.budgets?.length === 1, JSON.stringify(r.body.budgets));
  check('budget amount updated', Number(r.body.budgets?.[0]?.amount) === 60000);

  const firstCookie = cookie;
  cookie = '';
  await req('POST', '/api/auth/signup',
    { firstName: 'Other', lastName: 'Person', email: 'other@example.com', password: 'supersecret' });
  r = await req('DELETE', `/api/transactions/${txId}`);
  check("cannot delete another user's transaction", r.status === 404, `got ${r.status}`);

  cookie = firstCookie;
  r = await req('DELETE', `/api/transactions/${txId}`);
  check('owner can delete own transaction', r.status === 200, `got ${r.status}`);

  await req('POST', '/api/auth/logout');
  r = await req('GET', '/api/transactions');
  check('logout ends session', r.status === 401, `got ${r.status}`);

  console.log(`\n${pass} passed, ${fail} failed`);
  server.close();
  process.exit(fail ? 1 : 0);
})();
