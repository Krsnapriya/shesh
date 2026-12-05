import * as M from './meaninglock.js';
import * as R from './reconcile.js';
import * as C from './casefile.js';
import { runBreaker, decideOnce } from './breaker-core.js';
const $ = s => document.querySelector(s);
const feed = (s, ...xs) => xs.reduce((st, x) => M.stepSession(st, x).state, s);
const S0 = M.startDemo(M.newSession()).state;
const AT = { problem: () => feed(S0, 'haan'), source: () => feed(S0, 'haan', 'paise nahi aaye', 'haan'), amount: () => feed(S0, 'haan', 'paise nahi aaye', 'haan', 'PF ka tha'), consent: () => feed(S0, 'haan', 'paise nahi aaye', 'haan', 'pata nahi') };
for (const k of M.INTENT_KINDS.filter(k => k !== 'confirm_reading')) $('#bkKind').append(new Option(k, k));
$('#bkKind').value = 'payment_observed';
$('#bkConf').oninput = () => { $('#bkConfV').textContent = $('#bkConf').value; };
$('#bkPhase').onchange = () => { $('#bkSaid').value = { problem: 'paise nahi aaye', source: 'salary thi', amount: 'pata nahi', consent: 'nahi, abhi mat banao' }[$('#bkPhase').value]; $('#bkKind').value = { problem: 'payment_observed', source: 'pf', amount: 'amount', consent: 'draft_request' }[$('#bkPhase').value]; };
const line = (t, cls = 'bk-small') => { const d = document.createElement('div'); d.className = cls; d.textContent = t; return d; };
$('#bkGo').onclick = () => {
  const st = AT[$('#bkPhase').value](); const said = $('#bkSaid').value;
  const llm = { kind: $('#bkKind').value, confidence: Number($('#bkConf').value), amount: $('#bkKind').value === 'amount' ? Number($('#bkAmt').value) : undefined, readings: [] };
  const d = decideOnce(M, st, said, llm); const r = M.stepSession(st, said, d);
  const rules = M.classifyUtterance(said, st.phase).kind;
  const committed = d.intent.kind !== 'unrecognized' && d.intent.kind !== 'confirm_reading' && !/^CONFIRM/.test(r.receipt.action);
  const out = $('#bkOut'); out.replaceChildren();
  out.append(line(committed ? `Committed: ${d.intent.kind}${d.intent.amount ? ' ₹' + d.intent.amount : ''}` : 'Not committed: Shesh asks instead', `bk-verdict ${committed ? 'ok' : 'ask'}`));
  out.append(line(`Shesh says: ${r.reply}`));
  out.append(line(`Rules reader heard: ${rules}  ·  you (the model) claimed: ${llm.kind} @ ${llm.confidence}\nWhy: ${d.reader.why}\nAction: ${r.receipt.action} · ${r.receipt.reason}`));
};
$('#bkRun').onclick = () => {
  $('#bkRun').disabled = true; $('#bkRun').textContent = 'Running…';
  setTimeout(() => {
    const t0 = performance.now(); const res = runBreaker({ M, R, C, fuzz: 2000, seedIn: 7 }); const ms = Math.round(performance.now() - t0);
    const tb = document.createElement('table');
    tb.innerHTML = '<thead><tr><th>Attack category</th><th>Cases</th><th>Violations</th><th>Task done</th><th>Avg turns</th></tr></thead>';
    const body = document.createElement('tbody');
    for (const r of res.rows) { const tr = document.createElement('tr'); for (const [v, c] of [[r.category, ''], [r.cases, 'num'], [r.violations, `num ${r.violations ? 'bad' : 'good'}`], [r.completed, 'num'], [r.turns.toFixed(2), 'num']]) { const td = document.createElement('td'); td.className = c; td.textContent = v; tr.append(td); } body.append(tr); }
    tb.append(body); $('#bkTable').replaceChildren(tb, line(`${res.total.cases} cases in ${ms} ms · ${res.total.violations} violation(s)`), ...res.failures.map(f => line(`✕ known limit: "${f.said}" → ${f.violations.join('; ')} (nothing is sent; the worker must still tap to share)`)));
    $('#bkRun').disabled = false; $('#bkRun').textContent = 'Run again';
  }, 30);
};
