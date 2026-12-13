// Cases for the authority console: created from a call's handoff, acted on by an officer, closed only by ResolutionLock.
// Nothing here talks to EPFO. The "officer" is whoever holds OFFICER_PIN; the console says so on every screen.
import { timingSafeEqual, createHash } from 'node:crypto';
import * as ledger from './ledger.mjs';
import * as store from './store.mjs';
import { PERSONAS } from '../public/personas.js';
import { foldCase, predicates, headline, missing, startCallback, callbackStep, callbackReady, issueOf, ISSUE_EN, RESOLUTION_KINDS, FITS, portalStages, REJECT_REASONS } from '../public/resolution.js';
import { reconcile } from '../public/reconcile.js';
import { startFiling, filingStep, formRecord, filedLine, grievanceNo } from '../public/filing.js';
import { MEMBERS } from '../public/personas.js';

const MOCK = process.env.CALL_MOCK === '1' || !process.env.TWILIO_ACCOUNT_SID;
const OFFICER_TYPES = ['accepted', 'identity_verified', 'member_matched', 'rejected', 'info_requested', 'action_recorded', 'resolution_returned', 'callback_message', 'evidence', 'note'];

// Demo mode accepts "demo" and says so; a deployment needs OFFICER_PIN (8+ characters) or the console is closed.
export function officerPinOk(pin) {
  const want = process.env.OFFICER_PIN || (MOCK ? 'demo' : '');
  if (!want || (!MOCK && want.length < 8)) return false;
  const h = s => createHash('sha256').update(String(s ?? '')).digest();
  return timingSafeEqual(h(pin), h(want));
}
// ---------- roles (RBAC), enforced here for every read and write ----------
// helpdesk: meets the citizen. Reads cases and calls, verifies identity, matches the guest ID, asks for documents, checks the passbook.
// officer:  decides. Everything the help desk does, plus take forward, deny, corrective action, resolution, evidence, callback.
// admin:    manages people (passkeys, roles, invites). Reads cases; does not act on them (separation of duties).
export const ROLES = Object.freeze(['helpdesk', 'officer', 'admin']);
export const ROLE_NAME = Object.freeze({ helpdesk: 'help desk', officer: 'officer', admin: 'admin' });
const HELPDESK_CAN = ['identity_verified', 'member_matched', 'info_requested', 'note', 'attach_passbook'];
export const PERMS = Object.freeze({
  helpdesk: Object.freeze(['read', ...HELPDESK_CAN]),
  officer: Object.freeze(['read', ...HELPDESK_CAN, 'accepted', 'rejected', 'action_recorded', 'resolution_returned', 'evidence', 'callback_message', 'callback']),
  admin: Object.freeze(['read']),
});
const TRUST = Symbol('shesh-auth');
/* The server builds this from a verified passkey session; JSON from a browser can never carry the symbol. */
export const trusted = who => Object.freeze({ role: who.role, name: String(who.name || '').slice(0, 60), via: who.via || 'passkey', [TRUST]: true });
const pinEq = (pin, want) => { const h = x => createHash('sha256').update(String(x ?? '')).digest(); return typeof pin === 'string' && timingSafeEqual(h(pin), h(want)); };
/* PIN sign-in: OFFICER_PIN acts as officer, HELPDESK_PIN as help desk (each 8+ characters). */
export function roleOfPin(pin) {
  if (officerPinOk(pin)) return 'officer';
  const hd = process.env.HELPDESK_PIN || ''; if (hd.length >= 8 && pinEq(pin, hd)) return 'helpdesk';
  return null;
}
/* Real callers' words (phone calls, translation) never open with the demo PIN. */
export const realRoleOfPin = pin => ((pin === 'demo' && !process.env.OFFICER_PIN) || isDemoPin(pin)) ? null : roleOfPin(pin);
/* Public demo PIN (default 12345; DEMO_PIN='' turns it off): acts as an officer, but only on fictional profile cases.
   Never opens phone calls, website filings, translation or enrolment (those use realRoleOfPin / officerPinOk). */
