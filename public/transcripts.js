const $ = s => document.querySelector(s);
const el = (t, x, c) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
let data = null;
const post = (p, b) => fetch(p, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: $('#xPin').value, ...b }) });
const callText = c => [`Call ${c.interactionId}`, `Started: ${c.started || '?'} · Language: ${c.language || '?'} · Status: ${c.status || '?'} · Turns: ${c.turns}`,
  c.deskCaseId ? `Help-desk case: ${c.deskCaseId}` : '', '', ...(c.log || []).map(l => `[${(l.at || '').slice(11, 19)}] ${l.who === 'shesh' ? 'SHESH' : 'CALLER'}: ${l.text}`),
  c.draft ? `\nREQUEST DRAFT\n${c.draft}` : ''].filter(x => x !== null).join('\n');
const items = () => [...(data.calls || []).map(c => ({ key: c.interactionId, title: `${(c.started || '').slice(0, 16).replace('T', ' ')} · ${c.language || ''} · ${c.turns} turns${c.deskCaseId ? ' · ' + c.deskCaseId : ''}`, text: callText(c), kind: 'Helpline call', link: c.recordingUrl })),
  ...(data.imported || []).map(x => ({ key: x.id, title: `${x.title} · uploaded ${x.at.slice(0, 10)} by ${x.by}`, text: x.text, kind: 'Uploaded', del: x.id }))];
function render() {
  const q = $('#xFind').value.trim().toLowerCase(); const all = items(); const shown = all.filter(i => !q || (i.title + '\n' + i.text).toLowerCase().includes(q));
  const box = $('#xList'); box.hidden = false;
  box.replaceChildren(el('h2', `${shown.length} of ${all.length} transcripts`), ...shown.map(i => {
    const d = el('details', null, 'note'); d.append(el('summary', `${i.kind} · ${i.title}`));
    const pre = el('pre', i.text, 'transcript'); d.append(pre);
    const row = el('div', null, 'bk-form');
    const dl = el('button', 'Download .txt', 'ghost-btn'); dl.type = 'button'; dl.onclick = () => save(`${i.key.replace(/[^\w-]+/g, '_')}.txt`, i.text); row.append(dl);
    if (i.link) { const a = el('a', 'Recording in Sarvam ↗'); a.href = i.link; a.target = '_blank'; a.rel = 'noopener'; row.append(a); }
    if (i.del) { const b = el('button', 'Delete', 'ghost-btn'); b.type = 'button'; b.onclick = async () => { await post('/api/transcripts/delete', { id: i.del }); load(); }; row.append(b); }
    d.append(row); return d;
  }));
}
function save(name, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
async function load() {
  $('#xMsg').textContent = 'Loading…';
  const r = await post('/api/transcripts/list', {}); const j = await r.json().catch(() => ({}));
  if (!r.ok) { $('#xMsg').textContent = j.error || `HTTP ${r.status}`; return; }
  data = j; $('#xTools').hidden = false; $('#xMsg').textContent = `Signed in as ${j.you.name}. ${j.calls.length} helpline calls held, ${j.imported.length} uploaded.`; render();
}
$('#xForm').onsubmit = e => { e.preventDefault(); load(); };
$('#xFind').oninput = () => data && render();
$('#xAll').onclick = () => save('shesh-transcripts.txt', items().map(i => `===== ${i.kind}: ${i.title} =====\n${i.text}`).join('\n\n'));
$('#xUp').onsubmit = async e => {
  e.preventDefault(); const files = [...$('#xFiles').files]; if (!files.length) return;
  let ok = 0; const errs = [];
  for (const f of files) { const r = await post('/api/transcripts/import', { title: f.name, text: await f.text() }); if (r.ok) ok++; else errs.push(`${f.name}: ${(await r.json().catch(() => ({}))).error || r.status}`); }
  $('#xMsg').textContent = `Uploaded ${ok} of ${files.length}.${errs.length ? ' ' + errs.join('; ') : ''}`; $('#xFiles').value = ''; load();
};
fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(j => { if (j?.officer?.name) load(); }).catch(() => {});
$('#xSync').onclick = async () => {
  $('#xMsg').textContent = 'Importing from Sarvam…';
  const r = await post('/api/transcripts/sync', {}); const j = await r.json().catch(() => ({}));
  $('#xMsg').textContent = r.ok ? `Sarvam: ${j.added} new, ${j.skipped} already here (${j.seen} of ${j.total ?? '?'} calls read).` : (j.error || `HTTP ${r.status}`);
  if (r.ok) load();
};
