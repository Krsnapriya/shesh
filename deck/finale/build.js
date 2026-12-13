// Shesh finale deck: one slide spec, two backends (PowerPoint via pptxgenjs, HTML that Chrome prints to the PDF).
// Not part of the app (the repo stays zero-dependency). Rebuild in a scratch folder: npm i pptxgenjs; node build.js OUT_DIR;
// then print OUT_DIR/Shesh_Finale_Deck.html to PDF with headless Chrome (--print-to-pdf --no-pdf-header-footer).
const fs = require('fs');
const path = require('path');
const pptxgen = require('pptxgenjs');
const OUT = process.argv[2] || '.';

const W = 13.333, H = 7.5;
const INK = '1B1A17', MUTED = '5E5A52', RED = 'B3261E', GREEN = '1F6B4A', AMBER = 'A86B00', CARD = 'F1F0EC', LINE = 'CFCBC2', WHITE = 'FFFFFF', DARK = '1B1A17', SOFTRED = 'F6E3E1', SOFTGREEN = 'E2EFE8';
const HEAD = 'Georgia', BODY = 'Arial';

// ---------- spec helpers ----------
const S = []; let cur;
function slide(dark, notes) { cur = { dark, notes, items: [] }; S.push(cur); return cur; }
const T = (x, y, w, h, p, o = {}) => cur.items.push({ k: 'text', x, y, w, h, p, o });
const R = (x, y, w, h, o = {}) => cur.items.push({ k: 'rect', x, y, w, h, o });
const D = (x, y, w, h, o = {}) => cur.items.push({ k: 'diamond', x, y, w, h, o });
const L = (x1, y1, x2, y2, o = {}) => cur.items.push({ k: 'line', x1, y1, x2, y2, o });
const IMG = (x, y, w, h, file) => cur.items.push({ k: 'img', x, y, w, h, file: path.resolve(__dirname, file) });
const TB = (x, y, colW, rows, o = {}) => cur.items.push({ k: 'table', x, y, colW, rows, o });
const title = (t, dark) => T(0.6, 0.35, 12.1, 0.85, t, { font: HEAD, size: 30, bold: true, color: dark ? WHITE : INK, valign: 'top' });
const kicker = (t, dark) => T(0.6, 0.12, 12.1, 0.3, t, { size: 11, bold: true, color: dark ? 'E8A49D' : RED, valign: 'top' });
const box = (x, y, w, h, p, o = {}) => R(x, y, w, h, { fill: CARD, rounded: true, text: p, size: 12, color: INK, valign: 'middle', align: 'center', ...o });
const arrow = (x1, y1, x2, y2, c = MUTED) => L(x1, y1, x2, y2, { color: c, width: 1.75, arrow: true });

// ---------- slides ----------
// 1 · Title
slide(true, 'Open with the problem in one breath, then give the number: the jury can call Shesh right now from their own phone. Everything in this deck is in the repo and the live app; fictional data only.');
T(0.6, 0.5, 12, 0.35, 'India Runs on Voice · Scaler × Wispr Flow · Finale · Civic Services', { size: 13, bold: true, color: 'E8A49D' });
T(0.6, 1.0, 12, 1.2, 'shesh.', { font: HEAD, size: 66, bold: true, color: WHITE });
T(0.6, 2.25, 12, 0.9, 'When the system says “Settled”, but the person isn’t.', { font: HEAD, size: 30, color: WHITE });
T(0.6, 3.2, 7.4, 1.6, 'A voice-first companion for EPFO members whose PF withdrawal shows Settled while their bank shows nothing. They speak in Hindi, English or Telugu; Shesh works out what they mean, checks their own passbook, finds why the money is stuck and walks them to the right desk, without ever guessing.', { size: 15, color: 'E9E6DF' });
R(8.45, 3.2, 4.3, 1.75, { fill: RED, rounded: true });
T(8.65, 3.3, 3.9, 0.4, '☎  Call Shesh now, any phone in India', { size: 14, bold: true, color: WHITE });
T(8.65, 3.72, 3.9, 0.7, '080 6427 2179', { font: HEAD, size: 32, bold: true, color: WHITE });
T(8.65, 4.42, 3.9, 0.45, 'A landline: dial the 0 (or +91 80 6427 2179). Say “हाँ”, then your PF problem.', { size: 11.5, color: 'FBE9E7' });
T(0.6, 5.35, 12.1, 1.2, [
  [{ t: 'Live: ', b: true }, { t: 'shesh-alpha.vercel.app', b: true }, ' (Vercel, Mumbai) · try it: /authority.html → Guided demo → Next Step, demo PIN 12345 (fictional cases only)'],
  [{ t: 'Code: ', b: true }, 'github.com/Krsnapriya/shesh · docker compose up runs it with no keys · 284 tests · CI'],
  [{ t: 'Phone: ', b: true }, 'anyone may call 080 6427 2179 and talk to Shesh. The recording stays with Sarvam and is not shown on the site; officers see the transcript.'],
  [{ t: 'Shesh (शेष) means “what remains”. ', i: true }, 'Independent prototype, not affiliated with EPFO or the Government of India. Fictional data only.'],
], { size: 12.5, color: 'C9C5BC', para: 4 });

