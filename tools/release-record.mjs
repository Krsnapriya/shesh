// Release record for one commit: what went into it and what it passed. Written by CI on every push to main
// (artifact "release-record"). Contents: commit, Node, a CycloneDX-style list of every web dependency (name, version,
// integrity hash from package-lock), SHA-256 of every file Vercel serves or runs, and the deploy gate's results.
//   node tools/release-record.mjs > release.json
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join, relative } from 'node:path';
const root = new URL('..', import.meta.url).pathname;
const sh = (c, a) => { try { return execFileSync(c, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const walk = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? (n === 'node_modules' ? [] : walk(p)) : [p]; });
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const lock = JSON.parse(readFileSync(join(root, 'web/package-lock.json'), 'utf8'));
const components = Object.entries(lock.packages || {}).filter(([k]) => k.startsWith('node_modules/'))
  .map(([k, v]) => ({ type: 'library', name: k.replace(/^.*node_modules\//, ''), version: v.version, scope: v.dev ? 'excluded' : 'required', hashes: v.integrity ? [{ alg: v.integrity.split('-')[0], content: v.integrity.split('-').slice(1).join('-') }] : [] }));
const served = ['server.mjs', 'vercel.json', 'api', 'channels', 'providers', 'public'].flatMap(p => { const a = join(root, p); return statSync(a).isDirectory() ? walk(a) : [a]; })
  .map(p => ({ path: relative(root, p), sha256: sha(p) })).sort((a, b) => a.path.localeCompare(b.path));
let gate = sh(process.execPath, ['tools/deploy-gate.mjs']) || '';
console.log(JSON.stringify({
  format: 'shesh-release-record/1', at: new Date().toISOString(), commit: sh('git', ['rev-parse', 'HEAD']), node: process.version,
  serverDependencies: 'none (server.mjs uses only Node built-ins)',
  sbom: { bomFormat: 'CycloneDX', specVersion: '1.5', components },
  files: { count: served.length, digest: createHash('sha256').update(served.map(f => f.path + ':' + f.sha256).join('\n')).digest('hex'), list: served },
  gate: { passed: /all checks pass/.test(gate), lines: gate.split('\n').filter(l => /^(PASS|FAIL)|Deploy gate:/.test(l)) },
}, null, 1));
