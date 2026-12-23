// Demo authority console. Every number shown is computed by the server from the hash-chained ledger.
import { startCallback, callbackMessageEn, DETAILS, RESENT_DAYS } from './resolution.js';
import { PERSONAS } from './personas.js';
const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') n.className = v; else n.setAttribute(k, v); } for (const k of kids) n.append(k?.nodeType ? k : document.createTextNode(String(k ?? ''))); return n; };
let pin = '', current = null, info = null;

async function post(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`); return j;
}
const toast = m => { $('#actError').textContent = m; };

// Scripts for every fictional profile, built from public/personas.js (add a profile there and it appears here).
const Y = {}, N = {}, YEAR = {}, FIX = {};
for (const p of Object.values(PERSONAS)) { Y[p.id] = p.answers.yes; N[p.id] = p.answers.no; YEAR[p.id] = p.filing.birthYear; FIX[p.id] = p.filing.correct?.text || p.answers.yes; }
const SCRIPTS = Object.fromEntries(Object.keys(PERSONAS).map(p => [p, {
  yes: [YEAR[p], ...Array(9).fill(Y[p])],
  correct: [YEAR[p], N[p], FIX[p], ...Array(9).fill(Y[p])],
  nomatch: ['1975', '1976', Y[p], Y[p]],
  wrong: [YEAR[p], Y[p], Y[p], Y[p], N[p]],
  unclear: ['हम्म', 'क्या?', 'हम्म'],
}]));
const STATUS_TEXT = { pending: 'not asked', confirmed: '✓ confirmed', corrected: '✎ corrected by caller', disputed: '⚠ caller disputes', rejected: '✗ wrong' };
const LABEL = { member: 'Member', claim: 'Claim', bank: 'Bank account', problem: 'Problem', received: 'Amount received' };
const CALLBACK = { received: { 'hi-IN': ['हाँ, आज आ गए', 'हाँ'], 'te-IN': ['అవును, ఈరోజు వచ్చాయి', 'అవును'] },
  not_received: { 'hi-IN': ['नहीं, अभी तक नहीं आए', 'हाँ'], 'te-IN': ['ఇంకా రాలేదు', 'అవును'] },
  unclear: { 'hi-IN': ['हम्म', 'क्या?'], 'te-IN': ['ఏమిటి?', 'హా?'] },
  understood: { 'hi-IN': ['हाँ, समझ गया'], 'te-IN': ['అవును, అర్థమైంది'] } };
const VERDICT_TEXT = { MATCH_FULL: 'PF credit found: full amount', MATCH_TDS: 'PF credit found: amount after TDS', MATCH_SPLIT: 'PF paid in parts that add up',
  LIKELY: 'Probably PF, but the passbook does not say EPFO', AMBIGUOUS: 'Something close arrived; not a clear match', PARTIAL: 'Only part of the amount arrived',
  NOT_FOUND: 'No matching credit on this page', INSUFFICIENT: 'This page does not cover the dates needed' };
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
  // A case sent from a phone call carries that call: recording (in Sarvam), the request document made on the call, the transcript.
  $('#dWeb').hidden = !v.webDoc;
  if (v.webDoc) $('#dWebBody').replaceChildren(el('p', { class: 'meta' }, 'Request document the citizen prepared on the website (identity NOT verified: verify, then match the guest ID):'), el('blockquote', { class: 'cm-preview', 'data-tr': '' }, v.webDoc.draft),
    el('p', {}, ...docButtons({ id: v.case.id, deskCaseId: v.case.id, started: v.webDoc.at, status: { label: 'Filed on the website' }, draft: v.webDoc.draft, sheet: v.webDoc.sheet, log: [] })));
  $('#dCall').hidden = !v.callId;
  if (v.callId) $('#dCallBody').replaceChildren(...(v.call ? [
    playHere(v.callId),
    el('p', {}, v.call.recordingUrl ? el('a', { href: v.call.recordingUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Sarvam (Sarvam sign-in needed)') : `Recording held by Sarvam: interaction ${v.callId}`),
    v.call.draft ? el('div', {}, el('p', { class: 'meta' }, 'Request document made during the call (file it with the member, who signs in with their own UAN and OTP):'), el('blockquote', { class: 'cm-preview', 'data-tr': '' }, v.call.draft)) : el('p', { class: 'note' }, 'No request draft was finished on the call.'),
    el('p', {}, ...docButtons(v.call)),
    el('details', {}, el('summary', {}, `Transcript (${v.call.log.length} lines)`), el('ol', { class: 'transcript' }, ...v.call.log.map(l => el('li', { class: l.who === 'caller' ? 'tx-caller' : 'tx-shesh' }, el('b', {}, l.who === 'caller' ? 'Caller: ' : 'Shesh: '), el('span', { 'data-tr': '' }, l.text)))))]
    : [el('p', { class: 'note' }, `The call record (${v.callId}) has expired (calls are kept 90 days; calls before 23 Dec 2026 were kept 7) or was erased by the caller. The case itself stays 90 days.`)]));
  for (const tr of document.querySelectorAll('#caseRows tr')) tr.classList.toggle('on', tr.dataset.id === v.case.id);
  $('#dHeadline').replaceChildren(el('span', { class: `tag ${v.headline.id}` }, v.headline.text));
  // Buttons follow the case: a step the rules do not allow yet is greyed out and says why.
  if (!$('#rejReason').options.length) $('#rejReason').replaceChildren(...Object.entries(v.rejectReasons || {}).map(([k, t]) => el('option', { value: k }, t)));
  for (const b of document.querySelectorAll('[data-act]')) { const why = v.allowed?.[b.dataset.act]; b.disabled = !!why; b.title = why || ''; }
  // What moves this case forward now. A case counts as resolved only when the citizen confirms the money arrived.
  const NEXT = {
    submitted: 'Next: Take forward (accept) or Deny with a reason.',
    acknowledged: 'Next: verify identity, then Record corrective action (or attach the passbook to check the money).',
    investigating: 'Next: Return resolution (pick what was done), then set the callback message.',
    authority_resolved: v.case.callbackMessage ? 'Next: Call back: the citizen says whether the money arrived. Only their yes closes the case.' : 'Next: Set callback message (e.g. "Credited on [date]"), then Call back.',
    awaiting_payment: 'Money re-sent, not arrived yet: Call back again after the promised days.',
    citizen_confirmed: 'Citizen says paid: attach the passbook or record payment evidence to verify.',
    resolution_mismatch: 'The resolution does not fit the problem: return a fitting resolution.',
    disputed: 'Citizen says it is not fixed: record corrective action and resolve again.',
    verified_closed: '✓ Money received and confirmed by the citizen: resolved and verified. Nothing more to do.',
    rejected: 'Denied. Only notes can be added.',
  };
  $('#nextStep').textContent = NEXT[v.headline.id] || '';
  translateShown();
  const blocked = Object.entries(v.allowed || {}).filter(([, w]) => w);
  $('#actError').textContent = v.case.rejected ? `Denied${v.case.rejected.text ? ': ' + v.case.rejected.text : ''}. Only notes can be added.` : blocked.length ? `Not available yet: ${[...new Set(blocked.map(([, w]) => w))].join(' · ')}` : '';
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
    ['Member', v.case.member ? `Matched: UAN ending ${v.case.member.uanLast4} (${v.case.member.method})` : `Guest ID ${v.case.id}: not yet matched to a UAN`, 'matched by the help desk after an identity check; full UAN never stored'],
    ...(v.case.filer ? [['Filed by', v.case.filer.role === 'nominee_or_dependant' ? `Nominee or dependant of the member${v.case.filer.relation ? ` (${v.case.filer.relation})` : ''}: verify their own ID, the nomination or relation proof, and the death certificate if the member has died` : v.case.filer.role === 'member' ? 'The PF member: verify their own ID' : 'Not stated: ask who is filing', 'source: caller, on the phone']] : []),
    ...v.case.evidence.map(e => e.verdict
      ? ['Passbook check', `${VERDICT_TEXT[e.verdict] || e.verdict}${e.matched ? `: ₹${Number(e.matched.amount).toLocaleString('en-IN')} on ${e.matched.date}` : ''}`, `source: document (${e.coverage?.from || '?'} to ${e.coverage?.to || '?'})${e.kind === 'credit_seen' ? ' · counts as independent evidence (V)' : ' · does not change V'}`]
      : ['Evidence', `${e.kind}: ${e.value}`, `source: ${e.source}`]),
    ...(v.case.resolution ? [['Authority resolution', `${v.case.resolution.kind.replace(/_/g, ' ')}${v.case.resolution.text ? ' — ' + v.case.resolution.text : ''}`, v.case.resolution.fits ? 'addresses the issue' : 'does NOT address the issue']] : []),
    ...(v.case.callbackMessage ? [['Callback message', callbackMessageEn(v.case.callbackMessage).split(':')[0], 'set by the officer · fixed line']] : []),
    ...(v.case.detailCallback ? [['Detail request', v.case.detailCallback.outcome === 'info_heard' ? 'Citizen heard and understood the request' : 'Not understood: help desk to follow up', 'callback']] : []),
    ...(v.case.callback ? [['Callback', v.case.callback.outcome.replace('_', ' '), v.case.callback.confirmedByReadback ? 'confirmed by read-back' : 'not confirmed']] : []),
  ];
  renderMessage();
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
  for (const [t, pane] of [['cases', 'Cases'], ['members', 'Members'], ['calls', 'Calls']]) {
    $(`#tab${pane}`).setAttribute('aria-selected', String(which === t)); $(`#pane${pane}`).hidden = which !== t;
  }
  if (which === 'members' && pin) loadMembers().catch(e => alertBox(e.message));
}
// Phone calls from the Sarvam helpline: status, the caller's words and Shesh's replies, the draft for the desk.
let callsPin = '';
const LANG_NAME = { 'hi-IN': 'Hindi', 'en-IN': 'English', 'te-IN': 'Telugu' };
const openTx = new Set();   // transcripts the officer opened stay open across refreshes
async function loadCalls() {
  const j = await post('/api/cases/phone-calls', { pin: callsPin });
  $('#callsUpdated').textContent = `Updated ${new Date().toLocaleTimeString('en-IN')} · refreshes every 3 s while this tab is open`;
  if (!j.calls.length) { $('#callList').replaceChildren(el('p', { class: 'note' }, 'No calls listed. Calls are kept 90 days (7 days before 23 Dec 2026), and only calls made after 13 Dec 2026 09:28 IST (when this list started) appear here; earlier calls, with their audio, are only in Sarvam’s call log. Call 080 6427 2179 and press Refresh to see a new one.')); return; }
  $('#callList').replaceChildren(...j.calls.map(c => el('article', { class: `call call-${c.status.key}` },
    el('h4', {}, new Date(c.started).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), ' ', el('small', { class: 'note' }, `call ${c.id}`)),
    el('p', { class: 'meta' }, el('span', { class: `pill call-pill-${c.status.key}` }, c.status.label), ` · ${LANG_NAME[c.language] || c.language} · ${c.turns} turns`,
      c.resumedFrom ? ` · continues call ${c.resumedFrom}` : '', c.resumedBy ? ` · continued in call ${c.resumedBy}` : ''),
    c.caseId ? el('p', {}, el('b', {}, `Case ${c.caseId}`), c.nextStep ? ` · first step: ${c.nextStep}` : '') : '',
    c.deskCaseId ? el('p', {}, 'Sent to the help desk as ', deskLink(c.deskCaseId), '. Identity NOT verified: the phone takes no UAN, Aadhaar or OTP. Verify the caller when they come or call with this number, then file with their own UAN and OTP.') : '',
    c.speakerChange ? el('p', { class: 'note' }, `Possible change of speaker (guessed from Hindi verb gender, not from the voice)${c.speakerChange.helper ? `: speaking as the member's ${c.speakerChange.helper}` : ''}. Verify who is filing.`) : '',
    c.filer ? el('p', {}, c.filer.role === 'nominee_or_dependant' ? `Filed by a nominee or dependant${c.filer.relation ? ` (${c.filer.relation})` : ''}.` : c.filer.role === 'member' ? 'Filed by the PF member.' : 'Who is filing: not stated.') : '',
    c.deskState === 'asked' ? el('p', { class: 'note' }, 'Shesh has asked the caller whether to send the case to the help desk.') : '',
    c.deskState === 'declined' ? el('p', { class: 'note' }, 'The caller chose not to send the case to the help desk.') : '',
    c.status.key === 'dropped' && c.waitingFor ? el('p', { class: 'note' }, 'Waiting for the caller to answer: ', el('q', {}, c.waitingFor)) : '',
    c.draft ? el('div', {}, el('p', { class: 'meta' }, 'Request draft for the help desk to file with the caller (they sign in with their own UAN and OTP):'), el('blockquote', { class: 'cm-preview', 'data-tr': '' }, c.draft)) : '',
    playHere(c.interactionId),
    el('p', { class: 'meta' }, c.recordingUrl ? el('a', { href: c.recordingUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open in Sarvam (Sarvam sign-in needed)') : 'Recording: held by Sarvam (Shesh never receives audio).', ' Interaction ', el('code', {}, c.interactionId || c.id), '.'),
    el('p', {}, ...docButtons(c)),
    txDetails(c, el('summary', {}, `Transcript (${c.log.length} lines, as Shesh heard and decided them)`),
      el('ol', { class: 'transcript' }, ...c.log.map(l => el('li', { class: l.who === 'caller' ? 'tx-caller' : 'tx-shesh' }, el('b', {}, l.who === 'caller' ? 'Caller: ' : l.who === 'shesh-check' ? 'Check: ' : 'Shesh: '), el('span', { 'data-tr': '' }, l.text))))))));
  await translateShown();
}
function docButtons(c) {
  const head = c.interactionId ? `Shesh phone call ${c.interactionId}\nStarted: ${new Date(c.started).toLocaleString('en-IN')}\nStatus: ${c.status.label}\nHelp-desk case: ${c.deskCaseId || 'not sent'} (identity NOT verified on the phone)\nRecording: ${c.recordingUrl || 'held by Sarvam, interaction ' + c.interactionId}\n\n`
    : `Shesh help-desk case ${c.id}\nFiled on the website: ${new Date(c.started).toLocaleString('en-IN')}\nIdentity NOT verified: verify in person, then match the guest ID to the UAN\n\n`;
  const body = head + (c.draft ? `REQUEST DRAFT\n${c.draft}\n\n` : '') + (c.sheet ? `${c.sheet}\n\n` : '') +
    (c.log.length ? 'TRANSCRIPT (as Shesh heard and decided it)\n' : '') + c.log.map(l => `${l.who === 'caller' ? 'Caller' : l.who === 'shesh-check' ? 'Check' : 'Shesh'}: ${l.text}`).join('\n');
  const dl = el('button', { type: 'button' }, 'Download desk document');
  dl.onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain;charset=utf-8' })); a.download = `shesh-call-${c.deskCaseId || c.caseId || 'draft'}.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const pr = el('button', { type: 'button' }, 'Print');
  pr.onclick = () => { const w = window.open('', '_blank', 'noopener=no'); if (!w) return; const pre = w.document.createElement('pre'); pre.style.whiteSpace = 'pre-wrap'; pre.textContent = body; w.document.body.append(pre); w.print(); };
  return [dl, ' ', pr];
}
// Officer reads in any of the three languages: machine translation of what is on screen, original kept on hover.
const trCache = new Map();
async function translateShown() {
  const target = $('#readIn').value, nodes = [...document.querySelectorAll('[data-tr]')];
  for (const n of nodes) { if (!n.dataset.orig) n.dataset.orig = n.textContent; n.title = target ? `Original: ${n.dataset.orig}` : ''; if (!target) n.textContent = n.dataset.orig; }
  if (!target) { $('#readInNote').textContent = ''; return; }
  const need = [...new Set(nodes.map(n => n.dataset.orig).filter(t => !trCache.has(`${target}|${t}`)))];
  try {
    for (let i = 0; i < need.length; i += 60) { const j = await post('/api/cases/translate', { pin: callsPin || pin, target, texts: need.slice(i, i + 60) }); j.texts.forEach((t, k) => trCache.set(`${target}|${need[i + k]}`, t)); }
    for (const n of nodes) n.textContent = trCache.get(`${target}|${n.dataset.orig}`) || n.dataset.orig;
    $('#readInNote').textContent = 'Machine translation (Sarvam). Hover a line for the original; act on the original.';
  } catch (x) { $('#readInNote').textContent = x.message; }
}
$('#readIn').onchange = () => translateShown();
function txDetails(c, ...kids) {
  const d = el('details', {}, ...kids);
  if (c.status.key === 'live' || openTx.has(c.id)) d.open = true;
  d.ontoggle = () => { if (d.open) openTx.add(c.id); else openTx.delete(c.id); };
  return d;
}
function deskLink(id) { const b = el('button', { type: 'button', class: 'linkish' }, id); b.onclick = () => { showTab('cases'); openCase(id); }; return b; }
let callsTimer = null;
$('#callsPinForm').onsubmit = async e => { e.preventDefault(); callsPin = $('#callsPin').value;
  try {
    await loadCalls(); $('#callsRefresh').hidden = false; $('#callsPin').hidden = true; e.submitter && (e.submitter.hidden = true);
    clearInterval(callsTimer);
    callsTimer = setInterval(() => { if (!$('#paneCalls').hidden && !document.hidden) loadCalls().catch(() => {}); }, 3000);
  } catch (x) { $('#callList').replaceChildren(el('p', { class: 'note' }, x.message)); } };
$('#callsRefresh').onclick = () => loadCalls().catch(x => $('#callList').replaceChildren(el('p', { class: 'note' }, x.message)));
$('#tabCalls').onclick = () => { showTab('calls'); if (!callsPin && $('#callsPin').value) $('#callsPinForm').requestSubmit(); };
function alertBox(m) { $('#demoNote').textContent = m; }

async function act(type) {
  if (!current) return;
  const data = {};
  if (type === 'resolution_returned') { data.kind = $('#resKind').value; data.text = $('#resText').value.trim(); }
  if (type === 'identity_verified') { data.verified = true; data.method = 'demo officer check'; }
  if (type === 'rejected') { data.reason = $('#rejReason').value; data.text = $('#resText').value.trim(); }
  if (type === 'member_matched') { data.uanLast4 = $('#uanLast4').value.trim(); data.method = $('#matchMethod').value; $('#uanLast4').value = ''; }
  if (type === 'action_recorded') data.kind = 'corrective_action';
  if (type === 'info_requested') data.text = 'Please share the bank passbook page for the settlement date.';
  if (type === 'evidence') { data.kind = 'credit_seen'; data.value = $('#evValue').value === 'true'; }
  if (type === 'callback_message') Object.assign(data, chosenMessage());
  try { render(await post('/api/cases/act', { id: current.case.id, pin, type, data, expectedSeq: current.events.length })); await loadList(); }
  catch (e) { toast(e.message); }
}

// ---------- callback message: the officer picks; the exact words are previewed before anything is spoken ----------
function chosenMessage() {
  const kind = $('#cmKind').value;
  return kind === 'credited' ? { kind, date: $('#cmDate').value } : kind === 'resent' ? { kind, days: Number($('#cmDays').value) } : { kind, detail: $('#cmDetail').value };
}
function renderMessage() {
  const k = $('#cmKind').value;
  $('#cmDate').hidden = k !== 'credited'; $('#cmDays').hidden = k !== 'resent'; $('#cmDetail').hidden = k !== 'need_detail';
  if (!current) return;
  const m = chosenMessage(), lang = current.case.lang === 'te-IN' ? 'te-IN' : 'hi-IN';
  $('#cmNow').textContent = `Now set: ${callbackMessageEn(current.case.callbackMessage)}`;
  const ok = m.kind !== 'credited' || /^\d{4}-\d{2}-\d{2}$/.test(m.date);
  $('#cmPreview').replaceChildren(el('small', {}, `The caller will hear (${lang === 'te-IN' ? 'Telugu' : 'Hindi'}, fixed line):`), el('p', {}, ok ? startCallback(current.case.id, lang, m).say : 'Pick the date first.'),
    el('small', {}, callbackMessageEn(m)));
}
// ---------- document check: the caller's passbook photo, read on the server; only the verdict is recorded ----------
async function attachPassbook(dataUrl, label) {
  if (!current) return;
  $('#pbResult').replaceChildren(el('p', { class: 'note' }, `Reading ${label} on the server…`));
  try {
    const j = await post('/api/cases/attach-passbook', { id: current.case.id, pin, image: dataUrl, expectedSeq: current.events.length });
    const c = j.check; render(j); await loadList();
    $('#pbResult').replaceChildren(el('p', { class: `pb-verdict ${c.kind === 'credit_seen' ? 't' : 'u'}` }, VERDICT_TEXT[c.verdict] || c.verdict,
      c.matched ? `: ₹${Number(c.matched.amount).toLocaleString('en-IN')} on ${c.matched.date}` : ''),
      el('p', {}, c.explain), el('small', {}, `${c.rows} rows read by ${c.reader} · page ${c.coverage.from} to ${c.coverage.to} · ${c.kind === 'credit_seen' ? 'recorded as independent evidence (V = true)' : 'recorded as a check; V unchanged'}`));
  } catch (e) { $('#pbResult').replaceChildren(el('p', { class: 'pb-verdict f' }, e.message)); }
}
const asDataUrl = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
$('#pbFile').onchange = async () => { const f = $('#pbFile').files[0]; if (f) await attachPassbook(await asDataUrl(f), f.name); $('#pbFile').value = ''; };
$('#pbSample').onclick = async () => {
  const id = current?.member?.id || current?.case?.form?.memberId; if (!id) { $('#pbResult').textContent = 'This case has no fictional member.'; return; }
  // The sample's rows are known, so this works on servers without a document reader too.
  try { const j = await post('/api/cases/attach-passbook', { id: current.case.id, pin, sample: id, expectedSeq: current.events.length }); render(j); await loadList();
    $('#pbResult').textContent = j.check ? `${VERDICT_TEXT[j.check.verdict] || j.check.verdict}${j.check.matched ? `: ₹${Number(j.check.matched.amount).toLocaleString('en-IN')} on ${j.check.matched.date}` : ''} (the fictional passbook for ${current.member?.name || id})` : '';
  } catch (x) { $('#pbResult').textContent = x.message; }
};
for (const s of ['#cmKind', '#cmDate', '#cmDays', '#cmDetail']) $(s).addEventListener('input', renderMessage);
$('#cmDays').replaceChildren(...RESENT_DAYS.map(d => el('option', { value: d }, `${d} working days`))); $('#cmDays').value = '7';
$('#cmDetail').replaceChildren(...Object.entries(DETAILS).map(([k, d]) => el('option', { value: k }, d.en)));
$('#cmDate').max = new Date().toISOString().slice(0, 10);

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
$('#pinForm').onsubmit = async e => { e.preventDefault(); pin = $('#pin').value; try { showRole(await post('/api/cases/whoami', { pin })); await loadList(); alertBox(''); $('#pinForm').hidden = true; if (!$('#paneMembers').hidden) await loadMembers();
  // One real sign-in opens the Phone calls tab too (the server still decides: the demo PIN never sees real calls).
  if (pin !== '12345') { $('#callsPin').value = pin; if (!$('#paneCalls').hidden) $('#callsPinForm').requestSubmit(); } } catch (x) { alertBox(x.message); } };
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

// ---------- passkey sign-in (WebAuthn): see channels/auth.mjs ----------
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pkPost(path, body) { const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); return j; }
const ROLE_TEXT = { helpdesk: 'Help desk: verify identity, match guest IDs, request documents, check passbooks', officer: 'Officer: everything the help desk does, plus take forward, deny, act, resolve and call back', admin: 'Admin: manage people and roles; read-only on cases' };
function showRole(r) { $('#roleLine').textContent = r ? `Role: ${ROLE_TEXT[r.role] || r.role}` : ''; }
async function signedIn(name, role) {
  showRole({ role }); $('#adminBox').hidden = role !== 'admin'; if (role === 'admin') loadOfficers();
  $('#pkWho').textContent = `Signed in as ${name} (${role}, passkey)`; $('#pkLogout').hidden = false; $('#pkLogin').hidden = true; $('#pinForm').hidden = true; $('#pkEnrol').hidden = true;
  pin = 'passkey'; callsPin = 'passkey'; await loadList(); alertBox('');
}
$('#pkLogin').onclick = async () => {
  try {
    if (!window.PublicKeyCredential) throw new Error('This browser has no passkey support.');
    const o = (await pkPost('/api/auth/login-options')).publicKey;
    const cred = await navigator.credentials.get({ publicKey: { ...o, challenge: unb64u(o.challenge) } });
    const r = cred.response;
    const j = await pkPost('/api/auth/login', { challenge: o.challenge, id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) });
    await signedIn(j.name, j.role);
  } catch (x) { alertBox(x.message); }
};
$('#pkEnrolForm').onsubmit = async e => {
  e.preventDefault();
  try {
    const o = (await pkPost('/api/auth/register-options', { invite: $('#pkInvite').value.trim() || undefined, name: $('#pkName').value, pin: $('#pkPin').value })).publicKey; $('#pkPin').value = '';
    const cred = await navigator.credentials.create({ publicKey: { ...o, challenge: unb64u(o.challenge), user: { ...o.user, id: unb64u(o.user.id) }, excludeCredentials: o.excludeCredentials.map(c => ({ ...c, id: unb64u(c.id) })) } });
    const r = cred.response;
    const j = await pkPost('/api/auth/register', { challenge: o.challenge, id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.getAuthenticatorData()), publicKey: b64u(r.getPublicKey()), publicKeyAlgorithm: r.getPublicKeyAlgorithm() });
    await signedIn(j.name, j.role);
  } catch (x) { alertBox(x.message); }
};
$('#pkLogout').onclick = async () => { await pkPost('/api/auth/logout'); location.reload(); };
fetch('/api/auth/me', { credentials: 'same-origin' }).then(r => r.json()).then(m => { if (m.officer) signedIn(m.officer.name, m.officer.role); if (m.passkeyOnly) $('#pinForm').hidden = true; }).catch(() => {});