// 2 · Problem and user
slide(false, 'Walk the four boxes left to right. The quote is one sentence with three things a form cannot hold: a complaint, a self-correction and uncertainty. That is why voice, and why a bot that guesses fails.');
kicker('THE PROBLEM · THE USER');
title('“Settled” is a status, not money in the bank');
const flow = [['EPFO portal', '₹48,500 · Settled'], ['Bank', 'No credit they can identify'], ['Grievance', 'Reply: “claim settled”. Disposed.'], ['Worker', 'Stuck: no cause, no next step']];
flow.forEach(([a, b], i) => {
  const x = 0.6 + i * 3.1;
  box(x, 1.35, 2.6, 1.05, [[{ t: a, b: true, c: i === 3 ? RED : INK }], [b]], { size: 13, fill: i === 3 ? SOFTRED : CARD });
  if (i < 3) arrow(x + 2.62, 1.875, x + 3.08, 1.875);
});
const stats = [['8.31 crore', 'PF claims settled by EPFO in FY 2025-26'], ['16 lakh', 'grievances on EPFiGMS in FY 2024-25 (+1.74 lakh on CPGRAMS)'], ['72.6%', 'of settled-but-unpaid complaints give no cause at all (hand-labelled 300 of 1,052 public posts)']];
stats.forEach(([n, l], i) => {
  const x = 0.6 + i * 2.75;
  T(x, 2.75, 2.6, 0.7, n, { font: HEAD, size: 30, bold: true, color: RED });
  T(x, 3.45, 2.55, 0.95, l, { size: 12, color: MUTED });
});
R(8.95, 2.75, 3.8, 1.75, { fill: INK, rounded: true });
T(9.1, 2.82, 3.55, 1.6, [[{ t: '“Complaint close ho gayi, par paise nahi aaye… ruko, kal ek payment aaya tha. PF ka tha ya salary ka, pata nahi.”', i: true }]], { size: 13.5, color: WHITE, valign: 'middle' });
T(0.6, 4.75, 12.1, 1.75, [
  [{ t: 'Who: ', b: true }, 'salaried workers on private payrolls: loom and assembly operators, warehouse staff, store clerks, security guards, drivers, nurses, teachers; and the help-desk staff, CSC operators and grievance officers who help them.'],
  [{ t: 'Why voice wins: ', b: true }, 'they explain out loud, correct themselves mid-sentence, mix Hindi and English, and many cannot write a formal English complaint. The causes are knowable (a merged bank’s retired IFSC, a name spelled differently, a returned payment), but every fix sits on a different English form.'],
], { size: 13.5, color: INK, para: 8 });
T(0.6, 6.75, 12.1, 0.35, 'Sources: Ministry of Labour / EPFO press releases, PIB; complaint corpus and method in docs/EVIDENCE.md.', { size: 10, color: MUTED });

// 3 · Workflow
slide(false, 'This is the whole product in seven steps. Every step runs by voice; on the phone there is no screen at all. Typing is only a fallback.');
kicker('WORKFLOW');
title('What Shesh does, end to end, all by voice');
const steps = [
  ['1 · Speak', 'Consent first. Hindi, English, Telugu; interrupt and correct yourself.'],
  ['2 · Understand', 'MeaningLock: act only when every reading leads to the same step, else ask one question.'],
  ['3 · Evidence', 'PassbookMatch reads the claim screenshot, bank and EPFO passbooks: did the money arrive?'],
  ['4 · Cause', 'Merged-bank IFSC (15 banks), names across 9 scripts, returned or split payments.'],
  ['5 · Message', 'An editable EPFiGMS request, read back and confirmed. Nothing is filed automatically.'],
  ['6 · Case ladder', 'EPFiGMS → day 7 helpline 14470 → day 21 RTI → CPGRAMS; bank → RBI.'],
  ['7 · Resolution', 'Officer console, callback, ResolutionLock checks the money before closing.'],
];
steps.forEach(([a, b], i) => {
  const x = 0.6 + i * 1.79;
  R(x, 1.45, 1.55, 0.75, { fill: i === 1 ? RED : INK, rounded: true, text: a, size: 12.5, bold: true, color: WHITE, valign: 'middle', align: 'center' });
  if (i < 6) arrow(x + 1.56, 1.825, x + 1.78, 1.825);
  T(x - 0.02, 2.3, 1.6, 1.85, b, { size: 11.5, color: INK });
});
R(0.6, 4.4, 12.1, 2.35, { fill: CARD, rounded: true });
T(0.8, 4.5, 5.7, 2.2, [
  [{ t: 'Three ways in, one brain', b: true, c: RED }],
  [{ t: 'Phone: ', b: true }, '080 6427 2179, answered by a Sarvam voice agent that asks Shesh what to say on every turn.'],
  [{ t: 'Web: ', b: true }, 'shesh-alpha.vercel.app, browser voice, nothing to install; docker compose adds self-hosted VAANI voice and photo reading.'],
  [{ t: 'Help desk: ', b: true }, 'the officer console (phone calls appear live, with the draft), a helper sheet for the OTP step, and voice filing.'],
], { size: 12.5, color: INK, para: 5 });
T(6.8, 4.5, 5.7, 2.2, [
  [{ t: 'What it never does', b: true, c: RED }],
  ['Asks for or stores a UAN, Aadhaar, OTP or password (they are redacted if said).'],
  ['Claims a payment it cannot see in the worker’s own documents.'],
  ['Files, sends or pays anything on its own: the worker confirms every step.'],
], { size: 12.5, color: INK, para: 5 });

