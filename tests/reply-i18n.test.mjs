// English and Telugu callers: understood, and answered in their language with fixed lines (no live translation).
import test from 'node:test';
import assert from 'node:assert/strict';
const { PHRASES, templ, fixedReply } = await import('../public/reply-i18n.js');
const { gateTranslate, sameFacts } = await import('../public/speech-text.js');
const C = await import('../public/conversation.js');
const M = await import('../public/meaninglock.js');
const { SAMPLE_READS } = await import('../public/fixture.js');
const { scriptLanguage } = await import('../providers/vaani.mjs');
const { missing } = await import('../tools/reply-phrases.mjs');

const MARK = /⟦\d+⟧|⟪\d+⟫|⟬\d+⟭|⟮\d+⟯|⟨#⟩/g;
const marks = s => (s.match(MARK) || []).sort().join(), digits = s => (s.replace(MARK, '').match(/\d+/g) || []).sort().join();

test('every fixed line keeps every marker and every number of its Hindi sentence', () => {
  for (const [lang, table] of Object.entries(PHRASES)) for (const [k, v] of Object.entries(table)) {
    assert.equal(marks(v), marks(k), `${lang}: ${k}`); assert.equal(digits(v), digits(k), `${lang}: ${k}`);
    assert.doesNotMatch(v, /[ऀ-ॿ]/, `${lang} line has Hindi left in it: ${v}`);
  }
  assert.equal(Object.keys(PHRASES['en-IN']).length, Object.keys(PHRASES['te-IN']).length);
});

test('every sentence the conversation reaches has an English and a Telugu line', async () => {
  const r = await missing(1500, 11);
  assert.ok(r.total > 150, `reached ${r.total}`);
  assert.deepEqual(r.missing.map(m => `${m.lang} ${m.key}`), []);
});

test('templates lift out amounts, dates, names, relations and the case id, and put them back in the target language', () => {
  const { key, v } = templ('स्क्रीनशॉट में ₹48,500 का क्लेम 10 नवंबर 2026 को ‘Settled’ दिख रहा है।');
  assert.equal(key, 'स्क्रीनशॉट में ⟦1⟧ का क्लेम ⟦2⟧ ⟬1⟭ ⟦3⟧ को ‘⟪1⟫ दिख रहा है।'); assert.deepEqual(v.n, ['₹48,500', '10', '2026']);
  assert.equal(fixedReply('शिकायत 12 नवंबर 2026 को बंद हुई।', 'en-IN'), 'The complaint was closed on 12 November 2026.');
  assert.equal(fixedReply('शिकायत 12 नवंबर 2026 को बंद हुई।', 'te-IN'), 'ఫిర్యాదు 12 నవంబర్ 2026న ముగిసింది.');
  assert.equal(fixedReply('नॉमिनी की सूची तैयार है: पत्नी 50%, बेटी 50%।', 'en-IN'), 'The nominee list is ready: wife 50%, daughter 50%.');
  assert.match(fixedReply('आपका केस SH 261120 FOJK तैयार है।', 'en-IN'), /^Your case SH 261120 FOJK is ready\.$/);
  assert.equal(fixedReply('यह कोई नया वाक्य है जो तालिका में नहीं।', 'en-IN'), null, 'one unknown sentence → the reply stays Hindi, never half-translated');
});

test('a whole conversation in English and in Telugu, with no translation service at all', async () => {
  const none = async () => { throw new Error('no live translation'); };
  for (const [lang, lines] of [['en-IN', ['yes', 'My PF claim says settled but I did not get any money', 'yes', 'no payment came', 'yes make the complaint', 'State Bank of India', 'Ramesh Kumar Yadav', 'R K Yadav']],
    ['te-IN', ['అవును', 'నా పీఎఫ్ డబ్బులు ఇంకా రాలేదు', 'అవును', 'ఏ పేమెంట్ రాలేదు', 'అవును, మెసేజ్ తయారు చేయండి', 'State Bank of India', 'Ramesh Kumar Yadav', 'R K Yadav']]]) {
    let o = C.startDocument(C.newConversation({ lang: 'auto', today: '2026-11-20' }), { ...SAMPLE_READS.document, source: 'sample' }); let conv = o.conv;
    const said = [o];
    for (const l of lines) { o = await C.turn(conv, l, { understand: async () => null }); conv = o.conv; said.push(o); }
    for (const x of said) {
      const hi = x.replies.filter(Boolean).join(' '); if (!hi) continue;
      const g = await gateTranslate(hi, lang, none, {});
      assert.equal(g.lang, lang, `${lang} fell back to Hindi for: ${hi}`); assert.ok(sameFacts(g.text, hi));
    }
    assert.ok(conv.activeCase, `${lang}: the case opened`);
  }
});

test('the reply language follows the script VAANI wrote in (VAANI names no language in "auto")', () => {
  assert.equal(scriptLanguage('my claim says settled but i did not get any money'), 'en-IN');
  assert.equal(scriptLanguage('నా పీఎఫ్ డబ్బులు ఇంకా రాలేదు'), 'te-IN');
  assert.equal(scriptLanguage('मेरा पैसा नहीं आया'), 'hi-IN');
  assert.equal(scriptLanguage('paisa nahi aaya abhi tak'), 'hi-IN', 'romanised Hindi stays Hindi');
  assert.equal(scriptLanguage(''), null);
});