$('#simPersona').replaceChildren(...Object.values(PERSONAS).map(p => el('option', { value: p.id }, `${p.label.split(' · ')[0]} · ${p.label.split(' · ')[1] || ''} (${p.lang === 'te-IN' ? 'Telugu' : 'Hindi'})`)));

// ---------- admin: invite people by role, see who is enrolled, revoke ----------
async function loadOfficers() {
  loadUsers();
  try {
    const j = await (await fetch('/api/auth/officers', { credentials: 'same-origin' })).json(); if (!j.officers) return;
    $('#officerList').replaceChildren(...j.officers.map(o => { const b = el('button', { type: 'button', class: 'linkish' }, 'Revoke');
      b.onclick = async () => { try { await pkPost('/api/auth/revoke', { id: o.id }); loadOfficers(); } catch (x) { $('#invOut').textContent = x.message; } };
      return el('li', {}, `${o.name} · ${o.role}${o.revoked ? ' · REVOKED' : ''} · enrolled ${o.enrolledAt.slice(0, 10)} (${o.enrolledFrom})${o.lastLogin ? ' · last sign-in ' + o.lastLogin.slice(0, 16).replace('T', ' ') : ''} `, o.revoked ? '' : b); }));
  } catch { /* not admin */ }
}
async function loadUsers() {
  try {
    const j = await pkPost('/api/account/admin-list'); if (!j.accounts) return;
    $('#userList').replaceChildren(...j.accounts.map(u => { const b = el('button', { type: 'button', class: 'linkish' }, 'Delete account');
      b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Press again to delete for good'; return; } try { await pkPost('/api/account/admin-delete', { uid: u.uid }); loadUsers(); } catch (x) { $('#invOut').textContent = x.message; } };
      return el('li', {}, `${u.name} · ${u.role} · since ${u.createdAt.slice(0, 10)} · ${u.reports} reports, ${u.cases} cases${u.deleteRequested ? ` · ⚠ ASKED TO BE DELETED ${u.deleteRequested.at.slice(0, 10)}${u.deleteRequested.reason ? ': ' + u.deleteRequested.reason : ''}` : ''} `, b); }));
  } catch { /* not admin */ }
}
$('#inviteForm').onsubmit = async e => { e.preventDefault();
  try { const j = await pkPost('/api/auth/invite', { name: $('#invName').value, role: $('#invRole').value });
    $('#invOut').textContent = `Invite for ${j.name} (${j.role}): ${j.code} · valid 24 hours, one use. They open this console on their own phone or laptop → Enrol a passkey → paste the code.`; }
  catch (x) { $('#invOut').textContent = x.message; } };

