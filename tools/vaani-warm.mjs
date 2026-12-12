// Warm the VAANI voice cache for the demo, and measure the demo end to end with the real models.
//
//   SHESH=http://localhost:3000 node tools/vaani-warm.mjs [--browser] [--phone] [--fixed]
//
// Needs a Shesh server started with SPEECH_PROVIDER=vaani and both VAANI processes running (see docs/VAANI.md).
//   --browser  runs the simulated call of each fictional caller exactly as call.html does: the caller's line is voiced
//              by DhVaani, squeezed to 8 kHz phone audio (ffmpeg), recognised by the SraVaani fine-tune, and the
//              engine answers what was heard. Every voiced line lands in the VAANI disk cache, so the next run of
//              the same demo replays from cache (same audio in → same transcript out).
//   --phone    renders, sentence by sentence, what the phone channel says for the scripted calls (fake Twilio)
//   --fixed    renders every fixed handoff and callback sentence in Hindi and Telugu
// Writes a timing report to stdout (JSON). Audio is never written to the repo.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SHESH = (process.env.SHESH || 'http://localhost:3000').replace(/\/$/, '');
const args = new Set(process.argv.slice(2)); const all = !['--browser', '--phone', '--fixed', '--languages'].some(a => args.has(a));
const report = { started: new Date().toISOString(), lines: [], calls: [] };
const now = () => performance.now();

async function speak(text, lang, speaker) {
  const t0 = now();
  const r = await politely(() => fetch(`${SHESH}/api/speak`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, lang, speaker }), signal: AbortSignal.timeout(180000) }));
  const j = await r.json().catch(() => ({}));
  const ms = Math.round(now() - t0);
  report.lines.push({ lang, chars: text.length, ms, ok: r.ok, cached: !!j.cached, text: text.slice(0, 80) });
  if (!r.ok) { report.failures = (report.failures || 0) + 1; throw new Error(`speak ${r.status}: ${j.error}`); }
  return { ...j, ms };
}
// Shesh rate-limits each address; cached lines come back faster than the limit refills, so wait and retry on 429.
async function politely(send) {
  for (let i = 0; ; i++) { const r = await send(); if (r.status !== 429 || i >= 20) return r; await new Promise(f => setTimeout(f, 4000)); }
}
// The browser resamples to 8 kHz in WebAudio; here ffmpeg does the same before recognition.
function toPhoneWav(b64) {
  const d = mkdtempSync(join(tmpdir(), 'shesh-warm-'));
  try {
    writeFileSync(join(d, 'in.wav'), Buffer.from(b64, 'base64'));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(d, 'in.wav'), '-ac', '1', '-ar', '8000', '-c:a', 'pcm_s16le', join(d, 'out.wav')]);
    return readFileSync(join(d, 'out.wav'));
  } finally { rmSync(d, { recursive: true, force: true }); }
}
async function hear(wav, lang) {
  const t0 = now();
  const r = await politely(() => fetch(`${SHESH}/api/transcribe?lang=${lang === 'hi-IN' ? 'auto' : lang}`, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav, signal: AbortSignal.timeout(60000) }));
  const j = await r.json(); if (!r.ok) throw new Error(`transcribe ${r.status}: ${j.error}`);
  return { ...j, ms: Math.round(now() - t0) };
}

