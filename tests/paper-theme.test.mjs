// The phone-call page and the officer console share the main app's look (public/paper.css) and its fonts
// (public/paper-fonts.css, generated from the Next build by tools/paper-fonts.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const pub = new URL('../public/', import.meta.url);
test('paper theme: both pages load it, and every font file it names exists', () => {
  for (const page of ['call.html', 'authority.html']) {
    const html = readFileSync(new URL(page, pub), 'utf8');
    assert.match(html, /href="\.\/paper-fonts\.css"/); assert.match(html, /href="\.\/paper\.css"/);
    assert.doesNotMatch(html, /styles\.css|call\.css|authority\.css/, page);
    assert.match(html, /class="ticker"/, page);
  }
  const css = readFileSync(new URL('paper-fonts.css', pub), 'utf8');
  const urls = [...css.matchAll(/url\(["']?\.\/(_next\/static\/media\/[^"')]+)/g)].map(m => m[1]);
  assert.ok(urls.length >= 12, 'fonts listed');
  for (const u of urls) assert.ok(existsSync(new URL(u, pub)), 'missing ' + u + ' (rerun node tools/paper-fonts.mjs)');
  for (const fam of ['Fraunces', 'Hanken Grotesk', 'Anek Devanagari', 'Anek Telugu', 'JetBrains Mono']) assert.match(css, new RegExp('font-family:"?' + fam));
});
