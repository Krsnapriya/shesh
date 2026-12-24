import { createServer } from 'node:http';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Allowed model kinds per phase live with the policy (public/meaninglock.js), so every channel enforces the same list.
import { PHASE_KINDS, COMMAND_KINDS } from './public/meaninglock.js';

// Optional .env loader (no dependency). Real environment variables win.
try{for(const line of (await readFile(new URL('./.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}catch{}

const root = resolve(fileURLToPath(new URL('./public/', import.meta.url)));
// Vercel's Upstash integration names its variables KV_REST_API_URL / KV_REST_API_TOKEN: accept them as the shared store.
if (!process.env.UPSTASH_REDIS_REST_URL && process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
  process.env.UPSTASH_REDIS_REST_URL = process.env.KV_REST_API_URL; process.env.UPSTASH_REDIS_REST_TOKEN = process.env.KV_REST_API_TOKEN;
}
const port = Number(process.env.PORT || 3000);
// Speech and language provider. No paid cloud account is needed to run Shesh:
//   SPEECH_PROVIDER=vaani  self-hosted VAANI speech (providers/vaani.mjs) at VAANI_URL, or VAANI_ASR_URL + VAANI_TTS_URL
//   SPEECH_PROVIDER=gemini optional Google Gemini (GEMINI_API_KEY), added by the operator
//   SHESH_MOCK=1           test stand-in (providers/mock.mjs): no network, for tests and rehearsals
//   none of these          browser voice and the rules reader
// Documents are read on this machine (providers/ocr.mjs, Tesseract) whenever no cloud reader is configured.
const MOCK = process.env.SHESH_MOCK === '1';
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const PROVIDER = MOCK ? 'mock' : process.env.SPEECH_PROVIDER === 'vaani' ? 'vaani' : GEMINI_KEY && process.env.SPEECH_PROVIDER !== 'none' ? 'gemini' : 'none';
// gem: a full cloud-style provider (Gemini, or the mock that imitates one). vaani: speech only.
const gem = PROVIDER === 'mock' ? (await import('./providers/mock.mjs')).createMock()
  : PROVIDER === 'gemini' ? (await import('./providers/gemini.mjs')).createGemini({ key: GEMINI_KEY, model: process.env.GEMINI_MODEL || undefined, ttsModel: process.env.GEMINI_TTS_MODEL || undefined, voice: process.env.GEMINI_VOICE || undefined, revision: process.env.GEMINI_API_REVISION ?? undefined }) : null;
const vaani = PROVIDER === 'vaani' ? (await import('./providers/vaani.mjs')).createVaani({ asrUrl: process.env.VAANI_ASR_URL || process.env.VAANI_URL || '', ttsUrl: process.env.VAANI_TTS_URL || process.env.VAANI_URL || '', key: process.env.VAANI_KEY || '', ttsTimeoutMs: Number(process.env.VAANI_TTS_TIMEOUT_MS || 90000) }) : null;
const ocr = await import('./providers/ocr.mjs');
const localDocs = () => !gem && process.env.SHESH_OCR !== '0' && ocr.ocrAvailable();
const key = PROVIDER === 'none' ? '' : PROVIDER;   // "server speech is configured"
const PROVIDER_INFO = PROVIDER === 'vaani'
  ? { provider: 'vaani', providerName: 'VAANI (self-hosted)', asrModel: vaani.models.asr, ttsModel: vaani.models.tts, llmModel: null, llmLabel: 'rules reader (no language model)', trainsOnData: false,
      voice: 'DhVaani bundled synthetic reference voice (not a real person)', license: 'DhVaani: CC-BY-NC-4.0 (non-commercial)',
      off: ['understanding model (rules reader used)', 'live translation (English and Telugu replies are checked fixed lines; other languages hear Hindi)'] }
  : gem
  ? { provider: gem.name, providerName: gem.label, asrModel: gem.models.asr, ttsModel: gem.models.tts, llmModel: gem.models.llm, visionModel: gem.models.vision, llmLabel: gem.name === 'mock' ? 'test stand-in' : gem.label, visionLabel: gem.label, trainsOnData: gem.name === 'gemini' && process.env.GEMINI_PAID !== '1' }
  : { provider: 'none', providerName: 'Browser voice', asrModel: null, ttsModel: null, llmModel: null, llmLabel: 'rules reader (no language model)', trainsOnData: false };
const docInfo = () => gem ? { visionModel: gem.models.vision, visionLabel: PROVIDER_INFO.visionLabel } : localDocs() ? { visionModel: ocr.OCR_MODEL, visionLabel: 'on-device reader' } : { visionModel: null, visionLabel: 'not available' };
// Usage counters (mock provider only), so scripted runs can count calls per case.
export const usage = PROVIDER === 'mock' ? (await import('./providers/mock.mjs')).usage : {};
// One Content-Security-Policy for Vercel and for this server: tools/build-web.mjs writes it into vercel.json with exact hashes.
let CSP="default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
try{CSP=JSON.parse(await readFile(new URL('./vercel.json',import.meta.url),'utf8')).headers.flatMap(h=>h.headers).find(h=>h.key==='Content-Security-Policy')?.value||CSP;}catch{}
const types = {'.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};

// Languages the interface offers. VAANI speaks hi, te, kn and en; the others work as text with browser voice.
export const LANGS = ['hi-IN','en-IN','te-IN','bn-IN','mr-IN','ta-IN','kn-IN','ml-IN','gu-IN','pa-IN','od-IN'];
// Voice names the demo uses for the WORKER's lines (persona playback): only their language matters here.
const EXTRA_VOICES = { 'aayan_hi_conversational':'hi-IN', 'tarun_te_narration':'te-IN', 'arnab_bn_conversation':'bn-IN', 'nilesh_mr_conversation':'mr-IN', 'aravind_ta_ads':'ta-IN', 'simran_en_customer':'en-IN' };

const json = (res, status, body) => {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
};
function readBody(req, maxBytes) {
  if(req.body!==undefined&&req.body!==null){
    const b=Buffer.isBuffer(req.body)?req.body:typeof req.body==='string'?Buffer.from(req.body):Buffer.from(JSON.stringify(req.body));
    if(b.length>maxBytes)return Promise.reject(Object.assign(new Error('Request exceeds permitted size'),{status:413}));
    return Promise.resolve(b);
  }
  return new Promise((resolveBody,reject) => {
    const chunks=[]; let len=0;
    req.on('data', c=>{len+=c.length;if(len>maxBytes){reject(Object.assign(new Error('Request exceeds permitted size'),{status:413}));req.destroy();}else chunks.push(c);});
    req.on('end',()=>resolveBody(Buffer.concat(chunks)));
    req.on('error',reject);
  });
}
async function readJSON(req,max){const buf=await readBody(req,max);let b;try{b=JSON.parse(buf.toString('utf8'));}catch{throw Object.assign(new Error('Invalid JSON'),{status:400});}
  // A PIN that matches no known PIN (officer, help desk, demo, phone calls, call desk) counts as a wrong guess. Counted
  // before the response, so it also completes on Vercel; a known PIN refused for its role is not a guess and never counts.
  if(b&&typeof b.pin==='string'&&b.pin){if(await pinLocked(req.__ip))throw Object.assign(new Error('Too many wrong PINs from this network. Wait an hour, or sign in with a passkey.'),{status:429});
    if(!(await knownPin(b.pin)))await pinFailed(req.__ip);}
  return b;}
async function knownPin(pin){const C=await import('./channels/cases.mjs'),S=await import('./channels/sarvam-agent.mjs');const cp=String(process.env.CALL_PIN||'');
  return !!(C.roleOfPin(pin)||C.whoOf(pin)||S.phoneCallsPinOk(pin)||(cp.length>=8&&cp===pin)||(pin==='demo'&&!process.env.OFFICER_PIN));}
// Wrong-PIN lockout, shared across instances: PIN_FAIL_LIMIT refusals per IP per hour (a refusal = a 401/403 to a request that sent a PIN).
const PIN_FAIL_LIMIT=Number(process.env.PIN_FAIL_LIMIT)||20;
const pinKey=ip=>String(ip)+':'+Math.floor(Date.now()/3600000);
async function pinLocked(ip){try{const St=await import('./channels/store.mjs');return (await St.bump('pinfail',pinKey(ip),0,3700))>=PIN_FAIL_LIMIT;}catch{return false;}}
async function pinFailed(ip){try{const St=await import('./channels/store.mjs');await St.bump('pinfail',pinKey(ip),1,3700);}catch{}}
// Small in-memory LRU caches and a per-IP rate limit, so a public demo link can't burn the API budget.
function lru(max){const m=new Map();return {get:k=>{if(!m.has(k))return;const v=m.get(k);m.delete(k);m.set(k,v);return v;},set:(k,v)=>{m.set(k,v);if(m.size>max)m.delete(m.keys().next().value);}};}
const ttsCache=lru(Number(process.env.TTS_CACHE_SIZE||500)), translateCache=lru(500);
const buckets=new Map();
// Daily budget so a public demo link can't drain a provider's quota (per server instance; resets at midnight UTC).
// Self-hosted VAANI costs nothing per call, and a room of judges or a help desk often shares ONE public IP (campus or
// office Wi-Fi), so its limits only stop abuse; a paid provider keeps the tight ones.
const SELF_HOSTED=PROVIDER==='vaani';
const DAILY_LIMIT=Number(process.env.DAILY_LIMIT||(SELF_HOSTED?60000:2500)), IP_DAILY_LIMIT=Number(process.env.IP_DAILY_LIMIT||(SELF_HOSTED?20000:800));
const BURST=Number(process.env.RATE_BURST)||(SELF_HOSTED?400:90), REFILL=Number(process.env.RATE_REFILL)||(SELF_HOSTED?8:1.5);   // per IP: tokens, tokens per second (RATE_* only for tests)
let dayKey='',dayCount=0;const ipDay=new Map();
function withinDailyBudget(ip,cost){const k=new Date().toISOString().slice(0,10);if(k!==dayKey){dayKey=k;dayCount=0;ipDay.clear();}
  const used=ipDay.get(ip)||0;if(dayCount+cost>DAILY_LIMIT||used+cost>IP_DAILY_LIMIT)return false;dayCount+=cost;ipDay.set(ip,used+cost);return true;}
function allowLocal(ip,cost=1){const now=Date.now();const b=buckets.get(ip)||{tokens:BURST,at:now};b.tokens=Math.min(BURST,b.tokens+(now-b.at)/1000*REFILL);b.at=now;if(b.tokens<cost){buckets.set(ip,b);return false;}b.tokens-=cost;buckets.set(ip,b);if(buckets.size>5000)buckets.clear();return true;}
// Shared limit across every Vercel instance (the local bucket above is per instance): a per-IP count per minute in the
// store. If the store is unreachable the local bucket still applies (fail open on the shared part only).
const SHARED_PER_MIN=Number(process.env.RATE_SHARED_PER_MIN)||(SELF_HOSTED?2000:Math.round(BURST+60*REFILL));
async function allow(ip,cost=1){if(!allowLocal(ip,cost))return false;
  try{const St=await import('./channels/store.mjs');const n=await St.bump('rl',ip+':'+Math.floor(Date.now()/60000),cost,120);return n<=SHARED_PER_MIN;}catch{return true;}}

const INTENT_SCHEMA={type:'object',additionalProperties:false,required:['kind','confidence','amount','origin','date','readings','gloss','language'],properties:{
  kind:{type:'string',enum:['yes','no','nonreceipt','payment_observed','pf','salary','correct_origin','correct_nonreceipt','amount','unknown','draft_request','english','hindi','short','repeat','readout','copy','stop','edit_draft','edit','unrecognized']},
  confidence:{type:'number'},
  amount:{type:['number','null']},
  origin:{type:['string','null'],enum:['pf','salary',null]},
  date:{type:['string','null']},
  readings:{type:'array',items:{type:'object',additionalProperties:false,required:['kind','likelihood','meaning'],properties:{kind:{type:'string'},likelihood:{type:'number'},meaning:{type:'string'}}}},
  gloss:{type:'string'},
  language:{type:'string'}
}};
const SYSTEM_PROMPT=`You are the listening layer of Shesh, a voice assistant for Indian EPFO members whose PF withdrawal shows "Settled" but who cannot find the money. You do NOT decide what Shesh does. You report what the worker most plausibly MEANT, plus every other plausible meaning, so a separate rule engine can decide.

The worker may speak any Indian language, Hinglish, or mixed script, with speech-recognition errors. Read meaning, not keywords. Pay close attention to negation and to self-corrections ("ruko", "wait", "actually").

Intent kinds:
- yes / no: a direct answer to Shesh's yes/no question.
- nonreceipt: the PF money has NOT arrived / is not visible.
- payment_observed: the worker says SOME payment/deposit DID arrive, even if they are unsure whose it was. This includes self-corrections like "ruko, kal ek payment aaya tha". Put the day in "date" (resolve kal/yesterday/parson against the session date).
- pf: the observed payment was PF/EPFO (e.g. the bank SMS said EPFO). salary: it was salary, wages, the company's monthly pay, bonus, or anything that is not PF.
- correct_origin: an UNPROMPTED correction of the payment's origin made outside the origin question (set origin).
- correct_nonreceipt: corrects back to "no money came".
- amount: how much PF money arrived; amount in rupees, or -1 for "the full amount".
- unknown: does not know / not sure.
- draft_request: asks Shesh to prepare the message. english / hindi / short / repeat / readout / copy / stop / edit_draft / edit: commands about the message or conversation.
- claim_amount: (amount phase) the worker states how much they CLAIMED or withdrew ("maine 40,000 nikale the"), not how much arrived. Put the figure in amount.
- unrecognized: none of these.

Rules:
- Choose kind ONLY from the list allowed for the current phase (given below). If nothing fits, use unrecognized.
- A sentence that mentions a payment arriving AND uncertainty about its source is payment_observed, never nonreceipt.
- When answering the origin question, a bare "nahi"/"no" is ambiguous: it may mean "not PF (so salary)" or "no / I can't tell". Return kind "no" with both readings (salary and unknown) at similar likelihood.
- If two meanings are plausible and would lead to different actions, list both in readings with honest likelihoods and lower confidence. Never resolve real ambiguity by guessing.
- confidence: 0..1 for the top kind. gloss: short English translation. language: BCP-47 code of what they spoke.

Examples:
phase=problem_confirm "Ruko… kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi" → kind payment_observed, date = day before session date.
phase=source "haan EPFO likha tha" → kind pf, origin pf.
phase=source "woh company wala tha, mahine ka" → kind salary, origin salary.
phase=source "pata nahi, sirf amount dikha" → kind unknown.
phase=consent "haan bana do" → kind yes.
phase=amount "bas saat hazaar" → kind amount, amount 7000.
phase=amount "maine chalis hazaar nikale the" → kind claim_amount, amount 40000.
phase=consent "reference number kya hota hai?" → kind unrecognized (a question is not consent).
phase=review "isko angrezi mein kar do" → kind english. "chhota karo" → kind short.
Return only JSON matching the schema.`;
async function understand(body){
  if(vaani)throw Object.assign(new Error('No understanding model with VAANI: the rules reader is used.'),{status:501});
  const utter=String(body.utterance||'').slice(0,800);
  if(!utter.trim())return {kind:'empty',confidence:1,readings:[],gloss:'',language:body.language||null};
  const phase=String(body.phase||'').slice(0,30);const allowed=[...(PHASE_KINDS[phase]||PHASE_KINDS.problem),...COMMAND_KINDS];
  const known=body.facts&&typeof body.facts==='object'?Object.entries(body.facts).slice(0,8).map(([k,v])=>`${String(k).slice(0,20)}=${String(v).slice(0,20)}`).join(', '):'';
  const ctx=`Session date: ${String(body.sessionDate||'').slice(0,10)}\nFacts the worker already said (reported, not verified): ${known||'none'}${body.lastFact?` (last one said: ${String(body.lastFact).slice(0,20)})`:''}\nClaim amount on the document: ${Number(body.claimAmount)||'unknown'}\nConversation phase: ${phase}\nAllowed kinds in this phase: ${allowed.join(', ')}\nShesh just asked: ${String(body.question||'').slice(0,300)}\nWorker said: ${utter}`;
  if(!gem)throw Object.assign(new Error('No understanding model configured: the rules reader is used.'),{status:501});
  const out=await gem.understand(SYSTEM_PROMPT+`\nJSON fields: kind, confidence, amount (number or null), origin ("pf", "salary" or null), date (YYYY-MM-DD or null), readings (array of {kind, likelihood, meaning}), gloss, language.`,ctx);
  if(phase==='source'&&(out.kind==='yes'||out.kind==='correct_origin')&&(out.origin==='pf'||out.origin==='salary'))out.kind=out.origin;
  if(phase==='consent'&&out.kind==='draft_request')out.kind='yes';
  if(!allowed.includes(out.kind))out.kind='unrecognized';
  return {...out,model:gem.models.llm};
}

async function visionJSON(prompt,dataUrl,maxTokens,timeoutMs,what){
  if(gem)return gem.readImage(prompt,dataUrl,timeoutMs);
  throw Object.assign(new Error('Document reading is not available on this server. Type the amount instead.'),{status:501});
}
const visionModel=()=>gem?.models.vision;
async function readDocument(dataUrl){
  { const K=(await import('./channels/known-samples.mjs')).knownSample(dataUrl,'claim'); if(K&&!localDocs())return K; }
  if(localDocs())return ocr.readClaimPage(dataUrl);
  const prompt='This is a screenshot of a PF/EPFO claim or grievance status. Extract only what is visibly written. Return JSON: {"amount": number|null (claimed/settled rupee amount), "status": string|null (claim status word, e.g. Settled), "settledDate": "YYYY-MM-DD"|null, "grievanceStatus": string|null, "disposedDate": "YYYY-MM-DD"|null, "claimId": string|null, "remarks": string|null (any status remarks, copied word for word, e.g. "Payment sent via NEFT has been returned on 18.04.2019"), "fictional": boolean (true if the image says sample/fictional/demo)}. Use null for anything not clearly visible. Never guess.';
  return {...await visionJSON(prompt,dataUrl,400,30000,'the screenshot'),model:visionModel()};
}

async function readEpfo(dataUrl){
  if(localDocs())return ocr.readEpfoPage(dataUrl);
  const prompt='This is a screenshot or photo of a PF / EPFO document: a member passbook, or a claim-status page that may list several claims. List every PAYOUT (withdrawal, settlement or claim) that is visibly written. Return JSON: {"payouts":[{"label": short name as written (e.g. "PF final settlement (Form 19)", "Pension (Form 10C)", "Advance"), "type": "pf"|"pension"|"advance"|"other", "amount": number (rupees, the amount paid or to be paid for this payout), "settledDate": "YYYY-MM-DD" or null if not yet paid/settled, "status": the status word as written or null}]}. Ignore monthly contribution rows. Never invent payouts. Use null for anything not clearly visible.';
  const out=await visionJSON(prompt,dataUrl,900,40000,'the EPFO document');
  const payouts=(Array.isArray(out.payouts)?out.payouts:[]).slice(0,12).map(p=>({label:String(p.label||p.type||'Payout').slice(0,60),type:['pf','pension','advance','other'].includes(p.type)?p.type:'other',
    amount:Number(p.amount)>0?Number(p.amount):null,settledDate:/^\d{4}-\d{2}-\d{2}$/.test(String(p.settledDate))?String(p.settledDate):null,status:p.status?String(p.status).slice(0,40):null})).filter(p=>p.amount);
  return {payouts,model:visionModel()};
}

async function readStatement(dataUrl){
  { const K=(await import('./channels/known-samples.mjs')).knownSample(dataUrl,'passbook'); if(K&&!localDocs())return K; }
  if(localDocs())return ocr.readStatementPage(dataUrl);
  const prompt='This is a photo or screenshot of a bank passbook page, bank statement, or bank SMS messages. List every transaction that is visibly written. Return JSON: {"bank": string|null, "transactions": [{"date": "YYYY-MM-DD", "description": string (the narration, WITHOUT any account numbers), "credit": number|null, "debit": number|null}]}. Use the year shown on the page; if no year is shown, use 2026. Never invent rows. Never include full account numbers.';
  const out=await visionJSON(prompt,dataUrl,1500,40000,'the passbook');
  const tx=(Array.isArray(out.transactions)?out.transactions:[]).slice(0,120).map(t=>({
    date:/^\d{4}-\d{2}-\d{2}$/.test(String(t.date))?String(t.date):null,
    description:String(t.description||'').replace(/\d{9,18}/g,'XXXX').slice(0,90),
    credit:Number(t.credit)>0?Number(t.credit):null, debit:Number(t.debit)>0?Number(t.debit):null,
  })).filter(t=>t.date&&(t.credit||t.debit));
  return {bank:out.bank?String(out.bank).slice(0,60):null,transactions:tx,model:visionModel()};
}


// ---------- Speech services, shared by the web API and every other channel (WhatsApp, phone) ----------
export async function transcribeAudio(audio,contentType,lang){
  if(vaani)return {...await vaani.transcribe(audio,contentType,lang),provider:'VAANI SraVaani fine-tune'};
  if(gem)return {...await gem.transcribe(audio,contentType,lang,LANGS),provider:gem.name==='mock'?'test stand-in':`Gemini ${gem.models.asr}`};
  throw Object.assign(new Error('Speech provider not configured. Use browser speech if available or the labelled typed demo.'),{status:503});
}
const sharedStore=async()=>process.env.UPSTASH_REDIS_REST_URL?await import('./channels/store.mjs'):null;
export const ttsStats={hits:0,misses:0,hitChars:0};
export async function speakText(text,reqLang,speaker,opts){
  if(vaani){const lang=EXTRA_VOICES[speaker]||(LANGS.includes(reqLang)?reqLang:'hi-IN');const ck=`vaani|${lang}|${text}`;const hit=ttsCache.get(ck);if(hit){ttsStats.hits++;ttsStats.hitChars+=text.length;return hit;}
    // One clip per sentence (each cached by the VAANI service), joined: long replies never hit one giant render.
    ttsStats.misses++;const {speechChunks}=await import('./public/speech-text.js');const parts=speechChunks(text,1);
    const {forVaaniVoice}=await import('./providers/vaani-voice-text.mjs');
    const clips=[];let cached=true;for(const s of parts){const c=await vaani.speak(forVaaniVoice(s,lang),lang,opts);cached=cached&&c.cached;clips.push(Buffer.from(c.audio,'base64'));}
    const {joinWavs}=await import('./providers/vaani.mjs');
    const o={audio:(clips.length===1?clips[0]:joinWavs(clips)).toString('base64'),codec:'wav',cached,sentences:parts.length,provider:'VAANI DhVaani'};ttsCache.set(ck,o);return o;}
  if(gem){const ck=`gemini|${gem.models.tts}|${text}`;const hit=ttsCache.get(ck);if(hit){ttsStats.hits++;ttsStats.hitChars+=text.length;return hit;}
    const st=await sharedStore();const shared=st?await st.cacheGet(ck):null;if(shared){const o=JSON.parse(shared);ttsCache.set(ck,o);ttsStats.hits++;return o;}
    ttsStats.misses++;const o={...await gem.speak(text),provider:gem.name==='mock'?'test stand-in':`Gemini ${gem.models.tts}`};ttsCache.set(ck,o);if(st)st.cacheSet(ck,JSON.stringify(o));return o;}
  throw Object.assign(new Error('Voice provider not configured'),{status:503});
}
export async function translateText(text,target,reqSource,reqMode){
  if(target==='hi-IN'&&reqSource!=='en-IN')return {text};
  const body={source:reqSource,mode:reqMode};
  const ck=`${body.source||'hi-IN'}|${body.mode||''}|${target}|${text}`;const hit=translateCache.get(ck);if(hit)return hit;
  const source=LANGS.includes(body.source)?body.source:'hi-IN';const tmode=['modern-colloquial','code-mixed','formal'].includes(body.mode)?body.mode:'modern-colloquial';
  if(vaani)throw Object.assign(new Error('Live translation is not available with VAANI: checked fixed phrases, else Hindi.'),{status:501});
  if(gem){const o={text:await gem.translate(text,source,target),provider:gem.label};translateCache.set(ck,o);return o;}
  throw Object.assign(new Error('Live translation is not configured.'),{status:501});
}
export { understand, readDocument, readStatement, readEpfo };


// Raw bytes for webhook signatures: read the stream when the platform hasn't consumed it yet.
function readRaw(req,max){ if(req.readable&&!req.readableEnded&&!req.complete)return new Promise((ok,bad)=>{const c=[];let n=0;req.on('data',d=>{n+=d.length;if(n>max){bad(Object.assign(new Error('too large'),{status:413}));req.destroy();}else c.push(d);});req.on('end',()=>ok(Buffer.concat(c)));req.on('error',bad);});
  // Re-serialised JSON never matches Meta's bytes: fail loudly rather than 401 every real webhook.
  if(Buffer.isBuffer(req.body))return Promise.resolve(req.body);
  return Promise.reject(Object.assign(new Error('Raw request body unavailable for signature check'),{status:500})); }
let wa=null; const channel=async()=>wa||(wa=await import('./channels/whatsapp.mjs'));
let kc=null; const callChannel=async()=>kc||(kc=await import('./channels/call.mjs'));
const conversation=()=>import('./public/conversation.js');
// Phone calls can wait only a few seconds per line: with VAANI an uncached line fails fast and the call uses its fallback voice.
const CALL_TTS=PROVIDER==='vaani'?{budgetMs:Number(process.env.VAANI_CALL_BUDGET_MS||9000)}:undefined;
export const services={ transcribeAudio:(...a)=>transcribeAudio(...a), speakText:(t,l,s)=>speakText(t,l,s,CALL_TTS), translateText:(...a)=>translateText(...a),
  providerInfo:()=>({...PROVIDER_INFO,configured:!!key}), understand:b=>gem?understand(b):Promise.resolve(null), readDocument:d=>readDocument(d), readStatement:d=>readStatement(d), readEpfo:d=>readEpfo(d) };

const SECURITY_HEADERS={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'microphone=(self), camera=()','Content-Security-Policy':CSP};
export async function handler(req,res){
  // One id per request, returned as X-Request-Id and in a structured log line (route, status, time), so a report from a
  // tester or the canary can be matched to the server log. No body, no words, no IP.
  const t0=Date.now(),rid=randomBytes(6).toString('hex');res.setHeader('X-Request-Id',rid);
  await handleRequest(req,res);
  const route=String(req.url||'').split('?')[0];
  if(route.startsWith('/api/')&&process.env.REQUEST_LOG!=='0'&&!process.env.NODE_TEST_CONTEXT)console.log(JSON.stringify({ev:'req',rid,m:req.method,route:route.slice(0,60),st:res.statusCode,ms:Date.now()-t0}));
}
async function handleRequest(req,res){
  // Behind a Cloudflare tunnel (tools/vaani-local.sh --tunnel) the client address is in CF-Connecting-IP; X-Forwarded-For's first entry can be set by the client there.
  const ip=String((process.env.TRUST_CF_IP==='1'&&req.headers['cf-connecting-ip'])||req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();req.__ip=ip;
  // The same security headers on every response, as vercel.json gives every path on Vercel (pages, API, 404). HSTS
  // only when served over HTTPS through a proxy we trust (the Cloudflare tunnel), as Vercel adds it on its own domain.
  for(const [k,v] of Object.entries(SECURITY_HEADERS))res.setHeader(k,v);
  if(process.env.TRUST_CF_IP==='1'&&/^https:/.test(process.env.PUBLIC_ORIGIN||''))res.setHeader('Strict-Transport-Security','max-age=63072000');
  try {
    const url = new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);
    if(url.pathname==='/healthz')return json(res,200,{ok:true});
    if(url.pathname==='/api/usage' && req.method==='GET' && (MOCK||process.env.USAGE_ENDPOINT==='1')) return json(res,200,{mock:MOCK,usage});
    if(url.pathname==='/api/whatsapp'){
      const W=await channel();
      if(W.whatsappInfo().mock&&!MOCK&&process.env.WA_SIM_ENABLED!=='1')return json(res,404,{error:'WhatsApp channel not configured'});
      if(!W.whatsappInfo().mock&&!W.readiness().ok){console.error('whatsapp: not production-ready, missing',W.readiness().missing.join(', '));return json(res,503,{error:'WhatsApp channel misconfigured'});}
      if(req.method==='GET'){const ch=W.verifyWebhook(url);if(ch==null)return json(res,403,{error:'verification failed'});res.writeHead(200,{'Content-Type':'text/plain'});return res.end(String(ch));}
      if(req.method==='POST'){
        const raw=W.whatsappInfo().mock?await readBody(req,1024*1024):await readRaw(req,1024*1024);
        if(!W.signatureOk(raw,req.headers['x-hub-signature-256']))return json(res,401,{error:'bad signature'});
        let payload;try{payload=JSON.parse(raw.toString('utf8'));}catch{return json(res,400,{error:'invalid JSON'});}
        try{await W.handleWebhook(payload,services);}catch(e){console.error('whatsapp',e?.message);}   // always 200, or Meta retries the whole batch
        return json(res,200,{ok:true});
      }
    }
    // Sarvam voice agent (channels/sarvam-agent.mjs): its `shesh_turn` tool, called on every caller turn. Off unless
    // SARVAM_TOOL_TOKEN is set; bearer token on every call.
    if(url.pathname==='/api/sarvam/turn'){
      const S=await import('./channels/sarvam-agent.mjs');
      if(!S.configured())return json(res,404,{error:'Sarvam calls not configured'});
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(!S.authOk(req.headers.authorization))return json(res,401,{error:'bad token'});
      let b;try{b=JSON.parse((await readBody(req,256*1024)).toString('utf8')||'{}');}catch{return json(res,400,{error:'invalid JSON'});}
      // Every helpline call arrives from Sarvam's servers, so the limit is per call, not per IP (one IP = all callers).
      if(!await allow('sarvam-call:'+String(b.interaction_id||b.interactionId||b.call_id||ip).slice(0,80),1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      return json(res,200,await S.agentTurn(b,{understand:services.understand}));
    }
    // Authority console and ResolutionLock (channels/cases.mjs). Officer PIN on every read and write.
    // Officer sign-in with passkeys (channels/auth.mjs). The officer PIN only enrols a passkey.
    if(url.pathname.startsWith('/api/auth/')){
      const A=await import('./channels/auth.mjs'); const C=await import('./channels/cases.mjs');
      const reply=r=>{ const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}; if(r.cookie)h['Set-Cookie']=r.cookie; res.writeHead(r.status,h); return res.end(JSON.stringify(r.body)); };
      const me=await A.liveOfficer(req);
      if(url.pathname==='/api/auth/me'&&req.method==='GET')return json(res,200,{officer:me&&{name:me.name,role:me.role},passkeyOnly:A.passkeyOnly(),enrolled:await A.enrolledCount()});
      if(url.pathname==='/api/auth/officers'&&req.method==='GET')return reply(await A.listOfficers(me));
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(!await allow(ip,3))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      if(url.pathname==='/api/auth/logout')return reply({status:200,body:{ok:true},cookie:A.logoutCookie()});
      const b=await readJSON(req,16*1024);
      try{
        if(url.pathname==='/api/auth/register-options')return reply(await A.registerOptions(req,{name:b.name,pinOk:C.officerPinOk(b.pin),invite:b.invite}));
        if(url.pathname==='/api/auth/invite')return reply(await A.createInvite(me,b));
        if(url.pathname==='/api/auth/revoke')return reply(await A.revoke(me,b.id));
        if(url.pathname==='/api/auth/register')return reply(await A.registerFinish(req,b));
        if(url.pathname==='/api/auth/login-options')return reply(await A.loginOptions(req));
        if(url.pathname==='/api/auth/login')return reply(await A.loginFinish(req,b));
      }catch(e){return json(res,e.status||400,{error:e.status?e.message:'Passkey check failed.'});}
      return json(res,404,{error:'Not found'});
    }
    if(url.pathname.startsWith('/api/cases')){
      const C=await import('./channels/cases.mjs'); const A=await import('./channels/auth.mjs'); const officer=await A.liveOfficer(req);
      if(url.pathname==='/api/cases/info'&&req.method==='GET')return json(res,200,{...C.consoleInfo(),officer:officer&&{name:officer.name,role:officer.role},passkeyOnly:A.passkeyOnly()});
      if(A.passkeyOnly()&&!officer&&!['/api/cases/from-web','/api/cases/intake-simulated','/api/cases/info'].includes(url.pathname))return json(res,401,{error:'Sign in with your passkey.'});
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(!await allow(ip,0.2))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const send=r=>json(res,r.status,r.body);
      if(url.pathname==='/api/cases/attach-passbook'){   // photo in, verdict out; the photo is not kept
        if(!await allow(ip,2))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,6*1024*1024); if(officer)b.pin=C.trusted({role:officer.role,name:officer.name,via:'passkey'}); const dataUrl=String(b.image||'');
        if(!C.can(C.whoOf(b.pin),'attach_passbook'))return json(res,403,{error:'Your role cannot attach a passbook (or you are not signed in).'});
        if(b.sample){ const {SAMPLE_PASSBOOK_ROWS,REPAID_PASSBOOK_ROWS}=await import('./public/sample-passbook-rows.js'); const k=String(b.sample);
          const rows=b.repaid?REPAID_PASSBOOK_ROWS[k]:SAMPLE_PASSBOOK_ROWS[k];
          if(!rows)return json(res,404,{error:'No such fictional passbook.'});
          return send(await C.attachPassbook(String(b.id||''),b.pin,{transactions:rows,reader:'fictional sample rows (same as the photo)',expectedSeq:b.expectedSeq})); }
        if(!/^data:image\/(png|jpe?g|webp);base64,/.test(dataUrl))return json(res,415,{error:'Send a PNG, JPEG or WebP photo'});
        // Without a reader, only the fictional sample photos are known (by fingerprint); anything else asks for typed rows.
        let st; try{ st=await readStatement(dataUrl); }catch(e){ return json(res,e.status||502,{error:e.status===501?'This server has no document reader: only the fictional sample passbooks (/samples.html) are recognised. Use the local OCR build for other photos.':'The passbook could not be read.'}); }
        return send(await C.attachPassbook(String(b.id||''),b.pin,{transactions:st.transactions,reader:st.model,expectedSeq:b.expectedSeq}));
      }
      const b=await readJSON(req,16*1024);
      // A passkey session becomes a trusted identity with its role; a PIN stays a string and cases.mjs maps it to a role.
      if(officer)b.pin=C.trusted({role:officer.role,name:officer.name,via:'passkey'});
      if(url.pathname==='/api/cases/from-web'){ if(!await allow(ip,20))return json(res,429,{error:'Too many requests. Wait a few seconds.'}); if(!(await (await import('./channels/store.mjs')).countToday('web-desk-ip:'+ip,Number(process.env.WEB_DESK_PER_IP||5))))return json(res,429,{error:'This connection has sent the most cases allowed today. Try tomorrow or call the helpline.'}); const o=await C.createFromWeb(b); if(o.status===200){try{const U=await import('./channels/users.mjs');await U.remember(await U.userOf(req),'cases',o.body.caseId);}catch{}} return send(o); }
      if(url.pathname==='/api/cases/intake-simulated'){ if(!await allow(ip,3))return json(res,429,{error:'Too many requests. Wait a few seconds.'});return send(await C.simulatedIntake(b)); }
      if(url.pathname==='/api/cases/call-recording'){   // the call's audio, fetched from Sarvam's recordings API and passed through (never stored)
        const S=await import('./channels/sarvam-agent.mjs');
        if(!await allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        if(!officer&&!S.phoneCallsPinOk(b.pin)&&!C.realRoleOfPin(b.pin))return json(res,403,{error:'Sign in with the officer or phone-calls PIN (the demo PIN never opens real calls).'});
        const iid=String(b.interactionId||'');
        if(!/^\d{8}\/[A-Za-z0-9:._-]{4,80}$/.test(iid))return json(res,400,{error:'Bad interaction id.'});
        if(!(await S.recentCalls()).some(c=>c.interactionId===iid))return json(res,404,{error:'Not a call Shesh still holds.'});
        const m=/\/org\/([^/]+)\/workspace\/([^/]+)\/app\/([^/]+)/.exec(String(process.env.SARVAM_CALL_LOG_BASE||''));
        const key=process.env.SARVAM_API_KEY||'';
        if(!m||!key)return json(res,501,{error:'Recording playback needs SARVAM_API_KEY (or SARVAM_ANALYTICS_KEY) and SARVAM_CALL_LOG_BASE on the server. Use the Sarvam link instead.'});
        const r=await fetch(`https://apps.sarvam.ai/api/analytics/v1/${m[1]}/${m[2]}/${m[3]}/recordings/${encodeURIComponent(iid)}`,{signal:AbortSignal.timeout(15000),headers:process.env.SARVAM_ANALYTICS_KEY?{'X-API-Key':process.env.SARVAM_ANALYTICS_KEY.trim()}:{'X-API-Key':key,'api-subscription-key':key},signal:AbortSignal.timeout(25000)}).catch(e=>({ok:false,status:502,statusText:e.message}));
        if(!r.ok)return json(res,r.status===404?404:502,{error:r.status===404?'Sarvam has no recording for this call (yet). Recordings can take a minute after the call ends.':r.status===401||r.status===403?`Sarvam refused the key for recordings (HTTP ${r.status}${process.env.SARVAM_ANALYTICS_KEY?', SARVAM_ANALYTICS_KEY is set':', SARVAM_ANALYTICS_KEY not set'}). Until then use the Sarvam link.`:`Sarvam did not return the recording (HTTP ${r.status}).`});
        res.writeHead(200,{'Content-Type':r.headers.get('content-type')||'audio/wav','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'});
        for await(const chunk of r.body)res.write(chunk);
        return res.end();
      }
      if(url.pathname==='/api/cases/phone-calls'){   // real callers' words from the Sarvam helpline: its own PIN
        const S=await import('./channels/sarvam-agent.mjs');
        if(!await allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        if(!officer&&!C.realRoleOfPin(b.pin)&&String(process.env.PHONE_CALLS_PIN||'').length<8)return json(res,403,{error:'Phone calls need PHONE_CALLS_PIN (8+ characters) on the server: they are real callers\' words, so the demo PIN does not open them.'});
        if(!officer&&!S.phoneCallsPinOk(b.pin)&&!C.realRoleOfPin(b.pin))return json(res,403,{error:'Wrong phone-calls PIN.'});
        return json(res,200,{calls:await S.recentCalls()});
      }
      if(url.pathname==='/api/cases/translate'){   // officer reads a call or case in Hindi, English or Telugu (machine translation)
        const S=await import('./channels/sarvam-agent.mjs');
        // The demo PIN may translate what is on screen (fictional cases); /api/translate is already public, so this opens nothing new.
        if(!officer&&!C.realRoleOfPin(b.pin)&&!S.phoneCallsPinOk(b.pin)&&!C.whoOf(b.pin)?.demo)return json(res,403,{error:'Sign in first.'});
        const target=['hi-IN','en-IN','te-IN'].includes(b.target)?b.target:null; const texts=Array.isArray(b.texts)?b.texts.slice(0,60).map(t=>String(t).slice(0,900)):[];
        if(!target)return json(res,400,{error:'Pick Hindi, English or Telugu.'});
        const key=process.env.SARVAM_API_KEY;
        if(!key)return json(res,501,{error:'Translation needs SARVAM_API_KEY on the server (Sarvam dashboard → API keys).'});
        const one=async t=>{ if(!t.trim())return t; const ck=`officer|${target}|${t}`; const hit=translateCache.get(ck); if(hit)return hit;
          const r=await fetch('https://api.sarvam.ai/translate',{signal:AbortSignal.timeout(12000),method:'POST',headers:{'api-subscription-key':key,'Content-Type':'application/json'},body:JSON.stringify({input:t,source_language_code:'auto',target_language_code:target,model:'mayura:v1',mode:'formal'}),signal:AbortSignal.timeout(15000)});
          if(!r.ok)throw Object.assign(new Error(`Sarvam translate failed (${r.status})`),{status:502}); const o=(await r.json()).translated_text||t; translateCache.set(ck,o); return o; };
        try{ const out=[]; for(let i=0;i<texts.length;i+=6)out.push(...await Promise.all(texts.slice(i,i+6).map(one))); return json(res,200,{texts:out,provider:'Sarvam Mayura (machine translation)'}); }
        catch(e){ return json(res,e.status||502,{error:e.message}); }
      }
      if(url.pathname==='/api/cases/whoami'){ const w=C.whoOf(b.pin); return w?json(res,200,{role:w.role,roleName:C.ROLE_NAME[w.role],name:w.name,via:w.via,perms:C.PERMS[w.role]}):json(res,403,{error:'Wrong PIN or not signed in.'}); }
      if(url.pathname==='/api/cases/list')return send(await C.listCases(b.pin));
      if(url.pathname==='/api/cases/members')return send(await C.listMembers(b.pin));
      if(url.pathname==='/api/cases/get')return send(await C.getCase(String(b.id||''),b.pin));
      if(url.pathname==='/api/cases/act')return send(await C.officerAction(String(b.id||''),b.pin,b));
      if(url.pathname==='/api/cases/callback-simulated')return send(await C.simulatedCallback(String(b.id||''),b.pin,b));
      return json(res,404,{error:'Not found'});
    }
    if(url.pathname.startsWith('/api/call/')){
      const K=await callChannel();
      const form=async()=>{ if(req.body&&typeof req.body==='object'&&!Buffer.isBuffer(req.body))return Object.fromEntries(Object.entries(req.body).map(([k,v])=>[k,String(v)]));
        return Object.fromEntries(new URLSearchParams((await readBody(req,64*1024)).toString('utf8'))); };
      const twiml=x=>{res.writeHead(200,{'Content-Type':'text/xml; charset=utf-8','Cache-Control':'no-store'});return res.end(x);};
      const id=String(url.searchParams.get('id')||'');
      if(url.pathname==='/api/call/info'&&req.method==='GET')return json(res,200,{...K.callInfo(),ready:!K.callInfo().mock&&K.readiness().ok});
      // Without a Twilio account the channel runs a fake Twilio: allowed only in tests and the local demo, never on a public server.
      if(K.callInfo().mock&&!MOCK&&process.env.CALL_MOCK!=='1')return json(res,503,{error:'Phone calls are not set up on this server (no Twilio account). Use the simulated call above.'});
      if(url.pathname==='/api/call/start'&&req.method==='POST'){ if(!await allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,4096);const r=await K.startCall(b,services);return json(res,r.status,r.body); }
      if(url.pathname==='/api/call/callback-start'&&req.method==='POST'){ if(!await allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,4096);const r=await K.startCallbackCall(b,services);return json(res,r.status,r.body); }
      if(url.pathname==='/api/call/log'&&req.method==='POST'){ if(!await allow(ip,1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,4096);const r=await K.callLog(String(b.id||''),b.pin);return json(res,r.status,r.body); }
      if(url.pathname==='/api/call/audio'&&req.method==='GET'){ const a=await K.audioFor(url.searchParams,services);if(!a)return json(res,404,{error:'Not found'});
        res.writeHead(200,{'Content-Type':a.type,'Cache-Control':'private, max-age=600'});return res.end(a.bytes); }
      // Twilio webhooks: signed, form-encoded, answered with TwiML.
      if(req.method==='POST'&&['/api/call/incoming','/api/call/voice','/api/call/consent','/api/call/turn','/api/call/noinput','/api/call/more','/api/call/status'].includes(url.pathname)){
        const params=await form();
        const origin=(process.env.PUBLIC_ORIGIN||'https://shesh-alpha.vercel.app').replace(/\/$/,'');
        if(!K.signatureOk(origin+url.pathname+url.search,params,req.headers['x-twilio-signature']))return json(res,401,{error:'bad signature'});
        try{
          if(url.pathname==='/api/call/incoming')return twiml(await K.onIncoming(params,services));
          if(url.pathname==='/api/call/voice')return twiml(await K.onVoice(id,services));
          if(url.pathname==='/api/call/consent')return twiml(await K.onConsent(id,params,services));
          if(url.pathname==='/api/call/turn')return twiml(await K.onTurn(id,params,services));
          if(url.pathname==='/api/call/noinput')return twiml(await K.onNoInput(id,services));
          if(url.pathname==='/api/call/more')return twiml(await K.onMore(String(url.searchParams.get('w')||''),services));
          await K.onStatus(id,params);return json(res,200,{ok:true});
        }catch(e){console.error('call',e?.message);return twiml('<?xml version="1.0" encoding="UTF-8"?><Response><Say language="hi-IN" voice="Polly.Aditi">माफ़ कीजिए, अभी तकनीकी दिक्कत है। हेल्प डेस्क आपको फिर से कॉल करेगा।</Say><Hangup/></Response>');}
      }
      return json(res,404,{error:'Not found'});
    }
    if(url.pathname==='/api/whatsapp/info'&&req.method==='GET')return json(res,200,(await channel()).whatsappInfo());
    if(url.pathname==='/api/whatsapp/outbox'&&req.method==='GET'){const W=await channel();if(!W.whatsappInfo().mock)return json(res,404,{error:'Not found'});const out=W.outbox.splice(0);return json(res,200,{messages:out});}
    // Site activity: anonymous actions from every page; typed text only from beta testers who ticked the opt-in.
    if(url.pathname==='/api/activity'&&req.method==='POST'){
      if(!await allow(ip,0.2))return json(res,429,{error:'Too many requests.'});
      const b=await readJSON(req,4096).catch(()=>({}));
      const sid=String(b.sid||''),action=String(b.action||''),page=String(b.page||'/');
      if(!/^[a-z0-9]{8,32}$/.test(sid)||!/^[a-z0-9_.:-]{1,40}$/i.test(action)||!/^\/[\w.\-\/#]{0,80}$/.test(page))return json(res,400,{error:'Bad event.'});
      const {sanitize}=await import('./public/redact.js');
      const ev={t:new Date().toISOString(),sid,page,action,detail:sanitize(String(b.detail||'').slice(0,160)).text||undefined,
        device:/mobile|android|iphone/i.test(String(req.headers['user-agent']||''))?'mobile':'desktop',country:String(req.headers['x-vercel-ip-country']||'').slice(0,2)||undefined};
      if(b.optIn===true&&b.text)ev.text=sanitize(String(b.text).slice(0,600)).text;
      try{const St=await import('./channels/store.mjs');if(await St.countToday('act-ip:'+ip,Number(process.env.ACTIVITY_PER_IP||1500)))await St.logActivity(ev);}catch{}
      return json(res,200,{ok:true});
    }
    // Public accounts (testers, workers): passkeys, see channels/users.mjs.
    if(url.pathname.startsWith('/api/account/')){
      const U=await import('./channels/users.mjs');
      const reply=r=>{const h={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};if(r.cookie)h['Set-Cookie']=r.cookie;res.writeHead(r.status,h);return res.end(JSON.stringify(r.body));};
      if(url.pathname==='/api/account/me'&&req.method==='GET')return json(res,200,{user:U.publicView(await U.userOf(req))});
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(!await allow(ip,3))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const b=await readJSON(req,20000);
      if(url.pathname==='/api/account/register-options'){const St=await import('./channels/store.mjs');if(!(await St.countToday('acct-ip:'+ip,Number(process.env.ACCOUNTS_PER_IP||10))))return json(res,429,{error:'Too many new accounts from this connection today.'});return reply(await U.registerOptions(req,b));}
      if(url.pathname==='/api/account/register')return reply(await U.registerFinish(req,b));
      if(url.pathname==='/api/account/login-options')return reply(await U.loginOptions(req));
      if(url.pathname==='/api/account/login')return reply(await U.loginFinish(req,b));
      if(url.pathname==='/api/account/logout')return reply({status:200,body:{ok:true},cookie:U.logoutCookie()});
      if(url.pathname==='/api/account/request-delete')return reply(await U.requestDeletion(await U.userOf(req),b.reason));
      if(url.pathname==='/api/account/admin-list'||url.pathname==='/api/account/admin-delete'){
        const A=await import('./channels/auth.mjs'),C=await import('./channels/cases.mjs');const o=await A.liveOfficer(req);const role=o?.role||C.realRoleOfPin(b.pin);
        return reply(url.pathname.endsWith('list')?await U.adminList(role):await U.adminDelete(role,b.uid));
      }
      return json(res,404,{error:'Not found'});
    }
    // Team-only call transcripts: Shesh's own record of every helpline call plus transcripts the team uploads.
    if(url.pathname.startsWith('/api/transcripts/')&&req.method==='POST'){
      if(!await allow(ip,3))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const C=await import('./channels/cases.mjs'),A=await import('./channels/auth.mjs'),S=await import('./channels/sarvam-agent.mjs');
      const b=await readJSON(req,400000);const officer=await A.liveOfficer(req);
      const role=officer?.role||C.realRoleOfPin(b.pin)||(S.phoneCallsPinOk(b.pin)?'phone':null);
      if(!role||role==='helpdesk'&&url.pathname!=='/api/transcripts/list')return json(res,403,{error:'Sign in as a team member (passkey, officer PIN or phone-calls PIN). The demo PIN never opens real calls.'});
      const by=officer?.name||role;
      if(url.pathname==='/api/transcripts/list')return json(res,200,{calls:await S.recentCalls(),imported:await S.importedTranscripts(),you:{name:by,role}});
      if(url.pathname==='/api/transcripts/import'){const o=await S.importTranscript({title:b.title,text:b.text,by});return json(res,o.status,o.body);}
      if(url.pathname==='/api/transcripts/sync'){if(role!=='admin'&&role!=='officer')return json(res,403,{error:'Only an officer or admin can import from Sarvam.'});const o=await S.syncFromSarvam({by});return json(res,o.status,o.body);}
      if(url.pathname==='/api/transcripts/delete'){await S.forgetImported(b.id);return json(res,200,{ok:true});}
      if(url.pathname==='/api/transcripts/review'){const R=await import('./channels/reviewer.mjs'),St=await import('./channels/store.mjs');const days=Math.min(Math.max(Number(b.days)||7,1),30);const web=[];
        for(let i=0;i<days;i++){const d=new Date(Date.now()-i*86400000).toISOString().slice(0,10);try{web.push(...await St.readTurns(d));}catch{}}
        const G=await import('./channels/regressions.mjs');const r=R.reviewAll({calls:await S.recentCalls(),imported:await S.importedTranscripts(),web});
        for(const f of r.findings){f.fid=G.findingId(f);try{f.verdict=await St.loadAny('verdict',f.fid);}catch{}}
        const tests=await St.readRegressions().catch(()=>[]);for(const f of r.findings)f.tests=tests.filter(t=>t.from?.fid===f.fid).map(t=>t.id);
        return json(res,200,{...r,kinds:R.KINDS,days,actions:G.ACTIONS,cats:G.CATS});}
      // A team member's call on a finding: real problem or false alarm. Stored sealed, never published.
      if(url.pathname==='/api/transcripts/verdict'){const St=await import('./channels/store.mjs');if(!/^[a-f0-9]{16}$/.test(String(b.fid))||!['real','false_alarm','clear'].includes(b.verdict))return json(res,400,{error:'Bad request'});
        if(b.verdict==='clear')await St.forgetAny('verdict',b.fid);else await St.saveAny('verdict',b.fid,{verdict:b.verdict,kind:String(b.kind||'').slice(0,30),by,at:new Date().toISOString()},365*86400);return json(res,200,{ok:true});}
      // Test drafting: a made-up conversation of the same shape, what Shesh does with it today, and approval into the regression set.
      if(url.pathname==='/api/transcripts/test'){const R=await import('./channels/reviewer.mjs'),G=await import('./channels/regressions.mjs'),St=await import('./channels/store.mjs');
        if(!/^[a-f0-9]{16}$/.test(String(b.fid)))return json(res,400,{error:'Bad request'});
        // The original conversation, found again on the server (the browser never sends caller words back for checking).
        const calls=await S.recentCalls(),imp=await S.importedTranscripts();let turns=null;
        for(const c of calls)if(['call'].includes(b.source)&&G.findingId({source:'call',id:c.interactionId||c.id,kind:b.kind})===b.fid)turns=R.callTurns(c.log);
        for(const x of imp)if(b.source==='uploaded'&&G.findingId({source:'uploaded',id:x.id,kind:b.kind})===b.fid)turns=R.textTurns(x.text);
        if(b.source==='web')turns=[];
        if(!turns)return json(res,404,{error:'That conversation is no longer held.'});
        const original=turns.filter(t=>t.who==='caller').map(t=>t.text||'');
        if(b.step==='suggest')return json(res,200,{lines:await G.suggestDraft(turns,Number(b.turn)),actions:G.ACTIONS,cats:G.CATS});
        const draft={cat:b.cat,kind:b.kind,turns:Array.isArray(b.turns)?b.turns.slice(0,10):[]};
        if(b.step==='preview')return json(res,200,{replay:await G.replay(draft.turns.map(t=>String(t.u||'')).filter(Boolean)),errors:G.checkDraft(draft,original)});
        if(b.step==='approve'){const errors=G.checkDraft(draft,original);if(errors.length)return json(res,400,{error:errors.join(' '),errors});
          const t=G.toTest(draft,by,b.fid);await St.logRegression(t);if(!(await St.loadAny('verdict',b.fid)))await St.saveAny('verdict',b.fid,{verdict:'real',kind:b.kind,by,at:t.at},365*86400);return json(res,200,{ok:true,test:t});}
        return json(res,400,{error:'Bad request'});}
      return json(res,404,{error:'Not found'});
    }
    // Monitor digest for the scheduled GitHub check: kinds, counts and short ids only. No words, so it is safe for a public issue.
    if(url.pathname==='/api/monitor/digest'&&req.method==='GET'){
      const tok=String(process.env.MONITOR_TOKEN||''),got=String(req.headers['x-monitor-token']||'');
      if(tok.length<16||got.length!==tok.length||!timingSafeEqual(Buffer.from(got),Buffer.from(tok)))return json(res,403,{error:'Forbidden'});
      const R=await import('./channels/reviewer.mjs'),St=await import('./channels/store.mjs'),S=await import('./channels/sarvam-agent.mjs');
      const since=Date.parse(url.searchParams.get('since')||'')||Date.now()-3600000;const web=[];
      for(let i=0;i<2;i++){const d=new Date(Date.now()-i*86400000).toISOString().slice(0,10);try{web.push(...await St.readTurns(d));}catch{}}
      const r=R.reviewAll({calls:await S.recentCalls(),imported:[],web});
      const fresh=r.findings.filter(f=>Date.parse(f.at||0)>=since).map(f=>({source:f.source,id:'…'+String(f.id).slice(-6),kind:f.kind,at:f.at}));
      const freshSet=new Set(r.findings.filter(f=>Date.parse(f.at||0)>=since));const groups=R.groupFindings([...freshSet],{calls:await S.recentCalls(),web});
      return json(res,200,{since:new Date(since).toISOString(),findings:fresh,groups,kinds:R.KINDS,reviewed:r.reviewed});
    }
    // Approved regression tests for tools/pull-regressions.mjs (synthetic words only; same token as the digest).
    if(url.pathname==='/api/monitor/regressions'&&req.method==='GET'){
      const tok=String(process.env.MONITOR_TOKEN||''),got=String(req.headers['x-monitor-token']||'');
      if(tok.length<16||got.length!==tok.length||!timingSafeEqual(Buffer.from(got),Buffer.from(tok)))return json(res,403,{error:'Forbidden'});
      const St=await import('./channels/store.mjs');return json(res,200,{tests:await St.readRegressions()});
    }
    // Health: is the server up and can it reach its store? No secrets, no counts.
    if(url.pathname==='/api/health'&&req.method==='GET'){
      const St=await import('./channels/store.mjs');let store=false;try{store=await St.ping();}catch{}
      return json(res,store?200:503,{ok:store,store:St.storeKind||null,commit:(process.env.VERCEL_GIT_COMMIT_SHA||'local').slice(0,7),time:new Date().toISOString()});
    }
    // Structured beta feedback. Every free-text field is scrubbed of numbers that look like UAN/Aadhaar/accounts/OTPs.
    if(url.pathname==='/api/feedback'&&req.method==='POST'){
      if(!await allow(ip,5))return json(res,429,{error:'Too many reports. Wait a few seconds.'});
      const St=await import('./channels/store.mjs');
      if(!(await St.countToday('fb-ip:'+ip,Number(process.env.FEEDBACK_PER_IP||30))))return json(res,429,{error:'Daily report limit reached for this connection. Thank you!'});
      const b=await readJSON(req,16000).catch(()=>({}));const {sanitize}=await import('./public/redact.js');
      const pick=(v,list)=>list.includes(v)?v:'other';const txt=(v,n)=>sanitize(String(v||'').slice(0,n)).text.trim();
      const r={t:new Date().toISOString(),id:Math.random().toString(36).slice(2,10),
        lang:pick(b.lang,['hi','en','te','kn','hinglish','mixed','other']),workflow:pick(b.workflow,['talk','document','phone','tester_lab','help_desk','other']),
        category:pick(b.category,['wrong_understanding','wrong_amount','wrong_language','crash_or_error','slow','confusing','voice_mic','other']),
        expected:txt(b.expected,800),actual:txt(b.actual,800),steps:txt(b.steps,1200),comments:txt(b.comments,1200),contact:txt(b.contact,120)};
      if(!r.expected&&!r.actual&&!r.comments)return json(res,400,{error:'Please say what you expected or what happened.'});
      if(b.diagnostics===true){r.device=/mobile|android|iphone/i.test(String(req.headers['user-agent']||''))?'mobile':'desktop';r.ua=String(req.headers['user-agent']||'').slice(0,160);if(/^[a-z0-9]{8,32}$/.test(String(b.sid||'')))r.sid=b.sid;}
      try{const U=await import('./channels/users.mjs');const u=await U.userOf(req);if(u){r.account=u.name+' ('+u.role+')';await U.remember(u,'reports',r.id);}}catch{}
      try{await St.logFeedback(r);}catch{return json(res,503,{error:'Could not save the report right now. Please try again, or open a GitHub issue.'});}
      return json(res,200,{ok:true,id:r.id});
    }
    if(url.pathname==='/api/feedback/list'&&req.method==='POST'){
      if(!await allow(ip,2))return json(res,429,{error:'Too many requests.'});
      const C=await import('./channels/cases.mjs'),A=await import('./channels/auth.mjs');const officer=await A.liveOfficer(req);const b=await readJSON(req,4096);
      const role=officer?.role||C.realRoleOfPin(b.pin);if(role!=='admin'&&role!=='officer')return json(res,403,{error:'Officer or admin PIN needed.'});
      const St=await import('./channels/store.mjs');return json(res,200,{reports:(await St.readFeedback()).reverse()});
    }
    if(url.pathname==='/api/activity/list'&&req.method==='POST'){
      if(!await allow(ip,2))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const C=await import('./channels/cases.mjs'),A=await import('./channels/auth.mjs');const officer=await A.liveOfficer(req);const b=await readJSON(req,4096);
      const role=officer?.role||C.realRoleOfPin(b.pin);
      if(role!=='admin'&&role!=='officer')return json(res,403,{error:'Sign in with your officer or admin PIN (the demo PIN does not open activity).'});
      const St=await import('./channels/store.mjs');const days=Math.max(1,Math.min(St.activityDays,Number(b.days)||1));const out=[];
      for(let i=0;i<days;i++){const d=new Date(Date.now()-i*86400000).toISOString().slice(0,10);out.push(...await St.readActivity(d));}
      return json(res,200,{events:out.sort((x,y)=>x.t<y.t?1:-1),days,keptDays:St.activityDays});
    }
    // One conversation turn for any client that keeps its own state (stateless: nothing is stored server-side).
    if(url.pathname==='/api/turn'&&req.method==='POST'){
      // The daily budget protects a paid model's quota; without a model (rules only) a turn costs nothing, so only the rate limit applies.
      if(!await allow(ip,1)||(gem&&!withinDailyBudget(ip,1)))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const C=await conversation();const body=await readJSON(req,200000);
      const conv=body.conv&&typeof body.conv==='object'?body.conv:C.newConversation({lang:body.lang||'auto'});
      let o;
      if(body.document)o=C.startDocument(conv,body.document);
      else if(Array.isArray(body.transactions)&&Array.isArray(body.payouts))o=C.addLedger(conv,body.payouts,body.transactions);
      else if(Array.isArray(body.transactions))o=C.addStatement(conv,body.transactions);
      else o=await C.turn(conv,String(body.utterance||''),{understand:services.understand,lang:body.language||null,prob:Number(body.probability??1)});
      // For the conversation reviewer: an id per conversation, and each turn's outcome only (never the words). Canary runs are not logged.
      if(o?.conv&&typeof o.conv==='object'){
        if(!/^[a-z0-9]{12}$/.test(String(o.conv.rid||'')))o.conv.rid=randomBytes(9).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g,'').padEnd(12,'0').slice(0,12);
        const st=o.effects?.filter(e=>e.type==='state').pop(),rd=o.effects?.filter(e=>e.type==='reading').pop();
        if(!body.canary&&(st||rd)){try{const St=await import('./channels/store.mjs');await St.logTurn({t:new Date().toISOString(),rid:o.conv.rid,phase:o.conv.session?.phase,action:st?.receipt?.action||null,reason:st?.receipt?.reason||null,verdict:rd?.reader?.verdict||null});}catch{}}
      }
      return json(res,200,o);
    }
    if(url.pathname==='/api/capabilities' && req.method==='GET') return json(res,200,{...(MOCK?{mock:true}:{}),configured:!!key,speechConfigured:!!key,documentsConfigured:!!(gem||localDocs()),...PROVIDER_INFO,...docInfo(),phoneLine:{tool:(await import('./channels/sarvam-agent.mjs')).configured(),callState:(await import('./channels/store.mjs')).storeKind,languages:['hi-IN','en-IN','te-IN'],...(await import('./channels/store.mjs')).atRest},languages:LANGS});
    const POSTS=['/api/transcribe','/api/speak','/api/understand','/api/translate','/api/read-document','/api/read-statement','/api/read-epfo'];
    if(POSTS.includes(url.pathname)&&req.method==='POST'){
      // Without a provider, document routes still answer: the fictional sample files are known by fingerprint (channels/known-samples.mjs).
      if(!key&&!url.pathname.startsWith('/api/read-')){
        const what=url.pathname==='/api/speak'?'Voice provider not configured':url.pathname==='/api/transcribe'?'Speech provider not configured. Use browser speech if available or the labelled typed demo.':'Speech provider not configured';
        return json(res,503,{error:what});
      }
      const cost=url.pathname.startsWith('/api/read-')?10:1;
      if(!await allow(ip,cost))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      if(!withinDailyBudget(ip,cost))return json(res,429,{error:'Daily demo limit reached. Shesh falls back to browser voice and the rules reader.',providerDown:true});
    }
    if(url.pathname==='/api/transcribe' && req.method==='POST') {
      const contentType = String(req.headers['content-type']||'');
      if(!/audio\/(webm|ogg|wav|mp4|mpeg|x-wav)/i.test(contentType))return json(res,415,{error:'Unsupported recording format'});
      const audio=await readBody(req,5*1024*1024);
      if(!audio.length)return json(res,400,{error:'Recording was empty'});
      return json(res,200,await transcribeAudio(audio,contentType,url.searchParams.get('lang')));
    }
    if(url.pathname==='/api/speak' && req.method==='POST'){
      const body=await readJSON(req,12000);
      const text=String(body.text||'').slice(0,2400);
      if(!text)return json(res,400,{error:'Missing speech text'});
      return json(res,200,await speakText(text,body.lang,body.speaker));
    }
    if(url.pathname==='/api/understand' && req.method==='POST'){
      const body=await readJSON(req,8000);
      return json(res,200,await understand(body));
    }
    if(url.pathname==='/api/translate' && req.method==='POST'){
      const body=await readJSON(req,8000);
      const text=String(body.text||'').slice(0,1000);const target=String(body.target||'');
      if(!text||!LANGS.includes(target))return json(res,400,{error:'text and a supported target are required'});
      return json(res,200,await translateText(text,target,body.source,body.mode));
    }
    if(url.pathname==='/api/read-epfo' && req.method==='POST'){
      const body=await readJSON(req,6*1024*1024);const dataUrl=String(body.image||'');
      if(!/^data:image\/(png|jpe?g|webp);base64,/.test(dataUrl))return json(res,415,{error:'Send a PNG, JPEG or WebP image'});
      return json(res,200,await readEpfo(dataUrl));
    }
    if(url.pathname==='/api/read-statement' && req.method==='POST'){
      const body=await readJSON(req,6*1024*1024);
      const dataUrl=String(body.image||'');
      if(!/^data:image\/(png|jpe?g|webp);base64,/.test(dataUrl))return json(res,415,{error:'Send a PNG, JPEG or WebP image'});
      return json(res,200,await readStatement(dataUrl));
    }
    if(url.pathname==='/api/read-document' && req.method==='POST'){
      const body=await readJSON(req,6*1024*1024);
      const dataUrl=String(body.image||'');
      if(!/^data:image\/(png|jpe?g|webp);base64,/.test(dataUrl))return json(res,415,{error:'Send a PNG, JPEG or WebP screenshot'});
      return json(res,200,await readDocument(dataUrl));
    }
    if(url.pathname.startsWith('/api/')&&req.method!=='GET')return json(res,405,{error:'Method not allowed'});
    if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
    let pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
    const path=resolve(root,`.${pathname}`);
    if(path!==root&&!path.startsWith(root+sep))return json(res,403,{error:'Forbidden'});
    let bytes;try{await stat(path);bytes=await readFile(path);}catch{return json(res,404,{error:'Not found'});}
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'microphone=(self), camera=()','Content-Security-Policy':CSP});
    res.end(req.method==='HEAD'?undefined:bytes);
  }catch(e){if(/fetch failed|ECONNREFUSED|ETIMEDOUT|Upstash/i.test(String(e?.message))&&!e?.status){console.error('[store] unavailable:',req.method,String(req.url||'').split('?')[0]);return json(res,503,{error:'Storage is unavailable right now, so nothing was saved. Please try again in a few minutes.',providerDown:false});}
    const msg=e?.message||'Unexpected server error';console.error('[error]',req.method,String(req.url||'').split('?')[0],e?.status||500,String(msg).slice(0,120));json(res,e?.status||500,{error:msg,providerDown:!!e?.providerDown||/no credits|credit|quota|RESOURCE_EXHAUSTED|daily demo limit/i.test(msg)});}
}
export default handler;
// Run as a normal server (Docker, npm start); on Vercel the same handler runs as a function (api/index.js).
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  createServer(handler).listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`Shesh running at http://localhost:${port} · ${PROVIDER_INFO.providerName}: ${key?'configured':'not configured (browser voice / typed demo)'}`));
}
