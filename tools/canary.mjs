// Live canary: is the public site up, and does it still understand the key conversations? Run by .github/workflows/monitor.yml.
// Canary turns send canary:true so they are not logged as real conversations. Prints JSON; exit 1 on any failure.
const BASE = process.env.BASE || 'https://shesh-alpha.vercel.app';
const CASES = [
  { name: '₹50,000 story in Devanagari', lines: ['मैंने पीएफ निकाला था', 'पचास हज़ार', 'क्लेम सेटल हो गया, हाँ लेकिन मिला नहीं', 'हाँ', 'नहीं, कोई पेमेंट नहीं आया', 'हाँ बना दो'],
    want: c => c.session.facts?.claimAmount?.value === 50000 && c.session.worker.nonreceipt === 'yes' && !!c.session.draft },
  { name: 'a question is not consent', lines: ['paisa nahi aaya', 'haan', 'nahi, koi payment nahi aaya', 'reference number kya hota hai?'], want: c => !c.session.draft },
  { name: 'a refusal after "haan" declines', lines: ['paisa nahi aaya', 'haan', 'nahi, koi payment nahi aaya', 'haan ruko, abhi mat banao'], want: c => !c.session.draft },
  { name: '"haan, paisa aa gaya" is a payment', lines: ['paisa nahi aaya', 'haan, paisa aa gaya'], want: c => c.session.worker.paymentObserved === 'yes' },
  { name: 'English caller', lines: ['my claim shows settled but the money did not come', 'yes'], want: c => c.session.worker.nonreceipt === 'yes' },
];
const res = { base: BASE, at: new Date().toISOString(), ok: true, health: null, cases: [] };
const ms = [];   // every request's time, for the speed target (docs/SLO.md)
const get = async (p, o) => { const t = Date.now(); const r = await fetch(BASE + p, { ...o, signal: AbortSignal.timeout(20000) }); const j = await r.json().catch(() => ({})); ms.push(Date.now() - t); return [r.status, j]; };
try { const [st, h] = await get('/api/health'); res.health = { status: st, ok: h.ok, commit: h.commit }; if (st !== 200 || !h.ok) res.ok = false; } catch (e) { res.health = { error: e.message }; res.ok = false; }
for (const k of CASES) {
  let conv = null, ok = false, error = null;
  try { for (const u of k.lines) { const [st, o] = await get('/api/turn', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ conv, utterance: u, canary: true }) }); if (st !== 200 || !o.conv) throw new Error(`HTTP ${st} at “${u}”`); conv = o.conv; } ok = !!k.want(conv); }
  catch (e) { error = e.message; }
  res.cases.push({ name: k.name, ok, error }); if (!ok) res.ok = false;
}
const sorted = [...ms].sort((a, b) => a - b), pct = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? null;
res.latency = { requests: ms.length, p50: pct(0.5), p95: pct(0.95), max: sorted.at(-1) ?? null };
const P95_TARGET = Number(process.env.P95_TARGET_MS) || 2000;
res.slow = res.latency.p95 != null && res.latency.p95 > P95_TARGET;   // reported, not a failure: speed has its own target
console.log(JSON.stringify(res, null, 1));
process.exit(res.ok ? 0 : 1);
