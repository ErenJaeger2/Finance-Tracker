/* Finance Tracker — dashboard logic.
   Everything on this page comes from the API. The old version hardcoded
   "Good morning, Tola!" and $23,627.00 into the markup. */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Escape anything user-entered before it reaches innerHTML. */
const esc = (v = '') => String(v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const CATEGORIES = {
  income:  ['Salary', 'Freelance', 'Gift', 'Investment', 'Refund', 'Other'],
  expense: ['Groceries', 'Transport', 'Rent', 'Utilities', 'Data & Airtime',
            'Eating Out', 'Health', 'Education', 'Shopping', 'Other'],
};

const ICONS = {
  Salary:'💼', Freelance:'🧾', Gift:'🎁', Investment:'📈', Refund:'↩️',
  Groceries:'🛒', Transport:'🚌', Rent:'🏠', Utilities:'💡', 'Data & Airtime':'📱',
  'Eating Out':'🍽️', Health:'🏥', Education:'🎓', Shopping:'🛍️', Other:'•',
};

const PALETTE = ['#2A71D0','#33CC99','#FFB454','#FF6B6B','#A78BFA','#4A8BE8','#22D3EE','#F472B6'];

const money = n => '₦' + Math.abs(Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const initials = (f = '', l = '') => ((f[0] || '') + (l[0] || '')).toUpperCase();

/** Single place that talks to the API. */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await res.json(); } catch { /* no body is fine */ }
  if (!res.ok) {
    const err = new Error(data.error || 'Something went wrong.');
    err.status = res.status;
    throw err;
  }
  return data;
}

let lineChart, donutChart;

document.addEventListener('DOMContentLoaded', init);

async function init() {
  let me;
  try {
    me = (await api('/api/auth/me')).user;
  } catch {
    location.href = '/login';       // not signed in
    return;
  }

  $('#greeting').textContent = `${greetingFor(new Date())}, ${me.firstName}`;
  $('#avatar').textContent = initials(me.firstName, me.lastName);

  $('#burger')?.addEventListener('click', () => $('#nav-links').classList.toggle('open'));
  $('#logout')?.addEventListener('click', async e => {
    e.preventDefault();
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    location.href = '/login';
  });

  wireModal();
  await refresh();
}

function greetingFor(d) {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

async function refresh() {
  const [summary, txs, budgets] = await Promise.all([
    api('/api/transactions/summary'),
    api('/api/transactions'),
    api('/api/budgets'),
  ]);
  renderStats(summary);
  renderTrend(summary.monthly);
  renderBreakdown(summary.byCategory);
  renderTransactions(txs.transactions);
  renderBudgets(budgets.budgets);
}

// ── Stats ────────────────────────────────────────────────────
function renderStats(s) {
  $('#stat-balance').textContent = money(s.balance);
  $('#stat-income').textContent  = money(s.income);
  $('#stat-expense').textContent = money(s.expense);

  const rate = s.income > 0 ? Math.round(((s.income - s.expense) / s.income) * 100) : 0;
  $('#stat-rate').textContent = `${rate}%`;
  $('#stat-rate-foot').textContent =
    s.income > 0 ? (rate >= 0 ? 'of income kept' : 'spending over income') : 'add income to see this';
  $('#balance-foot').textContent = s.balance >= 0 ? 'across all time' : 'you are in deficit';
}

// ── Charts ───────────────────────────────────────────────────
function renderTrend(monthly) {
  const el = $('#lineChart');
  if (!el) return;

  if (!monthly.length) {
    el.closest('.card').querySelector('.chart-wrap').innerHTML =
      '<div class="empty"><div class="big">📈</div><h3>No history yet</h3><p>Your income and spending will chart here.</p></div>';
    return;
  }

  const labels = monthly.map(m => {
    const [y, mo] = m.month.split('-');
    return new Date(y, mo - 1).toLocaleDateString(undefined, { month: 'short' });
  });

  lineChart?.destroy();
  lineChart = new Chart(el.getContext('2d'), {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Income',  data: monthly.map(m => m.income),
          borderColor: '#33CC99', backgroundColor: 'rgba(51,204,153,.12)',
          fill: true, tension: .35, borderWidth: 2, pointRadius: 3 },
        { label: 'Spending', data: monthly.map(m => m.expense),
          borderColor: '#FF6B6B', backgroundColor: 'rgba(255,107,107,.10)',
          fill: true, tension: .35, borderWidth: 2, pointRadius: 3 },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { labels: { color: '#8B94A7', usePointStyle: true, boxWidth: 8, font: { size: 11 } } },
        tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.parsed.y)}` } },
      },
      scales: {
        x: { grid: { color: '#262C38' }, ticks: { color: '#5A6376', font: { size: 11 } } },
        y: { grid: { color: '#262C38' }, ticks: { color: '#5A6376', font: { size: 11 },
             callback: v => '₦' + (v >= 1000 ? (v / 1000) + 'k' : v) } },
      },
    },
  });
}

function renderBreakdown(byCategory) {
  const el = $('#donutChart');
  const legend = $('#legend');
  if (!el) return;

  if (!byCategory.length) {
    el.closest('.chart-wrap').innerHTML =
      '<div class="empty"><div class="big">🍩</div><h3>Nothing spent yet</h3><p>Categories appear once you log an expense.</p></div>';
    legend.innerHTML = '';
    return;
  }

  donutChart?.destroy();
  donutChart = new Chart(el.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels: byCategory.map(c => c.category),
      datasets: [{
        data: byCategory.map(c => c.total),
        backgroundColor: byCategory.map((_, i) => PALETTE[i % PALETTE.length]),
        borderColor: '#161A22', borderWidth: 3,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '68%',
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: c => `${c.label}: ${money(c.parsed)}` } },
      },
    },
  });

  const total = byCategory.reduce((s, c) => s + c.total, 0);
  legend.innerHTML = byCategory.map((c, i) => `
    <li>
      <span class="dot" style="background:${PALETTE[i % PALETTE.length]}"></span>
      <span class="name">${esc(c.category)}</span>
      <span class="val num">${money(c.total)}</span>
      <span class="name" style="flex:0">${total ? Math.round((c.total / total) * 100) : 0}%</span>
    </li>`).join('');
}

// ── Transactions ─────────────────────────────────────────────
function renderTransactions(list) {
  const box = $('#tx-list');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><div class="big">🧾</div>
      <h3>No transactions yet</h3><p>Add your first one to get started.</p></div>`;
    return;
  }

  box.innerHTML = list.slice(0, 12).map(t => `
    <div class="tx ${t.type}">
      <div class="tx-icon">${ICONS[t.category] || '•'}</div>
      <div>
        <div class="tx-cat">${esc(t.category)}</div>
        <div class="tx-meta">${esc(t.note || t.type)} · ${fmtDate(t.date)}</div>
      </div>
      <div class="tx-amt num">${t.type === 'income' ? '+' : '−'}${money(t.amount)}</div>
      <button class="icon-btn" data-del="${t.id}" aria-label="Delete transaction">✕</button>
    </div>`).join('');

  $$('[data-del]', box).forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await api(`/api/transactions/${btn.dataset.del}`, { method: 'DELETE' });
        await refresh();
      } catch (err) {
        alert(err.message);
        btn.disabled = false;
      }
    });
  });
}