test('English is read right: non-receipt, a payment seen, "still waiting" is not a correction, login help', async () => {
  const first = async t => (await C.turn(C.newConversation({ lang: 'auto', today: '2026-11-20' }), t, { understand: async () => null })).replies.join(' ');
  for (const t of ['My PF claim says settled but I did not get any money', 'I did not receive my PF money', 'the money never reached my account', 'still waiting for my PF amount', 'I have not got my provident fund'])
    assert.match(await first(t), /पैसा खाते में नहीं दिखा/, t);
  assert.match(await first('I got a payment yesterday'), /पेमेंट आया/);
  assert.doesNotMatch(await first('I got a payment yesterday'), /नहीं दिखा/);
  assert.match(await first('OTP is not coming'), /आधार/);
});

test('amounts in English and Telugu words; Telugu and English commands', () => {
  const amt = t => M.classifyUtterance(t, 'amount').amount;
  assert.equal(amt('forty eight thousand five hundred'), 48500); assert.equal(amt('ten thousand'), 10000);
  assert.equal(amt('నలభై ఎనిమిది వేల ఐదు వందలు'), 48500); assert.equal(amt('పది వేలు'), 10000); assert.equal(amt('दस हज़ार'), 10000);
  for (const [t, k] of [['వినిపించండి', 'readout'], ['మార్చండి', 'edit_draft'], ['చిన్నగా', 'short'], ['ఇంగ్లీష్‌లో', 'english'], ['read it out', 'readout'], ['change it', 'edit_draft']])
    assert.equal(M.classifyUtterance(t, 'review').kind, k, t);
});

// The English and Telugu shortcut chips (web/lib/shesh/view.ts): each value, tapped in its state, must be understood
// and must keep the reply language. The chip table is read from the source so the test and the app never drift.
test('every English and Telugu shortcut chip is understood where it is shown, and keeps the language', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../web/lib/shesh/view.ts', import.meta.url), 'utf8');
  const lit = src.slice(src.indexOf('export const CHIP_SETS'), src.indexOf('const HINDI: ChipSet'));
  const SETS = Function('return ' + lit.slice(lit.indexOf('= {') + 2))();
  const { scriptLanguage: typed } = await import('../public/speech-text.js');
  const NOT_UNDERSTOOD = /कृपया बताइए कि PF का पैसा|कितनी रकम मिली\?|रिश्ते बताइए|कहिए “English में”, “छोटा करो”, या नीचे/;
  for (const [lang, set] of Object.entries(SETS)) {
    const te = lang === 'te-IN';
    const S = te ? { open: 'నా పీఎఫ్ క్లెయిమ్ సెటిల్ అయింది కానీ డబ్బు రాలేదు', yes: 'అవును', none: 'ఏ పేమెంట్ రాలేదు', make: 'అవును, మెసేజ్ తయారు చేయండి', skip: 'వదిలేయండి', pf: 'అవును EPFO అని ఉంది', nom: 'పీఎఫ్ లో నామినీ చేర్చాలి' }
      : { open: 'My PF claim says settled but I did not get any money', yes: 'yes', none: 'no payment came', make: 'yes make it', skip: 'skip', pf: 'yes it said EPFO', nom: 'I want to add a nominee in PF' };
    const before = {
      welcome: [false, []],
      problem_confirm: [false, [S.open]], source: [true, [S.yes, S.open, S.yes]], amount: [true, [S.yes, S.open, S.yes, S.pf]],
      consent: [true, [S.yes, S.open, S.yes, S.none]], review: [true, [S.yes, S.open, S.yes, S.none, S.make, S.skip, S.skip]],
    };
    const states = [...Object.entries(set.chips).filter(([k]) => before[k]).map(([k, chips]) => [k, chips, ...before[k]]),
      ['case', set.kase, ...before.review], ['nominee', set.nom.who, false, [S.nom, S.yes]]];
    for (const [state, chips, doc, pre] of states) for (const [label, value] of chips) {
      let conv = C.newConversation({ lang: 'auto', today: '2026-11-20' }); let o;
      if (doc) conv = C.startDocument(conv, { ...SAMPLE_READS.document, source: 'sample' }).conv;
      for (const l of [...pre, value]) { o = await C.turn(conv, l, { understand: async () => null }); conv = o.conv; }
      const said = o.replies.join(' ');
      if (state !== 'welcome') assert.equal(conv.replyLang, lang, `${lang} ${state} “${label}” switched language`);
      assert.ok(!NOT_UNDERSTOOD.test(said), `${lang} ${state} “${label}” → ${said.slice(0, 80)}`);
      assert.ok(said.trim() === '' || fixedReply(said, lang) || o.effects?.some(e => e.type === 'reading'), `${lang} ${state} “${label}” has no ${lang} line: ${said.slice(0, 80)}`);
    }
  }
  assert.equal(typed('not all of it came'), 'en-IN');
  assert.equal(M.classifyUtterance('poore nahi aaye', 'amount').kind !== 'amount' || M.classifyUtterance('poore nahi aaye', 'amount').amount !== -1, true);
  assert.equal(M.classifyUtterance('not all of it came', 'amount').amount ?? null, null);
  assert.equal(M.classifyUtterance('all of it came', 'amount').amount, -1);
});

test('a day said in words ("बारह नवंबर") keeps its date in English and Telugu', async () => {
  const s = 'स्क्रीनशॉट में ₹48,500 का क्लेम 10 नवंबर 2026 को ‘Settled’ दिख रहा है। शिकायत बारह नवंबर को बंद हुई। सही पढ़ा?';
  const none = async () => { throw new Error('no live translation'); };
  const en = await gateTranslate(s, 'en-IN', none), te = await gateTranslate(s, 'te-IN', none);
  assert.equal(en.lang, 'en-IN'); assert.match(en.text, /closed on 12 November\./);
  assert.equal(te.lang, 'te-IN'); assert.match(te.text, /12 నవంబర్\u200cన ముగిసింది/);
});