// ---------- Guided demo: one fictional case, one real case-engine transition per Next Step ----------
// The next step is worked out from the case's own ledger (not a counter), so a refresh, a double click or a second tab
// cannot skip or repeat a step; every write carries expectedSeq, and a conflict just reloads the case.
const G_KEY = 'shesh-guided-demo';
const has = (ev, t, f = () => true) => ev.some(e => e.type === t && f(e.data || {}));
const docs = ev => ev.filter(e => e.type === 'evidence' && e.data?.source === 'document').length;
const G_PERSONA = 'savitri';
const gAct = (g, v, type, data = {}) => post('/api/cases/act', { id: g.id, pin, type, data, expectedSeq: v.events.length });
const gPassbook = (g, v, repaid) => post('/api/cases/attach-passbook', { id: g.id, pin, sample: G_PERSONA, repaid, expectedSeq: v.events.length })
  .then(j => { gLog(`PassbookMatch: ${VERDICT_TEXT[j.check.verdict] || j.check.verdict}. ${j.check.explain} (fictional sample rows, not OCR)`); return j; });
const gCallback = (g, v, heard) => post('/api/cases/callback-simulated', { id: g.id, pin, replies: CALLBACK[heard]['hi-IN'], expectedSeq: v.events.length })
  .then(j => { for (const l of j.transcript || []) gLog(`${l.who === 'shesh' ? 'Shesh' : 'Savitri'}: ${l.text}`); return j; });
