# Finance Tracker

Log income and expenses, categorise them, set monthly budgets, and see where the
money actually goes.

Originally built by a team of three at the Power Learn Project software engineering
bootcamp as an always-on Express app against local MySQL. This version is a
deployment rebuild: same data model, moved onto Vercel serverless functions and
TiDB Cloud so it runs as a live, clickable link rather than only on `localhost`.

---

## What changed from the local version

The local build used `express-session` with a MySQL-backed session store, which
needs a long-running server process. Vercel serverless functions don't keep one
alive between requests, so that approach doesn't fit.

Auth here instead uses the same pattern as this developer's other serverless
project ([Telemed](https://telemed-snowy.vercel.app)): passwords hashed with
`scrypt`, sessions as HMAC-signed tokens in an `HttpOnly` cookie, no session table
at all. `api/_lib/auth.js` is reused unchanged between the two projects.

One consequence worth stating plainly: **this is a different auth system**, so
accounts created against the old local MySQL database do not carry over. Anyone
using this needs to sign up again.

---

## Stack

| Layer    | Choice |
| -------- | ------ |
| Frontend | HTML, CSS, vanilla JavaScript. Chart.js for the graphs |
| API      | Vercel Serverless Functions (Node, ESM) |
| Database | TiDB Cloud (MySQL-compatible), via `mysql2/promise` |
| Auth     | `node:crypto` only — scrypt + HMAC-signed cookies, no library |

---

## Structure

```
finance-tracker/
├── index.html          dashboard
├── login.html
├── signup.html
├── styles.css
├── main.js              dashboard logic, charts, add-transaction modal
├── auth.js              shared login/signup form handling
├── assets/
│   └── Fin-tracker.webp
├── api/
│   ├── _lib/
│   │   ├── auth.js       hashing, session tokens, cookies, route guard
│   │   └── db.js         connection, query helpers, response shaping
│   ├── auth/
│   │   ├── signup.js     POST
│   │   ├── login.js      POST
│   │   ├── logout.js     POST
│   │   └── me.js         GET
│   ├── transactions/
│   │   ├── index.js      GET list  |  POST create
│   │   ├── [id].js       DELETE
│   │   └── summary.js    GET totals, category split, six-month trend
│   └── budgets/
│       ├── index.js      GET list  |  POST create-or-update
│       └── [id].js       DELETE
├── schema.sql
├── vercel.json           clean URLs for /login and /signup
└── package.json
```

`vercel.json` maps `/login` and `/signup` to their `.html` files, since Vercel's
static host serves files by their literal path and the old Express `sendFile()`
routes for those clean URLs don't exist anymore.

---

## API

| Method   | Endpoint                     | Description |
| -------- | ----------------------------- | ----------- |
| `POST`   | `/api/auth/signup`            | Create an account and start a session |
| `POST`   | `/api/auth/login`             | Sign in |
| `POST`   | `/api/auth/logout`            | End the session |
| `GET`    | `/api/auth/me`                | Current user |
| `GET`    | `/api/transactions`           | List transactions |
| `POST`   | `/api/transactions`           | Add a transaction |
| `DELETE` | `/api/transactions/:id`       | Delete one of your own |
| `GET`    | `/api/transactions/summary`   | Totals, category split, six-month trend |
| `GET`    | `/api/budgets`                | Budgets, with this month's spend against each |
| `POST`   | `/api/budgets`                | Create or update a budget |
| `DELETE` | `/api/budgets/:id`            | Delete a budget |

Everything except signup and login requires a valid session cookie. Ownership is
checked in the SQL `WHERE` clause on every write, so changing an id in a request
reaches nothing that belongs to someone else.

---

## Environment variables

Set locally in `.env`, and in Vercel's Project Settings → Environment Variables
for the live deployment.

| Variable         | Example |
| ---------------- | ------- |
| `DATABASE_URL`   | `mysql://user:pass@gateway01.region.prod.aws.tidbcloud.com:4000/finance_tracker` |
| `SESSION_SECRET` | any long random string |

---

## Setting up

**1. TiDB Cloud** — create a Serverless cluster (or reuse an existing one; TiDB
Cloud supports multiple databases per cluster). Open the SQL Editor and run
`schema.sql`.

**2. Local run**
```bash
npm install
cp .env.example .env      # fill in DATABASE_URL and SESSION_SECRET
vercel dev
```
`vercel dev` is needed rather than a plain static server, since the frontend
calls `/api/...` on the same origin.

**3. Tests**
```bash
node test_auth.mjs   # hashing, sessions, forged/expired tokens
node test_api.mjs    # every route, against a mocked database
```

**4. Deploy**
```bash
vercel --prod
```
Then add the two environment variables in the Vercel dashboard and redeploy so
the live site picks them up.

---

## Not done yet

- Editing a transaction — only add and delete
- Exporting to CSV
- Recurring transactions
- Multi-currency; amounts are naira

MIT licensed. Built at Power Learn Project by a team of three; this deployment
by [Atiku AbdulMalik](https://atiku-abdulmalik-portfolio.vercel.app).