// 4 · Flowchart: one turn
slide(false, 'The flowchart is the core of build depth: the model or the transcript proposes, code decides. Confidence never decides. The Breaker is reproducible at /breaker.html.');
kicker('FLOWCHART · ONE SPOKEN TURN');
title('The model proposes, code decides');
const fc = (x, y, w, h, t, o = {}) => box(x, y, w, h, t, { size: 12, ...o });
fc(0.6, 1.45, 2.3, 0.75, [[{ t: 'Caller speaks', b: true }], ['web, phone or help desk']]);
arrow(2.92, 1.825, 3.25, 1.825);
fc(3.27, 1.45, 2.4, 0.75, [[{ t: 'Transcribe', b: true }], ['VAANI · Sarvam · browser']]);
arrow(5.69, 1.825, 6.0, 1.825);
fc(6.02, 1.45, 2.5, 0.75, [[{ t: 'Redact', b: true }], ['OTP, account numbers']]);
arrow(8.54, 1.825, 8.85, 1.825);
fc(8.87, 1.45, 3.83, 0.75, [[{ t: 'Read every plausible meaning', b: true }], ['rules reader (no language model decides)']]);
arrow(10.78, 2.22, 10.78, 2.55);
D(9.13, 2.57, 3.3, 1.35, { fill: WHITE, line: INK, text: 'Do all readings lead to the same next step?', size: 12, bold: true, color: INK });
arrow(9.11, 3.245, 7.45, 3.245, RED);
T(7.55, 2.85, 1.5, 0.35, 'no', { size: 12, bold: true, color: RED });
fc(4.25, 2.8, 3.18, 0.9, [[{ t: 'Ask ONE question', b: true, c: RED }], ['Meaning Lens shows the open branches']], { fill: SOFTRED });
arrow(4.23, 3.245, 1.75, 3.245, RED);
L(1.75, 3.245, 1.75, 2.24, { color: RED, width: 1.75, arrow: true });
T(1.85, 2.4, 2.3, 0.35, 'caller answers', { size: 11, color: RED });
arrow(10.78, 3.94, 10.78, 4.27, GREEN);
T(10.9, 3.92, 0.8, 0.35, 'yes', { size: 12, bold: true, color: GREEN });
D(9.13, 4.29, 3.3, 1.25, { fill: WHITE, line: INK, text: 'Does it contradict the worker’s own passbook?', size: 12, bold: true, color: INK });
arrow(9.11, 4.915, 7.45, 4.915, AMBER);
T(7.55, 4.52, 1.5, 0.35, 'yes', { size: 12, bold: true, color: AMBER });
fc(4.25, 4.5, 3.18, 0.85, [[{ t: 'Question it', b: true, c: AMBER }], ['“the passbook shows no such credit”']]);
arrow(10.78, 5.56, 10.78, 5.86, GREEN);
fc(8.87, 5.88, 3.83, 0.95, [[{ t: 'Act: next step, then speak', b: true, c: GREEN }], ['English/Telugu only from checked lines whose amounts and dates match the Hindi; else Hindi']], { fill: SOFTGREEN, size: 11.5 });
R(0.6, 4.1, 3.35, 2.73, { fill: INK, rounded: true });
T(0.75, 4.18, 3.1, 2.6, [
  [{ t: 'We tried to break it', b: true, c: 'F0B3AC' }],
  [{ t: '2,269', b: true, s: 26, f: HEAD }, ' attacks, including a model lying at 0.99 confidence'],
  [{ t: '1', b: true, s: 26, f: HEAD }, ' wrong commitment: a published, documented known limit'],
  [{ t: 'Run it yourself: /breaker.html · npm run breaker', i: true }],
], { size: 12, color: WHITE, para: 4 });

// 5 · Architecture
slide(false, 'Four columns: how people reach Shesh, the zero-dependency server, the shared engine, and what it runs on. The same engine serves the web, the phone line and the API.');
kicker('ARCHITECTURE');
title('One engine behind every channel');
const cols = [
  ['HOW PEOPLE REACH IT', 0.6, [['Phone · Sarvam agent', '080 6427 2179, 24×7'], ['Browser', 'Next.js static UI, mic, hands-free'], ['Help-desk call console', 'Twilio channel (optional)'], ['WhatsApp / API', 'same controller (simulator-tested)']]],
  ['SERVER · server.mjs (zero dependencies)', 3.75, [['/api/sarvam/turn', 'token · consent · resume · help desk'], ['/api/transcribe · /api/speak', 'voice in, voice out, sentence cache'], ['/api/turn · /api/read-*', 'conversation · documents'], ['/api/cases (PIN)', 'officer console · rate limits, caps']]],
  ['ENGINE · public/*.js (shared, tested)', 6.9, [['conversation.js · meaninglock.js', 'turn() and the decision gate'], ['reconcile.js · diagnose.js', 'PassbookMatch · IFSC · names'], ['speech-text.js · casefile.js', 'checked replies · case ladder'], ['filing.js · resolution.js', 'voice filing · ResolutionLock']]],
  ['RUNS ON · DATA', 10.05, [['Vercel (Mumbai)', 'web app + phone tool, fixed URL'], ['Upstash Redis', 'call state + case ledger, encrypted'], ['Sarvam (phone only)', 'its ASR, model and voice'], ['Self-host option', 'VAANI voice + Tesseract OCR']]],
];
cols.forEach(([h, x, rows], ci) => {
  T(x, 1.3, 2.75, 0.5, h, { size: 11, bold: true, color: RED, valign: 'bottom' });
  rows.forEach(([a, b], ri) => box(x, 1.85 + ri * 1.0, 2.65, 0.85, [[{ t: a, b: true }], [b]], { size: 11.5, align: 'left', fill: ci === 2 ? SOFTGREEN : CARD }));
  if (ci < 3) [0, 1, 2, 3].forEach(ri => arrow(x + 2.67, 2.275 + ri * 1.0, x + 3.13, 2.275 + ri * 1.0));
});
R(0.6, 6.0, 12.1, 0.85, { fill: INK, rounded: true });
T(0.8, 6.05, 11.7, 0.75, [[{ t: 'Deploys: ', b: true, c: 'F0B3AC' }, 'Vercel = the live web app and the phone line’s tool at one fixed address · ', { t: 'docker compose up', b: true }, ' = the same app anywhere, no keys or .env needed, plus self-hosted voice and photo reading · CI builds and smoke-tests the image']], { size: 12.5, color: WHITE, valign: 'middle' });

