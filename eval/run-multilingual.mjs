// Rules-reader accuracy on a small labelled set (eval/multilingual.json). Internal, synthetic: written by the team,
// not real users. "CLARIFY" means any reading that does not act (unrecognized/unknown/ambiguous).
import { readFileSync } from 'node:fs';
import * as M from '../public/meaninglock.js';
const PH = { problem: M.PHASES.PROBLEM, consent: M.PHASES.CONSENT, amount: M.PHASES.AMOUNT, source: M.PHASES.SOURCE };
const rows = JSON.parse(readFileSync(new URL('./multilingual.json', import.meta.url)));
const by = {}; const misses = [];
for (const [lang, ph, said, want] of rows) {
  const r = M.classifyUtterance(said, PH[ph]); const got = r.kind === 'amount' ? `amount:${r.amount}` : r.kind === 'ambiguous_no' ? 'no' : r.kind;
  const ok = want === 'CLARIFY' ? ['unrecognized', 'unknown', 'ambiguous_no', 'nonreceipt_unconfirmed'].includes(r.kind) : got === want;
  // A wrong ACTION (not a "please repeat") is the dangerous kind of miss.
  const wrongAct = !ok && !['unrecognized', 'unknown'].includes(r.kind);
  (by[lang] ||= { n: 0, ok: 0, clarify: 0, wrongAct: 0 }); by[lang].n++; if (ok) by[lang].ok++; else if (wrongAct) by[lang].wrongAct++; else by[lang].clarify++;
  if (!ok) misses.push({ lang, said, want, got });
}
console.log('lang       n  correct  asked-again  WRONG-ACTION');
for (const [l, x] of Object.entries(by)) console.log(l.padEnd(9), String(x.n).padStart(2), String(x.ok).padStart(8), String(x.clarify).padStart(12), String(x.wrongAct).padStart(13));
const t = Object.values(by).reduce((a, x) => ({ n: a.n + x.n, ok: a.ok + x.ok, w: a.w + x.wrongAct }), { n: 0, ok: 0, w: 0 });
console.log(`total ${t.n}: ${t.ok} correct (${(100 * t.ok / t.n).toFixed(0)}%), ${t.w} wrong actions`);
console.log('misses:', JSON.stringify(misses, null, 0));
