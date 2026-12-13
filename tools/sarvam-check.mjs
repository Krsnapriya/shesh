#!/usr/bin/env node
// Morning-of check for the phone line (+91 80642 72179 → Sarvam agent → shesh_turn tool → /api/sarvam/turn).
// Checks the address Sarvam's tool should call: the phone line is configured there, call state is shared between
// server instances, a wrong token is refused, and one call keeps its state across turns. Never prints the token.
//   node tools/sarvam-check.mjs                         (https://shesh-alpha.vercel.app, token from ~/shesh-vaani/sarvam-tool.token)
//   node tools/sarvam-check.mjs https://other.host      (any deployment; SARVAM_TOOL_TOKEN in the environment also works)
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
const base = (process.argv[2] || process.env.SHESH_URL || 'https://shesh-alpha.vercel.app').replace(/\/+$/, '');
const url = base + '/api/sarvam/turn';
let token = process.env.SARVAM_TOOL_TOKEN || '';
if (!token) { try { token = readFileSync(`${process.env.VAANI_HOME || homedir() + '/shesh-vaani'}/sarvam-tool.token`, 'utf8').trim(); } catch { /* none */ } }
const fail = m => { console.log('NOT OK: ' + m); process.exit(1); };
if (!token) fail('no token: set SARVAM_TOOL_TOKEN or keep it in ~/shesh-vaani/sarvam-tool.token');
const post = (id, utterance, auth = true) => fetch(url, { method: 'POST', signal: AbortSignal.timeout(15000),
  headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ interaction_id: id, utterance }) });
try {
  const caps = await (await fetch(base + '/api/capabilities', { signal: AbortSignal.timeout(15000) })).json();
  if (!caps.phoneLine?.tool) fail(`${base} has no SARVAM_TOOL_TOKEN (or it is shorter than 24 characters): add it and redeploy`);
  if (caps.phoneLine.callState === 'memory' && /vercel\.app$/.test(new URL(base).hostname)) fail(`${base} keeps call state in one instance's memory: connect Upstash Redis (Vercel → Storage) and redeploy`);
  const anon = await post('sarvam-check-anon', 'हाँ', false);
  if (anon.status !== 401) fail(`without the token the tool answered ${anon.status}, expected 401`);
  const id = 'sarvam-check-' + Date.now(); const times = [];
  const turn = async (u) => { const t0 = Date.now(); const r = await post(id, u); times.push(Date.now() - t0);
    if (r.status !== 200) fail(`with the token the tool answered ${r.status} (${(await r.text()).slice(0, 120)}): does this host hold the same token as Sarvam's secret?`);
    return r.json(); };
  const a = await turn('हाँ');
  if (!/अपने शब्दों में/.test(a.say || '')) fail(`turn 1 (consent) got an unexpected reply: "${a.say}"`);
  const b = await turn('PF क्लेम settled दिखा रहा है पर पैसा नहीं आया');
  if (!b.say || /रिकॉर्डिंग|हाँ या नहीं/.test(b.say)) fail(`turn 2 lost the call's state (asked for consent again): "${b.say}"`);
  const c = await turn('बंद करो');
  if (c.end_call !== true) fail('"बंद करो" did not end the call');
  await turn('मेरा डेटा हटाओ');   // erase this test call so it does not show on the console's Phone calls tab
  console.log(`OK: ${url}\n  call state: ${caps.phoneLine.callState} (${caps.phoneLine.encrypted ? 'encrypted at rest' : 'NOT encrypted: set SESSION_KEY'}, ${caps.phoneLine.ownSalt ? 'own salt' : 'default salt: set PHONE_SALT'}) · 3 turns kept one call · replies in ${times.join(' / ')} ms\n  turn 2: "${b.say}"`);
  console.log('Sarvam\'s shesh_turn tool must call exactly this address, in the agent version the helpline uses.');
} catch (e) { fail(`${base} unreachable: ${e.message}`); }