// 6 · Phone
slide(false, 'This is live now. Sarvam carries the call; Shesh decides the words. Be honest if asked: word for word is instructed and was held in tests, not guaranteed, and every decided reply is logged so it can be compared. Phone calls history: calls before 09:28 on 13 Dec are only in Sarvam’s call log (the index started then); later calls should list with transcript, document, case number and a Sarvam recording link, and this was confirmed on a real call at 13:57 on 13 Dec: 25 lines in Shesh matched Sarvam’s 25 messages, the help-desk case SH-261213-F74F1D carries the transcript and document, and the recording link opened in Sarvam. Nice demo point from that call: the caller said the money that came was salary, and Shesh did not treat it as PF. The tab needs the phone-calls or officer PIN; the demo PIN 12345 cannot open real callers’ words.');
kicker('THE PHONE LINE · LIVE SINCE 12 DEC 2026');
title('A real helpline: Sarvam is the voice, Shesh decides');
const lane = (x, t, s, fill, c) => box(x, 1.4, 2.25, 0.85, [[{ t, b: true, c }], [s]], { fill, size: 12 });
lane(0.6, 'Caller', 'any phone, no app', CARD, INK);
lane(3.15, 'Sarvam agent', 'hears · relays · speaks', CARD, INK);
lane(5.7, 'Shesh rules', '/api/sarvam/turn', SOFTGREEN, GREEN);
[0.6, 3.15, 5.7].forEach(x => L(x + 1.125, 2.27, x + 1.125, 6.85, { color: LINE, width: 1 }));
const msg = (y, x1, x2, t, c = INK) => { arrow(x1, y, x2, y, c); T(Math.min(x1, x2) + 0.05, y - 0.36, Math.abs(x2 - x1) - 0.1, 0.34, t, { size: 10.5, color: c, align: 'center' }); };
msg(2.75, 4.275, 1.725, 'Shesh’s consent line');
msg(3.4, 1.725, 4.275, '“हाँ” / the problem in own words');
msg(4.05, 4.275, 6.825, 'shesh_turn {call id, words} + token', GREEN);
msg(4.7, 6.825, 4.275, '{say, end_call}', GREEN);
msg(5.35, 4.275, 1.725, 'says `say` word for word');
msg(6.0, 1.725, 4.275, '“बंद करो”');
msg(6.6, 6.825, 4.275, 'end_call: true → hang up', RED);
TB(8.25, 1.4, [1.85, 2.6], [
  [{ t: 'Caller said', b: true }, { t: 'Shesh replied, through Sarvam', b: true }],
  ['“हाँ”', '“ठीक है। अपनी PF की बात अपने शब्दों में बताइए…”'],
  ['“PF क्लेम settled दिखा रहा है पर पैसा नहीं आया”', '“…“Settled” से यह पक्का नहीं होता कि पैसा आया। मैं सही समझी?”'],
  ['“मेरा OTP 482913 है”', 'Next question. The OTP is never repeated.'],
  ['(silence)', '“मुझे आपकी आवाज़ नहीं आई…” + the waiting question'],
  ['rings back after a drop', '“पिछली कॉल बीच में कट गई थी…”, then continues'],
  ['case ready · “हाँ”', 'To the help desk. Whose PF? A nominee gives only the relation'],
  ['“बंद करो”', '“ठीक है, कॉल बंद करती हूँ। धन्यवाद।” Call ends.'],
], { size: 11, header: true });
T(8.25, 5.3, 4.45, 1.5, [[{ t: 'Real call, 13 Dec 2026: ', b: true }, '144 s in English: consent, claim, bank, a name mismatch flagged, case opened; Sarvam spoke Shesh’s text word for word. Real call 13 Dec 13:57 (3 min): all 25 lines in the console’s Phone calls tab and on help-desk case SH-261213-F74F1D, with its document and recording link (opens in Sarvam).']], { size: 10.5 });

// 7 · Build depth
slide(false, 'Build depth is half of round one. These are the parts that are ours, beyond any API, and the published limits.');
kicker('BUILD DEPTH · PROOF');
title('Depth beyond the APIs, and how we tried to break it');
const big = [['284', 'automated tests (npm test, CI)'], ['2,269', 'adversarial attacks · 1 published limit'], ['0', 'language models deciding the next step: rules decide'], ['9 + 15', 'scripts for name matching · merged banks checked']];
big.forEach(([n, l], i) => {
  const x = 0.6 + i * 3.08;
  T(x, 1.3, 2.9, 0.75, n, { font: HEAD, size: 34, bold: true, color: RED });
  T(x, 2.02, 2.85, 0.6, l, { size: 12, color: MUTED });
});
const cards = [
  ['MeaningLock', 'A state machine over every plausible reading; acts only when all agree, else asks one question. Meaning Lens shows the branches.'],
  ['PassbookMatch · two-ledger', 'Scores each bank credit on amount, TDS, splits, timing, wording and monthly pattern; checks PF and pension parts separately.'],
  ['Output gate', 'English and Telugu come only from checked lines; amounts and dates must match the verified Hindi, else Hindi is spoken.'],
  ['Voice filing on a call', 'Matches the caller with one question (birth year), fills the complaint field by field with read-back and consent.'],
  ['Case ledger · officer console', 'Append-only, hash-chained (tamper-evident), encrypted at rest (AES-256-GCM); the portal status is read off the same ledger; ResolutionLock runs six checks.'],
  ['A fallback for every provider', 'No VAANI → browser speech; slow voice → wait, never switch voice; no translation → checked line or Hindi; tool down → a safe phrase.'],
];
cards.forEach(([a, b], i) => {
  const x = 0.6 + (i % 3) * 4.07, y = 2.85 + Math.floor(i / 3) * 1.65;
  R(x, y, 3.9, 1.5, { fill: CARD, rounded: true });
  T(x + 0.12, y + 0.08, 3.66, 1.36, [[{ t: a, b: true, c: i === 0 ? RED : INK }], [b]], { size: 11.5, color: INK, para: 3 });
});
T(0.6, 6.25, 12.1, 0.6, [[{ t: 'Not yet proven: ', b: true, c: RED }, 'accuracy on real field recordings; outcomes with real workers; Telugu lines are not yet reviewed by a native speaker. Method and every failure: docs/BREAKER.md, docs/EVIDENCE.md.']], { size: 12, color: INK });

