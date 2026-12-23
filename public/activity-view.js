const $ = s => document.querySelector(s);
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const time = t => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const table = (head, rows) => { const tb = el('table'); const tr = el('tr'); head.forEach(h => tr.append(el('th', null, h))); const th = el('thead'); th.append(tr); tb.append(th); const b = el('tbody');
  for (const r of rows) { const row = el('tr'); r.forEach(c => { const td = el('td'); if (c instanceof Node) td.append(c); else td.textContent = c; row.append(td); }); b.append(row); } tb.append(b); return tb; };
const count = (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x); if (k) m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };

$('#aForm').onsubmit = async e => {
  e.preventDefault(); $('#aMsg').textContent = 'Loading…';
  const r = await fetch('/api/activity/list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: $('#aPin').value, days: Number($('#aDays').value) }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { $('#aMsg').textContent = j.error || `HTTP ${r.status}`; return; }
  const ev = j.events || []; const sessions = count(ev, x => x.sid);
  $('#aMsg').textContent = `${ev.length} events from ${sessions.length} sessions.`;
  const S = $('#aSummary'); S.hidden = false; S.replaceChildren(el('h2', null, 'Summary'),
    el('p', 'note', `Sessions: ${sessions.length} · page views: ${ev.filter(x => x.action === 'view').length} · mobile: ${new Set(ev.filter(x => x.device === 'mobile').map(x => x.sid)).size} sessions · countries: ${count(ev, x => x.country).map(([k, n]) => `${k} ${n}`).join(', ') || 'unknown'}`),
    el('h3', null, 'Pages'), table(['Page', 'Views'], count(ev.filter(x => x.action === 'view'), x => x.page.replace(/#.*/, '')).slice(0, 20)),
    el('h3', null, 'Most pressed'), table(['Action', 'Times'], count(ev.filter(x => x.action !== 'view'), x => `${x.action}: ${x.detail || ''}`).slice(0, 25)));
  const tv = ev.filter(x => x.action === 'tester_verdict'), ts = ev.filter(x => x.text);
  const T = $('#aTesters'); T.hidden = false; T.replaceChildren(el('h2', null, 'Beta testers'),
    el('p', 'note', `Verdicts: ${tv.length} · “I broke it”: ${tv.filter(x => /: broke$/.test(x.detail)).length} · shared conversations: ${ts.length}`),
    table(['When', 'Session', 'What', 'Shared text'], ev.filter(x => x.action === 'tester_verdict' || x.text).sort((a, b) => a.t < b.t ? 1 : -1).slice(0, 200).map(x => [time(x.t), x.sid.slice(0, 6), `${x.action}: ${x.detail || ''}`, Object.assign(el('pre', 'bk-small'), { textContent: x.text || '' })])));
  const Q = $('#aSessions'); Q.hidden = false; Q.replaceChildren(el('h2', null, 'Sessions (newest first)'));
  for (const [sid] of sessions.slice(0, 200)) {
    const mine = ev.filter(x => x.sid === sid).sort((a, b) => a.t < b.t ? -1 : 1);
    const d = el('details'); d.append(el('summary', null, `${sid.slice(0, 6)} · ${time(mine[0].t)} · ${mine.length} events · ${mine[0].device || ''} ${mine[0].country || ''} · ${[...new Set(mine.map(x => x.page.replace(/#.*/, '')))].join(' → ')}`));
    d.append(table(['Time', 'Page', 'Action', 'Detail'], mine.map(x => [time(x.t), x.page, x.action, x.detail || ''])));
    Q.append(d);
  }
};
