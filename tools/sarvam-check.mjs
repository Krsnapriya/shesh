#!/usr/bin/env node
// Morning-of check for the Sarvam phone line: does the tool address on this Mac answer one turn with this Mac's token?
// It cannot see what is pasted in Sarvam's dashboard; it checks that the address the launcher wrote still matches the
// live tunnel and that Shesh answers there. Never prints the token.
//   node tools/sarvam-check.mjs            (reads ~/shesh-vaani/sarvam-tool-url.txt, sarvam-tool.token, public-url.txt)
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
const home = process.env.VAANI_HOME || `${homedir()}/shesh-vaani`;
const read = f => { try { return readFileSync(`${home}/${f}`, 'utf8').trim(); } catch { return ''; } };
const url = read('sarvam-tool-url.txt'), token = read('sarvam-tool.token'), pub = read('public-url.txt');
const fail = m => { console.log('NOT OK: ' + m); process.exit(1); };
if (!url || !token) fail(`no tool address or token in ${home} (start the service: tools/shesh-service.sh install)`);
if (pub && !url.startsWith(pub)) fail(`the tool address ${url} is not the live tunnel ${pub}: restart wrote a new one? follow docs/CALLS.md step 6`);
const turn = async (headers) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify({ interaction_id: 'sarvam-check-' + Date.now(), utterance: 'हाँ' }), signal: AbortSignal.timeout(15000) });
try {
  const anon = await turn({});
  if (anon.status !== 401) fail(`without the token the tool answered ${anon.status}, expected 401`);
  const t0 = Date.now(); const r = await turn({ Authorization: 'Bearer ' + token }); const ms = Date.now() - t0;
  if (r.status !== 200) fail(`with the token the tool answered ${r.status} (${(await r.text()).slice(0, 120)})`);
  const j = await r.json();
  if (!j.say) fail('no `say` in the reply');
  console.log(`OK: ${url} answered in ${ms} ms: "${j.say}"`);
  console.log('Sarvam must have exactly this address in the shesh_turn tool, in the agent version the helpline uses.');
} catch (e) { fail(`${url} unreachable: ${e.message}`); }