// 8 · Dependencies and risks
slide(false, 'The deck brief asks for third-party dependencies with cost and availability risks. Each has a fallback; the web app has no per-call vendor at all.');
kicker('THIRD-PARTY DEPENDENCIES · RISKS');
title('Few dependencies, each with a fallback');
TB(0.6, 1.3, [2.75, 1.75, 2.0, 2.0], [
  [{ t: 'Depends on', b: true }, { t: 'Used for', b: true }, { t: 'Cost (Dec 2026)', b: true }, { t: 'If it is down', b: true }],
  ['Sarvam Voice Agents + a rented Indian number (Vobiz)', 'phone calls (its ASR, model, voice)', 'from ₹3/min + monthly number rental', 'the web app; a Twilio channel is built'],
  ['Vercel, Mumbai region', 'web app + phone tool, one fixed URL', 'free tier now; paid plan for a pilot', 'same image on any Docker host'],
  ['Upstash Redis (via Vercel)', 'call state + cases, shared by instances', 'free tier', 'the agent says “एक पल, फिर से बोलिए।”'],
  ['Browser speech (Chrome, Android)', 'web voice', '₹0', 'type instead'],
  ['Self-host option: VAANI + Tesseract', 'Indic voice, photo reading', '₹0 per call; one machine', 'browser voice; type the fields'],
], { size: 11, header: true });
R(9.35, 1.3, 3.35, 2.85, { fill: INK, rounded: true });
T(9.5, 1.38, 3.1, 2.7, [
  [{ t: 'Cost of one case', b: true, c: 'F0B3AC' }],
  [{ t: '≈ ₹12', b: true, s: 26, f: HEAD }, ' for a 4-minute phone call at ₹3/min'],
  [{ t: '₹0', b: true, s: 26, f: HEAD }, ' per web session: browser voice on Vercel’s free tier'],
], { size: 12, color: WHITE, para: 5 });
const risks = [
  ['Sarvam’s model rewords', 'Instruction + “Compliant” temperature; Shesh’s read-back makes the caller confirm; every decided reply logged.'],
  ['Vendor or price change', 'The phone layer is swappable (a Twilio channel is built); the web needs no paid voice vendor.'],
  ['Hosting', 'Vercel at one fixed address, checked each morning by a 3-turn test call (tools/sarvam-check.mjs); same image on any Docker host.'],
  ['Data and trust', 'Consent first; OTPs redacted; calls kept 7 days, erasable by voice, encrypted; identity checked by an officer, never on the phone; Sarvam keeps its recordings (disclosed).'],
  ['Voice licence', 'DhVaani (self-host option) is CC-BY-NC-4.0: a licensed voice before any paid use.'],
  ['No real users yet', 'Correct. Pilot: 100 consented cases with one help desk. We measure cause found, right first step, days to money, zero unsupported commitments.'],
];
risks.forEach(([a, b], i) => {
  const x = 0.6 + (i % 3) * 4.07, y = 4.4 + Math.floor(i / 3) * 1.25;
  R(x, y, 3.9, 1.12, { fill: i === 0 ? SOFTRED : CARD, rounded: true });
  T(x + 0.1, y + 0.05, 3.7, 1.02, [[{ t: a, b: true, c: RED }], [b]], { size: 11, color: INK, para: 2 });
});

