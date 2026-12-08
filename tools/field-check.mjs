// Field conditions, without users: a cheap phone on 3G, the speech provider failing mid-conversation, the microphone
// refused, a screen reader's view, and a worker who only listens and taps. Headless Chrome over the DevTools protocol,
// against a local server in credit-free mock mode. Usage: node tools/field-check.mjs [outDir]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const OUT = process.argv[2] || '/tmp/shesh-field'; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP = Number(process.env.APP_PORT || 3017), DBG = 9341, SITE = process.env.SITE || `http://localhost:${APP}/`;   // SITE=https://… checks a deployed copy instead
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A server left running on the test port would answer with old code: refuse to run instead.
if (!process.env.SITE) { let busy = false; try { await fetch(SITE); busy = true; } catch {} if (busy) { console.error(`port ${APP} is already in use: stop the old server first`); process.exit(2); } }
const server = process.env.SITE ? { kill() {} } : spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(APP), SARVAM_MOCK: '1' }, stdio: 'ignore' });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DBG}`, '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required', `--user-data-dir=${join(OUT, 'profile')}`, 'about:blank'], { stdio: 'ignore' });
const results = {}; let ws, seq = 0; const pending = new Map(); const events = [];
async function connect() {
  let t; for (let i = 0; i < 60 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()).find((x) => x.type === 'page'); } catch {} if (!t) await sleep(200); }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); } else if (m.method) events.push(m); });
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'js error'); return r.result.value; };
const shot = async (name) => writeFileSync(join(OUT, `${name}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const text = () => js(`return document.body.innerText`);
const pill = () => js(`return ([...document.querySelectorAll('[role=status]')].map(e=>e.textContent.trim()).find(t=>/ live$|Browser speech|key not set|checking/.test(t))||'')`);
const clickText = (label) => js(`const b=[...document.querySelectorAll('button,a')].find(x=>x.offsetParent!==null&&x.textContent.trim()===${JSON.stringify(label)}); if(!b) return false; b.click(); return true;`);
const chipLabels = () => js(`return [...document.querySelectorAll('[aria-label="Talk to Shesh"] button:not([aria-label])')].filter(b=>b.offsetParent!==null).map(b=>b.textContent.trim()).filter(t=>t&&!/^Conversation/.test(t))`);
async function fresh({ mobile = true, script = '' } = {}) {
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await send('Emulation.setDeviceMetricsOverride', mobile ? { width: 360, height: 740, deviceScaleFactor: 2, mobile: true } : { width: 1366, height: 800, deviceScaleFactor: 1, mobile: false });
  if (script) await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
  await send('Page.navigate', { url: 'about:blank' }); await sleep(200);
  await send('Page.navigate', { url: SITE }); await js(`localStorage.clear(); return 1`).catch(() => {});
  await send('Page.navigate', { url: SITE });
  for (let i = 0; i < 100; i++) { if (await js(`return !!document.querySelector('#shesh-composer, [aria-label="Talk to Shesh"]')`).catch(() => false)) break; await sleep(200); }
  await sleep(800);
}

await connect();
for (let i = 0; i < 50; i++) { try { if ((await fetch(SITE)).ok) break; } catch {} await sleep(200); }
await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');

