// Phone-call console: (1) a simulated call that runs in the browser, (2) a real call through the server's Twilio channel.
// The simulated call uses the same engine, the same personas and the same voice provider as the real one; the only
// thing missing is the telephone network, so each caller line is resampled to 8 kHz before speech recognition.
import { newConversation, startDocument, turn } from './conversation.js';
import { PERSONAS, personaAnswer, callDone, personaFilingAnswer } from './personas.js';
import { buildLadder } from './casefile.js';
import { caseSheet, sheetText } from './helpsheet.js';
import { gateTranslate, toSpoken } from './speech-text.js';
import { READBACK_PHRASES } from './readback-i18n.js';
import { rupees, spokenDate } from './fixture.js';
import { startFiling, filingStep, formView, grievanceNo } from './filing.js';
import { foldCase, portalStages } from './resolution.js';

const $ = s => document.querySelector(s);
let persona = PERSONAS.ramesh; let caps = { configured: false }; let stopFlag = false; let running = false;

async function api(path, body, { raw = false, headers, timeout = 25000 } = {}) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const r = await fetch(path, { method: 'POST', headers: headers || { 'Content-Type': 'application/json' }, body: raw ? body : JSON.stringify(body), signal: ctrl.signal });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || `HTTP ${r.status}`), { providerDown: !!j.providerDown || r.status === 503 }); return j;
  } finally { clearTimeout(t); }
}

// ---------- personas ----------
function renderPersonas() {
  for (const b of document.querySelectorAll('.persona')) {
    const p = PERSONAS[b.dataset.id];
    b.innerHTML = '';
    const name = document.createElement('b'); name.textContent = p.label;
    const grp = document.createElement('span'); grp.className = 'grp'; grp.textContent = p.group + ' · ' + (p.lang === 'te-IN' ? 'Telugu' : 'Hindi');
    const who = document.createElement('p'); who.textContent = p.who;
    const rec = document.createElement('span'); rec.className = 'rec';
    rec.textContent = `Record: ${rupees(p.record.amount)} · ${p.record.status} · ${spokenDate(p.record.settledDate)} · ${p.record.claimId}`;
    b.append(name, grp, who, rec);
    b.onclick = () => { if (running) return; persona = p; for (const x of document.querySelectorAll('.persona')) x.setAttribute('aria-pressed', String(x === b)); renderMember(); resetForm(); };
  }
  renderMember();
}
// The fictional registry entry, as the help desk sees it: masked numbers only. The birth year is shown because the
// person answering a real demo call plays this member and has to know it.
function renderMember() {
  const m = persona.member; const el = $('#memberCard'); el.innerHTML = '';
  const add = (k, v) => { const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; el.append(dt, dd); };
  const h = document.createElement('p'); h.className = 'mc-h'; h.textContent = 'Demo member registry · fictional'; el.append(h);
  add('Name', m.name); add('Employer', m.establishment); add('UAN', m.uanMasked); add('Mobile', m.mobileMasked);
  add('Bank', `${m.bankName} ····${m.bankLast4}`); add('Born', String(m.birthYear));
  add('Claim', `${rupees(persona.record.amount)} · ${persona.record.status} · ${persona.record.claimId}`);
}

