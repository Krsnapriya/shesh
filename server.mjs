import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Optional .env loader (no dependency). Real environment variables win.
try{for(const line of (await readFile(new URL('./.env',import.meta.url),'utf8')).split(/\r?\n/)){const m=line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);if(m&&!(m[1] in process.env))process.env[m[1]]=m[2].replace(/^['"]|['"]$/g,'');}}catch{}
const ttsCache=new Map();
const root = resolve(fileURLToPath(new URL('./public/', import.meta.url)));
const port = Number(process.env.PORT || 3000);
const key = process.env.SARVAM_API_KEY || '';
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};
const json = (res, status, body) => {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(body));
};
function readBody(req, maxBytes) {
  return new Promise((resolveBody,reject) => {
    const chunks=[]; let len=0;
    req.on('data', c=>{len+=c.length;if(len>maxBytes){reject(new Error('Request exceeds permitted size'));req.destroy();}else chunks.push(c);});
    req.on('end',()=>resolveBody(Buffer.concat(chunks)));
    req.on('error',reject);
  });
}
async function sarvamFetch(endpoint, init) {
  const ctrl = new AbortController(); const timer=setTimeout(()=>ctrl.abort(),20000);
  try {
    const upstream=await fetch(`https://api.sarvam.ai${endpoint}`,{...init,headers:{...init.headers,'api-subscription-key':key},signal:ctrl.signal});
    const reply=await upstream.json().catch(()=>({error:{message:'Provider sent invalid JSON'}}));
    if(!upstream.ok) throw new Error(reply?.error?.message||reply?.message||`Speech provider HTTP ${upstream.status}`);
    return reply;
  } finally {clearTimeout(timer);}
}
const server = createServer(async (req,res)=>{
  try {
    const url = new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);
    if(url.pathname==='/api/capabilities' && req.method==='GET') return json(res,200,{sarvamConfigured:!!key,asrModel:key?'saaras:v4':null,ttsModel:key?'bulbul:v4-flash':null});
    if(url.pathname==='/api/transcribe' && req.method==='POST') {
      if(!key)return json(res,503,{error:'Sarvam is not configured. Use browser speech if available or the labelled typed demo.'});
      const contentType = String(req.headers['content-type']||'');
      if(!/audio\/(webm|ogg|wav|mp4|mpeg|x-wav)/i.test(contentType))return json(res,415,{error:'Unsupported recording format'});
      const audio=await readBody(req,5*1024*1024);
      if(!audio.length)return json(res,400,{error:'Recording was empty'});
      const format=contentType.includes('ogg')?'ogg':contentType.includes('mp4')?'mp4':contentType.includes('wav')?'wav':'webm';
      const form=new FormData();form.append('file',new Blob([audio],{type:contentType}),`shesh-clip.${format}`);form.append('model','saaras:v4');form.append('mode','codemix');form.append('language_code','hi-IN');
      const upstream=await sarvamFetch('/speech-to-text',{method:'POST',body:form});
      return json(res,200,{transcript:String(upstream.transcript||''),language_code:upstream.language_code||null,provider:'Sarvam Saaras v4'});
    }
    if(url.pathname==='/api/speak' && req.method==='POST'){
      if(!key)return json(res,503,{error:'Sarvam TTS not configured'});
      const buf=await readBody(req,12000);
      let body;try{body=JSON.parse(buf.toString('utf8'));}catch{return json(res,400,{error:'Invalid JSON'});}
      const text=String(body.text||'').slice(0,1800);
      if(!text)return json(res,400,{error:'Missing speech text'});
      if(ttsCache.has(text))return json(res,200,ttsCache.get(text));
      const upstream=await sarvamFetch('/text-to-speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,model:'bulbul:v4-flash',speaker:process.env.SARVAM_SPEAKER||'simran_hi_conversation',language_code:'hi-IN',pace:1.0,temperature:0.5,speech_sample_rate:24000,output_audio_codec:'mp3',enable_preprocessing:true})});
      if(!upstream.audios?.[0])return json(res,502,{error:'Speech provider returned no audio'});
      const out={audio:upstream.audios[0],codec:'mpeg',provider:'Sarvam Bulbul v4 Flash'};
      if(ttsCache.size>300)ttsCache.delete(ttsCache.keys().next().value);ttsCache.set(text,out);
      return json(res,200,out);
    }
    if(req.method!=='GET'&&req.method!=='HEAD')return json(res,405,{error:'Method not allowed'});
    let pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
    const path=resolve(root,`.${pathname}`);
    if(path!==root&&!path.startsWith(root+sep))return json(res,403,{error:'Forbidden'});
    let bytes;try{await stat(path);bytes=await readFile(path);}catch{return json(res,404,{error:'Not found'});}
    res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob: data:; connect-src 'self'; object-src 'none'; base-uri 'none'"});
    res.end(req.method==='HEAD'?undefined:bytes);
  }catch(e){json(res,500,{error:e?.message||'Unexpected server error'});}
});
server.listen(port,()=>console.log(`Shesh running at http://localhost:${port} · Sarvam: ${key?'configured':'not configured (browser voice / typed demo)'}`));