// 1. Cheap phone on 3G: 4x slower CPU, DevTools "Slow 3G" (2 s latency, 50 kB/s), cold cache.
{
  await send('Network.clearBrowserCache');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await send('Network.emulateNetworkConditions', { offline: false, latency: 2000, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 });
  events.length = 0; const t0 = Date.now();
  await send('Page.navigate', { url: SITE });
  let ready = null; for (let i = 0; i < 300; i++) { if (await js(`return !!document.querySelector('[aria-label="Talk to Shesh"] button') && document.readyState==='complete'`).catch(() => false)) { ready = Date.now() - t0; break; } await sleep(200); }
  const bytes = events.filter((e) => e.method === 'Network.loadingFinished').reduce((a, e) => a + (e.params.encodedDataLength || 0), 0);
  const fonts = events.filter((e) => e.method === 'Network.requestWillBeSent' && /fonts\.(googleapis|gstatic)/.test(e.params.request.url)).length;
  results.slowPhone = { readyMs: ready, transferredKB: Math.round(bytes / 1024), externalFontRequests: fonts };
  // The classic page (plain JS, no framework) on the same phone, for comparison.
  await send('Network.clearBrowserCache'); events.length = 0; const t1 = Date.now();
  await send('Page.navigate', { url: SITE + 'classic.html' });
  let readyClassic = null; for (let i = 0; i < 300; i++) { if (await js(`return document.readyState==='complete'`).catch(() => false)) { readyClassic = Date.now() - t1; break; } await sleep(200); }
  results.slowPhone.classic = { readyMs: readyClassic, transferredKB: Math.round(events.filter((e) => e.method === 'Network.loadingFinished').reduce((a, e) => a + (e.params.encodedDataLength || 0), 0) / 1024) };
  await shot('1-slow-3g');
}

// 2. Listen and tap only: no typing, no microphone. Can a worker reach a case with the on-screen buttons alone?
{
  await fresh();
  const path = []; let reachedCase = false;
  for (let step = 0; step < 14; step++) {
    const chips = await chipLabels(); if (!chips.length) break;
    // choose the answer a worker whose money never came would tap
    const pick = ['Complaint बंद हो गई, पर पैसे नहीं आए', 'हाँ', 'कोई पेमेंट नहीं आया', 'हाँ, बनाओ', 'छोड़ें', 'पता नहीं'].find((c) => chips.includes(c)) || chips[0];
    path.push(pick); await clickText(pick); await sleep(1500);
    reachedCase = (await chipLabels()).includes('आगे क्या करूँ?');   // shown only once a case is open
    if (reachedCase) break;
  }
  results.tapOnly = { reachedCase, taps: path.length, path };
  await shot('2-tap-only');
}

// 2b. The scope question and a confirmed return, by tapping: does the case start with the returned step, with sources shown?
{
  await fresh();
  await js(`const i=[...document.querySelectorAll('input[data-composer]')].find(x=>x.offsetParent!==null); const set=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i),'value').set; set.call(i,'mera claim settled but returned dikha raha hai, paisa nahi aaya'); i.dispatchEvent(new Event('input',{bubbles:true})); return 1`); await sleep(300);
  await js(`const b=[...document.querySelectorAll('[aria-label="Send message"]')].find(x=>x.offsetParent!==null); b.form.requestSubmit(); return 1`); await sleep(2000);
  const asked = /वापस लौट गया। क्या यही बात है/.test(await text()); const yesNo = await chipLabels();
  const path = [];
  for (const pick of ['हाँ', 'कोई पेमेंट नहीं आया', 'हाँ, बनाओ', 'छोड़ें', 'छोड़ें']) { if ((await chipLabels()).includes(pick)) { path.push(pick); await clickText(pick); await sleep(1500); } }
  const ladder = await js(`return document.querySelector('#p-ladder')?.innerText||''`);
  results.scopeReturned = { askedFirst: asked, yesNoButtons: yesNo, path, caseStartsWithReturned: /You said the payment was returned/.test(ladder), sourceLinksShown: (ladder.match(/Source:/g) || []).length, epfoAlertWronglyShown: /EPFO says the payment was RETURNED/.test(await text()) };
  await shot('2b-scope-returned');
}