// 9 · Market and competition
slide(false, 'PF is the beachhead; the same engine extends to every payment the state marks as sent. Competitors take complaints or answer FAQs; none diagnoses from the worker’s own evidence by voice on any phone. Bottom-up start, say it as assumptions: 16 lakh EPFiGMS grievances a year (PIB); if 5% are settled-but-not-received cases that reach a help desk, that is 80,000 cases; at about ₹50 a case paid by CSCs, unions or payroll firms, about ₹4 crore a year, against about ₹12 cost for a 4-minute call. The 5% and the ₹50 are hypotheses the pilot tests; we have not measured them.');
kicker('MARKET · COMPETITION · MOAT');
title('Every payment the state says it sent');
const mk = [['33.5 cr', 'EPF member accounts updated, FY 2024-25'], ['16 lakh', 'EPFiGMS grievances, FY 2024-25'], ['80,000', 'cases a year to start: 5% of those grievances (our assumption) × ₹50/case ≈ ₹4 cr/yr'], ['1,206', 'DBT schemes, ₹6.83 lakh cr in 2024-25 (as reported): the next markets']];
mk.forEach(([n, l], i) => {
  const y = 1.35 + i * 1.12;
  T(0.6, y, 2.4, 0.6, n, { font: HEAD, size: 26, bold: true, color: RED });
  T(0.6, y + 0.55, 3.6, 0.5, l, { size: 11.5, color: MUTED });
});
TB(4.6, 1.35, [2.55, 1.3, 1.3, 1.45, 1.5], [
  [{ t: 'Who else helps', b: true }, { t: 'Takes the complaint', b: true }, { t: 'Finds why', b: true }, { t: 'Voice, any phone', b: true }, { t: 'Checks own evidence', b: true }],
  ['EPFO channels (UMANG, EPFiGMS, 14470)', 'yes', 'no', 'helpline queue', 'no'],
  ['FAQ chatbots, IVR menus', 'no', 'no', 'menus only', 'no'],
  ['Dictation tools', 'no', 'no', 'speech → text', 'no'],
  ['Agents and middlemen', 'yes, for a fee', 'sometimes', 'in person', 'sometimes'],
  [{ t: 'Shesh', b: true, c: RED }, { t: 'drafts; the worker sends', b: true }, { t: 'yes', b: true }, { t: 'yes: a number', b: true }, { t: 'yes: passbooks', b: true }],
], { size: 11, header: true });
R(4.6, 4.05, 8.1, 1.95, { fill: INK, rounded: true });
T(4.8, 4.13, 7.75, 1.8, [
  [{ t: 'The moat', b: true, c: 'F0B3AC' }],
  [{ t: 'MeaningLock + the Breaker: ', b: true }, 'a decision layer that works after any speech engine, with reproducible attacks.'],
  [{ t: 'Evidence and India-specific causes: ', b: true }, 'passbook reading, merged-bank IFSC, names across nine scripts.'],
  [{ t: 'Reach: ', b: true }, 'a phone number and help-desk tools for people who cannot use an app or read a form.'],
  [{ t: 'Adoption we expect: ', b: true }, '1 union desk, 100 cases in month 1 → 1,000 cases by month 3. Workers arrive through desks they already trust.'],
], { size: 12, color: WHITE, para: 4 });

// 9b · Live proof
slide(false, 'Proof, not a promise. This is the live site, captured today. In scenario B the authority says it paid, the citizen says no, there is no bank proof: ResolutionLock refuses to close and the case goes back. Scenario A closes only after a new passbook shows the credit and the citizen confirms. Mentors can run both themselves: authority.html, Guided demo, PIN 12345.');
kicker('LIVE PROOF · shesh-alpha.vercel.app/authority.html');
title('“Paid” is not proof: Shesh refuses a false closure');
IMG(0.6, 1.3, 8.3, 3.64, '../img/proof-b.jpg');
T(9.15, 1.3, 3.6, 3.8, [
  [{ t: 'Scenario B, run live today', b: true, c: RED }],
  'Authority: “payment traced and credited”, no bank proof.',
  'Callback: the citizen says the money has not come.',
  [{ t: 'ResolutionLock: ', b: true }, 'I ✓ M ✓ A ✓ G ✗ V ? U ✗ → closure refused; reopened.'],
  [{ t: 'Scenario A: ', b: true }, 'payment re-made, new passbook shows the EPFO credit, citizen confirms → all six ✓ → closed.'],
], { size: 12.5, para: 6 });
T(0.6, 5.15, 12.1, 1.6, [
  [{ t: 'Every Next Step is a real case-engine transition ', b: true }, 'appended to a SHA-256 hash-chained ledger (tamper-evident). Closure needs all six checks: identity, meaning, consent, a fitting resolution, independent evidence, the citizen’s own yes. 729 combinations tested; only all-true closes.'],
  [{ t: 'Try it: ', b: true }, 'shesh-alpha.vercel.app/authority.html → Guided demo → Next step · demo PIN 12345 (fictional cases only; real callers stay private).'],
], { size: 12.5, para: 6 });

// 10 · Go to market
slide(true, 'Close on adoption and honesty: free for workers, sold to the desks that already help them, measured from the first 100 cases. End on the number.');
kicker('GO TO MARKET · NEXT', true);
title('Workers borrow trust from the desks they already visit', true);
const gtm = [['Union and NGO help desks', 'Many PF cases, few staff: help-desk view and helper sheets let one volunteer handle far more.'], ['Common Service Centres', 'Paid per service: Shesh diagnoses by voice and hands the operator a step-by-step helper sheet; the worker stays for the OTP.'], ['Payroll firms and employers', 'HR approves KYC fixes: the HR message names the exact field.'], ['State grievance cells', 'Cases arrive pre-diagnosed, with evidence attached.']];
gtm.forEach(([a, b], i) => {
  const x = 0.6 + i * 3.08;
  R(x, 1.4, 2.9, 1.75, { fill: '2C2A26', rounded: true });
  T(x + 0.12, 1.48, 2.66, 1.6, [[{ t: a, b: true, c: 'F0B3AC' }], [b]], { size: 11.5, color: WHITE, para: 3 });
});
const plan = [['Month 1', 'One Hyderabad union desk or labour NGO; 100 consented cases, measured.'], ['Months 2–3', '1,000 cases; native-reviewed lines in 4 languages; licensed voice.'], ['Months 4–6', 'Top 5 PF problems (rejections, KYC, transfers); CSC assisted mode.'], ['Months 6–12', 'A second scheme pack: pensions or PM-KISAN.']];
plan.forEach(([a, b], i) => {
  const x = 0.6 + i * 3.08;
  R(x, 3.45, 2.9, 0.42, { fill: RED, rounded: true, text: a, size: 12, bold: true, color: WHITE, align: 'center', valign: 'middle' });
  if (i < 3) arrow(x + 2.92, 3.66, x + 3.06, 3.66, 'E9E6DF');
  T(x, 3.95, 2.9, 1.0, b, { size: 11.5, color: 'E9E6DF' });
});
T(0.6, 5.05, 7.6, 1.3, [
  [{ t: 'Revenue (hypotheses to test): ', b: true }, 'free for workers, always; per-case fees from CSCs and payroll firms; licences for state cells; CSR and grants for the pilot.'],
  [{ t: 'We measure: ', b: true }, 'cause found · right first step · days to money · zero unsupported commitments.'],
  [{ t: 'Not known yet: ', b: true }, 'accuracy with real workers (no field test yet), how often bank lines name EPFO, who pays. The 100-case pilot answers these.'],
], { size: 12, color: 'E9E6DF', para: 5 });
R(8.45, 5.0, 4.25, 1.35, { fill: RED, rounded: true });
T(8.6, 5.05, 3.95, 1.25, [[{ t: 'Call it now', b: true }], [{ t: '080 6427 2179', b: true, s: 26, f: HEAD }], [{ t: 'github.com/Krsnapriya/shesh', s: 11 }]], { size: 13, color: WHITE, para: 2 });
T(0.6, 6.55, 12.1, 0.6, [[{ t: 'Most voice apps capture what people say. Shesh preserves what they mean, in their language, all the way to resolution.', i: true }]], { font: HEAD, size: 15, color: WHITE });

