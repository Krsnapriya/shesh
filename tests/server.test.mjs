import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

const port=31000+Math.floor(Math.random()*4000);
const base=`http://127.0.0.1:${port}`;
let child;
async function setup(){child=spawn(process.execPath,['server.mjs'],{cwd:new URL('../',import.meta.url).pathname,env:{...process.env,PORT:String(port),SHESH_MOCK:'',SPEECH_PROVIDER:'',GEMINI_API_KEY:''},stdio:'ignore'});
 for(let i=0;i<35;i++){try{const r=await fetch(`${base}/api/capabilities`);if(r.ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,80));}throw new Error('Server failed to start');}
async function cleanup(){if(!child)return;child.kill('SIGTERM');try{await once(child,'exit');}catch{}}
await setup();
test.after(async()=>{await cleanup();});
test('front end loads with HTML and security headers',async()=>{const r=await fetch(base);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/html/);assert.match(await r.text(),/Not an official government app/);assert.match(r.headers.get('content-security-policy'),/object-src 'none'/);});
test('all required code assets are served locally',async()=>{for(const name of ['meaninglock.js','fixture.js','paper.css','site-nav.css']){const r=await fetch(`${base}/${name}`);assert.equal(r.status,200);assert.ok((await r.text()).length>100);}});
test('capability endpoint does not pretend speech APIs are configured',async()=>{const r=await fetch(`${base}/api/capabilities`);const j=await r.json();assert.equal(j.speechConfigured,false);assert.equal(j.asrModel,null);});
test('unconfigured transcription fails honestly',async()=>{const r=await fetch(`${base}/api/transcribe`,{method:'POST',headers:{'Content-Type':'audio/webm'},body:'fixture'});assert.equal(r.status,503);assert.match((await r.json()).error,/not configured/i);});
test('unconfigured synthesis fails honestly',async()=>{const r=await fetch(`${base}/api/speak`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'नमस्ते'})});assert.equal(r.status,503);});
test('unavailable paths do not expose server files',async()=>{const r=await fetch(`${base}/server.mjs`);assert.equal(r.status,404);});
test('only documented API methods accepted',async()=>{const r=await fetch(`${base}/api/capabilities`,{method:'POST'});assert.equal(r.status,405);});