const fmtDate = iso =>
  new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

// ── Budgets ──────────────────────────────────────────────────
function renderBudgets(list) {
  const box = $('#budget-list');
  if (!list.length) {
    box.innerHTML = `<div class="empty"><div class="big">🎯</div>
      <h3>No budgets set</h3><p>Set one to track spending against a limit.</p></div>`;
    return;
  }

  box.innerHTML = list.map(b => {
    const pct = b.amount > 0 ? Math.min((b.spent / b.amount) * 100, 100) : 0;
    const cls = b.spent > b.amount ? 'over' : pct >= 80 ? 'warn' : '';
    return `
      <div class="budget">
        <div class="budget-top">
          <span class="budget-name">${ICONS[b.category] || '•'} ${esc(b.category)}</span>
          <span class="budget-fig num">${money(b.spent)} / ${money(b.amount)}</span>
        </div>
        <div class="bar ${cls}"><span style="width:${pct}%"></span></div>
      </div>`;
  }).join('');
}

// ── Add-transaction modal ────────────────────────────────────
function wireModal() {
  const modal   = $('#modal');
  const form    = $('#tx-form');
  const alertEl = $('#tx-alert');
  const catSel  = $('#tx-category');

  const currentType = () => ($('#type-income').checked ? 'income' : 'expense');

  function fillCategories() {
    catSel.innerHTML = CATEGORIES[currentType()]
      .map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
  }
  $$('input[name="type"]').forEach(r => r.addEventListener('change', fillCategories));

  const open = () => {
    fillCategories();
    $('#tx-date').value = new Date().toISOString().slice(0, 10);
    modal.hidden = false;
    $('#tx-amount').focus();
  };
  const close = () => {
    modal.hidden = true;
    form.reset();
    alertEl.className = 'alert';
    $$('.field.bad', form).forEach(f => f.classList.remove('bad'));
  };

  $('#add-btn').addEventListener('click', open);
  $('#add-btn-2')?.addEventListener('click', open);
  $('#modal-close').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    alertEl.className = 'alert';
    $$('.field.bad', form).forEach(f => f.classList.remove('bad'));

    const amount = Number($('#tx-amount').value);
    if (!Number.isFinite(amount) || amount <= 0) {
      $('#tx-amount').closest('.field').classList.add('bad');
      return;
    }

    const btn = $('#tx-submit');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      await api('/api/transactions', {
        method: 'POST',
        body: {
          amount,
          type: currentType(),
          category: catSel.value,
          note: $('#tx-note').value,
          date: $('#tx-date').value,
        },
      });
      close();
      await refresh();
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'alert alert-bad on';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Add transaction';
    }
  });
}