export const DEMO_PIN = process.env.DEMO_PIN ?? '12345';
const isDemoPin = pin => typeof pin === 'string' && DEMO_PIN.length > 0 && pin === DEMO_PIN;
export const fictionalCase = events => !!(events[0]?.data?.persona && PERSONAS[events[0].data.persona]);
const hiddenFrom = (who, events) => !!who.demo && !fictionalCase(events);
const NOT_FOUND = { status: 404, body: { error: 'Case not found or expired.' } };
export function whoOf(pin) {
  if (pin && typeof pin === 'object') return pin[TRUST] && ROLES.includes(pin.role) ? pin : null;
  if (isDemoPin(pin)) return { role: 'officer', name: 'Demo PIN', via: 'public demo PIN, fictional cases only', demo: true };
  const r = roleOfPin(pin); return r ? { role: r, name: `${ROLE_NAME[r]} PIN`, via: 'pin' } : null;
}
export const can = (who, perm) => !!who && (PERMS[who.role] || []).includes(perm);
const NO_SIGNIN = { status: 403, body: { error: 'Wrong PIN or not signed in.' } };
const noRole = (who, what) => ({ status: 403, body: { error: `Your role (${ROLE_NAME[who.role]}) cannot ${what}.` } });
const youOf = who => who ? { role: who.role, roleName: ROLE_NAME[who.role], name: who.name, via: who.via, perms: PERMS[who.role] } : null;

export const consoleInfo = () => ({ demo: MOCK || !process.env.OFFICER_PIN, open: MOCK || (process.env.OFFICER_PIN || '').length >= 8,
  notice: 'Demo officer console. Not connected to EPFO. Records are fictional or supplied by the citizen; no action here moves money.',
  resolutionKinds: RESOLUTION_KINDS, fits: FITS });

// Which officer buttons can be pressed now, and if not, why: each action is tried against the case's own rules.
const PROBE = { accepted: {}, identity_verified: { verified: true }, member_matched: { uanLast4: '0000', method: 'probe' }, rejected: { reason: 'duplicate' },
  info_requested: { text: 'x' }, action_recorded: { kind: 'corrective_action' }, resolution_returned: { kind: 'payment_reprocessed' }, evidence: { kind: 'credit_seen', value: true, source: 'officer' },
  callback_message: { kind: 'credited', date: '2026-01-01' } };
function allowed(events, who) {
  const at = new Date().toISOString(), out = {};
  for (const [type, data] of Object.entries(PROBE)) { if (who && !can(who, type)) { out[type] = `Your role (${ROLE_NAME[who.role]}) cannot do this`; continue; } try { foldCase([...events, { actor: 'officer', type, data, at }]); out[type] = null; } catch (e) { out[type] = e.message; } }
  return out;
}
export function view(events, who = null) {
  const c = foldCase(events);
  const member = c.form?.memberId ? MEMBERS[c.form.memberId] || null : null;
  return { case: c, predicates: predicates(c), headline: headline(c), missing: missing(c), chain: ledger.verify(events), events, issueText: ISSUE_EN[c.issue] || c.issue,
    allowed: allowed(events, who), you: youOf(who), rejectReasons: REJECT_REASONS,
    grievanceNo: c.milestones.submitted ? grievanceNo(c.id) : null, portal: portalStages(c), member: member && memberCard(member) };
}

// Only these summary fields reach the ledger: amounts, ISO dates and flags. Anything else (names, numbers, free text) is dropped.
const num = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e8) ? v : null;
const day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) ? v : null;
const flag = v => (typeof v === 'boolean' ? v : null);
export function cleanSummary(s) {
  if (!s || typeof s !== 'object') return null;
  return { claimAmount: num(s.claimAmount), amountReceived: num(s.amountReceived), settledDate: day(s.settledDate), disposedDate: day(s.disposedDate),
    nonreceipt: flag(s.nonreceipt), paymentObserved: flag(s.paymentObserved), origin: ['pf', 'salary', 'unknown'].includes(s.origin) ? s.origin : null };
}

