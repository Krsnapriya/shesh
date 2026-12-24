/* Conversation reviewer: reads every helpline call and every website conversation the way a human reviewer would,
 * and flags where Shesh stumbled. Deterministic and pure (no model call), so it costs nothing and cannot invent.
 * Input is a normalised list of turns: { who: 'caller'|'shesh', text?, action?, verdict?, reason?, phase?, at? }.
 * Website turns carry outcomes only (action, verdict, phase), never the person's words.
 */
const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[।!?.,:;"“”]+/g, ' ').replace(/\s+/g, ' ').trim();

// What a person says when the assistant is not understanding them.
const FRUSTRATED = /samajh\s*nahi|samjh\s*nahi|samjhe\s*nahi|kya\s*bol\s*rah|kya\s*keh\s*rah|galat\s*(?:samjh|hai|bol)|maine\s*(?:ye|yeh|wo)\s*nahi\s*kaha|phir\s*se\s*(?:wahi|vahi)|baar\s*baar|aadmi\s*se\s*baat|insaan\s*se|human|real\s*person|agent\s*se\s*baat|customer\s*care|you\s*are\s*not\s*understanding|not\s*what\s*i\s*said|that'?s\s*wrong|i\s*already\s*(?:said|told)|hello\s*hello|samajh\s*mein\s*nahi|समझ\s*नहीं|मैंने\s*(?:ये|यह)\s*नहीं\s*कहा|गलत|बार\s*बार|इंसान\s*से|अर्थ\s*नहीं|అర్థం\s*కాలేదు|నేను\s*అలా\s*చెప్పలేదు|తప్పు|మనిషితో|ಅರ್ಥ\s*ಆಗಿಲ್ಲ/i;
// Shesh saying it did not understand.
const SHESH_LOST = /फिर\s*से\s*(?:कहें|बोलिए)|एक\s*बार\s*फिर|समझ\s*नहीं\s*पाई|ठीक\s*से\s*नहीं\s*समझ|स्पष्ट\s*नहीं\s*है।\s*इसे\s*UNKNOWN|आवाज़\s*या\s*शब्द\s*नहीं\s*मिले|did\s*not\s*(?:quite\s*)?understand|please\s*say\s*it\s*again|అర్థం\s*కాలేదు/i;
const ASK_AGAIN = new Set(['RETRY', 'ASK_AGAIN', 'REPEAT_CONFIRMATION']);
const GAVE_UP = new Set(['BOUNDED_FALLBACK', 'NO_CONSENT_FALLBACK']);
const DONE = new Set(['DRAFT_CREATED', 'SUMMARY', 'STOP', 'REVIEW_DRAFT', 'READ_DRAFT']);
const script = s => /[\u0c00-\u0c7f]/.test(s) ? 'te' : /[\u0c80-\u0cff]/.test(s) ? 'kn' : /[\u0900-\u097f]/.test(s) ? 'hi' : /[a-z]/i.test(s) ? 'latin' : null;

export const KINDS = {
  loop: 'Asked the same thing three times or more',
  asked_again: 'Asked again twice in a row (did not understand)',
  gave_up: 'Gave up on a question after repeated unclear answers',
  frustrated: 'The person sounded frustrated or said Shesh misunderstood',
  shesh_lost: 'Shesh said it did not understand, twice or more',
  clarify_streak: 'MeaningLock could not settle a reading twice in a row',
  model_rejected: 'The listening model proposed something MeaningLock refused',
  language: 'Shesh replied in a different script from the caller, twice or more',
  long_reply: 'A phone reply too long to follow by ear (over 320 characters)',
  dropped: 'The conversation stopped mid-way (no draft, no summary)',
};

/** Review one conversation. Returns [{kind, turn, note}] (turn = index of the turn that shows it). */
export function reviewConversation(turns = [], { channel = 'web', finished = true } = {}) {
  const out = []; const add = (kind, turn, note = '') => { if (!out.some(f => f.kind === kind)) out.push({ kind, turn, note }); };
  const shesh = turns.map((t, i) => ({ ...t, i })).filter(t => t.who === 'shesh');
  const caller = turns.map((t, i) => ({ ...t, i })).filter(t => t.who === 'caller');
  // The same question three times (same text after numbers are removed).
  const seen = new Map();
  for (const t of shesh) if (t.text) { const k = norm(t.text).replace(/\d+/g, '#').slice(0, 120); seen.set(k, (seen.get(k) || 0) + 1); if (seen.get(k) === 3) add('loop', t.i, t.text.slice(0, 120)); }
  let streak = 0, clar = 0, lost = 0;
  for (const t of shesh) {
    streak = ASK_AGAIN.has(t.action) || t.verdict === 'CLARIFY' && !t.action?.startsWith('CONFIRM') ? streak + 1 : 0; if (streak >= 2) add('asked_again', t.i);
    clar = t.verdict === 'CLARIFY' ? clar + 1 : 0; if (clar >= 2) add('clarify_streak', t.i);
    if (GAVE_UP.has(t.reason)) add('gave_up', t.i, t.reason);
    if (t.verdict === 'REJECT') add('model_rejected', t.i);
    if (t.text && SHESH_LOST.test(t.text) && ++lost >= 2) add('shesh_lost', t.i);
    if (channel === 'call' && t.text && t.text.length > 320) add('long_reply', t.i, `${t.text.length} characters`);
  }
  for (const t of caller) if (t.text && FRUSTRATED.test(norm(t.text))) add('frustrated', t.i);
  if (channel === 'call') {
    let mismatch = 0;
    for (let i = 1; i < turns.length; i++) if (turns[i].who === 'shesh' && turns[i - 1].who === 'caller') {
      const a = script(turns[i - 1].text || ''), b = script(turns[i].text || '');
      // Latin from the caller may be English or romanised Hindi/Telugu, so only clear script switches count.
      if (a && b && a !== 'latin' && b !== 'latin' && a !== b && ++mismatch >= 2) add('language', i);
    }
  }
  const last = shesh[shesh.length - 1];
  if (finished && shesh.length >= 3 && last && !DONE.has(last.action) && !(last.text && /संदेश तैयार|धन्यवाद|नमस्ते|ready|thank/i.test(last.text)) && last.phase !== 'welcome') add('dropped', last.i, last.action || '');
  return out;
}

// A phone call as stored by channels/sarvam-agent.mjs: st.log = [{who:'caller'|'shesh', text, at}].
export const callTurns = log => (log || []).map(l => ({ who: l.who === 'shesh' ? 'shesh' : 'caller', text: l.text, at: l.at }));
// An uploaded transcript: lines "SHESH: …" / "CALLER: …" / "agent: …" / "user: …".
export function textTurns(text) {
  return String(text || '').split('\n').map(l => l.match(/^\s*(?:\[[^\]]*\]\s*)?(shesh|agent|assistant|caller|user)\s*:\s*(.*)$/i)).filter(Boolean)
    .map(m => ({ who: /shesh|agent|assistant/i.test(m[1]) ? 'shesh' : 'caller', text: m[2] }));
}
// Website turns (outcome only): grouped by conversation id.
export function webConversations(events = []) {
  const by = new Map();
  for (const e of events) if (e && e.rid) { if (!by.has(e.rid)) by.set(e.rid, []); by.get(e.rid).push(e); }
  return [...by.entries()].map(([rid, ev]) => {
    ev.sort((a, b) => String(a.t).localeCompare(String(b.t)));
    return { id: rid, at: ev[0].t, turns: ev.flatMap(e => [{ who: 'caller' }, { who: 'shesh', action: e.action, verdict: e.verdict, reason: e.reason, phase: e.phase, at: e.t }]) };
  });
}