// 2c. No typing, no microphone: nominee planning, the death-claim route and the helper sheet, by on-screen buttons only; then the helper's own view.
{
  const tapThrough = async (picks) => { const path = []; for (const pick of picks) { if ((await chipLabels()).includes(pick)) { path.push(pick); await clickText(pick); await sleep(1500); } } return path; };
  const dialog = () => js(`const d=document.querySelector('[role=dialog]'); return d ? d.innerText + '\\n' + (d.querySelector('textarea')?.value || '') : ''`);   // the sheet itself is in the textarea
  const closeDialog = () => js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); return 1`);
  await fresh();
  const nomPath = await tapThrough(['नॉमिनी जोड़ना है', 'हाँ', 'पत्नी और दो बच्चे', 'हाँ, बराबर', 'नहीं']);
  const nomSheet = await dialog(); await closeDialog(); await sleep(500);
  await fresh();
  const deathPath = await tapThrough(['घर में मृत्यु: PF कैसे मिले', 'हाँ']);
  const deathSheet = await dialog(); await closeDialog(); await sleep(500);
  await fresh();
  const casePath = await tapThrough(['Complaint बंद हो गई, पर पैसे नहीं आए', 'हाँ', 'कोई पेमेंट नहीं आया', 'हाँ, बनाओ', 'छोड़ें', 'छोड़ें', 'पर्चा: मददगार के लिए']);
  const caseSheetText = await dialog();
  const printable = await js(`return !!document.querySelector('[data-print-sheet]') && [...document.querySelectorAll('[role=dialog] button')].some(b=>b.textContent.trim()==='Print')`);
  await shot('2c-helper-sheet'); await closeDialog(); await sleep(500);
  const ladderButton = await js(`return [...document.querySelectorAll('#p-ladder button')].some(b=>/Helper sheet/.test(b.textContent))`);
  // The helper's own view: open the case from its share link in a fresh page and open the sheet there.
  await js(`const b=[...document.querySelectorAll('#p-ladder button')].find(x=>/Share with a helper/.test(x.textContent)); b && b.click(); return 1`); await sleep(800);
  const link = await js(`return document.querySelector('[role=dialog] textarea')?.value || ''`); await closeDialog(); await sleep(300);
  let helperView = { link: /#case=/.test(link) };
  if (helperView.link) {
    await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: link }); await sleep(3000);
    await js(`const b=[...document.querySelectorAll('#p-ladder button')].find(x=>/Helper sheet/.test(x.textContent)); b && b.click(); return 1`); await sleep(800);
    const hv = await dialog();
    helperView = { link: true, readOnly: /Helper view/.test(await text()), sheetOpened: /Helper sheet for case/.test(hv), complaintToPaste: /Paste this as the complaint/.test(hv), undefinedShown: /undefined/.test(hv) };
    await shot('2c-helper-view-sheet'); await closeDialog();
  }
  results.assisted = {
    nominee: { path: nomPath, sheetOpened: /e-nomination/.test(nomSheet), sharesShown: /34%/.test(nomSheet) && /33%/.test(nomSheet), whatToBring: /Aadhaar no\., name and DOB/.test(nomSheet) },
    death: { path: deathPath, sheetOpened: /claims after a PF member dies/.test(deathSheet), formsNamed: /Form 20/.test(deathSheet) && /Form 10D/.test(deathSheet) },
    caseSheet: { path: casePath, opened: /Helper sheet for case/.test(caseSheetText), otpRule: /never on a call or WhatsApp/.test(caseSheetText), printable, ladderButton },
    helperView,
  };
}

// 2d. Before the portal: login help by tapping (web), and the classic page's sheets (nominee, death, login) by typing.
{
  await fresh();
  const chip = (await chipLabels()).find((c) => /OTP नहीं आता/.test(c));
  if (chip) { await clickText(chip); await sleep(1500); }
  const d = await js(`const d=document.querySelector('[role=dialog]'); return d ? d.innerText + '\\n' + (d.querySelector('textarea')?.value || '') : ''`);
  const said = await text();
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); return 1`); await sleep(400);
  const web = { chip: !!chip, sheetOpened: /getting into the UAN portal/.test(d), aadhaarCentre: /Aadhaar Service Centre/.test(d), spokenAnswer: /आधार सेवा केंद्र/.test(said) };
  // classic page
  await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: SITE + 'classic.html' }); await sleep(2500);
  const typeClassic = async (t) => { await js(`const i=document.querySelector('#textInput'); i.value=${JSON.stringify(t)}; document.querySelector('#sendBtn').click(); return 1`); await sleep(1800);
    return js(`const p=document.querySelector('#sheetPanel'); return p && !p.classList.contains('hidden') ? document.querySelector('#sheetTitle').textContent + '\\n' + document.querySelector('#sheetText').value : ''`); };
  const cNom = await typeClassic('mujhe PF mein nominee jodna hai');
  const cLogin = await typeClassic('password bhool gaya');
  await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: SITE + 'classic.html' }); await sleep(2500);
  const cDeath = await typeClassic('papa ki death ho gayi, PF kaise milega');
  const cRedact = await js(`const i=document.querySelector('#textInput'); i.value='mera naya mobile number 98765 43210 hai'; document.querySelector('#sendBtn').click(); return 1`).then(() => sleep(1200)).then(() => js(`return document.body.innerText.includes('98765')`));
  results.beforeLogin = { web, classic: { nomineeSheet: /e-nomination/.test(cNom), loginSheet: /getting into the UAN portal/.test(cLogin) && /Forgot Password/.test(cLogin), deathSheet: /claims after a PF member dies/.test(cDeath), mobileNumberShown: cRedact } };
  await shot('2d-classic-sheet');
}

