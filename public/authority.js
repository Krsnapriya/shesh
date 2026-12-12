// Demo authority console. Every number shown is computed by the server from the hash-chained ledger.
const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else n.setAttribute(k, v); } for (const k of kids) n.append(k?.nodeType ? k : document.createTextNode(String(k ?? ''))); return n; };
let pin = '', current = null, info = null;

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
}
const toast = m => { $('#dHeadline').textContent = m; };

const Y = { ramesh: 'हाँ', lakshmi: 'అవును' }, N = { ramesh: 'नहीं', lakshmi: 'కాదు' }, YEAR = { ramesh: 'उन्नीस सौ चौरासी', lakshmi: 'ఒకటి తొమ్మిది తొమ్మిది ఒకటి' };
const FIX = { ramesh: 'कंपनी का नया नाम श्री गणेश टेक्सटाइल्स है', lakshmi: 'కంపెనీ పేరు ఇప్పుడు డెమో హెల్త్ కేర్' };
// What the fictional caller says while Shesh fills the form (public/filing.js): year, member, claim, bank, problem, consent.
const SCRIPTS = Object.fromEntries(['ramesh', 'lakshmi'].map(p => [p, {
  yes: [YEAR[p], Y[p], Y[p], Y[p], Y[p], Y[p]],
  correct: [YEAR[p], N[p], FIX[p], Y[p], Y[p], Y[p], Y[p], Y[p]],
  nomatch: ['1975', '1976', Y[p], Y[p]],
  wrong: [YEAR[p], Y[p], Y[p], Y[p], N[p]],
  unclear: ['हम्म', 'क्या?', 'हम्म'],
}]));
const STATUS_TEXT = { pending: 'not asked', confirmed: '✓ confirmed', corrected: '✎ corrected by caller', disputed: '⚠ caller disputes', rejected: '✗ wrong' };
const LABEL = { member: 'Member', claim: 'Claim', bank: 'Bank account', problem: 'Problem', received: 'Amount received' };
const CALLBACK = { received: { 'hi-IN': ['हाँ, आज आ गए', 'हाँ'], 'te-IN': ['అవును, ఈరోజు వచ్చాయి', 'అవును'] },
  not_received: { 'hi-IN': ['नहीं, अभी तक नहीं आए', 'हाँ'], 'te-IN': ['ఇంకా రాలేదు', 'అవును'] },
  unclear: { 'hi-IN': ['हम्म', 'क्या?'], 'te-IN': ['ఏమిటి?', 'హా?'] } };
const CHECK_NAMES = { I: 'Identity (officer)', M: 'Problem confirmed by citizen', A: 'Consent', G: 'Resolution fits the problem', V: 'Independent evidence', U: 'Citizen confirms outcome' };

function showTranscript(ol, lines) { ol.replaceChildren(...lines.map(l => el('li', { class: l.who }, `${l.who === 'shesh' ? 'Shesh' : 'Caller'}: ${l.text}`))); }

async function loadList() {
  const j = await post('/api/cases/list', { pin });
  $('#counts').textContent = Object.entries(j.counts).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(' · ');
  const rows = j.cases.map(c => {
    const tr = el('tr', { tabindex: '0', 'data-id': c.id, class: current?.case.id === c.id ? 'on' : '' },
      el('td', {}, `DEMO-GRV-${c.id.replace(/^SH-/, '')}`, el('br'), el('small', { class: 'note' }, `${c.lang} · ${c.chainOk ? `✓ ${c.seq} events` : '✗ chain broken'}`)), el('td', {}, c.issue), el('td', {}, el('span', { class: `tag ${c.headline.id}` }, c.headline.text)));
    tr.onclick = () => openCase(c.id); tr.onkeydown = e => { if (e.key === 'Enter') openCase(c.id); };
    return tr;
  });
  $('#caseRows').replaceChildren(...(rows.length ? rows : [el('tr', {}, el('td', { colspan: '3', class: 'note' }, 'No cases yet. File one from the Phone call page.'))]));
}

