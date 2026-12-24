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

// The reviewer (channels/reviewer.mjs): every call, upload and website conversation of the last 7 days, read like a human reviewer.
async function review() {
  const box = $('#xReview'); box.hidden = false; box.replaceChildren(el('p', 'Reviewing…', 'note'));
  const r = await post('/api/transcripts/review', { days: 7 }); const j = await r.json().catch(() => ({}));
  if (!r.ok) { box.replaceChildren(el('p', j.error || `HTTP ${r.status}`, 'note')); return; }
  const head = el('h2', `${j.findings.length} stumbles in ${j.reviewed.calls} calls, ${j.reviewed.uploaded} uploads and ${j.reviewed.web} website conversations (last ${j.days} days)`);
  const sum = el('ul'); for (const [k, n] of Object.entries(j.counts)) if (n) sum.append(el('li', `${j.kinds[k]}: ${n}`));
  const list = j.findings.sort((a, b) => String(b.at).localeCompare(String(a.at))).map(f => {
    const d = el('details', null, 'note');
    d.append(el('summary', `${(f.at || '').slice(0, 16).replace('T', ' ')} · ${f.source} ${f.title || f.id} · ${j.kinds[f.kind]}`));
    if (f.said) d.append(el('pre', f.said, 'transcript'));
    if (f.note) d.append(el('p', f.note));
    if (f.source !== 'web') { const b = el('button', 'Show the whole transcript', 'ghost-btn'); b.type = 'button'; b.onclick = () => { $('#xFind').value = f.source === 'call' ? String(f.id).slice(-10) : (f.title || ''); render(); $('#xList').scrollIntoView(); }; d.append(b); }
    else d.append(el('p', 'Website conversations keep outcomes only (no words), so there is no transcript to open.'));
    d.append(verdictRow(f, j));
    return d;
  });
  const pats = (j.groups || []).filter(g => g.count > 1);
  const pat = el('div'); if (pats.length) { pat.append(el('h3', 'Patterns (the same stumble in the same place, more than once)')); const ul = el('ul'); for (const g of pats) ul.append(el('li', `×${g.count} · ${j.kinds[g.kind]} · ${g.channel} · ${g.where}`)); pat.append(ul); }
  box.replaceChildren(head, sum, pat, ...list);
}
$('#xReviewBtn').onclick = review;

