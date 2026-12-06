// Measured cost per case: runs N simulated WhatsApp workers through the full journey with Sarvam mocked
// (zero credits), meters the units Sarvam bills, and prices them with Sarvam's published rates.
// Usage: node tools/cost.mjs [workers=200] [--no-cache]
process.env.SARVAM_MOCK = '1'; process.env.WA_MOCK = '1'; process.env.SHESH_TODAY = '2026-11-13';
const N = Number(process.argv[2] || 200);
if (process.argv.includes('--no-cache')) process.env.TTS_CACHE_SIZE = '0';
const S = await import('../server.mjs');
const W = await import('../channels/whatsapp.mjs');

// Sarvam list prices, INR excl. GST, from docs.sarvam.ai/api/pricing (read 6 Dec 2026; sarvam-105b is "introductory" through end-2026).
const PRICE = { asrPerMin: 0.49, ttsPer1k: 2.00 /* bulbul v4-flash */, translatePer1k: 2.00, llmInPer1M: 10, llmOutPer1M: 25, visionInPer1M: 35, visionOutPer1M: 90 /* gemma4 */ };
const BANKS = ['Syndicate Bank', 'State Bank of India', 'Andhra Bank', 'Canara Bank', 'Vijaya Bank', 'HDFC Bank', 'Punjab National Bank', 'Corporation Bank'];
const NAMES = [['Ramesh Kumar Yadav', 'R. K. Yadav'], ['Sunita Devi', 'Sunita Devi'], ['Mohd Arif', 'Mohammad Arif'], ['Lakshmi P', 'Laxmi P'], ['Anil Kumar', 'Sunil Kumar']];
const rnd = (i, k) => ((i * 2654435761 + k * 40503) >>> 0) % 1000 / 1000;
let n = 0;
const msg = (from, m) => ({ from, id: `wamid.cost.${n++}`, ...m });
const voice = (from, s) => msg(from, { type: 'audio', audio: { id: 'sim-voice:' + Buffer.from(s).toString('base64url') } });

// Every worker has a different claim (amount, dates): no unrealistic cache hits on the claim read-back.
let docI = 0; const services = { ...S.services, readDocument: async d => { const r = await S.services.readDocument(d); const i = docI++; return { ...r, amount: 12000 + (i * 7919) % 90000, settledDate: `2026-${String(1 + i % 11).padStart(2, '0')}-${String(1 + i % 27).padStart(2, '0')}`, disposedDate: `2026-12-${String(1 + i % 27).padStart(2, '0')}` }; } };
const start = { ...S.usage }; let messagesOut = 0, voiceNotes = 0, cases = 0;
for (let i = 0; i < N; i++) {
  const from = `9198${String(10000000 + i)}`;
  const [a, b] = NAMES[i % NAMES.length];
  const script = [
    msg(from, { type: 'text', text: { body: 'Namaste' } }), msg(from, { type: 'interactive', interactive: { button_reply: { id: 'consent_yes' } } }),
    msg(from, { type: 'image', image: { id: 'sim-image:claim' } }), voice(from, 'haan sahi hai'),
    voice(from, 'Complaint band ho gayi, par paise nahi aaye'), voice(from, 'haan'),
    ...(rnd(i, 1) < 0.5 ? [voice(from, 'ruko, kal ek payment aaya tha, PF tha ya salary pata nahi'), msg(from, { type: 'image', image: { id: 'sim-image:passbook', caption: 'bank passbook' } }), voice(from, 'haan')]
      : [voice(from, 'koi payment nahi aaya')]),
    voice(from, 'haan bana do'), voice(from, BANKS[i % BANKS.length]), voice(from, a), voice(from, b),
    ...(rnd(i, 2) < 0.6 ? [voice(from, 'file kar diya, number EPFIGMS/E/2026/00' + (12345 + i)), voice(from, 'haan')] : []),
  ];
  for (const m of script) await W.handleMessage(m, services);
  const out = W.outbox.splice(0); messagesOut += out.length; voiceNotes += out.filter(x => x.type === 'audio').length;
  if (out.some(x => x.type === 'text' && /आगे का रास्ता/.test(x.text.body))) cases++;
}
const u = Object.fromEntries(Object.keys(S.usage).map(k => [k, S.usage[k] - start[k]]));
const cost = {
  asr: u.asrSeconds / 60 * PRICE.asrPerMin, tts: u.ttsChars / 1000 * PRICE.ttsPer1k, translate: u.translateChars / 1000 * PRICE.translatePer1k,
  understand: u.llmIn / 1e6 * PRICE.llmInPer1M + u.llmOut / 1e6 * PRICE.llmOutPer1M, vision: u.visionIn / 1e6 * PRICE.visionInPer1M + u.visionOut / 1e6 * PRICE.visionOutPer1M };
const total = Object.values(cost).reduce((a, b) => a + b, 0);
const per = x => (x / N).toFixed(3);
const report = { workers: N, casesOpened: cases, cache: process.env.TTS_CACHE_SIZE === '0' ? 'off' : 'on (per instance LRU)',
  perWorker: { asrSeconds: +(u.asrSeconds / N).toFixed(1), ttsCharsBilled: Math.round(u.ttsChars / N), ttsCharsServedFromCache: Math.round(S.ttsStats.hitChars / N), llmCalls: +(u.llmCalls / N).toFixed(1), visionCalls: +(u.visionCalls / N).toFixed(1), whatsappMessagesOut: +(messagesOut / N).toFixed(1), voiceNotes: +(voiceNotes / N).toFixed(1) },
  inrPerWorker: { asr: per(cost.asr), tts: per(cost.tts), translate: per(cost.translate), understand: per(cost.understand), vision: per(cost.vision), total: per(total) } };
console.log(JSON.stringify(report, null, 1));