// ---------- runs ----------
const paras = p => (typeof p === 'string' ? p.split('\n') : p).map(par => (typeof par === 'string' ? [par] : par).map(r => typeof r === 'string' ? { t: r } : r));

// ---------- PowerPoint backend ----------
async function toPptx(file) {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE'; pres.author = 'Team Shesh'; pres.title = 'Shesh · Finale deck';
  pres.theme = { headFontFace: HEAD, bodyFontFace: BODY };
  pres.defineSlideMaster({ title: 'SHESH_LIGHT', background: { color: WHITE }, slideNumber: { x: 12.45, y: 7.05, w: 0.6, h: 0.3, fontFace: BODY, fontSize: 10, color: MUTED },
    objects: [{ text: { text: 'shesh. · finale · 13 Dec 2026', options: { x: 0.6, y: 7.05, w: 6, h: 0.3, fontFace: BODY, fontSize: 10, color: MUTED } } }] });
  pres.defineSlideMaster({ title: 'SHESH_DARK', background: { color: DARK }, slideNumber: { x: 12.45, y: 7.05, w: 0.6, h: 0.3, fontFace: BODY, fontSize: 10, color: 'A9A49A' },
    objects: [{ text: { text: 'shesh. · finale · 13 Dec 2026', options: { x: 0.6, y: 7.05, w: 6, h: 0.3, fontFace: BODY, fontSize: 10, color: 'A9A49A' } } }] });
  const runsFor = (p, o) => {
    const ps = paras(p), out = [];
    ps.forEach((par, pi) => par.forEach((r, ri) => out.push({ text: r.t, options: {
      bold: !!(r.b ?? o.bold), italic: !!(r.i ?? o.italic), color: r.c || o.color || INK, fontSize: r.s || o.size || 14, fontFace: r.f || o.font || BODY,
      breakLine: ri === par.length - 1 && pi < ps.length - 1, paraSpaceAfter: o.para || 0, align: o.align || 'left' } })));
    return out;
  };
  for (const s of S) {
    const sl = pres.addSlide({ masterName: s.dark ? 'SHESH_DARK' : 'SHESH_LIGHT' });
    if (s.notes) sl.addNotes(s.notes);
    for (const it of s.items) {
      if (it.k === 'text') sl.addText(runsFor(it.p, it.o), { x: it.x, y: it.y, w: it.w, h: it.h, valign: it.o.valign || 'top', margin: 4, isTextBox: true, fit: 'none' });
      if (it.k === 'rect' || it.k === 'diamond') {
        const o = it.o;
        const shape = it.k === 'diamond' ? pres.shapes.DIAMOND : (o.rounded ? pres.shapes.ROUNDED_RECTANGLE : pres.shapes.RECTANGLE);
        const opts = { x: it.x, y: it.y, w: it.w, h: it.h, fill: { color: o.fill || CARD }, line: o.line ? { color: o.line, width: 1.25 } : { type: 'none' }, rectRadius: o.rounded ? 0.08 : undefined };
        if (o.text) sl.addText(runsFor(o.text, { ...o, align: o.align || 'center' }), { ...opts, shape, valign: o.valign || 'middle', margin: 4 });
        else sl.addShape(shape, opts);
      }
      if (it.k === 'img') sl.addImage({ path: it.file, x: it.x, y: it.y, w: it.w, h: it.h });
      if (it.k === 'line') {
        const x = Math.min(it.x1, it.x2), y = Math.min(it.y1, it.y2), w = Math.abs(it.x2 - it.x1), h = Math.abs(it.y2 - it.y1);
        sl.addShape(pres.shapes.LINE, { x, y, w, h, flipH: it.x2 < it.x1, flipV: it.y2 < it.y1, line: { color: it.o.color || MUTED, width: it.o.width || 1.5, endArrowType: it.o.arrow ? 'triangle' : undefined } });
      }
      if (it.k === 'table') {
        const rows = it.rows.map((row, ri) => row.map(c => { const r = typeof c === 'string' ? { t: c } : c;
          return { text: r.t, options: { bold: !!r.b, color: r.c || INK, fill: { color: ri === 0 && it.o.header ? 'E4E1D9' : WHITE } } }; }));
        sl.addTable(rows, { x: it.x, y: it.y, colW: it.colW, fontFace: BODY, fontSize: it.o.size || 11, color: INK, border: { type: 'solid', pt: 0.75, color: LINE }, margin: 4, valign: 'middle' });
      }
    }
  }
  await pres.writeFile({ fileName: file });
}

