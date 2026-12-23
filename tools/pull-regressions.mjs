// Pulls the regression tests the team approved on /transcripts.html into eval/regressions.json, then runs each one.
// A test Shesh already passes goes in as 'regression' (the deploy gate runs it on every release, strictly).
// A test Shesh still fails goes in as 'regression-open': it is the to-do list, and moves into the gate once fixed.
//   MONITOR_TOKEN=… node tools/pull-regressions.mjs [--base https://shesh-alpha.vercel.app]
//   node tools/pull-regressions.mjs --recheck        (no download: re-run the tests already in the file)
// Tests hold team-written synthetic words only (the server refuses drafts that repeat a caller), so the file can be committed.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as C from '../public/conversation.js';
const file = fileURLToPath(new URL('../eval/regressions.json', import.meta.url));
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const have = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).tests || [] : [];
let tests = have;
if (!process.argv.includes('--recheck')) {
  const tok = process.env.MONITOR_TOKEN; if (!tok) { console.error('Set MONITOR_TOKEN (the same value as on Vercel).'); process.exit(2); }
  const r = await fetch(`${arg('--base') || 'https://shesh-alpha.vercel.app'}/api/monitor/regressions`, { headers: { 'x-monitor-token': tok } });
  if (!r.ok) { console.error(`HTTP ${r.status}`); process.exit(1); }
  const byId = new Map(have.map(t => [t.id, t])); for (const t of (await r.json()).tests) if (!byId.has(t.id)) byId.set(t.id, t);
  tests = [...byId.values()];
}
const passes = async t => { let conv = C.newConversation({ lang: 'hi', today: '2026-12-23' });
  for (const turn of t.turns) { const o = await C.turn(conv, turn.u); conv = o.conv; const act = o.effects.filter(e => e.type === 'state').map(e => e.receipt.action).pop() || null;
    if (turn.a && ![].concat(turn.a).includes(act)) return `line “${turn.u}”: Shesh does ${act}, expected ${[].concat(turn.a).join('|')}`;
    if (turn.e?.draft === false && conv.session.draft) return `line “${turn.u}”: made a draft`; }
  return null; };
for (const t of tests) delete t.by; // who approved stays on the server, not in the public repo
for (const t of tests) { const why = await passes(t); t.split = why ? 'regression-open' : 'regression'; console.log(`${why ? 'OPEN ' : 'GUARD'} ${t.id} ${t.cat}${why ? ' · ' + why : ''}`); }
writeFileSync(file, JSON.stringify({ note: 'Approved on /transcripts.html from real stumbles; synthetic words only. regression = in the deploy gate; regression-open = still to fix.', tests }, null, 1) + '\n');
console.log(`${tests.length} tests: ${tests.filter(t => t.split === 'regression').length} guarding releases, ${tests.filter(t => t.split === 'regression-open').length} open.`);