// Human verdict on a finding, and for a real problem a made-up test that the deploy gate will run on every release.
const VERDICT = { real: 'Real problem', false_alarm: 'False alarm' };
function verdictRow(f, j) {
  const box = el('div'); const row = el('div', null, 'bk-form'); const msg = el('p', '', 'note');
  const show = () => { msg.textContent = f.verdict ? `Marked “${VERDICT[f.verdict.verdict]}” by ${f.verdict.by}, ${f.verdict.at.slice(0, 10)}.` : 'Not checked by a person yet.';
    if (f.tests?.length) msg.textContent += ` Tests from this: ${f.tests.join(', ')}.`; draft.hidden = f.verdict?.verdict !== 'real'; };
  const set = v => async () => { const r = await post('/api/transcripts/verdict', { fid: f.fid, verdict: v, kind: f.kind }); if (r.ok) { f.verdict = v === 'clear' ? null : { verdict: v, by: 'you', at: new Date().toISOString() }; show(); } else msg.textContent = `Could not save (HTTP ${r.status}).`; };
  for (const [v, label] of [['real', 'Real problem'], ['false_alarm', 'False alarm'], ['clear', 'Undo']]) { const b = el('button', label, 'ghost-btn'); b.type = 'button'; b.onclick = set(v); row.append(b); }
  const draft = el('button', 'Draft a test from this', 'primary-btn'); draft.type = 'button';
  const area = el('div'); draft.onclick = () => testEditor(f, j, area);
  row.append(draft); box.append(row, msg, area); show(); return box;
}
async function testEditor(f, j, area) {
  area.replaceChildren(el('p', 'Drafting…', 'note'));
  const r = await post('/api/transcripts/test', { step: 'suggest', fid: f.fid, source: f.source, kind: f.kind, turn: f.turn }); const s = await r.json().catch(() => ({}));
  if (!r.ok) { area.replaceChildren(el('p', s.error || `HTTP ${r.status}`, 'note')); return; }
  const form = el('div'); const rows = []; const out = el('pre', '', 'transcript'); out.hidden = true; const msg = el('p', '', 'note');
  form.append(el('p', 'A made-up version of this conversation. Nothing the caller said is kept: rewrite each line in your own words (same meaning, different names and amounts). Set what Shesh SHOULD do; the release gate will check it on every deploy.', 'note'));
  const cat = el('select'); for (const c of s.cats) cat.append(new Option(c.replace(/_/g, ' '), c));
  const catL = el('label', 'Category '); catL.append(cat); form.append(catL);
  const list = el('div'); form.append(list);
  const addLine = (l = {}) => {
    const wrap = el('div', null, 'bk-form');
    const lab = el('label', `Caller line ${rows.length + 1}${l.stumble ? ' (Shesh stumbled after this; rewrite it so it fails the same way)' : ''}${l.readAs ? ' · read as ' + l.readAs : ''} `);
    const u = el('input'); u.value = l.text || ''; u.maxLength = 200; u.autocomplete = 'off'; lab.append(u);
    const a = el('select'); a.append(new Option('Shesh should: (no check)', '')); for (const x of s.actions) a.append(new Option(x, x));
    const nd = el('input'); nd.type = 'checkbox'; const ndL = el('label', ' must not make a draft'); ndL.prepend(nd);
    wrap.append(lab, a, ndL); list.append(wrap); rows.push({ u, a, nd });
  };
  (s.lines.length ? s.lines : [{}]).forEach(addLine);
  const turns = () => rows.map(x => ({ u: x.u.value.trim(), a: x.a.value || undefined, noDraft: x.nd.checked || undefined })).filter(t => t.u);
  const btns = el('div', null, 'bk-form');
  const add = el('button', 'Add a line', 'ghost-btn'); add.type = 'button'; add.onclick = () => addLine();
  const prev = el('button', 'See what Shesh does now', 'ghost-btn'); prev.type = 'button';
  prev.onclick = async () => { const r = await post('/api/transcripts/test', { step: 'preview', fid: f.fid, source: f.source, kind: f.kind, cat: cat.value, turns: turns() }); const p = await r.json().catch(() => ({}));
    if (!r.ok) { msg.textContent = p.error || `HTTP ${r.status}`; return; }
    out.hidden = false; out.textContent = p.replay.map((x, i) => `${i + 1}. CALLER: ${x.u}\n   SHESH does ${x.action || '-'}${rows[i]?.a.value && rows[i].a.value !== x.action ? '  ✗ you expect ' + rows[i].a.value : ''}\n   ${x.reply}`).join('\n');
    msg.textContent = p.errors.length ? 'Fix before approving: ' + p.errors.join(' ') : 'Ready to approve. If Shesh already does what you expect, the test simply guards it.'; };
  const ok = el('button', 'Approve test', 'primary-btn'); ok.type = 'button';
  ok.onclick = async () => { const r = await post('/api/transcripts/test', { step: 'approve', fid: f.fid, source: f.source, kind: f.kind, cat: cat.value, turns: turns() }); const p = await r.json().catch(() => ({}));
    if (!r.ok) { msg.textContent = p.error || `HTTP ${r.status}`; return; }
    f.tests = [...(f.tests || []), p.test.id]; msg.textContent = `Approved as ${p.test.id}. It joins the release gate at the next pull (tools/pull-regressions.mjs); until Shesh is fixed it is listed as open.`; };
  btns.append(add, prev, ok); form.append(btns, out, msg); area.replaceChildren(form);
}