// 2e. Phone call: the simulated call for both fictional callers reaches a case and the helper sheet, with no page errors.
{
  const errs = []; const onEv = ev => { const m = JSON.parse(ev.data); if (m.method === 'Runtime.exceptionThrown' || (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && ['javascript', 'security'].includes(m.params.entry.source))) errs.push(JSON.stringify(m.params).slice(0, 200)); };
  ws.addEventListener('message', onEv); await send('Log.enable').catch(() => {});
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  const call = {};
  for (const id of ['ramesh', 'lakshmi']) {
    await send('Page.navigate', { url: new URL('call.html', SITE).href });
    for (let i = 0; i < 60; i++) { if (await js(`return !!document.querySelector('.persona b')`).catch(() => false)) break; await sleep(200); }
    await js(`document.querySelector('#simAudio').checked=false; document.querySelector('.persona[data-id=${id}]').click(); document.querySelector('#simStart').click(); return 1`);
    let t = ''; for (let i = 0; i < 300; i++) { t = await js(`return document.querySelector('#transcript').innerText`); if (/Call ended|Error:/.test(t)) break; await sleep(300); }
    const out = await js(`return { steps:[...document.querySelectorAll('#outSteps li')].map(l=>l.textContent), sheet:document.querySelector('#outSheet').value, draft:document.querySelector('#outDraft').value, realOff:document.querySelector('#realStart').disabled, wide:document.documentElement.scrollWidth }`);
    call[id] = { ended: /Call ended after \d+ answers/.test(t), answers: Number((t.match(/after (\d+) answers/) || [])[1] || 0), steps: out.steps.length, firstStep: out.steps[0] || '',
      sheetHasOtpRule: /OTP/.test(out.sheet), draft: out.draft.length > 40, recordWording: /आपके रिकॉर्ड में|మీ రికార్డ్/.test(t) || /रिकॉर्ड/.test(t), fitsPhone: out.wide <= 390, realCallOffWithoutTwilio: out.realOff };
    await shot('2e-call-' + id);
  }
  ws.removeEventListener('message', onEv);
  results.call = { ...call, pageErrors: errs };
}

