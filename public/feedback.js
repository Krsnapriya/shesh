// Beta "Report a problem" form → POST /api/feedback. Device info only when the tester ticks the box.
const f = document.querySelector('#fbForm'), st = document.getElementById('fbStatus');
f?.addEventListener('submit', async e => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f)); d.diagnostics = !!d.diagnostics;
  if (d.diagnostics) d.sid = sessionStorage.getItem('shesh-sid') || undefined;
  const btn = f.querySelector('button[type=submit]'); btn.disabled = true; st.textContent = 'Sending…';
  try {
    const r = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Server said ${r.status}`);
    st.textContent = `Sent. Thank you! Report id ${j.id}.`; f.reset();
  } catch (err) {
    st.textContent = `Not sent: ${err.message} Your text is still in the form; try again, or open a GitHub issue.`;
  } finally { btn.disabled = false; }
});