// ---------- the complaint form, filled live ----------
const STATUS_TEXT = { pending: 'waiting', asking: 'asking…', confirmed: '✓ confirmed', corrected: '✎ corrected', disputed: '⚠ check', rejected: '✗ wrong' };
const SOURCE_TEXT = { registry: 'from the demo registry, read back to the caller', call: 'from what the caller said on this call' };
function resetForm() {
  $('#form').innerHTML = ''; $('#identity').textContent = 'Identity: waiting for the call'; $('#identity').className = 'idline';
  $('#consentLine').classList.add('hidden'); $('#portal').classList.add('hidden'); lastCase = null;
}
function renderForm(v, asking = null) {
  if (!v) return;
  const id = $('#identity');
  id.textContent = { asking: 'Identity: matching the caller to the registry (birth year)…', matched: '✓ Matched to the fictional profile (demo check, not identity verification: the officer verifies)',
    not_matched: '⚠ Not matched: no record details were read out. The officer verifies identity.', no_profile: 'No registry profile: only what the caller said is filed' }[v.identity];
  id.className = 'idline ' + (v.identity === 'matched' ? 'ok' : v.identity === 'not_matched' ? 'bad' : '');
  $('#form').innerHTML = '';
  for (const f of v.fields) {
    const st = f.key === asking && (f.status === 'pending' || f.status === 'disputed') ? 'asking' : f.status;   // a correction in progress is still being asked
    const li = document.createElement('li'); li.className = st;
    const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = f.label;
    const val = document.createElement('span'); val.className = 'val'; val.textContent = f.value || '—';
    const src = document.createElement('span'); src.className = 'src'; src.textContent = SOURCE_TEXT[f.source];
    const tag = document.createElement('span'); tag.className = 'st'; tag.textContent = STATUS_TEXT[st] || st;
    li.append(lbl, tag, val, src);
    if (f.correction) { const fix = document.createElement('span'); fix.className = 'fix'; fix.textContent = `Caller's correction (not verified): “${f.correction}”`; li.append(fix); }
    $('#form').append(li);
  }
  const c = $('#consentLine');
  if (v.phase === 'consent' || v.consent != null || v.outcome) {
    c.classList.remove('hidden');
    c.textContent = v.consent === true ? `✓ Consent to file · asks: ${v.action}` : v.outcome === 'declined' ? '✗ The caller said no: nothing filed' : v.outcome === 'unclear' ? '⚠ Answers unclear: nothing filed, the help desk calls back' : v.outcome === 'meaning_rejected' ? '✗ The problem was misunderstood: nothing filed' : `Asking consent to file · will ask: ${v.action}`;
    c.className = 'idline ' + (v.consent === true ? 'ok' : v.outcome ? 'bad' : '');
  } else c.classList.add('hidden');
}
const askingKey = f => (f.phase === 'field' || f.phase === 'correct' || f.phase === 'correct_check') ? f.fields[f.idx]?.key : null;

// ---------- the demo portal ----------
let lastCase = null; let officerPin = null;
function renderPortal(caseId, view) {
  $('#portal').classList.remove('hidden'); $('#grvNo').textContent = `${grievanceNo(caseId)} · Shesh case ${caseId}`;
  const p = view?.portal || portalStages(foldCase([{ type: 'intake', actor: 'shesh', data: { caseId } }]));
  const stages = view ? p.stages : p.stages.map((s, i) => ({ ...s, at: i === 0 ? new Date().toISOString() : null }));
  $('#stages').innerHTML = '';
  for (const s of stages) { const li = document.createElement('li'); li.className = s.at ? 'done' : ''; li.textContent = s.label; if (s.at) { const t = document.createElement('time'); t.textContent = new Date(s.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); li.append(t); } $('#stages').append(li); }
  if (p.reopened) { const li = document.createElement('li'); li.className = 'reopened'; li.textContent = p.current.label; $('#stages').append(li); }
}
async function refreshPortal() {
  if (!lastCase) return;
  try { const v = await api('/api/cases/get', { id: lastCase, pin: officerPin || 'demo' }); renderPortal(lastCase, v); }
  catch (e) { $('#grvNo').textContent += ` · status needs the officer console (${e.message})`; }
}

// ---------- transcript ----------
function line(cls, text, meta = '') {
  const li = document.createElement('li'); li.className = cls; li.textContent = text;
  if (meta) { const m = document.createElement('span'); m.className = 'meta'; m.textContent = meta; li.append(m); }
  $('#transcript').append(li); li.scrollIntoView({ block: 'nearest' }); return li;
}
function showOutputs(o) {
  if (!o) return; $('#outPanel').classList.remove('hidden');
  $('#outSteps').innerHTML = ''; for (const s of o.steps) { const li = document.createElement('li'); li.textContent = s; $('#outSteps').append(li); }
  $('#outDraft').value = o.draft || ''; $('#outSheet').value = o.sheet || '';
}

// ---------- audio ----------
const playB64 = b64 => new Promise(res => { if (!$('#simAudio').checked) return res(); const a = new Audio('data:audio/mpeg;base64,' + b64); a.onended = a.onerror = () => res(); a.play().catch(() => res()); });
let actx = null;
// The telephone network carries 8 kHz mono audio. Recognition is tested on that, not on studio-quality audio.
async function toPhoneWav(b64) {
  actx = actx || new AudioContext();
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const src = await actx.decodeAudioData(bytes.buffer.slice(0));
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(src.duration * 8000)), 8000);
  const n = off.createBufferSource(); n.buffer = src; n.connect(off.destination); n.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2); const v = new DataView(buf); const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: 'audio/wav' });
}

