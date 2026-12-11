// Demo authority console. Every number shown is computed by the server from the hash-chained ledger.
const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else n.setAttribute(k, v); } for (const k of kids) n.append(k?.nodeType ? k : document.createTextNode(String(k ?? ''))); return n; };
let pin = '', current = null, info = null;

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
}
const toast = m => { $('#dHeadline').textContent = m; };

const SCRIPTS = {   // what the fictional caller says at the end of the intake call
  ramesh: { yes: ['हाँ', 'हाँ'], wrong: ['नहीं'], unclear: ['हम्म', 'क्या?'] },
  lakshmi: { yes: ['అవును', 'అవును'], wrong: ['కాదు'], unclear: ['ఏమిటి?', 'హా?'] },
};
const CALLBACK = { received: { 'hi-IN': ['हाँ, आज आ गए', 'हाँ'], 'te-IN': ['అవును, ఈరోజు వచ్చాయి', 'అవును'] },
  not_received: { 'hi-IN': ['नहीं, अभी तक नहीं आए', 'हाँ'], 'te-IN': ['ఇంకా రాలేదు', 'అవును'] },
  unclear: { 'hi-IN': ['हम्म', 'क्या?'], 'te-IN': ['ఏమిటి?', 'హా?'] } };
const CHECK_NAMES = { I: 'Identity (officer)', M: 'Problem confirmed by citizen', A: 'Consent', G: 'Resolution fits the problem', V: 'Independent evidence', U: 'Citizen confirms outcome' };

function showTranscript(ol, lines) { ol.replaceChildren(...lines.map(l => el('li', { class: l.who }, `${l.who === 'shesh' ? 'Shesh' : 'Caller'}: ${l.text}`))); }

async function loadList() {
  const j = await post('/api/cases/list', { pin });
  $('#counts').textContent = Object.entries(j.counts).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ');
  const rows = j.cases.map(c => {
    const tr = el('tr', { tabindex: '0', 'data-id': c.id },
      el('td', {}, c.id), el('td', {}, c.issue), el('td', {}, el('span', { class: `tag ${c.headline.id}` }, c.headline.text)), el('td', {}, c.lang), el('td', {}, c.chainOk ? `✓ ${c.seq} events` : '✗ broken'));
    tr.onclick = () => openCase(c.id); tr.onkeydown = e => { if (e.key === 'Enter') openCase(c.id); };
    return tr;
  });
  $('#caseRows').replaceChildren(...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '5', class: 'note' }, 'No cases yet. Run an intake above.'))]));
}

function render(v) {
  current = v; $('#detail').hidden = false;
  $('#dTitle').textContent = `Case ${v.case.id} · ${v.issueText}`;
  $('#dHeadline').replaceChildren(el('span', { class: `tag ${v.headline.id}` }, v.headline.text));
  $('#dChecks').replaceChildren(...Object.entries(CHECK_NAMES).map(([k, name]) => {
    const val = v.predicates[k]; const cls = val === true ? 't' : val === false ? 'f' : 'u';
    return el('div', { class: `check ${cls}` }, el('b', {}, `${k} · ${val === true ? 'true' : val === false ? 'false' : 'unknown'}`), name);
  }));
  $('#dMissingH').textContent = v.missing.length ? 'Why it is not closed' : 'Closed';
  $('#dMissing').replaceChildren(...(v.missing.length ? v.missing.map(m => el('li', {}, `${m.k}: ${m.text}`)) : [el('li', {}, 'All six checks are true.')]));
  const r = v.case.record || {};
  const facts = [
    ['Claim record', `${r.amount != null ? '₹' + Number(r.amount).toLocaleString('en-IN') : '—'} · ${r.status || '—'}${r.settledDate ? ' · ' + r.settledDate : ''}`, `source: ${r.origin || 'unknown'}`],
    ['Citizen says', v.issueText, 'source: citizen, confirmed by read-back'],
    ['Identity', v.case.identity.value === true ? 'Verified by demo officer' : 'Not verified', 'Shesh never verifies identity'],
    ...v.case.evidence.map(e => ['Evidence', `${e.kind}: ${e.value}`, `source: ${e.source}`]),
    ...(v.case.resolution ? [['Authority resolution', `${v.case.resolution.kind.replace(/_/g, ' ')}${v.case.resolution.text ? ' — ' + v.case.resolution.text : ''}`, v.case.resolution.fits ? 'addresses the issue' : 'does NOT address the issue']] : []),
    ...(v.case.callback ? [['Callback', v.case.callback.outcome.replace('_', ' '), v.case.callback.confirmedByReadback ? 'confirmed by read-back' : 'not confirmed']] : []),
  ];
  $('#dFacts').replaceChildren(...facts.map(([a, b, c]) => el('div', {}, el('b', {}, a), el('div', {}, b), el('small', {}, c))));
  $('#dChain').textContent = v.chain.ok ? `hash chain verified · ${v.chain.length} events` : `CHAIN BROKEN at event ${v.chain.brokenAt}`;
  $('#dEvents').replaceChildren(...v.events.map(e => el('li', {}, `#${e.seq} ${e.at.slice(0, 19).replace('T', ' ')} ${e.actor} · ${e.type} ${Object.keys(e.data || {}).length ? JSON.stringify(e.data) : ''} · ${e.hash.slice(0, 10)}…`)));
}

