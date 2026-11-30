import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Optional .env loader (no dependency). Real environment variables win.
try{for(const line of (await readFile(new URL('./.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}catch{}

const root = resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const port = Number(process.env.PORT || 3000);
const key = process.env.SARVAM_API_KEY || process.env.API_KEY || '';
const LLM_MODEL = process.env.SARVAM_LLM_MODEL || 'sarvam-105b';
const VISION_MODEL = process.env.SARVAM_VISION_MODEL || 'gemma4';
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};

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

const json = (res, status, body) => {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
};
function readBody(req, maxBytes) {
  return new Promise((resolveBody,reject) => {
    const chunks=[]; let len=0;
    req.on('data', c=>{len+=c.length;if(len>maxBytes){reject(Object.assign(new Error('Request exceeds permitted size'),{status:413}));req.destroy();}else chunks.push(c);});
    req.on('end',()=>resolveBody(Buffer.concat(chunks)));
    req.on('error',reject);
  });
}
async function readJSON(req,max){const buf=await readBody(req,max);try{return JSON.parse(buf.toString('utf8'));}catch{throw Object.assign(new Error('Invalid JSON'),{status:400});}}
async function sarvamFetch(endpoint, init, timeoutMs=20000) {
  const ctrl = new AbortController(); const timer=setTimeout(()=>ctrl.abort(),timeoutMs);
  try {
    const upstream=await fetch(`https://api.sarvam.ai${endpoint}`,{...init,headers:{...init.headers,'api-subscription-key':key},signal:ctrl.signal});
    const reply=await upstream.json().catch(()=>({error:{message:'Provider sent invalid JSON'}}));
    if(!upstream.ok) throw Object.assign(new Error(reply?.error?.message||reply?.message||`Speech provider HTTP ${upstream.status}`),{status:502,upstream:upstream.status});
    return reply;
  } catch(e){ if(e.name==='AbortError') throw Object.assign(new Error('Sarvam timed out'),{status:504}); throw e; }
  finally {clearTimeout(timer);}
}

// Small in-memory LRU caches and a per-IP rate limit, so a public demo link can't burn the API budget.
function lru(max){const m=new Map();return {get:k=>{if(!m.has(k))return;const v=m.get(k);m.delete(k);m.set(k,v);return v;},set:(k,v)=>{m.set(k,v);if(m.size>max)m.delete(m.keys().next().value);}};}
const ttsCache=lru(500), translateCache=lru(500);
const buckets=new Map();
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
const SYSTEM_PROMPT=`You are the listening layer of Shesh, a voice assistant for Indian EPFO members whose PF withdrawal shows "Settled" but who cannot find the money. You do NOT decide what Shesh does. You only report what the worker most plausibly MEANT, and every other plausible meaning.

The worker may speak any Indian language, Hinglish, or mixed script, with speech-recognition errors. Read meaning, not keywords.

Intent kinds:
- yes / no: an answer to the yes/no question Shesh just asked (any language: haan, ji, అవును, ஆமாம், হ্যাঁ, नाही ...).
- nonreceipt: says the PF money did not arrive / is not visible in the bank.
- payment_observed: mentions that SOME payment/deposit did arrive (its origin may be unclear). Put the date in "date" if a day is mentioned (resolve "kal"/yesterday etc. against the session date).
- pf / salary: says the observed payment was PF/EPFO, or was salary/wages. Use these when answering Shesh's question about the payment's origin.
- correct_origin: spontaneously corrects an earlier statement about origin (set origin).
- correct_nonreceipt: corrects back to "no money came".
- amount: says how much PF money arrived. amount = number in rupees; amount = -1 if they say the full/entire amount came.
- unknown: does not know / not sure.
- draft_request: asks Shesh to prepare the message/complaint.
- english / hindi: wants the message in that language. short: wants it shorter. repeat: say again. readout: read the message. copy: copy it. stop: stop. edit_draft / edit: wants to change something.
- unrecognized: none of these.

Rules:
- If two or more meanings are plausible and they would lead to different actions (e.g. "nahi" could mean "no, it was not PF" or "no, I don't know"), list each in readings with honest likelihoods and lower confidence. Never resolve ambiguity by guessing.
- Negation matters: "paise nahi aaye" is nonreceipt; "paise aa gaye" is payment_observed.
- confidence is 0..1 for the top kind. gloss is a short English translation of what the worker said. language is the BCP-47 code of the language they spoke (e.g. hi-IN, te-IN, en-IN).
Return only JSON matching the schema.`;

async function understand(body){
  const utter=String(body.utterance||'').slice(0,800);
  if(!utter.trim())return {kind:'empty',confidence:1,readings:[],gloss:'',language:body.language||null};
  const ctx=`Session date: ${String(body.sessionDate||'').slice(0,10)}\nClaim amount on the document: ${Number(body.claimAmount)||'unknown'}\nConversation phase: ${String(body.phase||'').slice(0,30)}\nShesh just asked: ${String(body.question||'').slice(0,300)}\nWorker said: ${utter}`;
  const payload={model:LLM_MODEL,temperature:0.1,max_tokens:700,reasoning_effort:null,messages:[{role:'system',content:SYSTEM_PROMPT},{role:'user',content:ctx}],response_format:{type:'json_schema',json_schema:{name:'intent',schema:INTENT_SCHEMA,strict:true}}};
  const reply=await sarvamFetch('/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},12000);
  const text=reply?.choices?.[0]?.message?.content||'';
  const match=text.match(/\{[\s\S]*\}/);
  if(!match)throw Object.assign(new Error('Model returned no JSON'),{status:502});
  const out=JSON.parse(match[0]);
  return {...out,model:LLM_MODEL};
}

async function readDocument(dataUrl){
  const prompt='This is a screenshot of a PF/EPFO claim or grievance status. Extract only what is visibly written. Return JSON: {"amount": number|null (claimed/settled rupee amount), "status": string|null (claim status word, e.g. Settled), "settledDate": "YYYY-MM-DD"|null, "grievanceStatus": string|null, "disposedDate": "YYYY-MM-DD"|null, "claimId": string|null, "fictional": boolean (true if the image says sample/fictional/demo)}. Use null for anything not clearly visible. Never guess.';
  const payload={model:VISION_MODEL,temperature:0,max_tokens:400,messages:[{role:'user',content:[{type:'text',text:prompt},{type:'image_url',image_url:{url:dataUrl}}]}],response_format:{type:'json_object'}};
  const reply=await sarvamFetch('/v2/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)},30000);
  const text=reply?.choices?.[0]?.message?.content||'';
  const match=text.match(/\{[\s\S]*\}/);
  if(!match)throw Object.assign(new Error('Could not read the screenshot'),{status:502});
  return {...JSON.parse(match[0]),model:VISION_MODEL};
}

const server = createServer(async (req,res)=>{
  const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
  try {
    const url = new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);
    if(url.pathname==='/healthz')return json(res,200,{ok:true});
    if(url.pathname==='/api/capabilities' && req.method==='GET') return json(res,200,{sarvamConfigured:!!key,asrModel:key?'saaras:v4':null,ttsModel:key?'bulbul:v4-flash':null,llmModel:key?LLM_MODEL:null,visionModel:key?VISION_MODEL:null,languages:LANGS});
    const POSTS=['/api/transcribe','/api/speak','/api/understand','/api/translate','/api/read-document'];
    if(POSTS.includes(url.pathname)&&req.method==='POST'){
      if(!key){
        const what=url.pathname==='/api/speak'?'Sarvam TTS not configured':url.pathname==='/api/transcribe'?'Sarvam is not configured. Use browser speech if available or the labelled typed demo.':'Sarvam is not configured';
        return json(res,503,{error:what});
      }
      if(!allow(ip,url.pathname==='/api/read-document'?10:1))return json(res,429,{error:'Too many requests. Wait a few seconds.'});
    }
    if(url.pathname==='/api/transcribe' && req.method==='POST') {
      const contentType = String(req.headers['content-type']||'');
      if(!/audio\/(webm|ogg|wav|mp4|mpeg|x-wav)/i.test(contentType))return json(res,415,{error:'Unsupported recording format'});
      const audio=await readBody(req,5*1024*1024);
      if(!audio.length)return json(res,400,{error:'Recording was empty'});
      const format=contentType.includes('ogg')?'ogg':contentType.includes('mp4')?'mp4':contentType.includes('wav')?'wav':'webm';
      const lang=url.searchParams.get('lang');
      const form=new FormData();form.append('file',new Blob([audio],{type:contentType.split(';')[0]}),`shesh-clip.${format}`);form.append('model','saaras:v4');
      form.append('mode',(!lang||lang==='auto'||lang==='hi-IN')?'codemix':'transcribe');
      form.append('language_code',lang&&LANGS.includes(lang)?lang:'unknown');
      const upstream=await sarvamFetch('/speech-to-text',{method:'POST',body:form});
      return json(res,200,{transcript:String(upstream.transcript||''),language_code:upstream.language_code||null,language_probability:upstream.language_probability??null,provider:'Sarvam Saaras v4'});
    }
    if(url.pathname==='/api/speak' && req.method==='POST'){
      const body=await readJSON(req,12000);
      const text=String(body.text||'').slice(0,2400);
      if(!text)return json(res,400,{error:'Missing speech text'});
      const lang=LANGS.includes(body.lang)?body.lang:'hi-IN';const voice=VOICES[lang];
      const ck=`${lang}|${text}`;const hit=ttsCache.get(ck);if(hit)return json(res,200,hit);
      const params={text,model:voice.model,speaker:process.env.SARVAM_SPEAKER&&lang==='hi-IN'?process.env.SARVAM_SPEAKER:voice.speaker,language_code:lang,pace:1.0,speech_sample_rate:24000,output_audio_codec:'mp3',enable_preprocessing:true};
      if(voice.model==='bulbul:v4-flash')params.temperature=0.5;
      const upstream=await sarvamFetch('/text-to-speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params)});
      if(!upstream.audios?.[0])return json(res,502,{error:'Speech provider returned no audio'});
      const out={audio:upstream.audios[0],codec:'mpeg',provider:`Sarvam ${voice.model}`,speaker:params.speaker};
      ttsCache.set(ck,out);return json(res,200,out);
    }
    if(url.pathname==='/api/understand' && req.method==='POST'){
      const body=await readJSON(req,8000);
      return json(res,200,await understand(body));
    }
    if(url.pathname==='/api/translate' && req.method==='POST'){
      const body=await readJSON(req,8000);
      const text=String(body.text||'').slice(0,1000);const target=String(body.target||'');
      if(!text||!LANGS.includes(target))return json(res,400,{error:'text and a supported target are required'});
      if(target==='hi-IN')return json(res,200,{text});
      const ck=`${target}|${text}`;const hit=translateCache.get(ck);if(hit)return json(res,200,hit);
      const upstream=await sarvamFetch('/translate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:text,source_language_code:'hi-IN',target_language_code:target,model:'mayura:v1',mode:'modern-colloquial',speaker_gender:'Female',numerals_format:'international'})},12000);
      const out={text:String(upstream.translated_text||''),provider:'Sarvam Mayura'};
      translateCache.set(ck,out);return json(res,200,out);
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
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Permissions-Policy':'microphone=(self), camera=()','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'"});
    res.end(req.method==='HEAD'?undefined:bytes);
  }catch(e){json(res,e?.status||500,{error:e?.message||'Unexpected server error'});}
});
server.listen(port,'0.0.0.0',()=>console.log(`Shesh running at http://localhost:${port} · Sarvam: ${key?'configured':'not configured (browser voice / typed demo)'}`));