async function sheshSays(hindi) {
  let g = { text: hindi, lang: 'hi-IN' };
  if (persona.lang !== 'hi-IN' && caps.configured) {
    try { g = await gateTranslate(hindi, persona.lang, async (t, target) => (await api('/api/translate', { text: t, target })).text, READBACK_PHRASES); } catch { /* Hindi */ }
  }
  line('shesh', g.text, g.lang !== 'hi-IN' ? 'Hindi: ' + hindi : (persona.lang !== 'hi-IN' && !caps.configured ? 'no voice provider: Shesh speaks Hindi' : ''));
  if (caps.configured) { try { const a = await api('/api/speak', { text: g.lang === 'hi-IN' ? toSpoken(g.text) : g.text, lang: g.lang }); await playB64(a.audio); } catch (e) { if (e.providerDown) caps.configured = false; } }
}

async function callerSays(text, asText = false) {
  if (asText) { line('caller', text, 'sent as text: Shesh misheard the spoken line and asked again'); return { transcript: text }; }
  if (!caps.configured) { line('caller', text, 'typed: no voice provider, so this line skips speech recognition'); return { transcript: text }; }
  try {
    const a = await api('/api/speak', { text, speaker: persona.voice });
    // The credit-free mock voice is silence: its recogniser reads the line from the file instead (tests only).
    const [wav] = caps.mock ? [new Blob(['MOCK:' + text], { type: 'audio/wav' })] : await Promise.all([toPhoneWav(a.audio), playB64(a.audio)]);
    const heard = await api(`/api/transcribe?lang=${persona.lang === 'hi-IN' ? 'auto' : persona.lang}`, wav, { raw: true, headers: { 'Content-Type': 'audio/wav' } });
    line('caller', text, `synthetic voice → 8 kHz → Shesh heard: “${heard.transcript}”`);
    return heard;
  } catch (e) {
    if (e.providerDown) caps.configured = false;
    line('caller', text, 'voice provider failed, so this line went in as text: ' + e.message); return { transcript: text };
  }
}

async function simulate() {
  running = true; stopFlag = false; $('#simStart').disabled = true; $('#simStop').disabled = false; $('#transcript').innerHTML = ''; $('#outPanel').classList.add('hidden'); resetForm();
  try {
    line('sys', $('#simIncoming')?.checked ? `${persona.label} called the Shesh number (simulated incoming call) and pressed 1 to continue.` : `Simulated call to ${persona.label}. The caller pressed 1 to continue.`);
    const understand = caps.configured ? b => api('/api/understand', b).catch(() => null) : null;
    let conv = newConversation({ lang: persona.lang });
    let o = startDocument(conv, { ...persona.record, source: 'record' }); conv = o.conv;
    await sheshSays(o.replies.filter(Boolean).join(' '));
    let n = 0; let prev = '';
    // If Shesh asks the same question again (the spoken line was misheard), the next line goes in as labelled text,
    // so the demo cannot loop on one bad recognition.
    const sig = c => JSON.stringify([c.session.phase, c.diag?.step, !!c.pendingScope, !!c.pendingEvidence, !!c.pendingConflict, !!c.pendingCaseAction, c.session.lastReply]);
    while (!callDone(conv) && n++ < 20 && !stopFlag) {
      const said = personaAnswer(persona, conv); if (said == null) break;
      const now = sig(conv); const heard = await callerSays(said, now === prev); prev = now; if (stopFlag) break;
      o = await turn(conv, heard.transcript || '', { understand, lang: heard.language_code || null, prob: heard.language_probability ?? 1 }); conv = o.conv;
      await sheshSays(o.replies.filter(Boolean).join(' '));
    }
    if (conv.activeCase && !stopFlag) {
      showOutputs({ steps: buildLadder(conv.activeCase).map(r => r.title), draft: conv.session.draft || '', sheet: sheetText(caseSheet(conv.activeCase)) });
      await filing(conv.activeCase.summary);
      line('sys', `Call ended after ${n} answers.`);
    } else line('sys', stopFlag ? 'Call stopped.' : 'Call ended without a case.');
  } catch (e) { line('sys', 'Error: ' + e.message); }
  running = false; $('#simStart').disabled = false; $('#simStop').disabled = true;
}