/* Record a case from a completed handoff. `origin` says where the record came from; it is never "government records". */
const FILER_ROLES = ['member', 'nominee_or_dependant', 'not_stated'];
const RELATIONS = ['wife', 'husband', 'son', 'daughter', 'mother', 'father', 'brother', 'sister', 'other'];
export async function createFromHandoff({ issue, lang, record, summary, origin, persona = null, form = null, filer = null, call = null }) {
  const id = ledger.newCaseId();
  const recordData = record ? { amount: record.amount ?? null, status: record.status || null, settledDate: record.settledDate || null, claimRef: record.claimId || null, origin } : { origin };
  let seq = 0;
  await ledger.append(id, { actor: 'shesh', type: 'intake', data: { caseId: id, issue, lang, persona, call: call ? String(call).slice(0, 160) : null, summary: cleanSummary(summary), record: recordData,
    filer: filer && FILER_ROLES.includes(filer.role) ? { role: filer.role, relation: RELATIONS.includes(filer.relation) ? filer.relation : null } : null } }, seq++);
  if (form) await ledger.append(id, { actor: 'shesh', type: 'form_confirmed', data: form }, seq++);
  await ledger.append(id, { actor: 'shesh', type: 'meaning_confirmed', data: { confirmed: true, how: 'citizen said yes to the read-back of the problem' } }, seq++);
  await ledger.append(id, { actor: 'shesh', type: 'consent', data: { given: true, how: 'citizen said yes to sending the case for review' } }, seq++);
  const r = await ledger.append(id, { actor: 'shesh', type: 'submitted', data: {} }, seq++);
  return { id, ...view(r.events) };
}

/* Simulated intake: the browser sends only the caller's replies; the server replays the handoff itself and decides. */
// On a demo server (no Twilio) anyone may run it: it stands in for a phone call. On a server with Twilio it needs the
// help-desk PIN (CALL_PIN, 8+ characters), the same one that starts a real call, so the public cannot fill the index.
function deskPinOk(pin) {
  const want = process.env.CALL_PIN || '';
  if (want.length < 8) return false;
  const h = s => createHash('sha256').update(String(s ?? '')).digest();
  return timingSafeEqual(h(pin), h(want));
}
// A filing runs about a dozen turns (match, four or five fields, a correction, consent): room for all of them.
const MAX_FILING_REPLIES = 24;
export async function simulatedIntake({ persona: pid, replies, summary, pin }) {
  if (!MOCK && !deskPinOk(pin) && !isDemoPin(pin)) return { status: 403, body: { error: 'On this server a simulated call needs the help-desk PIN (the one used for real calls).' } };
  const p = PERSONAS[pid]; if (!p) return { status: 400, body: { error: 'Unknown persona' } };
  summary = summary || p.summary || undefined;
  let { f, say } = startFiling({ member: p.member, record: p.record, summary, lang: p.lang }); const transcript = [{ who: 'shesh', text: say }];
  for (const said of (replies || []).slice(0, MAX_FILING_REPLIES)) {
    transcript.push({ who: 'caller', text: String(said).slice(0, 200) });
    const r = filingStep(f, said); f = r.f; if (r.say) transcript.push({ who: 'shesh', text: r.say });
    if (r.done) {
      if (!r.filed) return { status: 200, body: { submitted: false, outcome: f.outcome, transcript } };
      const made = await createFromHandoff({ issue: f.issue, lang: p.lang, record: p.record, summary, origin: 'fictional member record (simulated call)', persona: pid, form: formRecord(f) });
      transcript.push({ who: 'shesh', text: filedLine(made.id, f.lang) });
      return { status: 200, body: { submitted: true, caseId: made.id, grievanceNo: grievanceNo(made.id), transcript } };
    }
  }
  return { status: 200, body: { submitted: false, transcript, waiting: f.phase } };
}

// The member card shown to the officer and the help desk: fictional profile, masked numbers only.
export const memberCard = m => ({ id: m.id, name: m.name, employer: m.employer, establishment: m.establishment, uanMasked: m.uanMasked, mobileMasked: m.mobileMasked,
  bank: `${m.bankName} ····${m.bankLast4}`, lang: m.lang, birthYear: m.birthYear, claim: m.record, fictional: true });

/* Member records: the demo registry and, per member, every case filed for them (folded from the ledger). Officer PIN. */
export async function listMembers(pin) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN;
  const byMember = {};
  for (const id of (await ledger.list()).slice(0, 300)) {
    const ev = await ledger.read(id); if (!ev.length) continue;
    const v = view(ev); const mid = v.case.form?.memberId || ev[0].data?.persona; if (!mid) continue;
    (byMember[mid] ||= []).push({ id, grievanceNo: v.grievanceNo, issue: v.issueText, headline: v.headline, portal: v.portal.current, opened: ev[0].at, updated: ev[ev.length - 1].at, R: v.predicates.R });
  }
  return { status: 200, body: { members: Object.values(MEMBERS).map(m => ({ ...memberCard(m), cases: byMember[m.id] || [] })) } };
}

/* A case filed on the website: the citizen chose to send it to the help desk. Same guest-ID rules as a phone case:
   identity is NOT verified, only the officer can verify and match it to a UAN. The request document goes with it. */
