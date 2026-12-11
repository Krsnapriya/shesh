// Live integration check of the speech provider (VAANI, Gemini or the test stand-in) through the real server. Run in CI with the provider's key secret.
// Usage: BASE=http://localhost:3000 node tools/provider-smoke.mjs
import { readFile } from 'node:fs/promises';
const BASE = process.env.BASE || 'http://localhost:3000';
const results = []; let coreFail = false;
const post = async (path, body, headers = { 'Content-Type': 'application/json' }) => {
  const t = Date.now(); const r = await fetch(BASE + path, { method: 'POST', headers, body: headers['Content-Type'] === 'application/json' ? JSON.stringify(body) : body });
  const j = await r.json().catch(() => ({})); return { status: r.status, ms: Date.now() - t, j };
};
const check = async (name, core, fn) => {
  try { const out = await fn(); results.push(`PASS ${name} ${out}`); }
  catch (e) { results.push(`FAIL ${name} :: ${e.message}`); if (core) coreFail = true; }
};
const audioOf = {}; const codecOf = {};
for (const [lang, text] of [['hi-IN', 'कंप्लेंट बंद हो गई, पर मेरे पैसे नहीं आए।'], ['en-IN', 'My PF claim says settled but the money is not in my bank.'], ['te-IN', 'నా పీఎఫ్ డబ్బులు బ్యాంకులో రాలేదు.'], ['bn-IN', 'আমার পিএফের টাকা এখনও আসেনি।'], ['mr-IN', 'माझे पीएफचे पैसे अजून आले नाहीत.'], ['ta-IN', 'என் பிஎஃப் பணம் இன்னும் வரவில்லை.']]) {
  await check(`tts ${lang}`, lang === 'hi-IN', async () => {
    const r = await post('/api/speak', { text, lang });
    if (r.status !== 200 || !r.j.audio) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 200)}`);
    audioOf[lang] = Buffer.from(r.j.audio, 'base64'); codecOf[lang] = r.j.codec || 'mpeg';
    if (process.env.SAVE_AUDIO) { const { mkdirSync, writeFileSync } = await import('node:fs'); mkdirSync(process.env.SAVE_AUDIO, { recursive: true }); writeFileSync(`${process.env.SAVE_AUDIO}/smoke-${lang}.${codecOf[lang] === 'wav' ? 'wav' : 'mp3'}`, audioOf[lang]); }
    return `${r.ms}ms ${r.j.provider || ''} ${r.j.speaker || ''} ${audioOf[lang].length}B`;
  });
}
for (const lang of ['hi-IN', 'te-IN', 'en-IN']) {
  if (!audioOf[lang]) continue;
  await check(`stt roundtrip ${lang} (auto-detect)`, lang === 'hi-IN', async () => {
    const r = await post('/api/transcribe?lang=auto', audioOf[lang], { 'Content-Type': codecOf[lang] === 'wav' ? 'audio/wav' : 'audio/mpeg' });
    if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 200)}`);
    return `${r.ms}ms lang=${r.j.language_code} p=${r.j.language_probability} "${r.j.transcript}"`;
  });
}
const U = [
  ['problem', 'अपने PF क्लेम की परेशानी बताइए।', 'Complaint close ho gayi, par mere paise nahi aaye', 'nonreceipt'],
  ['problem_confirm', 'मैं सही समझी?', 'Ruko… kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi', 'payment_observed'],
  ['source', 'क्या बैंक मैसेज में PF या EPFO लिखा है?', 'haan bhai EPFO likha tha message mein', 'pf'],
  ['source', 'क्या बैंक मैसेज में PF या EPFO लिखा है?', 'nahi', null],
  ['source', 'क्या बैंक मैसेज में PF या EPFO लिखा है?', 'woh toh company wala tha, mahine ka', 'salary'],
  ['amount', 'कितना पैसा आया?', 'bas saat hazaar aaye', 'amount'],
  ['amount', 'कितना पैसा आया?', 'poora aa gaya', 'amount'],
  ['problem', 'అపనే PF సమస్య చెప్పండి', 'నా పీఎఫ్ డబ్బులు ఇంకా బ్యాంకులో రాలేదు', 'nonreceipt'],
  ['consent', 'संदेश बनाऊँ?', 'ha bana do', 'yes'],
  ['review', 'संदेश तैयार है।', 'isko angrezi mein kar do', 'english'],
];
for (const [phase, question, utterance, expect] of U) {
  await check(`understand [${phase}] "${utterance}"`, false, async () => {
    const r = await post('/api/understand', { utterance, phase, question, sessionDate: '2026-11-13', claimAmount: 48500 });
    if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 300)}`);
    const ok = !expect || r.j.kind === expect;
    if (!ok) throw new Error(`got ${r.j.kind} (conf ${r.j.confidence}) expected ${expect} :: ${JSON.stringify(r.j).slice(0, 300)}`);
    return `${r.ms}ms kind=${r.j.kind} amount=${r.j.amount} conf=${r.j.confidence} lang=${r.j.language} readings=${JSON.stringify(r.j.readings).slice(0, 160)} gloss="${r.j.gloss}"`;
  });
}
await check('understand reachable', true, async () => { const r = await post('/api/understand', { utterance: 'haan', phase: 'consent', question: 'संदेश बनाऊँ?' }); if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 300)}`); return r.j.kind; });
for (const lang of ['te-IN', 'ta-IN', 'en-IN', 'bn-IN']) {
  await check(`translate → ${lang}`, false, async () => {
    const r = await post('/api/translate', { text: 'अभी पेमेंट का स्रोत पता नहीं है। रेफरेंस माँगने का संदेश बनाऊँ?', target: lang });
    if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 200)}`); return `${r.ms}ms "${r.j.text}"`;
  });
}
await check('vision read-document', false, async () => {
  const img = await readFile(new URL('../public/sample-screenshot.png', import.meta.url));
  const r = await post('/api/read-document', { image: 'data:image/png;base64,' + img.toString('base64') });
  if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 300)}`);
  if (Number(r.j.amount) !== 48500) throw new Error('wrong amount ' + JSON.stringify(r.j));
  return `${r.ms}ms ${JSON.stringify(r.j)}`;
});
await check('vision read-statement + PassbookMatch', false, async () => {
  const img = await readFile(new URL('../public/sample-passbook.png', import.meta.url));
  const r = await post('/api/read-statement', { image: 'data:image/png;base64,' + img.toString('base64') });
  if (r.status !== 200) throw new Error(`${r.status} ${JSON.stringify(r.j).slice(0, 300)}`);
  const { reconcile } = await import('../public/reconcile.js');
  const out = reconcile({ claim: { amount: 48500, settledDate: '2026-11-10' }, transactions: r.j.transactions, observedDate: '2026-11-12' });
  if (r.j.transactions.length < 8) throw new Error('read only ' + r.j.transactions.length + ' rows: ' + JSON.stringify(r.j).slice(0, 300));
  if (out.verdict !== 'NOT_FOUND' || out.observed?.proposal !== 'salary') throw new Error(`verdict ${out.verdict}, observed ${out.observed?.proposal} :: ${JSON.stringify(r.j.transactions).slice(0, 300)}`);
  return `${r.ms}ms rows=${r.j.transactions.length} verdict=${out.verdict} observed=${out.observed.proposal}`;
});
await check('vision read-epfo + two-ledger match', false, async () => {
  const [epfo, bank] = await Promise.all(['sample-epfo.png', 'sample-passbook-2.png'].map(f => readFile(new URL('../public/' + f, import.meta.url))));
  const e = await post('/api/read-epfo', { image: 'data:image/png;base64,' + epfo.toString('base64') });
  const b = await post('/api/read-statement', { image: 'data:image/png;base64,' + bank.toString('base64') });
  if (e.status !== 200 || b.status !== 200) throw new Error(`${e.status}/${b.status} ${JSON.stringify(e.j).slice(0, 200)}`);
  const { reconcileLedger } = await import('../public/reconcile.js');
  const L = reconcileLedger({ expected: e.j.payouts.map(p => ({ label: p.label, amount: p.amount, settledDate: p.settledDate })), transactions: b.j.transactions });
  if (L.arrived !== 31200 || L.missing !== 17300) throw new Error(`arrived ${L.arrived} missing ${L.missing} :: ${JSON.stringify(e.j.payouts)}`);
  return `${e.ms + b.ms}ms payouts=${e.j.payouts.length} arrived=${L.arrived} missing=${L.missing}`;
});
console.log(results.join('\n'));
if (coreFail) { console.error('Core provider checks failed'); process.exit(1); }