async function browserCall(pid) {
  const { PERSONAS, personaAnswer, callDone } = await import('../public/personas.js');
  const { newConversation, startDocument, turn } = await import('../public/conversation.js');
  const { gateTranslate, toSpoken } = await import('../public/speech-text.js');
  const { READBACK_PHRASES } = await import('../public/readback-i18n.js');
  const { startFiling, filingStep } = await import('../public/filing.js');
  const { personaFilingAnswer } = await import('../public/personas.js');
  const p = PERSONAS[pid]; const log = []; const call = { persona: pid, turns: [], reachedCase: false };
  const sheshSays = async hindi => {
    // Same path as call.js: fixed read-back phrases where they exist, else Hindi (VAANI has no live translation).
    const g = p.lang === 'hi-IN' ? { text: hindi, lang: 'hi-IN' } : await gateTranslate(hindi, p.lang, async () => { throw new Error('no translation'); }, READBACK_PHRASES);
    try { const a = await speak(g.lang === 'hi-IN' ? toSpoken(g.text) : g.text, g.lang); log.push(['shesh', g.text, a.ms]); } catch (e) { log.push(['shesh-FAILED', g.text, e.message]); }
  };
  const callerSays = async text => {
    const a = await speak(text, undefined, p.voice);
    const heard = await hear(toPhoneWav(a.audio), p.lang);
    log.push(['caller', text, a.ms, heard.transcript, heard.ms]); return heard;
  };
  let conv = newConversation({ lang: p.lang });
  let o = startDocument(conv, { ...p.record, source: 'record' }); conv = o.conv;
  await sheshSays(o.replies.filter(Boolean).join(' '));
  let n = 0, prev = '';
  const sig = c => JSON.stringify([c.session.phase, c.diag?.step, !!c.pendingScope, !!c.pendingEvidence, !!c.pendingConflict, !!c.pendingCaseAction, c.session.lastReply]);
  while (!callDone(conv) && n++ < 20) {
    const said = personaAnswer(p, conv); if (said == null) break;
    const s = sig(conv); let heard;
    if (s === prev) { heard = { transcript: said, asText: true }; log.push(['caller(text)', said]); } else heard = await callerSays(said);
    prev = s;
    o = await turn(conv, heard.transcript || '', { understand: null, lang: heard.language_code || null, prob: 1 }); conv = o.conv;
    call.turns.push({ said, heard: heard.transcript, asText: !!heard.asText, phase: conv.session.phase });
    await sheshSays(o.replies.filter(Boolean).join(' '));
  }
  if (conv.activeCase) {
    call.reachedCase = true;
    let { f, say } = startFiling({ member: p.member, record: p.record, summary: conv.activeCase.summary, lang: p.lang });
    await speak(f.lang === 'hi-IN' ? toSpoken(say) : say, f.lang);
    for (let i = 0; i < 24; i++) {
      const ans = personaFilingAnswer(p, f); const heard = await callerSays(ans); const r = filingStep(f, heard.transcript || ''); f = r.f;
      call.turns.push({ said: ans, heard: heard.transcript, phase: 'filing:' + f.phase });
      if (r.say) await speak(f.lang === 'hi-IN' ? toSpoken(r.say) : r.say, f.lang);
      if (r.done) { call.filed = r.filed; break; }
    }
  }
  call.log = log; report.calls.push(call);
}

