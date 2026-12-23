// Builds the redesigned web UI (web/, Next.js static export) into public/, next to the engine it loads at runtime,
// and writes a strict Content-Security-Policy into vercel.json (which server.mjs also reads).
// No 'unsafe-inline': every inline script Next emits, and the two fixed inline styles (the toast library's
// stylesheet and a hidden form input), are allowed by their exact SHA-256 hash.
//
// Usage: node tools/build-web.mjs            (build, then copy)
//        node tools/build-web.mjs --no-build (copy an existing web/out)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = join(root, 'web');
const out = join(web, 'out');
const pub = join(root, 'public');
const manifestPath = join(pub, 'web-build.json');

if (!process.argv.includes('--no-build')) {
  const r = spawnSync('npx', ['next', 'build'], { cwd: web, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });
  if (r.status !== 0) process.exit(r.status || 1);
}
if (!existsSync(join(out, 'index.html'))) throw new Error('web/out/index.html missing: run the build first');

// 1. Remove the previous build's files from public/ (never the engine or the classic pages).
if (existsSync(manifestPath)) {
  for (const f of JSON.parse(readFileSync(manifestPath, 'utf8')).files) rmSync(join(pub, f), { force: true, recursive: true });
}

// 2. Copy the new build.
const files = [];
const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : files.push(relative(out, p)); } };
walk(out);
const engine = new Set(['conversation.js', 'meaninglock.js', 'context.js', 'reconcile.js', 'casefile.js', 'diagnose.js', 'speech-text.js', 'readback-i18n.js', 'fixture.js', 'scope.js', 'helpsheet.js', 'redact.js', 'personas.js', 'call.js', 'call.html', 'authority.html', 'authority.js', 'paper.css', 'paper-fonts.css', 'breaker-core.js', 'breaker.html', 'recorder.html', 'site-nav.css', 'breaker.css', 'breaker-page.js']);
for (const f of files) if (engine.has(f)) throw new Error(`web build would overwrite ${f}`);
cpSync(out, pub, { recursive: true });

// 3. Hashes for the CSP.
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;
const scriptHashes = new Set();
const styleAttrHashes = new Set();
const styleElHashes = new Set();
for (const f of files.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(join(out, f), 'utf8');
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) scriptHashes.add(sha(m[1]));
  for (const m of html.matchAll(/\sstyle="([^"]*)"/g)) styleAttrHashes.add(sha(m[1].replaceAll('&amp;', '&').replaceAll('&quot;', '"')));
  for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) styleElHashes.add(sha(m[1]));
}
// The toast library (sonner) injects one constant stylesheet at runtime.
const sonnerSrc = readFileSync(join(web, 'node_modules/sonner/dist/index.mjs'), 'utf8');
const at = sonnerSrc.indexOf('__insertCSS("');
if (at < 0) throw new Error('sonner stylesheet not found: check the version');
let i = at + '__insertCSS('.length + 1, lit = '"';
for (; i < sonnerSrc.length; i++) { lit += sonnerSrc[i]; if (sonnerSrc[i] === '\\') { lit += sonnerSrc[++i]; continue; } if (sonnerSrc[i] === '"') break; }
const sonnerCss = JSON.parse(lit);
// sonner appends its <style> element empty and fills it right after: the browser checks both moments, so the empty
// string's hash is allowed too (an empty stylesheet does nothing). Without it every page logs a CSP error.
const styleHashes = [sha(sonnerCss), sha(''), ...[...styleElHashes].sort()];

const csp = [
  "default-src 'self'",
  `script-src 'self' ${[...scriptHashes].sort().join(' ')}`,
  `style-src 'self' 'unsafe-hashes' ${[...styleHashes, ...[...styleAttrHashes].sort()].join(' ')} https://fonts.googleapis.com`,
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' blob: data:",
  "media-src 'self' blob: data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

const vercelPath = join(root, 'vercel.json');
const v = JSON.parse(readFileSync(vercelPath, 'utf8'));
const h = v.headers.flatMap((x) => x.headers).find((x) => x.key === 'Content-Security-Policy');
h.value = csp;
writeFileSync(vercelPath, JSON.stringify(v, null, 2) + '\n');

// 4. Record what was copied, for the next clean-up.
writeFileSync(manifestPath, JSON.stringify({ files: [...new Set(files.map((f) => f.split('/')[0]))].sort(), scripts: scriptHashes.size, styleAttrs: styleAttrHashes.size }, null, 1) + '\n');
console.log(`web UI copied to public/ (${files.length} files); CSP: ${scriptHashes.size} script hashes, ${styleAttrHashes.size} style-attribute hashes, sonner stylesheet hash`);

// 5. The phone-call page and officer console use the app's fonts; the font file names change with every build.
await import('./paper-fonts.mjs');