// ---------- HTML backend ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function runsHtml(p, o) {
  return paras(p).map(par => `<p style="margin:0 0 ${o.para || 0}pt 0;text-align:${o.align || 'left'}">` + par.map(r =>
    `<span style="font-weight:${(r.b ?? o.bold) ? 700 : 400};font-style:${(r.i ?? o.italic) ? 'italic' : 'normal'};color:#${r.c || o.color || INK};font-size:${r.s || o.size || 14}pt;font-family:${r.f || o.font || BODY}">${esc(r.t)}</span>`).join('') + '</p>').join('');
}
function toHtml(file) {
  const px = v => `${v}in`;
  let h = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Shesh · Finale deck</title><style>
@page{size:${W}in ${H}in;margin:0}body{margin:0;font-family:${BODY}}
.s{position:relative;width:${W}in;height:${H}in;overflow:hidden;page-break-after:always;line-height:1.18}
.a{position:absolute;box-sizing:border-box;padding:4pt;display:flex;flex-direction:column}
svg{position:absolute;left:0;top:0}
table{border-collapse:collapse;position:absolute;font-family:${BODY};color:#${INK}}td{border:0.75pt solid #${LINE};padding:4pt;vertical-align:middle;line-height:1.15}
</style></head><body>`;
  S.forEach((s, si) => {
    h += `<div class="s" style="background:#${s.dark ? DARK : WHITE}">`;
    let svg = `<svg width="${W}in" height="${H}in" viewBox="0 0 ${W} ${H}"><defs>`;
    const colors = new Set(s.items.filter(i => i.k === 'line').map(i => i.o.color || MUTED));
    colors.forEach(c => svg += `<marker id="m${si}${c}" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="strokeWidth"><path d="M0,0 L6,3 L0,6 z" fill="#${c}"/></marker>`);
    svg += '</defs>';
    const lines = [];
    for (const it of s.items) {
      const just = v => v === 'middle' ? 'center' : v === 'bottom' ? 'flex-end' : 'flex-start';
      if (it.k === 'img') h += `<img src="file://${it.file}" style="position:absolute;left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};border:1pt solid #${LINE}">`;
      if (it.k === 'text') h += `<div class="a" style="left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};justify-content:${just(it.o.valign || 'top')}">${runsHtml(it.p, it.o)}</div>`;
      if (it.k === 'rect') {
        const o = it.o;
        h += `<div class="a" style="left:${px(it.x)};top:${px(it.y)};width:${px(it.w)};height:${px(it.h)};background:#${o.fill || CARD};${o.line ? `border:1.25pt solid #${o.line};` : ''}border-radius:${o.rounded ? '0.08in' : 0};justify-content:${just(o.valign || 'middle')}">${o.text ? runsHtml(o.text, { ...o, align: o.align || 'center' }) : ''}</div>`;
      }
      if (it.k === 'diamond') {
        const o = it.o, cx = it.x + it.w / 2, cy = it.y + it.h / 2;
        lines.push(`<polygon points="${cx},${it.y} ${it.x + it.w},${cy} ${cx},${it.y + it.h} ${it.x},${cy}" fill="#${o.fill || WHITE}" stroke="#${o.line || INK}" stroke-width="0.017"/>`);
        h += `<div class="a" style="left:${px(it.x + it.w * 0.18)};top:${px(it.y)};width:${px(it.w * 0.64)};height:${px(it.h)};justify-content:center;z-index:2">${runsHtml(o.text, { ...o, align: 'center' })}</div>`;
      }
      if (it.k === 'line') lines.push(`<line x1="${it.x1}" y1="${it.y1}" x2="${it.x2}" y2="${it.y2}" stroke="#${it.o.color || MUTED}" stroke-width="${(it.o.width || 1.5) / 72}" ${it.o.arrow ? `marker-end="url(#m${si}${it.o.color || MUTED})"` : ''}/>`);
      if (it.k === 'table') {
        h += `<table style="left:${px(it.x)};top:${px(it.y)};width:${px(it.colW.reduce((a, b) => a + b, 0))};font-size:${it.o.size || 11}pt">` +
          it.rows.map((row, ri) => '<tr>' + row.map((c, ci) => { const r = typeof c === 'string' ? { t: c } : c;
            return `<td style="width:${px(it.colW[ci])};font-weight:${r.b ? 700 : 400};color:#${r.c || INK};background:#${ri === 0 && it.o.header ? 'E4E1D9' : WHITE}">${esc(r.t)}</td>`; }).join('') + '</tr>').join('') + '</table>';
      }
    }
    svg += lines.join('') + '</svg>';
    const foot = s.dark ? 'A9A49A' : MUTED;
    h = h.replace(/(<div class="s"[^>]*>)$/, '$1') + svg.replace('<svg', '<svg style="z-index:1;pointer-events:none"').replace(/<polygon/g, '<polygon') ;
    h += `<div class="a" style="left:0.6in;top:7.05in;width:6in;height:0.3in;font-size:10pt;color:#${foot}">shesh. · finale · 13 Dec 2026</div><div class="a" style="left:12.45in;top:7.05in;width:0.6in;height:0.3in;font-size:10pt;color:#${foot}">${si + 1}</div></div>`;
  });
  fs.writeFileSync(file, h + '</body></html>');
}

(async () => {
  // Round-one cut: drop the flowchart and architecture slides (4 and 5); their story is on 3, 6, 7 and the live proof.
  { const keep = S.filter((_, i) => i !== 3 && i !== 4); const order = [0, 1, 6, 2, 3, 4, 7, 5, 8]; S.length = 0; S.push(...order.map(i => keep[i])); }   // jury order: problem, market, product + tech, proof, risks, go-to-market
  await toPptx(path.join(OUT, 'Shesh_Finale_Deck.pptx'));
  toHtml(path.join(OUT, 'Shesh_Finale_Deck.html'));
  console.log('slides:', S.length);
})();