async function phoneCalls() {
  process.env.CALL_MOCK = '1';
  const K = await import('../channels/call.mjs');
  const C = await import('../channels/cases.mjs');
  const seen = new Set();
  const services = {
    transcribeAudio: async bytes => ({ transcript: bytes.toString('utf8').replace(/^MOCK:/, ''), language_code: null, language_probability: 1 }),
    speakText: async (t, lang) => { const k = lang + '|' + t; if (!seen.has(k)) { seen.add(k); try { await speak(t, lang); } catch { /* recorded */ } } return { audio: '', codec: 'wav' }; },
    translateText: async () => { throw new Error('no translation with VAANI'); },
    understand: async () => null, providerInfo: () => ({ name: 'VAANI', provider: 'vaani' }),
  };
  for (const l of ['hi-IN', 'te-IN']) await services.speakText(K.WAIT_LINES[l], l);   // "one moment" while a new line renders
  await K.onIncoming({}, services, { carrier: 'exotel' });   // the intro as an Exotel call says it (no Polly fallback there)
  let rec = 0; const answer = (id, said) => K.onTurn(id, { RecordingUrl: 'mock://' + encodeURIComponent(said), RecordingSid: 'RE' + rec++ }, services);
  const scripts = {
    ramesh: ['हाँ, सही है', 'शिकायत बंद हो गई, पर मेरे पैसे अभी तक नहीं आए', 'हाँ', 'कल एक पेमेंट आया था, पर पता नहीं PF था या सैलरी', 'हाँ, बना दो', 'सिंडिकेट बैंक', 'आर के यादव', 'रमेश कुमार यादव', 'उन्नीस सौ चौरासी', 'नहीं, कंपनी का नाम बदल गया है', 'कंपनी का नया नाम श्री गणेश टेक्सटाइल्स है', 'हाँ', 'हाँ', 'हाँ', 'हाँ', 'हाँ'],
    lakshmi: ['అవును, సరిగ్గా ఉంది', 'డబ్బులు ఇంకా రాలేదు', 'అవును', 'లేదు, ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'ఆంధ్రా బ్యాంక్, నాన్నతో జాయింట్ ఖాతా', 'లక్ష్మి పి', 'తెలియదు', 'ఒకటి తొమ్మిది తొమ్మిది ఒకటి', 'అవును', 'అవును', 'అవును', 'అవును', 'అవును'],
  };
  for (const [pid, script] of Object.entries(scripts)) {
    const { body } = await K.startCall({ persona: pid, to: '9876543210', pin: 'demo' }, services);
    await K.onVoice(body.id, services); await K.onConsent(body.id, { Digits: '1' }, services);
    for (const s of script) await answer(body.id, s);
    const l = (await K.callLog(body.id, 'demo')).body; report.calls.push({ phone: pid, authorityCase: l.outputs?.authorityCase || null, turns: l.log.length });
    // Callback on that case: one received (Hindi) / not received (Telugu), plus the unclear path.
    const caseId = l.outputs?.authorityCase; if (!caseId) continue;
    await C.officerAction(caseId, 'demo', { type: 'accepted' }); await C.officerAction(caseId, 'demo', { type: 'resolution_returned', data: { kind: 'payment_reprocessed' } });
    const cb = await K.startCallbackCall({ caseId, to: '9876543210', pin: 'demo' }, services);
    await K.onVoice(cb.body.id, services); await K.onConsent(cb.body.id, { Digits: '1' }, services);
    await K.onNoInput(cb.body.id, services);   // unclear once: the keypad line
    await answer(cb.body.id, pid === 'ramesh' ? 'हाँ, आज आ गए' : 'ఇంకా రాలేదు'); await answer(cb.body.id, pid === 'ramesh' ? 'हाँ' : 'అవును');
  }
}

async function fixedLines() {
  const { CALLBACK_LINES, MESSAGE_LINES, DETAILS, RESENT_DAYS } = await import('../public/resolution.js');
  const { startFiling, filingStep } = await import('../public/filing.js');
  const { PERSONAS } = await import('../public/personas.js');
  const { toSpoken, speechChunks } = await import('../public/speech-text.js');
  const lines = [];
  for (const lang of ['hi-IN', 'te-IN']) {
    // Every fixed line of voice filing (public/filing.js) for this language's fictional member, on the main paths.
    const p = Object.values(PERSONAS).find(x => x.lang === lang); const year = String(p.member.birthYear);
    const yes = lang === 'te-IN' ? 'అవును' : 'हाँ', no = lang === 'te-IN' ? 'కాదు' : 'नहीं';
    const paths = [[year, yes, yes, yes, yes, yes], [year, no, 'x', yes], [year, no, 'x', no], ['1900', '1901', yes, no], [year, '?', '?'], [year, yes, yes, yes, no], [year, yes, yes, yes, yes, no]];
    for (const summary of [{}, { amountReceived: 18200, claimAmount: p.record.amount, origin: 'pf' }]) for (const path of paths) {
      let { f, say } = startFiling({ member: p.member, record: p.record, summary, lang }); lines.push([say, lang]);
      for (const x of path) { const r = filingStep(f, x); f = r.f; if (r.say) lines.push([r.say, lang]); if (r.done) break; }
    }
    const L = CALLBACK_LINES[lang];
    // Officer-chosen callback messages: every fixed choice, and "credited on" for the last 21 days.
    const M = MESSAGE_LINES[lang];
    for (const d of RESENT_DAYS) lines.push([M.resent(d), lang], [M.notYet(d), lang]);
    for (const k of Object.keys(DETAILS)) lines.push([M.detail(k), lang], [M.detailAgain(k), lang]);
    lines.push([M.detailDone, lang]);
    for (let i = 0; i < 21; i++) lines.push([M.credited(new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)), lang]);
    lines.push([L.intro.replace(/Twilio/g, 'Exotel'), lang]);   // the same line on an Exotel call
    lines.push([L.intro, lang], [L.open('SH-000000-000000'), lang], [L.readback.received, lang], [L.readback.not_received, lang], [L.again, lang], [L.closed, lang], [L.reopened, lang], [L.human, lang]);
  }
  const seen = new Set();
  for (const [text, lang] of lines) for (const c of (lang === 'hi-IN' ? speechChunks(toSpoken(text), 1) : speechChunks(text, 1))) {
    if (/अक्षर|అక్షరాలు/.test(c) || seen.has(lang + c)) continue;   // the case-character sentence is always rendered live
    seen.add(lang + c); try { await speak(c, lang); } catch { /* recorded in report.lines */ }
  }
}