async function openCase(id) { try { render(await post('/api/cases/get', { id, pin })); $('#cbLog').replaceChildren(); $('#detail').scrollIntoView({ behavior: 'smooth' }); } catch (e) { alertBox(e.message); } }
function alertBox(m) { $('#demoNote').textContent = m; }

async function act(type) {
  if (!current) return;
  const data = {};
  if (type === 'resolution_returned') { data.kind = $('#resKind').value; data.text = $('#resText').value.trim(); }
  if (type === 'identity_verified') { data.verified = true; data.method = 'demo officer check'; }
  if (type === 'action_recorded') data.kind = 'corrective_action';
  if (type === 'info_requested') data.text = 'Please share the bank passbook page for the settlement date.';
  if (type === 'evidence') { data.kind = 'credit_seen'; data.value = $('#evValue').value === 'true'; }
  try { render(await post('/api/cases/act', { id: current.case.id, pin, type, data, expectedSeq: current.events.length })); await loadList(); }
  catch (e) { toast(e.message); }
}

async function callback() {
  if (!current) return;
  const lang = current.case.lang === 'te-IN' ? 'te-IN' : 'hi-IN';
  try {
    const j = await post('/api/cases/callback-simulated', { id: current.case.id, pin, replies: CALLBACK[$('#cbScript').value][lang], expectedSeq: current.events.length });
    showTranscript($('#cbLog'), j.transcript);
    if (j.case) render(j); else await openCase(current.case.id);
    await loadList();
  } catch (e) { toast(e.message); }
}

async function intake() {
  const persona = $('#simPersona').value;
  try {
    const j = await post('/api/cases/intake-simulated', { persona, replies: SCRIPTS[persona][$('#simAnswer').value], pin: info?.demo ? undefined : ($('#cbDeskPin').value || undefined) });
    showTranscript($('#intakeLog'), [...j.transcript, { who: 'shesh', text: j.submitted ? `→ Case ${j.caseId} opened.` : '→ Nothing was sent.' }]);
    if (pin) { await loadList(); if (j.submitted) await openCase(j.caseId); }
  } catch (e) { alertBox(e.message); }
}

let phoneReady = false;
$('#phoneCb').onsubmit = async e => {
  e.preventDefault(); if (!current || !phoneReady) return;
  try {
    const r = await post('/api/call/callback-start', { caseId: current.case.id, to: $('#cbNumber').value, pin: $('#cbDeskPin').value });
    $('#cbNumber').value = '';
    $('#cbPhoneNote').textContent = `Calling ${r.to}… The answer appears in the ledger when the call ends; reopen the case to see it.`;
  } catch (x) { $('#cbPhoneNote').textContent = x.message; }
};
$('#pinForm').onsubmit = async e => { e.preventDefault(); pin = $('#pin').value; try { await loadList(); alertBox(''); } catch (x) { alertBox(x.message); } };
$('#simIntake').onclick = intake;
$('#cbRun').onclick = callback;
for (const b of document.querySelectorAll('[data-act]')) b.onclick = () => act(b.dataset.act);
try {
  info = await (await fetch('/api/cases/info')).json();
  $('#notice').textContent = info.demo ? 'Demo officer console · Not connected to EPFO' : 'Officer console · Not connected to EPFO';
  $('#demoNote').textContent = info.notice + (info.open ? '' : ' The console is closed on this server: set OFFICER_PIN (8+ characters).');
  $('#resKind').replaceChildren(...info.resolutionKinds.map(k => el('option', { value: k }, k.replace(/_/g, ' '))));
} catch { $('#demoNote').textContent = 'Server not reachable.'; }
try {
  const ci = await (await fetch('/api/call/info')).json(); phoneReady = !!ci.ready;
} catch { phoneReady = false; }
$('#cbPhone').disabled = !phoneReady;
if (!phoneReady) $('#cbPhoneNote').textContent = 'Real calls are off on this server (needs a Twilio account; see docs/CALLS.md). Use the simulated callback above.';