// End of call: Shesh fills the complaint form by voice (public/filing.js). Every line is fixed text in the caller's
// language (never machine-translated); the form on the right fills as the caller confirms or corrects each field.
// The server then replays the caller's replies itself before anything is filed: the browser cannot file on its own.
async function sayFixed(text, lang) {
  line('shesh', text, 'fixed line, not machine-translated');
  if (caps.configured) { try { const a = await api('/api/speak', { text: lang === 'hi-IN' ? toSpoken(text) : text, lang }); await playB64(a.audio); } catch (e) { if (e.providerDown) caps.configured = false; } }
}
async function filing(summary) {
  let { f, say } = startFiling({ member: persona.member, record: persona.record, summary, lang: persona.lang });
  renderForm(formView(f), askingKey(f));
  await sayFixed(say, f.lang);
  const replies = [];
  for (let i = 0; i < 24 && !stopFlag; i++) {
    const heard = await callerSays(personaFilingAnswer(persona, f)); const text = heard.transcript || ''; replies.push(text);
    const r = filingStep(f, text); f = r.f; renderForm(formView(f), askingKey(f));
    if (r.say) await sayFixed(r.say, f.lang);
    if (r.done) break;
  }
  if (stopFlag) return;
  try {
    const j = await api('/api/cases/intake-simulated', { persona: persona.id, replies, summary, pin: $('#realPin')?.value || undefined });
    if (j.submitted) {
      const last = j.transcript.at(-1); if (last?.who === 'shesh' && last.text) await sayFixed(last.text, f.lang);
      lastCase = j.caseId; renderPortal(j.caseId, null); line('sys', `Filed on the simulated portal as ${j.grievanceNo}. The officer console now has it.`);
    } else line('sys', 'Nothing was filed.');
  } catch (e) { line('sys', 'Could not file: ' + e.message); }
}

// ---------- real call ----------
let poll = null;
async function realCall(ev) {
  ev.preventDefault(); clearInterval(poll);
  const pin = $('#realPin').value; $('#realStatus').textContent = 'Placing the call…';
  try {
    const r = await api('/api/call/start', { persona: persona.id, to: $('#realNumber').value, pin });
    $('#realNumber').value = ''; $('#transcript').innerHTML = ''; $('#outPanel').classList.add('hidden'); resetForm();
    $('#realStatus').textContent = `Calling ${r.to} as ${persona.label}…`;
    let shown = 0;
    poll = setInterval(async () => {
      try {
        const l = await api('/api/call/log', { id: r.id, pin });
        for (const e of l.log.slice(shown)) line(e.who === 'shesh' ? 'shesh' : 'caller', e.text, e.who === 'caller' ? 'heard on the call (recording deleted)' : '');
        shown = l.log.length;
        $('#realStatus').textContent = `Call ${l.status.replace(/_/g, ' ')} · ${r.to}` + (l.recordingNotDeleted ? ' · WARNING: a recording could not be deleted from the carrier' : '');
        if (l.outputs) showOutputs(l.outputs);
        if (l.form) renderForm(l.form);
        if (l.caseRef && lastCase !== l.caseRef) { lastCase = l.caseRef; renderPortal(l.caseRef, null); }
        if (['done', 'stopped', 'no_answer', 'hung_up', 'declined', 'busy', 'no-answer', 'failed', 'canceled'].includes(l.status)) clearInterval(poll);
      } catch (e) { $('#realStatus').textContent = e.message; clearInterval(poll); }
    }, 2000);
  } catch (e) { $('#realStatus').textContent = e.message; }
}

// ---------- start ----------
renderPersonas();
$('#simStart').onclick = simulate;
$('#simStop').onclick = () => { stopFlag = true; };
$('#refresh').onclick = refreshPortal;
// The desk fills the screen below the header, whatever the header's height.
const setBar = () => document.documentElement.style.setProperty('--bar-h', `${Math.ceil(document.querySelector('.bar').getBoundingClientRect().bottom)}px`);
setBar(); addEventListener('resize', setBar);
$('#realForm').onsubmit = realCall;
try { caps = await (await fetch('/api/capabilities')).json(); } catch { /* offline */ }
$('#mode').textContent = caps.configured ? `${caps.providerName || 'voice'} live` : 'no voice provider';
$('#mode').classList.toggle('live', !!caps.configured);
try { const ci = await (await fetch('/api/cases/info')).json(); if (!ci.demo) $('#refresh').hidden = true; } catch { /* ignore */ }
try {
  const info = await (await fetch('/api/call/info')).json();
  if (!info.ready && !info.mock) $('#realStatus').textContent = 'Phone calls are not fully set up on this server yet.';
  if (info.mock) { $('#realStatus').textContent = 'No phone carrier (Twilio or Exotel) set up on this server: real calls are switched off. The simulated call above uses the same engine.'; $('#realStart').disabled = true; }
} catch { /* ignore */ }