/** Review everything. `idleMs`: a conversation idle this long counts as finished (for 'dropped'). */
export function reviewAll({ calls = [], imported = [], web = [] } = {}, { now = Date.now(), idleMs = 30 * 60000 } = {}) {
  const findings = [];
  const fin = at => !at || now - Date.parse(at) > idleMs;
  for (const c of calls) for (const f of reviewConversation(callTurns(c.log), { channel: 'call', finished: fin(c.last || c.started) }))
    findings.push({ source: 'call', id: c.interactionId || c.id, ...f, at: f.kind === 'dropped' ? new Date(Date.parse(c.last || c.started) + idleMs).toISOString() : (callTurns(c.log)[f.turn]?.at || c.last || c.started), said: callTurns(c.log)[f.turn]?.text || '' });
  for (const x of imported) for (const f of reviewConversation(textTurns(x.text), { channel: 'call', finished: true }))
    findings.push({ source: 'uploaded', id: x.id, at: x.at, title: x.title, ...f, said: textTurns(x.text)[f.turn]?.text || '' });
  for (const w of webConversations(web)) for (const f of reviewConversation(w.turns, { channel: 'web', finished: fin(w.turns.at(-1)?.at) }))
    findings.push({ source: 'web', id: w.id, ...f, at: f.kind === 'dropped' ? new Date(Date.parse(w.turns.at(-1)?.at || w.at) + idleMs).toISOString() : (w.turns[f.turn]?.at || w.at) });
  const counts = Object.fromEntries(Object.keys(KINDS).map(k => [k, findings.filter(f => f.kind === k).length]));
  return { findings, counts, groups: groupFindings(findings, { calls, imported, web }), reviewed: { calls: calls.length, uploaded: imported.length, web: webConversations(web).length } };
}

// Groups of similar stumbles: same kind, same place in the conversation (website: the phase; calls and uploads: the
// caller's language/script), so 18 separate alerts read as one pattern. Words never enter the key.
const LANG = { te: 'Telugu script', kn: 'Kannada script', hi: 'Devanagari', latin: 'Latin letters (English or romanised)' };
export function groupFindings(findings, { calls = [], imported = [], web = [] } = {}) {
  const callBy = new Map(calls.map(c => [c.interactionId || c.id, callTurns(c.log)])), upBy = new Map(imported.map(x => [x.id, textTurns(x.text)]));
  const phaseBy = new Map(webConversations(web).map(w => [w.id, w.turns]));
  const groups = new Map();
  for (const f of findings) {
    let where = 'unknown';
    if (f.source === 'web') where = 'phase ' + ((phaseBy.get(f.id) || [])[f.turn]?.phase || 'unknown');
    else { const t = (f.source === 'call' ? callBy : upBy).get(f.id) || []; const c = t.slice(0, (f.turn ?? 0) + 1).reverse().find(x => x.who === 'caller' && x.text); where = c ? (LANG[script(c.text)] || 'no script') : 'no caller words'; }
    const key = `${f.kind}|${f.source === 'web' ? 'web' : 'voice'}|${where}`;
    if (!groups.has(key)) groups.set(key, { key, kind: f.kind, channel: f.source === 'web' ? 'website' : 'phone/upload', where, count: 0, ids: [] });
    const g = groups.get(key); g.count++; if (g.ids.length < 20) g.ids.push('…' + String(f.id).slice(-6));
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}
