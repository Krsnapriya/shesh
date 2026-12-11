import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// Allowed model kinds per phase live with the policy (public/meaninglock.js), so every channel enforces the same list.
import { PHASE_KINDS, COMMAND_KINDS } from './public/meaninglock.js';

// Optional .env loader (no dependency). Real environment variables win.
try{for(const line of (await readFile(new URL('./.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}catch{}

const root = resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const port = Number(process.env.PORT || 3000);
const MOCK = process.env.SARVAM_MOCK === '1';
const sarvamKey = process.env.SARVAM_API_KEY || process.env.API_KEY || (MOCK ? 'mock' : '');
// Speech and language provider: Sarvam (default) or Google Gemini (SPEECH_PROVIDER=gemini, or only a Gemini key is set).
const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
// SPEECH_PROVIDER=vaani: self-hosted VAANI speech (providers/vaani.mjs) at VAANI_URL, or VAANI_ASR_URL + VAANI_TTS_URL.
const PROVIDER = !MOCK && process.env.SPEECH_PROVIDER === 'vaani' ? 'vaani' : !MOCK && (process.env.SPEECH_PROVIDER === 'gemini' || (GEMINI_KEY && !sarvamKey && process.env.SPEECH_PROVIDER !== 'sarvam')) ? 'gemini' : 'sarvam';
const gem = PROVIDER === 'gemini' && GEMINI_KEY ? (await import('./providers/gemini.mjs')).createGemini({ key: GEMINI_KEY, model: process.env.GEMINI_MODEL || undefined, ttsModel: process.env.GEMINI_TTS_MODEL || undefined, voice: process.env.GEMINI_VOICE || undefined, revision: process.env.GEMINI_API_REVISION ?? undefined }) : null;
const vaani = PROVIDER === 'vaani' ? (await import('./providers/vaani.mjs')).createVaani({ asrUrl: process.env.VAANI_ASR_URL || process.env.VAANI_URL || '', ttsUrl: process.env.VAANI_TTS_URL || process.env.VAANI_URL || '', key: process.env.VAANI_KEY || '', ttsTimeoutMs: Number(process.env.VAANI_TTS_TIMEOUT_MS || 90000) }) : null;
const key = PROVIDER === 'vaani' ? 'vaani' : PROVIDER === 'gemini' ? GEMINI_KEY : sarvamKey;   // "a provider is configured"
const PROVIDER_INFO = PROVIDER === 'vaani'
  ? { provider: 'vaani', providerName: 'VAANI (self-hosted)', asrModel: vaani.models.asr, ttsModel: vaani.models.tts, llmModel: null, visionModel: null, llmLabel: 'rules reader (no language model)', visionLabel: 'not available', trainsOnData: false,
      voice: 'DhVaani bundled synthetic reference voice (not a real person)', license: 'DhVaani: CC-BY-NC-4.0 (non-commercial)',
      off: ['understanding model (rules reader used)', 'live translation (checked fixed phrases, else Hindi)', 'document reading'] }
  : PROVIDER === 'gemini'
  ? { provider: 'gemini', providerName: 'Google Gemini', asrModel: gem?.models.asr, ttsModel: gem?.models.tts, llmModel: gem?.models.llm, visionModel: gem?.models.vision, llmLabel: 'Gemini', visionLabel: 'Gemini', trainsOnData: process.env.GEMINI_PAID !== '1' }
  : { provider: 'sarvam', providerName: 'Sarvam', asrModel: 'saaras:v4', ttsModel: 'bulbul:v4-flash', llmModel: null, visionModel: null, llmLabel: 'Sarvam-105B', visionLabel: 'Sarvam Vision', trainsOnData: false };
const mockSarvam = MOCK ? (await import('./sarvam-mock.mjs')).mockSarvam : null;
// Usage meter, in the units Sarvam bills, so cost per case is measured, not guessed. Per server instance.
export const usage = { asrSeconds: 0, ttsChars: 0, translateChars: 0, llmIn: 0, llmOut: 0, llmCalls: 0, visionIn: 0, visionOut: 0, visionCalls: 0, calls: 0 };
function meter(endpoint, init, reply, audioBytes) {
  usage.calls++;
  if (endpoint === '/speech-to-text') usage.asrSeconds += reply?.mock?.seconds ?? (audioBytes ? audioBytes * 8 / 24000 : 0);   // live: estimate from ~24 kbps Opus
  else if (endpoint === '/text-to-speech') usage.ttsChars += String(JSON.parse(init.body).text || '').length;
  else if (endpoint === '/translate') usage.translateChars += String(JSON.parse(init.body).input || '').length;
  else if (endpoint === '/v1/chat/completions') { usage.llmCalls++; usage.llmIn += reply?.usage?.prompt_tokens || 0; usage.llmOut += reply?.usage?.completion_tokens || 0; }
  else if (endpoint === '/v2/chat/completions') { usage.visionCalls++; usage.visionIn += reply?.usage?.prompt_tokens || 0; usage.visionOut += reply?.usage?.completion_tokens || 0; }
}
const LLM_MODEL = process.env.SARVAM_LLM_MODEL || 'sarvam-105b';
const REASONING = process.env.SARVAM_REASONING || 'off';
const VISION_MODEL = process.env.SARVAM_VISION_MODEL || 'gemma4';
// One Content-Security-Policy for Vercel and for this server: tools/build-web.mjs writes it into vercel.json with exact hashes.
let CSP="default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
try{CSP=JSON.parse(await readFile(new URL('./vercel.json',import.meta.url),'utf8')).headers.flatMap(h=>h.headers).find(h=>h.key==='Content-Security-Policy')?.value||CSP;}catch{}
const types = {'.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain; charset=utf-8','.jpg':'image/jpeg','.webp':'image/webp','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};

// Bulbul voice per language. v4-flash personas where Sarvam lists them, v3 otherwise.
export const VOICES = {
  'hi-IN':{model:'bulbul:v4-flash',speaker:'simran_hi_conversation'},
  'en-IN':{model:'bulbul:v4-flash',speaker:'simran_en_customer'},
  'te-IN':{model:'bulbul:v4-flash',speaker:'pooja_te_conversation'},
  'bn-IN':{model:'bulbul:v4-flash',speaker:'roopa_bn_conversational'},
  'mr-IN':{model:'bulbul:v4-flash',speaker:'ishita_mr_conversational'},
  'ta-IN':{model:'bulbul:v3',speaker:'kavya'},
  'kn-IN':{model:'bulbul:v3',speaker:'kavya'},
  'ml-IN':{model:'bulbul:v3',speaker:'kavya'},
  'gu-IN':{model:'bulbul:v3',speaker:'kavya'},
  'pa-IN':{model:'bulbul:v3',speaker:'kavya'},
  'od-IN':{model:'bulbul:v3',speaker:'kavya'},
};
const LANGS = Object.keys(VOICES);
// Extra Bulbul voices allowed by name (used for the worker's lines in the demo video and for helper voice notes).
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
async function readJSON(req,max){const buf=await readBody(req,max);try{return JSON.parse(buf.toString('utf8'));}catch{throw Object.assign(new Error('Invalid JSON'),{status:400});}}
async function sarvamFetch(endpoint, init, timeoutMs=20000, audioBytes=0) {
  if (MOCK) { const r = await mockSarvam(endpoint, init); meter(endpoint, init, r, audioBytes); return r; }
  const ctrl = new AbortController(); const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
  try {
    const upstream=await fetch(`https://api.sarvam.ai${endpoint}`,{...init,headers:{...init.headers,'api-subscription-key':key},signal:ctrl.signal});
    const reply=await upstream.json().catch(()=>({error:{message:'Provider sent invalid JSON'}}));
    if(!upstream.ok) throw Object.assign(new Error(reply?.error?.message||reply?.message||`Speech provider HTTP ${upstream.status}`),{status:502,upstream:upstream.status});
    meter(endpoint, init, reply, audioBytes);
    return reply;
  } catch(e){ if(e.name==='AbortError') throw Object.assign(new Error('Sarvam timed out'),{status:504}); throw e; }
  finally {clearTimeout(timer);}
}

// Small in-memory LRU caches and a per-IP rate limit, so a public demo link can't burn the API budget.
function lru(max){const m=new Map();return {get:k=>{if(!m.has(k))return;const v=m.get(k);m.delete(k);m.set(k,v);return v;},set:(k,v)=>{m.set(k,v);if(m.size>max)m.delete(m.keys().next().value);}};}
const ttsCache=lru(Number(process.env.TTS_CACHE_SIZE||500)), translateCache=lru(500);
const buckets=new Map();
// Daily budget so a public demo link can't drain the Sarvam credits (per server instance; resets at midnight UTC).
const DAILY_LIMIT=Number(process.env.DAILY_LIMIT||2500), IP_DAILY_LIMIT=Number(process.env.IP_DAILY_LIMIT||800);
let dayKey='',dayCount=0;const ipDay=new Map();
function withinDailyBudget(ip,cost){const k=new Date().toISOString().slice(0,10);if(k!==dayKey){dayKey=k;dayCount=0;ipDay.clear();}
  const used=ipDay.get(ip)||0;if(dayCount+cost>DAILY_LIMIT||used+cost>IP_DAILY_LIMIT)return false;dayCount+=cost;ipDay.set(ip,used+cost);return true;}
function allow(ip,cost=1){const now=Date.now();const b=buckets.get(ip)||{tokens:90,at:now};b.tokens=Math.min(90,b.tokens+(now-b.at)/1000*1.5);b.at=now;if(b.tokens<cost){buckets.set(ip,b);return false;}b.tokens-=cost;buckets.set(ip,b);if(buckets.size>5000)buckets.clear();return true;}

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
phase=review "isko angrezi mein kar do" → kind english. "chhota karo" → kind short.
Return only JSON matching the schema.`;
async function understand(body){
  if(vaani)throw Object.assign(new Error('No understanding model with VAANI: the rules reader is used.'),{status:501});
  const utter=String(body.utterance||'').slice(0,800);
  if(!utter.trim())return {kind:'empty',confidence:1,readings:[],gloss:'',language:body.language||null};
  const phase=String(body.phase||'').slice(0,30);const allowed=[...(PHASE_KINDS[phase]||PHASE_KINDS.problem),...COMMAND_KINDS];
  const ctx=`Session date: ${String(body.sessionDate||'').slice(0,10)}\nClaim amount on the document: ${Number(body.claimAmount)||'unknown'}\nConversation phase: ${phase}\nAllowed kinds in this phase: ${allowed.join(', ')}\nShesh just asked: ${String(body.question||'').slice(0,300)}\nWorker said: ${utter}`;
  const payload={model:LLM_MODEL,temperature:0.1,max_tokens:REASONING==='off'?700:2500,...(REASONING==='off'?{reasoning_effort:null}:{reasoning_effort:REASONING}),messages:[{role:'system',content:SYSTEM_PROMPT},{role:'user',content:ctx}],response_format:{type:'json_schema',json_schema:{name:'intent',schema:INTENT_SCHEMA,strict:true}}};
  let out;
  if(gem){out=await gem.understand(SYSTEM_PROMPT+`\nJSON fields: kind, confidence, amount (number or null), origin ("pf", "salary" or null), date (YYYY-MM-DD or null), readings (array of {kind, likelihood, meaning}), gloss, language.`,ctx);}
  else{
  const reply=await sarvamFetch('/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},12000);
  const text=reply?.choices?.[0]?.message?.content||'';
  const match=text.match(/\{[\s\S]*\}/);
  if(!match)throw Object.assign(new Error('Model returned no JSON'),{status:502});
  out=JSON.parse(match[0]);}
  if(phase==='source'&&(out.kind==='yes'||out.kind==='correct_origin')&&(out.origin==='pf'||out.origin==='salary'))out.kind=out.origin;
  if(phase==='consent'&&out.kind==='draft_request')out.kind='yes';
  if(!allowed.includes(out.kind))out.kind='unrecognized';
  return {...out,model:gem?gem.models.llm:LLM_MODEL,reasoning:gem?null:REASONING};
}

async function visionJSON(prompt,dataUrl,maxTokens,timeoutMs,what){
  if(vaani)throw Object.assign(new Error('Document reading is not available with VAANI. Type the amount instead.'),{status:501});
  if(gem)return gem.readImage(prompt,dataUrl,timeoutMs);
  const payload={model:VISION_MODEL,temperature:0,max_tokens:maxTokens,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:dataUrl}}]}],response_format:{type:'json_object'}};
  const reply=await sarvamFetch('/v2/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},timeoutMs);
  const text=reply?.choices?.[0]?.message?.content||'';const match=text.match(/\{[\s\S]*\}/);
  if(!match)throw Object.assign(new Error(`Could not read ${what}`),{status:502});
  return JSON.parse(match[0]);
}
const visionModel=()=>gem?gem.models.vision:VISION_MODEL;
async function readDocument(dataUrl){
  const prompt='This is a screenshot of a PF/EPFO claim or grievance status. Extract only what is visibly written. Return JSON: {"amount": number|null (claimed/settled rupee amount), "status": string|null (claim status word, e.g. Settled), "settledDate": "YYYY-MM-DD"|null, "grievanceStatus": string|null, "disposedDate": "YYYY-MM-DD"|null, "claimId": string|null, "remarks": string|null (any status remarks, copied word for word, e.g. "Payment sent via NEFT has been returned on 18.04.2019"), "fictional": boolean (true if the image says sample/fictional/demo)}. Use null for anything not clearly visible. Never guess.';
  return {...await visionJSON(prompt,dataUrl,400,30000,'the screenshot'),model:visionModel()};
}

async function readEpfo(dataUrl){
  const prompt='This is a screenshot or photo of a PF / EPFO document: a member passbook, or a claim-status page that may list several claims. List every PAYOUT (withdrawal, settlement or claim) that is visibly written. Return JSON: {"payouts":[{"label": short name as written (e.g. "PF final settlement (Form 19)", "Pension (Form 10C)", "Advance"), "type": "pf"|"pension"|"advance"|"other", "amount": number (rupees, the amount paid or to be paid for this payout), "settledDate": "YYYY-MM-DD" or null if not yet paid/settled, "status": the status word as written or null}]}. Ignore monthly contribution rows. Never invent payouts. Use null for anything not clearly visible.';
  const out=await visionJSON(prompt,dataUrl,900,40000,'the EPFO document');
  const payouts=(Array.isArray(out.payouts)?out.payouts:[]).slice(0,12).map(p=>({label:String(p.label||p.type||'Payout').slice(0,60),type:['pf','pension','advance','other'].includes(p.type)?p.type:'other',
    amount:Number(p.amount)>0?Number(p.amount):null,settledDate:/^\d{4}-\d{2}-\d{2}$/.test(String(p.settledDate))?String(p.settledDate):null,status:p.status?String(p.status).slice(0,40):null})).filter(p=>p.amount);
  return {payouts,model:visionModel()};
}

async function readStatement(dataUrl){
  const prompt='This is a photo or screenshot of a bank passbook page, bank statement, or bank SMS messages. List every transaction that is visibly written. Return JSON: {"bank": string|null, "transactions": [{"date": "YYYY-MM-DD", "description": string (the narration, WITHOUT any account numbers), "credit": number|null, "debit": number|null}]}. Use the year shown on the page; if no year is shown, use 2026. Never invent rows. Never include full account numbers.';
  const out=await visionJSON(prompt,dataUrl,1500,40000,'the passbook');
  const tx=(Array.isArray(out.transactions)?out.transactions:[]).slice(0,120).map(t=>({
    date:/^\d{4}-\d{2}-\d{2}$/.test(String(t.date))?String(t.date):null,
    description:String(t.description||'').replace(/\d{9,18}/g,'XXXX').slice(0,90),
    credit:Number(t.credit)>0?Number(t.credit):null, debit:Number(t.debit)>0?Number(t.debit):null,
  })).filter(t=>t.date&&(t.credit||t.debit));
  return {bank:out.bank?String(out.bank).slice(0,60):null,transactions:tx,model:visionModel()};
}


// ---------- Sarvam services, shared by the web API and every other channel (WhatsApp, phone) ----------
export async function transcribeAudio(audio,contentType,lang){
  if(vaani)return {...await vaani.transcribe(audio,contentType,lang),provider:'VAANI SraVaani fine-tune'};
  if(gem)return {...await gem.transcribe(audio,contentType,lang,LANGS),provider:`Gemini ${gem.models.asr}`};
  const format=contentType.includes('ogg')?'ogg':contentType.includes('mp4')?'mp4':contentType.includes('wav')?'wav':contentType.includes('mpeg')?'mp3':'webm';
  const form=new FormData();form.append('file',new Blob([audio],{type:contentType.split(';')[0]}),`shesh-clip.${format}`);form.append('model','saaras:v4');
  form.append('mode',(!lang||lang==='auto'||lang==='hi-IN')?'codemix':'transcribe');
  form.append('language_code',lang&&LANGS.includes(lang)?lang:'unknown');
  const upstream=await sarvamFetch('/speech-to-text',{method:'POST',body:form},20000,audio.length);
  return {transcript:String(upstream.transcript||''),language_code:upstream.language_code||null,language_probability:upstream.language_probability??null,provider:'Sarvam Saaras v4'};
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
    ttsStats.misses++;const o={...await gem.speak(text),provider:`Gemini ${gem.models.tts}`};ttsCache.set(ck,o);if(st)st.cacheSet(ck,JSON.stringify(o));return o;}
  const extra=EXTRA_VOICES[speaker];const lang=extra||(LANGS.includes(reqLang)?reqLang:'hi-IN');const voice=extra?{model:'bulbul:v4-flash',speaker}:VOICES[lang];
  const ck=`${lang}|${voice.speaker}|${text}`;const hit=ttsCache.get(ck);if(hit){ttsStats.hits++;ttsStats.hitChars+=text.length;return hit;}
  const st=await sharedStore();const shared=st?await st.cacheGet(ck):null;
  if(shared){const out=JSON.parse(shared);ttsCache.set(ck,out);ttsStats.hits++;ttsStats.hitChars+=text.length;return out;}
  ttsStats.misses++;
  const params={text,model:voice.model,speaker:process.env.SARVAM_SPEAKER&&lang==='hi-IN'?process.env.SARVAM_SPEAKER:voice.speaker,language_code:lang,pace:1.0,speech_sample_rate:24000,output_audio_codec:'mp3',enable_preprocessing:true};
  if(voice.model==='bulbul:v4-flash')params.temperature=0.5;
  const upstream=await sarvamFetch('/text-to-speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)});
  if(!upstream.audios?.[0])throw Object.assign(new Error('Speech provider returned no audio'),{status:502});
  const out={audio:upstream.audios[0],codec:'mpeg',provider:`Sarvam ${voice.model}`,speaker:params.speaker};
  ttsCache.set(ck,out);if(st)st.cacheSet(ck,JSON.stringify(out));return out;
}
export async function translateText(text,target,reqSource,reqMode){
  if(target==='hi-IN'&&reqSource!=='en-IN')return {text};
  const body={source:reqSource,mode:reqMode};
  const ck=`${body.source||'hi-IN'}|${body.mode||''}|${target}|${text}`;const hit=translateCache.get(ck);if(hit)return hit;
  const source=LANGS.includes(body.source)?body.source:'hi-IN';const tmode=['modern-colloquial','code-mixed','formal'].includes(body.mode)?body.mode:'modern-colloquial';
  if(vaani)throw Object.assign(new Error('Live translation is not available with VAANI: checked fixed phrases, else Hindi.'),{status:501});
  if(gem){const o={text:await gem.translate(text,source,target),provider:'Gemini'};translateCache.set(ck,o);return o;}
  const upstream=await sarvamFetch('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:text,source_language_code:source,target_language_code:target,model:'mayura:v1',mode:tmode,speaker_gender:'Female',numerals_format:'international'})},12000);
  const out={text:String(upstream.translated_text||''),provider:'Sarvam Mayura'};
  translateCache.set(ck,out);return out;
}
export { understand, readDocument, readStatement, readEpfo, LANGS };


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
  providerInfo:()=>({...PROVIDER_INFO,configured:!!key}), understand:b=>key&&!vaani?understand(b):Promise.resolve(null), readDocument:d=>readDocument(d), readStatement:d=>readStatement(d), readEpfo:d=>readEpfo(d) };

export async function handler(req,res){
  // Behind a Cloudflare tunnel (tools/vaani-local.sh --tunnel) the client address is in CF-Connecting-IP; X-Forwarded-For's first entry can be set by the client there.
  const ip=String((process.env.TRUST_CF_IP==='1'&&req.headers['cf-connecting-ip'])||req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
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
    // Authority console and ResolutionLock (channels/cases.mjs). Officer PIN on every read and write.
    if(url.pathname.startsWith('/api/cases')){
      const C=await import('./channels/cases.mjs');
      if(url.pathname==='/api/cases/info'&&req.method==='GET')return json(res,200,C.consoleInfo());
      if(req.method!=='POST')return json(res,405,{error:'Method not allowed'});
      if(!allow(ip,1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const b=await readJSON(req,16*1024); const send=r=>json(res,r.status,r.body);
      if(url.pathname==='/api/cases/intake-simulated'){ if(!allow(ip,10))return json(res,429,{error:'Too many requests. Wait a few seconds.'});return send(await C.simulatedIntake(b)); }
      if(url.pathname==='/api/cases/list')return send(await C.listCases(b.pin));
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
      if(url.pathname==='/api/call/start'&&req.method==='POST'){ if(!allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,4096);const r=await K.startCall(b,services);return json(res,r.status,r.body); }
      if(url.pathname==='/api/call/callback-start'&&req.method==='POST'){ if(!allow(ip,5))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
        const b=await readJSON(req,4096);const r=await K.startCallbackCall(b,services);return json(res,r.status,r.body); }
      if(url.pathname==='/api/call/log'&&req.method==='POST'){ if(!allow(ip,1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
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
    // One conversation turn for any client that keeps its own state (stateless: nothing is stored server-side).
    if(url.pathname==='/api/turn'&&req.method==='POST'){
      if(!allow(ip,1)||!withinDailyBudget(ip,1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
      const C=await conversation();const body=await readJSON(req,200000);
      const conv=body.conv&&typeof body.conv==='object'?body.conv:C.newConversation({lang:body.lang||'auto'});
      let o;
      if(body.document)o=C.startDocument(conv,body.document);
      else if(Array.isArray(body.transactions)&&Array.isArray(body.payouts))o=C.addLedger(conv,body.payouts,body.transactions);
      else if(Array.isArray(body.transactions))o=C.addStatement(conv,body.transactions);
      else o=await C.turn(conv,String(body.utterance||''),{understand:services.understand,lang:body.language||null,prob:Number(body.probability??1)});
      return json(res,200,o);
    }
    if(url.pathname==='/api/capabilities' && req.method==='GET') return json(res,200,{...(MOCK?{mock:true}:{}),configured:!!key,sarvamConfigured:!!key,...PROVIDER_INFO,...(PROVIDER==='sarvam'?{llmModel:key?LLM_MODEL:null,visionModel:key?VISION_MODEL:null}:{}),...(key?{}:{asrModel:null,ttsModel:null,llmModel:null,visionModel:null}),languages:LANGS});
    const POSTS=['/api/transcribe','/api/speak','/api/understand','/api/translate','/api/read-document','/api/read-statement','/api/read-epfo'];
    if(POSTS.includes(url.pathname)&&req.method==='POST'){
      if(!key){
        const what=url.pathname==='/api/speak'?'Voice provider not configured':url.pathname==='/api/transcribe'?'Speech provider not configured. Use browser speech if available or the labelled typed demo.':'Speech provider not configured';
        return json(res,503,{error:what});
      }
      const cost=url.pathname.startsWith('/api/read-')?10:1;
      if(!allow(ip,cost))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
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
  }catch(e){const msg=e?.message||'Unexpected server error';json(res,e?.status||500,{error:msg,providerDown:!!e?.providerDown||/no credits|credit|quota|RESOURCE_EXHAUSTED|daily demo limit/i.test(msg)});}
}
export default handler;
// Run as a normal server (Docker, npm start); on Vercel the same handler runs as a function (api/index.js).
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  createServer(handler).listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`Shesh running at http://localhost:${port} · ${PROVIDER_INFO.providerName}: ${key?'configured':'not configured (browser voice / typed demo)'}`));
}
