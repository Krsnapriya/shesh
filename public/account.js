const $ = s => document.querySelector(s);
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const post = async (p, b = {}) => { const r = await fetch(p, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j; };
const msg = t => { $('#uMsg').textContent = t; };
const nice = e => /NotAllowed|AbortError|timed out/i.test(e.name + e.message) ? 'Cancelled, or the passkey prompt timed out. Try again.' : e.message;
function show(u) {
  $('#uOut').hidden = !!u; $('#uIn2').hidden = !u; if (!u) return;
  $('#uHello').textContent = `Hello, ${u.name} (${u.role === 'tester' ? 'beta tester' : 'worker'})`;
  const list = (title, xs, fmt) => { const d = document.createElement('div'); const h = document.createElement('h3'); h.textContent = `${title} (${xs.length})`; d.append(h);
    if (!xs.length) { const p = document.createElement('p'); p.className = 'note'; p.textContent = 'None yet.'; d.append(p); }
    const ul = document.createElement('ul'); for (const x of xs) { const li = document.createElement('li'); li.textContent = fmt(x); ul.append(li); } d.append(ul); return d; };
  $('#uMine').replaceChildren(list('Bug reports you sent', u.reports, x => `Report #${x.id} · ${x.at.slice(0, 10)}`),
    list('Help-desk cases you sent', u.cases, x => `Case ${x.id} · ${x.at.slice(0, 10)} · keep this id; the help desk uses it`));
}
$('#uNew').onsubmit = async e => {
  e.preventDefault();
  try {
    if (!window.PublicKeyCredential) throw new Error('This browser has no passkey support. Use a recent Chrome, Safari or Edge.');
    const o = (await post('/api/account/register-options', { name: $('#uName').value, role: $('#uRole').value })).publicKey;
    const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: unb64u(o.challenge), user: { ...o.user, id: unb64u(o.user.id) } } });
    const r = cred.response;
    await post('/api/account/register', { challenge: o.challenge, id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.getAuthenticatorData()), publicKey: b64u(r.getPublicKey()), publicKeyAlgorithm: r.getPublicKeyAlgorithm() });
    msg('Account created. You are signed in.'); load();
  } catch (x) { msg(nice(x)); }
};
$('#uIn').onclick = async () => {
  try {
    if (!window.PublicKeyCredential) throw new Error('This browser has no passkey support.');
    const o = (await post('/api/account/login-options')).publicKey;
    const cred = await navigator.credentials.get({ publicKey: { ...o, challenge: unb64u(o.challenge) } }); const r = cred.response;
    await post('/api/account/login', { challenge: o.challenge, id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) });
    msg('Signed in.'); load();
  } catch (x) { msg(nice(x)); }
};
$('#uLogout').onclick = async () => { await post('/api/account/logout'); msg('Signed out.'); show(null); };
$('#uDelete').onclick = async () => {
  const b = $('#uDelete'); if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Press again to delete for good'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Delete my account'; }, 6000); return; }
  await post('/api/account/delete'); msg('Account deleted.'); show(null);
};
async function load() { const j = await fetch('/api/account/me', { credentials: 'same-origin' }).then(r => r.json()).catch(() => ({})); show(j.user || null); }
load();