function renderMemberAndForm(v) {
  const m = v.member, f = v.case.form;
  const dl = $('#dMember');
  if (m) {
    const kv = [['Name', m.name], ['Employer', m.establishment], ['UAN', m.uanMasked], ['Mobile', m.mobileMasked], ['Bank', m.bank], ['Registry match', f?.identityMatch ? 'matched (demo check)' : 'not matched']];
    dl.replaceChildren(el('p', { class: 'mc-h' }, 'Demo member registry · fictional'), ...kv.flatMap(([k, x]) => [el('dt', {}, k), el('dd', {}, x)]));
  } else dl.replaceChildren(el('p', { class: 'mc-h' }, 'No registry profile on this case'));
  $('#dForm').replaceChildren(...(f ? Object.entries(f.fields).map(([k, st]) => el('li', { class: st }, el('span', { class: 'lbl' }, LABEL[k] || k), el('span', { class: 'st' }, STATUS_TEXT[st] || st),
    el('span', { class: 'src' }, k === 'problem' || k === 'received' ? 'said on the call' : 'from the registry, read back')))
    : [el('li', {}, el('span', { class: 'src' }, 'This case was opened before voice filing existed.'))]));
}
function renderPortal(v) {
  $('#dGrv').textContent = v.grievanceNo ? `${v.grievanceNo} · Shesh case ${v.case.id}` : 'Not filed';
  const st = v.portal.stages.map(s => el('li', { class: s.at ? 'done' : '' }, s.label, ...(s.at ? [el('time', {}, new Date(s.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))] : [])));
  if (v.portal.reopened) st.push(el('li', { class: 'reopened' }, v.portal.current.label));
  $('#dStages').replaceChildren(...st);
}
function render(v) {
  current = v; $('#detail').hidden = false; $('#dEmpty').hidden = true;
  $('#dTitle').replaceChildren(el('span', { class: 'num', 'aria-hidden': 'true' }, '02'), `${v.grievanceNo || v.case.id} · ${v.issueText}`);
  renderPortal(v); renderMemberAndForm(v);
  for (const tr of document.querySelectorAll('#caseRows tr')) tr.classList.toggle('on', tr.dataset.id === v.case.id);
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

async function openCase(id) { try { render(await post('/api/cases/get', { id, pin })); $('#cbLog').replaceChildren(); $('#detail').parentElement.scrollTop = 0; } catch (e) { alertBox(e.message); } }

async function loadMembers() {
  const j = await post('/api/cases/members', { pin });
  $('#memberList').replaceChildren(...j.members.map(m => el('article', {},
    el('h4', {}, `${m.name} `, el('small', { class: 'note' }, '(fictional)')),
    el('p', { class: 'meta' }, `${m.establishment} · UAN ${m.uanMasked} · ${m.mobileMasked} · ${m.bank}`),
    el('p', { class: 'meta' }, `Claim ${m.claim.claimId}: ₹${Number(m.claim.amount).toLocaleString('en-IN')} · ${m.claim.status}`),
    m.cases.length ? el('ol', {}, ...m.cases.map(c => { const b = el('button', { type: 'button' }, c.grievanceNo || c.id); b.onclick = () => { showTab('cases'); openCase(c.id); };
      return el('li', {}, b, ` · ${c.issue} · ${c.portal?.label || c.headline.text} · opened ${new Date(c.opened).toLocaleDateString('en-IN')}`); }))
      : el('p', { class: 'note' }, 'No complaints filed yet.'))));
}
function showTab(which) {
  const cases = which === 'cases';
  $('#tabCases').setAttribute('aria-selected', String(cases)); $('#tabMembers').setAttribute('aria-selected', String(!cases));
  $('#paneCases').hidden = !cases; $('#paneMembers').hidden = cases;
  if (!cases && pin) loadMembers().catch(e => alertBox(e.message));
}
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
    showTranscript($('#intakeLog'), [...j.transcript, { who: 'shesh', text: j.submitted ? `→ Filed as ${j.grievanceNo}.` : '→ Nothing was filed.' }]);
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
$('#pinForm').onsubmit = async e => { e.preventDefault(); pin = $('#pin').value; try { await loadList(); alertBox(''); $('#pinForm').hidden = true; if (!$('#paneMembers').hidden) await loadMembers(); } catch (x) { alertBox(x.message); } };
$('#tabCases').onclick = () => showTab('cases');
$('#tabMembers').onclick = () => showTab('members');
// The desk fills the screen below the header.
const setBar = () => document.documentElement.style.setProperty('--bar-h', `${Math.ceil(document.querySelector('.bar').getBoundingClientRect().bottom)}px`);
setBar(); addEventListener('resize', setBar);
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