const WEB_DOC_DAYS = 90;
export async function createFromWeb({ summary, lang, draft, sheet, filer, consent }) {
  if (consent !== true) return { status: 400, body: { error: 'Say yes to sending the case first.' } };
  const d = String(draft || '').trim(); if (d.length < 20) return { status: 400, body: { error: 'Finish the request message first.' } };
  if (!(await store.countToday('web-desk', Number(process.env.WEB_DESK_DAILY || 300)))) return { status: 429, body: { error: 'Too many cases today. Try tomorrow or call the helpline.' } };
  const clean = cleanSummary(summary) || {};
  const made = await createFromHandoff({ issue: issueOf({}, clean), lang: ['hi-IN', 'en-IN', 'te-IN'].includes(lang) ? lang : 'hi-IN', record: null, summary: clean,
    filer: filer && typeof filer === 'object' ? filer : { role: 'not_stated', relation: null }, origin: 'Website: identity NOT verified (no UAN, Aadhaar or OTP is taken on the website)' });
  // OTP-, account- and UAN-shaped numbers never reach the desk document.
  const scrub = t => String(t || '').replace(/\b\d{9,18}\b/g, '[number removed]').slice(0, 12000);
  await store.saveAny('web-doc', made.id, { draft: scrub(d), sheet: scrub(sheet), at: new Date().toISOString() }, WEB_DOC_DAYS * 86400);
  return { status: 200, body: { caseId: made.id } };
}
export async function getCase(id, pin) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN;
  const events = await ledger.read(id); if (!events.length || hiddenFrom(who, events)) return NOT_FOUND;
  const v = view(events, who);
  const web = await store.loadAny('web-doc', id); if (web) v.webDoc = web;
  if (events[0].data?.call) { const S = await import('./sarvam-agent.mjs'); v.call = await S.callForCase(events[0].data.call); v.callId = events[0].data.call; }
  return { status: 200, body: v };
}

export async function listCases(pin) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN;
  const ids = await ledger.list(); const rows = [];
  for (const id of ids.slice(0, 200)) {
    const ev = await ledger.read(id); if (!ev.length || hiddenFrom(who, ev)) continue;
    const v = view(ev);
    rows.push({ id, issue: v.issueText, headline: v.headline, amount: v.case.record?.amount ?? null, origin: v.case.record?.origin || null, lang: v.case.lang, updated: ev[ev.length - 1].at, seq: ev.length, chainOk: v.chain.ok, R: v.predicates.R });
  }
  const counts = rows.reduce((m, r) => (m[r.headline.id] = (m[r.headline.id] || 0) + 1, m), {});
  return { status: 200, body: { cases: rows, counts } };
}

export async function officerAction(id, pin, { type, data, expectedSeq }) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN;
  if (OFFICER_TYPES.includes(type) && !can(who, type)) return noRole(who, `record "${type}"`);
  if (!OFFICER_TYPES.includes(type)) return { status: 400, body: { error: 'The officer cannot record that.' } };
  if (who.demo && hiddenFrom(who, await ledger.read(id))) return NOT_FOUND;
  const d = { ...(data || {}) };
  if (type === 'evidence') { d.source = 'officer'; d.kind = d.kind === 'credit_seen' ? 'credit_seen' : String(d.kind || 'note').slice(0, 40); }
  if (type === 'callback_message') {   // only the fixed fields: nothing the officer types reaches the callback
    const m = { kind: String(d.kind || '') };
    if (m.kind === 'credited') m.date = String(d.date || ''); if (m.kind === 'resent') m.days = Number(d.days); if (m.kind === 'need_detail') m.detail = String(d.detail || '');
    for (const k of Object.keys(d)) delete d[k]; Object.assign(d, m);
  }
  for (const k of Object.keys(d)) if (typeof d[k] === 'string') d[k] = d[k].slice(0, 500);
  try { const r = await ledger.append(id, { actor: 'officer', type, data: { ...d, officer: `${who.name} (${ROLE_NAME[who.role]}, ${who.via}; demo, not EPFO)`, role: who.role } }, Number.isInteger(expectedSeq) ? expectedSeq : undefined); return { status: 200, body: view(r.events, who) }; }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}

