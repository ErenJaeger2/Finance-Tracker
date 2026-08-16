/* Shared logic for the login and signup pages. The original forms had no name
   attributes, no action and no handler, so nothing was ever submitted. */

const $ = s => document.querySelector(s);

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await res.json(); } catch { /* no body is fine */ }
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function fail(input, on = true) {
  input.closest('.field')?.classList.toggle('bad', on);
}

document.addEventListener('DOMContentLoaded', () => {
  const form = $('#auth-form');
  if (!form) return;

  const alertEl = $('#auth-alert');
  const submit  = $('#auth-submit');
  const isSignup = form.dataset.mode === 'signup';

  form.addEventListener('submit', async e => {
    e.preventDefault();
    alertEl.className = 'alert';
    [...form.querySelectorAll('.field')].forEach(f => f.classList.remove('bad'));

    const email    = $('#email').value.trim();
    const password = $('#password').value;
    let ok = true;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { fail($('#email')); ok = false; }
    if (password.length < (isSignup ? 8 : 1)) { fail($('#password')); ok = false; }

    const body = { email, password };
    if (isSignup) {
      body.first_name = $('#first_name').value.trim();
      body.last_name  = $('#last_name').value.trim();
      if (body.first_name.length < 2) { fail($('#first_name')); ok = false; }
      if (body.last_name.length  < 2) { fail($('#last_name'));  ok = false; }
      if ($('#confirm').value !== password) { fail($('#confirm')); ok = false; }
    }
    if (!ok) return;

    const label = submit.textContent;
    submit.disabled = true;
    submit.textContent = isSignup ? 'Creating account…' : 'Signing in…';
    try {
      await post(isSignup ? '/api/auth/signup' : '/api/auth/login', body);
      location.href = '/';
    } catch (err) {
      alertEl.textContent = err.message;
      alertEl.className = 'alert alert-bad on';
      submit.disabled = false;
      submit.textContent = label;
    }
  });
});
