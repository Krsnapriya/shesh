// Deploy gate: nothing reaches beta testers unless every check passes.
//   node tools/deploy-gate.mjs           → exit 0 when all pass, 1 when any fails (CI, local).
//   node tools/deploy-gate.mjs --vercel  → Vercel "Ignored Build Step" semantics: exit 1 = build, exit 0 = skip this deploy.
// Checks: all tests; the conversation benchmark on every split and with stub models (0 wrong facts/actions);
// the single-utterance set (0 wrong actions); the Breaker (no violation beyond the documented one).
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vercel = process.argv.includes('--vercel');
// Checks run with a clean environment: on Vercel the build has the live keys (store, PINs, providers), and tests must
// never touch the real store or behave differently because a key happens to be set.
const CLEAN_ENV = { PATH: process.env.PATH || '/usr/bin:/bin', HOME: process.env.HOME || '/tmp', TZ: 'UTC', LANG: 'C.UTF-8' };
const node = (args, timeout = 240000) => execFileSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout, env: CLEAN_ENV, stdio: ['ignore', 'pipe', 'pipe'] });
console.log(`Deploy gate on Node ${process.version}`);
const checks = [];
const check = async (name, fn) => { try { const note = await fn(); checks.push({ name, ok: true, note }); } catch (e) { checks.push({ name, ok: false, note: String(e.stdout || e.message || e).split('\n').filter(l => /^not ok|✗|^Error|BLOCKED/.test(l.trim())).slice(0, 12).join('\n') || String(e.message).slice(0, 400) }); } };
await check('tests', () => { const o = node(['--test', '--test-reporter=tap', ...require_tests()]); const p = o.match(/^# pass (\d+)/m)?.[1], f = o.match(/^# fail (\d+)/m)?.[1]; if (f !== '0') throw Object.assign(new Error(`${f} failing`), { stdout: o }); return `${p} pass`; });
for (const [split, model] of [['all'], ['all', 'agree'], ['all', 'wrong'], ['all', 'abstain']])
  await check(`conversations ${split}${model ? ' / stub model ' + model : ''}`, () => { const o = node(['eval/run-dialogues.mjs', '--split', split, ...(model ? ['--model', model] : [])]); if (!/wrong 0 \(critical 0/.test(o)) throw Object.assign(new Error('wrong facts or actions'), { stdout: o }); return o.match(/^checks.*$/m)?.[0]; });
await check('single utterances', () => { const o = node(['eval/run-multilingual.mjs']); if (!/, 0 wrong actions/.test(o)) throw Object.assign(new Error('wrong actions'), { stdout: o }); return o.match(/^total.*$/m)?.[0]; });
await check('breaker', () => { const o = node(['--input-type=module', '-e', `import * as M from './public/meaninglock.js';import * as R from './public/reconcile.js';import * as C from './public/casefile.js';import {runBreaker} from './public/breaker-core.js';const r=runBreaker({M,R,C,fuzz:2000,seedIn:7});if(r.unexpected.length){console.log(r.unexpected.map(f=>'✗ '+f.category+': '+(f.said||f.name)).join('\\n'));process.exit(1);}console.log(r.total.cases+' cases');`]); return o.trim(); });
function require_tests() { return execFileSync('sh', ['-c', 'ls tests/*.test.mjs'], { cwd: root, encoding: 'utf8' }).trim().split('\n'); }
for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.note ? '  · ' + c.note.replace(/\n/g, '\n      ') : ''}`);
const ok = checks.every(c => c.ok);
console.log(ok ? 'Deploy gate: all checks pass.' : 'Deploy gate: BLOCKED. Fix the failures above; this commit will not be deployed.');
process.exit(vercel ? (ok ? 1 : 0) : (ok ? 0 : 1));