// 3. Provider fails mid-conversation (credits run out): every /api call after the first turn answers "no credits".
{
  await fresh();
  await clickText('Complaint बंद हो गई, पर पैसे नहीं आए'); await sleep(1500);
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*', requestStage: 'Request' }] });
  const failing = (ev) => ev.method === 'Fetch.requestPaused';
  const pump = setInterval(async () => { for (const e of events.splice(0).filter(failing)) {
    const url = e.params.request.url;
    if (/capabilities/.test(url)) await send('Fetch.continueRequest', { requestId: e.params.requestId }).catch(() => {});
    else await send('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: 429, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ error: 'No credits available', providerDown: true })).toString('base64') }).catch(() => {});
  } }, 50);
  const pillBefore = await pill(); const before = await text(); await clickText('हाँ'); await sleep(2500);
  const after = await text();
  const chipsNow = await chipLabels();
  clearInterval(pump); await send('Fetch.disable');
  results.providerFails = { conversationContinued: after !== before && chipsNow.length > 0, pillBefore, pillAfter: await pill(), browserSpeechShown: (await pill()) === 'Browser speech' && pillBefore !== 'Browser speech', nextChips: chipsNow };
  await shot('3-provider-down');
}

// 4. Microphone refused: getUserMedia and speech recognition both say "not allowed".
{
  await fresh({ script: `navigator.mediaDevices&&(navigator.mediaDevices.getUserMedia=()=>Promise.reject(new DOMException('denied','NotAllowedError')));
    for(const k of ['SpeechRecognition','webkitSpeechRecognition']){ if(window[k]) window[k]=class{start(){setTimeout(()=>this.onerror&&this.onerror({error:'not-allowed'}),50)} stop(){} abort(){} }; }` });
  const talk = await js(`const b=[...document.querySelectorAll('button[aria-label]')].find(x=>x.offsetParent!==null&&/talk|listen|mic/i.test(x.getAttribute('aria-label'))); if(!b) return 'no talk button'; b.click(); return b.getAttribute('aria-label')`);
  await sleep(800); await clickText('Turn on the mic'); await sleep(1500);
  const t = await text();
  const typed = await js(`const i=document.querySelector('#shesh-composer input, input[aria-label], #shesh-composer'); return !!i && !i.disabled`);
  results.micDenied = { talkButton: talk, toldToType: /Microphone is blocked|type instead/i.test(t), canStillType: typed };
  await shot('4-mic-denied');
}

// 5. Screen reader's view: unnamed controls, images without text, a live region for Shesh's replies, headings, keyboard reach.
{
  await fresh({ mobile: false });
  await send('Accessibility.enable');
  const { nodes } = await send('Accessibility.getFullAXTree');
  const named = (n) => (n.name?.value || '').trim().length > 0;
  const role = (n) => n.role?.value;
  const controls = nodes.filter((n) => !n.ignored && ['button', 'link', 'textbox', 'combobox', 'switch', 'checkbox'].includes(role(n)));
  const unnamed = controls.filter((n) => !named(n)).map((n) => role(n));
  const images = nodes.filter((n) => !n.ignored && role(n) === 'image' && !named(n)).length;
  const live = await js(`return document.querySelectorAll('[aria-live], [role=status], [role=log], [role=alert]').length`);
  const headings = nodes.filter((n) => !n.ignored && role(n) === 'heading').length;
  const tabStops = await js(`const seen=[]; document.body.focus(); for(let i=0;i<40;i++){ const ev=new KeyboardEvent('keydown',{key:'Tab'}); document.activeElement?.dispatchEvent(ev);} return [...document.querySelectorAll('button, a[href], input, select, textarea, [tabindex]')].filter(e=>e.tabIndex>=0&&e.offsetParent!==null).length`);
  const lang = await js(`return document.documentElement.lang`);
  results.screenReader = { controls: controls.length, unnamedControls: unnamed.length, unnamedRoles: unnamed, unlabelledImages: images, liveRegions: live, headings, focusableControls: tabStops, pageLang: lang };
}

writeFileSync(join(OUT, 'field-check.json'), JSON.stringify(results, null, 1));
console.log(JSON.stringify(results, null, 1));
ws.close(); chrome.kill(); server.kill();
