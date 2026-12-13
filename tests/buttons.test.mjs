// Every button on the static pages is wired to code, and no page relies on an inline script the CSP would block.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const dir = new URL('../public/', import.meta.url).pathname;
const PAGES = ['authority.html', 'call.html', 'breaker.html', 'recorder.html', 'classic.html'];
const csp = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8')).headers.flatMap(h => h.headers).find(h => h.key === 'Content-Security-Policy').value;
const jsOf = html => {
  let js = [...html.matchAll(/<script[^>]*src="\/?\.?\/?([^"]+)"/g)].map(m => m[1]).filter(s => existsSync(dir + s)).map(s => readFileSync(dir + s, 'utf8')).join('\n');
  for (const m of js.matchAll(/from '\.\/([^']+)'/g)) if (existsSync(dir + m[1])) js += readFileSync(dir + m[1], 'utf8');
  return js;
};
for (const page of PAGES) test(`${page}: every button and form is wired`, () => {
  const html = readFileSync(dir + page, 'utf8'), js = jsOf(html);
  for (const [, attrs, label] of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
    if (/type="submit"/.test(attrs)) continue;
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1], data = /\bdata-([a-z-]+)=/.exec(attrs)?.[1];
    const camel = data && data.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const bound = (id && (js.includes(`#${id}`) || js.includes(`'${id}'`))) || (data && (js.includes(camel) || js.includes(`data-${data}`)));
    assert.ok(bound, `${page}: button ${id || label.trim().slice(0, 30)} has no handler`);
  }
  for (const [, f] of html.matchAll(/<form\b[^>]*id="([^"]+)"/g)) assert.ok(js.includes(`#${f}`), `${page}: form ${f} has no handler`);
  assert.doesNotMatch(html, /\son(click|submit|change|input)=/, `${page}: inline event handlers are blocked by the CSP`);
});
test('no inline <script> outside the CSP hashes (that broke the recorder buttons)', () => {
  for (const page of readdirSync(dir).filter(f => f.endsWith('.html'))) {
    for (const [, body] of readFileSync(dir + page, 'utf8').matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
      if (!body.trim()) continue;
      const h = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
      assert.ok(csp.includes(h) || /type="application\/(ld\+)?json"/.test(body), `${page}: inline script not in the CSP`);
    }
  }
});