/* Simulated callback: the case's own language, the citizen's replies from the console's simulator. */
export async function simulatedCallback(id, pin, { replies, expectedSeq }) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN; if (!can(who, 'callback')) return noRole(who, 'call the citizen back');
  const events = await ledger.read(id); if (!events.length || hiddenFrom(who, events)) return NOT_FOUND;
  const c = foldCase(events);
  const ready = callbackReady(c); if (!ready.ok) return { status: 409, body: { error: ready.error } };
  let { cb, say } = startCallback(id, c.lang, ready.message); const transcript = [{ who: 'shesh', text: say }]; let event = null;
  for (const said of (replies || []).slice(0, 8)) {
    transcript.push({ who: 'caller', text: String(said).slice(0, 200) });
    const r = callbackStep(cb, said); cb = r.cb; if (r.say) transcript.push({ who: 'shesh', text: r.say });
    if (r.event) { event = r.event; break; }
  }
  if (!event) return { status: 200, body: { recorded: false, transcript } };
  try {
    const r = await ledger.append(id, { actor: 'callback', type: event.type, data: { ...event.data, simulated: true } }, Number.isInteger(expectedSeq) ? expectedSeq : events.length);
    return { status: 200, body: { recorded: true, transcript, ...view(r.events, who) } };
  } catch (e) { return { status: e.status || 500, body: { error: e.message, transcript } }; }
}

// What each fictional caller says on the callback, for the simulator.
export const CALLBACK_SCRIPTS = Object.freeze({
  received: { 'hi-IN': ['हाँ, आज आ गए', 'हाँ'], 'te-IN': ['అవును, ఈరోజు వచ్చాయి', 'అవును'] },
  not_received: { 'hi-IN': ['नहीं, अभी तक नहीं आए', 'हाँ'], 'te-IN': ['ఇంకా రాలేదు', 'అవును'] },
  unclear: { 'hi-IN': ['हम्म', 'क्या?'], 'te-IN': ['ఏమిటి?', 'హా?'] },
  understood: { 'hi-IN': ['हाँ, समझ गया'], 'te-IN': ['అవును, అర్థమైంది'] },
});

/* Document check: the help desk or officer attaches the citizen's bank passbook photo. The server reads it
 * (providers/ocr.mjs or a vision model), PassbookMatch (public/reconcile.js) compares it with the claim, and the
 * result becomes evidence. Conservative: only a clear match (EPF/EPFO description, amount and date fit) becomes
 * "credit seen" (V); anything else is recorded as a check result that supports or questions the complaint. The image
 * and the transactions are not stored: only the verdict, the matched credit and the page's date range. */
export const MATCHED = Object.freeze(['MATCH_FULL', 'MATCH_TDS', 'MATCH_SPLIT']);
export async function attachPassbook(id, pin, { transactions, reader, expectedSeq }) {
  const who = whoOf(pin); if (!who) return NO_SIGNIN; if (!can(who, 'attach_passbook')) return noRole(who, 'attach a passbook');
  const events = await ledger.read(id); if (!events.length || hiddenFrom(who, events)) return NOT_FOUND;
  const c = foldCase(events);
  if (!c.milestones.submitted) return { status: 409, body: { error: 'The case has not been filed yet.' } };
  if (!(c.record?.amount > 0) || !c.record?.settledDate) return { status: 422, body: { error: 'The case has no claim amount and settlement date to compare with.' } };
  if (!Array.isArray(transactions) || !transactions.length) return { status: 422, body: { error: 'No transactions could be read from that photo. Try a clearer photo of the passbook page.' } };
  const r = reconcile({ claim: { amount: c.record.amount, settledDate: c.record.settledDate }, transactions });
  const hit = MATCHED.includes(r.verdict) ? (r.split ? { amount: r.split.parts.reduce((t, x) => t + x.credit, 0), date: r.split.parts.at(-1).date } : { amount: r.best.credit, date: r.best.date }) : null;
  const data = {
    kind: hit ? 'credit_seen' : 'passbook_check', value: hit ? true : r.verdict, source: 'document', verdict: r.verdict,
    matched: hit, coverage: { from: r.coverage?.from || null, to: r.coverage?.to || null }, rows: transactions.length,
    explain: String(r.explainEn || '').slice(0, 300), reader: String(reader || 'document reader').slice(0, 80), attachedBy: `${who.name} (${ROLE_NAME[who.role]})`,
  };
  try { const a = await ledger.append(id, { actor: 'shesh', type: 'evidence', data }, Number.isInteger(expectedSeq) ? expectedSeq : events.length); return { status: 200, body: { check: data, ...view(a.events, who) } }; }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}
export { issueOf };
export { startFiling, filingStep };