const caps = await (await fetch(`${SHESH}/api/capabilities`)).json();
if (caps.provider !== 'vaani') { console.error(`The server at ${SHESH} is not running SPEECH_PROVIDER=vaani (provider: ${caps.provider}).`); process.exit(2); }
// English and Telugu replies (public/reply-i18n.js), cut and spoken exactly as the web app does it: every fixed line
// with nothing variable in it, and every sentence of the sample flows (screenshot, passbooks) in both languages.
async function languageLines() {
  const { PHRASES, fixedReply } = await import('../public/reply-i18n.js');
  const { toSpoken } = await import('../public/speech-text.js');
  const C = await import('../public/conversation.js');
  const { SAMPLE_READS, DEMO_DATE } = await import('../public/fixture.js');
  const split = t => t.split(/(?<=[।.!?])\s+/).map(x => x.trim()).filter(Boolean);
  const spoken = (t, lang) => lang === 'te-IN' ? t.replace(/[“”"‘’*_#]/g, '') : toSpoken(t);
  const todo = new Map();
  const add = (text, lang) => { for (const x of split(text)) { const k = spoken(x, lang); if (k.trim()) todo.set(lang + '|' + k, [k, lang]); } };
  for (const lang of ['en-IN', 'te-IN']) for (const v of Object.values(PHRASES[lang])) if (!/[⟦⟪⟬⟮⟨]/.test(v)) add(v, lang);
  const flows = [['startDocument', ['yes', 'My PF claim says settled but I did not get any money', 'yes', 'no payment came', 'yes make the complaint', 'State Bank of India', 'Ramesh Kumar Yadav', 'R K Yadav']],
    ['startDocument', ['అవును', 'నా పీఎఫ్ డబ్బులు ఇంకా రాలేదు', 'అవును', 'ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'Syndicate Bank', 'Ramesh Kumar Yadav', 'Ramesh Kumar Yadav']],
    ['addStatement', ['yes', 'yes']], ['addLedger', ['yes', 'yes']], [null, ['My PF claim says settled but I did not get any money', 'yes', 'I got a payment yesterday', "I don't know", 'yes']]];
  // Hindi too: the sample screenshot, passbooks and two-ledger replies are the first things a visitor hears.
  for (const lang of ['hi-IN', 'en-IN', 'te-IN']) for (const [start, lines] of flows) {
    // Same date as the web app (fixture DEMO_DATE), so dates in the replies match what visitors hear.
    let conv = C.newConversation({ lang: lang === 'hi-IN' ? 'hi-IN' : 'auto', today: DEMO_DATE }); const outs = [];
    if (start === 'startDocument') outs.push(C.startDocument(conv, { ...SAMPLE_READS.document, source: 'sample' }));
    if (start === 'addStatement') outs.push(C.addStatement(conv, SAMPLE_READS.passbook1.transactions));
    if (start === 'addLedger') outs.push(C.addLedger(conv, SAMPLE_READS.epfo.payouts, SAMPLE_READS.passbook2.transactions));
    if (outs[0]) conv = outs[0].conv;
    for (const l of lines) { const o = await C.turn(conv, l, { understand: async () => null }); conv = o.conv; outs.push(o); }
    for (const o of outs) { const h = o.replies.filter(Boolean).join(' '); const t = lang === 'hi-IN' ? h : fixedReply(h, lang); if (t) add(t, lang); }
  }
  console.log(`languages: ${todo.size} Hindi, English and Telugu sentences`);
  for (const [text, lang] of todo.values()) { try { await speak(text, lang); } catch (e) { console.error('not rendered:', e.message); } }
}
if (all || args.has('--languages')) await languageLines();
if (all || args.has('--fixed')) await fixedLines();
if (all || args.has('--phone')) await phoneCalls();
if (all || args.has('--browser')) { await browserCall('ramesh'); await browserCall('lakshmi'); }
const L = report.lines; const fresh = L.filter(l => !l.cached && l.ok);
report.summary = { lines: L.length, failed: L.filter(l => !l.ok).length, fromCache: L.filter(l => l.cached).length, rendered: fresh.length,
  renderSecondsTotal: Math.round(fresh.reduce((s, l) => s + l.ms, 0) / 1000), msPerCharMedian: fresh.length ? fresh.map(l => l.ms / l.chars).sort((a, b) => a - b)[fresh.length >> 1].toFixed(0) : null };
console.log(JSON.stringify(report, null, 1));