const G_STEPS = {
  A: [
    ['Help desk verifies the caller’s identity', ev => has(ev, 'identity_verified'), (g, v) => gAct(g, v, 'identity_verified', { verified: true, method: 'Guided demo: Aadhaar card seen at the desk (simulated)' })],
    ['Guest ID matched to the member record (last 4 UAN digits only)', ev => has(ev, 'member_matched'), (g, v) => gAct(g, v, 'member_matched', { uanLast4: PERSONAS[G_PERSONA].member.uanMasked.slice(-4), method: 'Guided demo (simulated)' })],
    ['Bank passbook checked: PassbookMatch looks for the ₹1,32,400 credit', ev => docs(ev) >= 1, (g, v) => gPassbook(g, v, false)],
    ['Officer takes the case forward (simulated authority)', ev => has(ev, 'accepted'), (g, v) => gAct(g, v, 'accepted')],
    ['Investigation: corrective action recorded (nominee bank details re-verified)', ev => has(ev, 'action_recorded'), (g, v) => gAct(g, v, 'action_recorded', { kind: 'corrective_action', text: 'Nominee bank details re-verified (simulated)' })],
    ['Authority returns its resolution: payment re-made', ev => has(ev, 'resolution_returned'), (g, v) => gAct(g, v, 'resolution_returned', { kind: 'payment_reprocessed', text: 'Payment re-made to the nominee (simulated)' })],
    ['New passbook page: PassbookMatch finds the EPFO credit (independent evidence)', ev => docs(ev) >= 2, (g, v) => gPassbook(g, v, true)],
    ['Officer sets the callback message (fixed wording only)', ev => has(ev, 'callback_message'), (g, v) => gAct(g, v, 'callback_message', { kind: 'credited', date: '2026-12-12' })],
    ['Callback (simulated): Savitri confirms the money arrived', ev => has(ev, 'callback_result'), (g, v) => gCallback(g, v, 'received')],
  ],
  B: [
    ['Help desk verifies the caller’s identity', ev => has(ev, 'identity_verified'), (g, v) => gAct(g, v, 'identity_verified', { verified: true, method: 'Guided demo: Aadhaar card seen at the desk (simulated)' })],
    ['Bank passbook checked: PassbookMatch finds no EPFO credit', ev => docs(ev) >= 1, (g, v) => gPassbook(g, v, false)],
    ['Officer takes the case forward (simulated authority)', ev => has(ev, 'accepted'), (g, v) => gAct(g, v, 'accepted')],
    ['Authority says: payment traced and credited (no proof attached)', ev => has(ev, 'resolution_returned'), (g, v) => gAct(g, v, 'resolution_returned', { kind: 'payment_traced_credited', text: 'Authority: paid on 11 Dec (simulated; no bank proof)' })],
    ['Officer sets the callback message: “credited”', ev => has(ev, 'callback_message'), (g, v) => gAct(g, v, 'callback_message', { kind: 'credited', date: '2026-12-11' })],
    ['Callback (simulated): Savitri says the money has NOT come', ev => has(ev, 'callback_result'), (g, v) => gCallback(g, v, 'not_received')],
  ],
};
const gLog = m => $('#gLog').append(el('li', {}, m));
const gLoad = () => { try { return JSON.parse(localStorage.getItem(G_KEY)) || null; } catch { return null; } };
let gBusy = false;
function gPaint(g, v) {
  const steps = G_STEPS[g.scenario], ev = v?.events || [];
  const next = steps.findIndex(s => !s[1](ev));
  const call = el('li', { class: 'done' }, `✓ 1. Incoming call (simulated): consent, read-back, MeaningLock confirms the problem, case filed`);
  $('#gSteps').replaceChildren(call, ...steps.map((s, i) => el('li', { class: s[1](ev) ? 'done' : i === next ? 'on' : '' }, `${s[1](ev) ? '✓' : i === next ? '▶' : '·'} ${i + 2}. ${s[0]}`)),
    el('li', { class: next < 0 ? 'on' : '' }, `${next < 0 ? '▶' : '·'} ${steps.length + 2}. ResolutionLock checks all six; final case record`));
  const P = v.predicates || {};
  const six = ['I', 'M', 'A', 'G', 'V', 'U'].map(k => `${k} ${P[k] === true ? '✓' : P[k] === false ? '✗' : '?'}`).join('  ');
  $('#gNow').textContent = `${v.grievanceNo || g.id} · ${v.headline?.text || ''} · ResolutionLock: ${six} → ${P.R === true ? 'CLOSURE ALLOWED' : 'closure refused'}`;
  $('#gNext').disabled = next < 0; $('#gNext').textContent = next < 0 ? 'Done' : 'Next step';
  if (next < 0 && !$('#gRecord')) $('#gNow').after(el('p', { id: 'gRecord' }, Object.assign(el('button', { class: 'btn', type: 'button' }, 'Download the final case record'), { onclick: () => gRecord(v) })));
}
function gRecord(v) {
  const P = v.predicates, lines = [`Shesh case record · ${v.grievanceNo || v.case.id} · SIMULATED government process, fictional member`, `Status: ${v.headline.text}`,
    `ResolutionLock: ${['I', 'M', 'A', 'G', 'V', 'U'].map(k => `${k}=${P[k]}`).join(' ')} → R=${P.R} (closure only when all six are true)`,
    `Ledger: ${v.events.length} events, hash chain ${v.chain?.ok ? 'intact' : 'BROKEN'} (tamper-evident, not immutable)`, '',
    ...v.events.map(e => `${e.seq}. ${e.at} · ${e.actor} · ${e.type}${e.data?.verdict ? ` · ${e.data.verdict}` : ''}${e.data?.kind ? ` · ${e.data.kind}` : ''}${e.data?.outcome ? ` · ${e.data.outcome}` : ''} · ${String(e.hash).slice(0, 16)}…`)];
  const a = el('a', { href: URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain' })), download: `shesh-case-${v.case.id}.txt` }); a.click();
}
async function gRefresh(g) { const v = await post('/api/cases/get', { id: g.id, pin }); render(v); gPaint(g, v); return v; }
async function gEnsurePin() { if (!pin && $('#pkLogout').hidden) pin = '12345'; showRole(await post('/api/cases/whoami', { pin }).catch(() => null)); await loadList().catch(() => {}); }
$('#gStart').onclick = async () => {
  if (gBusy) return; gBusy = true; $('#gStart').disabled = true; $('#gLog').replaceChildren(); $('#gRecord')?.remove();
  try {
    await gEnsurePin();
    const scenario = $('#gScenario').value, p = PERSONAS[G_PERSONA];
    gLog('Calling… (simulated phone call with fictional Savitri; the server replays her answers through the real filing engine)');
    const j = await post('/api/cases/intake-simulated', { persona: G_PERSONA, replies: [p.filing.birthYear, ...Array(9).fill(p.answers.yes)], pin });
    for (const l of j.transcript) gLog(`${l.who === 'shesh' ? 'Shesh' : 'Savitri'}: ${l.text}`);
    if (!j.submitted) throw new Error('The simulated call did not file a case.');
    const g = { id: j.caseId, scenario }; localStorage.setItem(G_KEY, JSON.stringify(g));
    await gRefresh(g); await loadList();
  } catch (e) { toast(e.message); } finally { gBusy = false; $('#gStart').disabled = false; }
};
$('#gNext').onclick = async () => {
  const g = gLoad(); if (!g || gBusy) return; gBusy = true; $('#gNext').disabled = true;
  try {
    const v = await post('/api/cases/get', { id: g.id, pin });
    const step = G_STEPS[g.scenario].find(s => !s[1](v.events));
    if (step) { try { await step[2](g, v); } catch (e) { if (!/expected|changed|conflict|409/i.test(e.message)) throw e; gLog('Someone else moved this case on; reloaded it.'); } }
    await gRefresh(g); await loadList();
  } catch (e) { toast(e.message); $('#gNext').disabled = false; } finally { gBusy = false; }
};
$('#gReset').onclick = () => { localStorage.removeItem(G_KEY); $('#gSteps').replaceChildren(); $('#gLog').replaceChildren(); $('#gNow').textContent = 'Reset. Start a new demo case (the old one stays in the ledger; nothing is deleted).'; $('#gNext').disabled = true; $('#gRecord')?.remove(); };
(async () => { const g = gLoad(); if (!g) return; try { await gEnsurePin(); $('#gScenario').value = g.scenario; await gRefresh(g); } catch { localStorage.removeItem(G_KEY); } })();

// Play a real call's recording inside the console: the server fetches it from Sarvam for a signed-in officer and passes
// it through; nothing is stored. The demo PIN is refused by the server.
function playHere(interactionId) {
  if (!interactionId) return el('span', {});
  const box = el('p', { class: 'meta' }), b = el('button', { class: 'btn', type: 'button' }, '▶ Play the recording here');
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Fetching from Sarvam…';
    try {
      const r = await fetch('/api/cases/call-recording', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: callsPin && callsPin !== 'passkey' ? callsPin : pin, interactionId }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `HTTP ${r.status}`);
      const a = el('audio', { controls: '', src: URL.createObjectURL(await r.blob()) }); box.replaceChildren(a); a.play().catch(() => {});
    } catch (e) { b.disabled = false; b.textContent = '▶ Play the recording here'; box.append(' ', e.message); }
  };
  box.append(b); return box;
}
