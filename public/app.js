import {newSession, startDemo, startVoiceOnly, startFromDocument, stepSession, classifyUtterance, reconcileIntent, setDocumentField, finalizeEditedDraft, explainState, getCards, PHASES} from './meaninglock.js';
import {rupees} from './fixture.js';
import {toSpoken} from './speech-text.js';

const $ = s => document.querySelector(s);
const els = {
  orb: $('#orb'), mic: $('#micBtn'), orbState: $('#orbState'), caption: $('#caption'), captionSub: $('#captionSub'), interim: $('#interim'),
  chips: $('#chips'), input: $('#textInput'), status: $('#statusTitle'), hint: $('#statusHint'), log: $('#conversation'), turns: $('#turnCount'),
  docView: $('#docView'), editDoc: $('#editDoc'), lens: $('#lens'), readers: $('#readers'), facts: $('#facts'), trace: $('#trace'),
  draftArea: $('#draftArea'), draftEmpty: $('#draftEmpty'), draft: $('#draftText'), draftPanel: $('#draftPanel'), wa: $('#waBtn'),
  lang: $('#langSelect'), handsFree: $('#handsFreeBtn'), badge: $('#modeBadge'), consent: $('#consentDialog'),
};
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const LANG_NAMES = {'hi-IN':'हिंदी','te-IN':'తెలుగు','ta-IN':'தமிழ்','bn-IN':'বাংলা','mr-IN':'मराठी','kn-IN':'ಕನ್ನಡ','gu-IN':'ગુજરાતી','ml-IN':'മലയാളം','pa-IN':'ਪੰਜਾਬੀ','od-IN':'ଓଡ଼ିଆ','en-IN':'English'};

let caps = {sarvamConfigured:false};
let state = newSession();
let replyLang = 'hi-IN', handsFree = true, consent = false, consentAsked = false;
let mode = 'idle'; // idle | listening | thinking | speaking
let speechToken = 0, currentAudio = null, turns = 0;
let lensMem = null, seenFacts = new Set(), lockFlash = 0;
let docSource = null;

/* ---------- small utilities ---------- */
let toastTimer;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('on'),3400);}
function status(title,hint=''){els.status.textContent=title;els.hint.textContent=hint;}
function setMode(m){mode=m;els.mic.classList.toggle('listening',m==='listening');els.mic.classList.toggle('thinking',m==='thinking');
  els.orbState.textContent={idle:handsFree&&consent?'hands-free · tap to talk':'tap to talk',listening:'listening…',thinking:'understanding…',speaking:'speaking · talk to interrupt'}[m];
  els.mic.setAttribute('aria-label',m==='listening'?'Stop and send':'Start speaking');}
async function api(path,body,{timeout=15000,raw=false,headers}={}){
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),timeout);
  try{const r=await fetch(path,{method:'POST',headers:headers||{'Content-Type':'application/json'},body:raw?body:JSON.stringify(body),signal:ctrl.signal});
    const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||`HTTP ${r.status}`);return j;}
  finally{clearTimeout(t);}
}
function sanitize(raw){
  let s=String(raw||'');let hit=false;
  s=s.replace(/(?<![A-Za-z])(?:otp|one\s*time\s*password|pin|ओटीपी|पिन)\s*(?:is|hai|है|:)?\s*(?:[0-9०-९][ -]?){3,7}[0-9०-९]/gi,()=>{hit=true;return '[REDACTED]';});
  s=s.replace(/(?<![A-Za-z])(?:password|पासवर्ड)\s*(?:is|hai|है|:)?\s*[A-Za-z0-9@#$!]{4,}/gi,()=>{hit=true;return '[REDACTED]';});
  s=s.replace(/(?:[0-9०-९][ -]?){9,18}[0-9०-९]/g,()=>{hit=true;return '[REDACTED]';});
  return {text:s,hit};
}
const splitSentences=t=>(String(t).match(/[^।?!.\n]+[।?!.]?/g)||[String(t)]).map(x=>x.trim()).filter(Boolean);

/* ---------- conversation log ---------- */
function logMsg(who,text,sub=''){
  const d=document.createElement('div');d.className=`msg ${who}`;
  const w=document.createElement('div');w.className='who';w.textContent=who==='user'?'you':'shesh';
  const t=document.createElement('div');t.className='txt';t.textContent=text;d.append(w,t);
  if(sub){const g=document.createElement('div');g.className='gloss';g.textContent=sub;d.appendChild(g);}
  els.log.appendChild(d);els.log.scrollTop=els.log.scrollHeight;turns++;els.turns.textContent=turns;
}

/* ---------- audio: one context for the orb, the mic and playback ---------- */
let actx=null, micStream=null, micAn=null, outAn=null, micData=null, outData=null, noiseFloor=0.01;
function ctx(){if(!actx){actx=new (window.AudioContext||window.webkitAudioContext)();outAn=actx.createAnalyser();outAn.fftSize=1024;outAn.connect(actx.destination);outData=new Float32Array(outAn.fftSize);}if(actx.state==='suspended')actx.resume();return actx;}
async function ensureMic(){
  if(micStream)return true;
  try{micStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}
  catch{toast('Microphone blocked. Allow it in the browser, or type below.');return false;}
  const c=ctx();micAn=c.createAnalyser();micAn.fftSize=1024;c.createMediaStreamSource(micStream).connect(micAn);micData=new Float32Array(micAn.fftSize);return true;
}
const rms=(an,buf)=>{if(!an)return 0;an.getFloatTimeDomainData(buf);let s=0;for(const v of buf)s+=v*v;return Math.sqrt(s/buf.length);};

/* ---------- the orb ---------- */
const g=els.orb.getContext('2d');let level=0,t0=performance.now();
function drawOrb(){
  const W=els.orb.width,H=els.orb.height,cx=W/2,cy=H/2,now=(performance.now()-t0)/1000;
  const raw=mode==='listening'?rms(micAn,micData)*5:mode==='speaking'?rms(outAn,outData)*4:0;
  level+= (Math.min(1,raw)-level)*0.18;
  const col=mode==='listening'?[34,240,255]:mode==='speaking'?[255,43,214]:mode==='thinking'?[255,176,32]:[255,43,214];
  g.clearRect(0,0,W,H);
  if(lockFlash>0){g.fillStyle=`rgba(198,255,61,${lockFlash*0.18})`;g.beginPath();g.arc(cx,cy,W*0.48,0,Math.PI*2);g.fill();lockFlash-=0.02;}
  for(let ring=0;ring<4;ring++){
    const base=W*(0.2+ring*0.065)+level*W*0.07*(ring+1)/2+(mode==='idle'?Math.sin(now*1.3+ring)*3:0);
    g.beginPath();
    for(let a=0;a<=Math.PI*2+0.01;a+=Math.PI/90){
      const wob=Math.sin(a*(3+ring)+now*(1.5+ring*0.4))*level*W*0.03+Math.sin(a*7-now*2)*level*W*0.012;
      const r=base+wob;const x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r;a===0?g.moveTo(x,y):g.lineTo(x,y);
    }
    const alpha=0.65-ring*0.13;
    g.strokeStyle=`rgba(${col[0]},${col[1]},${col[2]},${alpha})`;g.lineWidth=2.2-ring*0.35;g.shadowBlur=24;g.shadowColor=`rgba(${col[0]},${col[1]},${col[2]},0.9)`;g.stroke();
  }
  if(mode==='thinking'){g.lineWidth=3;g.strokeStyle='rgba(255,176,32,.9)';for(let i=0;i<3;i++){g.beginPath();g.arc(cx,cy,W*0.4,now*2.4+i*2.1,now*2.4+i*2.1+0.7);g.stroke();}}
  g.shadowBlur=0;requestAnimationFrame(drawOrb);
}

/* ---------- listening ---------- */
let recorder=null, vadTimer=null, recognition=null;
async function listen(){
  if(mode==='listening')return;
  if(!consent){askConsent();return;}
  stopSpeaking();
  if(!caps.sarvamConfigured)return listenBrowser();
  if(!(await ensureMic()))return;
  const type=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
  const chunks=[];recorder=new MediaRecorder(micStream,type?{mimeType:type}:{});
  recorder.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  let heard=false,loudMs=0,quietMs=0;const started=Date.now();
  recorder.onstop=async()=>{
    clearInterval(vadTimer);const blob=new Blob(chunks,{type:(recorder?.mimeType||'audio/webm').split(';')[0]});recorder=null;
    if(!heard||blob.size<1200){setMode('idle');status('Didn’t catch anything','Tap the mic and speak, or type below.');els.interim.classList.add('hidden');return;}
    setMode('thinking');status('Transcribing','Sarvam Saaras v4');
    try{
      const lang=els.lang.value;const j=await api(`/api/transcribe?lang=${encodeURIComponent(lang)}`,blob,{raw:true,headers:{'Content-Type':blob.type},timeout:20000});
      if(!j.transcript?.trim()){setMode('idle');status('No words recognised','Try again a little closer to the mic.');return;}
      await handleUtterance(j.transcript,{lang:j.language_code,prob:j.language_probability,via:'Sarvam Saaras v4'});
    }catch(e){setMode('idle');status('Could not transcribe',e.message);toast('Speech service hiccup. Try again or type.');}
  };
  recorder.start(250);setMode('listening');status('Listening','Speak naturally. Shesh stops when you pause.');
  els.interim.textContent='● listening';els.interim.classList.remove('hidden');
  vadTimer=setInterval(()=>{
    const v=rms(micAn,micData);const thr=Math.max(0.018,noiseFloor*2.8);
    if(v>thr){loudMs+=50;quietMs=0;if(loudMs>=150)heard=true;}else{quietMs+=50;if(!heard)noiseFloor=noiseFloor*0.95+v*0.05;}
    const el=Date.now()-started;
    if((heard&&quietMs>=1100)||el>25000||(!heard&&el>8000)){if(recorder?.state==='recording')recorder.stop();}
  },50);
}
function stopListening(send=true){
  if(recognition){send?recognition.stop():recognition.abort();return;}
  if(recorder?.state==='recording'){if(!send){recorder.ondataavailable=null;recorder.onstop=()=>{clearInterval(vadTimer);recorder=null;setMode('idle');};}recorder.stop();}
}
function listenBrowser(){
  if(!SpeechRecognition){toast('Voice needs Chrome/Edge here. You can type below.');els.input.focus();return;}
  recognition=new SpeechRecognition();const l=els.lang.value;recognition.lang=l==='auto'?'hi-IN':l;recognition.interimResults=true;recognition.continuous=false;
  let fin='',int='';
  recognition.onresult=e=>{int='';for(let i=e.resultIndex;i<e.results.length;i++){const t=e.results[i][0].transcript;e.results[i].isFinal?fin+=t:int+=t;}els.interim.textContent=fin||int;els.interim.classList.remove('hidden');};
  recognition.onerror=e=>{if(e.error!=='no-speech')toast(`Mic: ${e.error}`);};
  recognition.onend=()=>{recognition=null;const said=(fin||int).trim();if(said)handleUtterance(said,{via:'browser speech'});else{setMode('idle');els.interim.classList.add('hidden');}};
  recognition.start();setMode('listening');status('Listening','Browser speech recognition');
}

/* ---------- barge-in: talk over Shesh to interrupt (hands-free, headphones recommended) ---------- */
// The echo of Shesh's own voice (laptop speakers) is tracked as a slow baseline, so only a sudden,
// sustained rise above it (a person talking over) counts as an interruption.
let bargeMs=0,echo=0,speakingSince=0;
setInterval(()=>{
  if(mode!=='speaking'||!handsFree||!micAn){bargeMs=0;echo=0;speakingSince=0;return;}
  if(!speakingSince)speakingSince=Date.now();
  const v=rms(micAn,micData);
  const warm=Date.now()-speakingSince<600;
  const thr=Math.max(0.07,noiseFloor*5,echo*3);
  if(warm||v<=thr){echo=echo*0.97+v*0.03;bargeMs=0;return;}
  bargeMs+=50;
  if(bargeMs>=350){bargeMs=0;toast('Interrupted. Listening…');listen();}
},50);

/* ---------- speaking ---------- */
function stopSpeaking(){speechToken++;if(currentAudio){currentAudio.pause();currentAudio.src='';currentAudio=null;}if('speechSynthesis' in window)speechSynthesis.cancel();if(mode==='speaking')setMode('idle');}
async function speak(text,lang,{onDone}={}){
  stopSpeaking();const token=speechToken;
  const display=splitSentences(text);
  const spoken=(lang==='hi-IN'||lang==='en-IN')?splitSentences(toSpoken(text)):display.map(s=>s.replace(/[“”"‘’*_#]/g,''));
  const highlight=i=>{if(display.length!==spoken.length)return;els.caption.replaceChildren(...display.map((s,j)=>{const sp=document.createElement('span');sp.className=j<i?'done':j===i?'now':'';sp.textContent=s+' ';return sp;}));};
  setMode('speaking');status('Speaking',lang==='hi-IN'?'Sarvam Bulbul · Hindi':`Sarvam Bulbul · ${LANG_NAMES[lang]||lang}`);
  const finish=()=>{if(token!==speechToken)return;setMode('idle');status('Your turn',handsFree&&consent?'Listening starts automatically':'Tap the mic');highlight(display.length);onDone?.();};
  if(caps.sarvamConfigured){
    const jobs=spoken.map(s=>api('/api/speak',{text:s,lang},{timeout:20000}).catch(()=>null));
    for(let i=0;i<jobs.length;i++){
      const j=await jobs[i];if(token!==speechToken)return;if(!j)continue;highlight(i);
      await new Promise(res=>{const a=new Audio(`data:audio/mpeg;base64,${j.audio}`);currentAudio=a;
        try{const c=ctx();const src=c.createMediaElementSource(a);src.connect(outAn);}catch{}
        a.onended=res;a.onerror=res;a.play().catch(res);});
      if(token!==speechToken)return;
    }
    return finish();
  }
  if(!('speechSynthesis' in window))return finish();
  const voices=speechSynthesis.getVoices();const base=lang.split('-')[0];
  const voice=voices.filter(v=>v.lang.toLowerCase().startsWith(base)).sort((a,b)=>(/natural|google|online/i.test(b.name)?1:0)-(/natural|google|online/i.test(a.name)?1:0))[0];
  spoken.forEach((s,i)=>{const u=new SpeechSynthesisUtterance(s);u.lang=lang;if(voice)u.voice=voice;u.onstart=()=>highlight(i);if(i===spoken.length-1)u.onend=u.onerror=finish;speechSynthesis.speak(u);});
}
async function say(hindiText,{followUp}={}){
  let shown=hindiText,sub='';
  const target=replyLang;
  if(caps.sarvamConfigured&&target!=='hi-IN'){try{shown=(await api('/api/translate',{text:hindiText,target},{timeout:9000})).text||hindiText;sub=hindiText;}catch{shown=hindiText;}}
  els.caption.textContent=shown;els.captionSub.textContent=sub;
  if(caps.sarvamConfigured&&target==='hi-IN')api('/api/translate',{text:hindiText,target:'en-IN'},{timeout:9000}).then(j=>{if(els.caption.textContent.startsWith(shown.slice(0,12)))els.captionSub.textContent=j.text;}).catch(()=>{});
  logMsg('shesh',shown,sub);
  const voiceLang=shown===hindiText?'hi-IN':target;
  await speak(shown,voiceLang,{onDone:()=>{if(followUp)return followUp();autoListen();}});
}
function autoListen(){if(handsFree&&consent&&![PHASES.SUMMARY,PHASES.WELCOME].includes(state.phase))setTimeout(()=>{if(mode==='idle')listen();},350);}

/* ---------- understanding: two readers + MeaningLock gate ---------- */
async function handleUtterance(raw,meta={}){
  const {text,hit}=sanitize(raw);els.interim.classList.add('hidden');
  if(!text.trim()){setMode('idle');return;}
  logMsg('user',text,meta.via||'');
  if(hit){toast('Sensitive numbers hidden. Never share OTPs or passwords.');return say('OTP, पासवर्ड या खाता नंबर मुझे भी मत बताइए। मैं इनके बिना ही आपकी मदद कर सकती हूँ।');}
  if(els.lang.value==='auto'&&meta.lang){
    const l=meta.lang,p=Number(meta.prob??1);
    if(l==='hi-IN')replyLang='hi-IN';else if(LANG_NAMES[l]&&l!=='en-IN'&&p>=0.6)replyLang=l;else if(l==='en-IN'&&p>=0.9&&!/[ऀ-ॿ]/.test(text))replyLang='en-IN';
    if(replyLang!=='hi-IN')els.badge.title=`Replying in ${LANG_NAMES[replyLang]}`;
  }
  if(state.phase===PHASES.WELCOME){state=startVoiceOnly(state).state;}
  setMode('thinking');status('Understanding','Rules + Sarvam-105B read it independently');
  const rules=classifyUtterance(text,state.phase);
  let llm=null;
  if(caps.sarvamConfigured){try{llm=await api('/api/understand',{utterance:text,phase:state.phase,question:state.lastReply||'',sessionDate:state.sessionDate,claimAmount:state.document?.amount||null,language:meta.lang||null},{timeout:9000});}catch{llm=null;}}
  const {intent,reader}=reconcileIntent(rules,llm);
  if(llm?.gloss){const last=els.log.lastElementChild;if(last&&!last.querySelector('.gloss')){const gl=document.createElement('div');gl.className='gloss';gl.textContent=`“${llm.gloss}”`;last.appendChild(gl);}}
  const r=stepSession(state,text,{intent,reader});
  apply(r);
}
function apply(r){
  const before=state;state=r.state;render();
  if(!r.reply){setMode('idle');return;}
  const action=state.receipts.at(-1)?.action;
  if(action==='DRAFT_CREATED'&&state.draft)return say(r.reply,{followUp:()=>speak(state.draft,state.draftLanguage==='en'?'en-IN':'hi-IN',{onDone:autoListen})});
  say(r.reply);
}

/* ---------- rendering ---------- */
function render(){renderFacts();renderLens();renderDraft();renderTrace();renderChips();renderDocFields();}
function renderFacts(){
  const items=state.phase===PHASES.WELCOME?[]:getCards(state);els.facts.replaceChildren();
  if(!items.length){const p=document.createElement('p');p.className='muted';p.textContent='Facts appear here with their source as you talk.';els.facts.appendChild(p);return;}
  for(const c of items){const key=`${c.label}|${c.value}`;const d=document.createElement('div');d.className='fact'+(seenFacts.has(key)?'':' new');d.dataset.src=c.tag;
    const t=document.createElement('span');t.className='t';t.textContent=c.tag;const s=document.createElement('strong');s.textContent=c.label;const v=document.createElement('small');v.textContent=c.value;d.append(t,s,v);els.facts.appendChild(d);seenFacts.add(key);}
}
function resolveAlt(alt){
  const m=String(alt.meaning||'').toLowerCase(),w=state.worker||{},claim=Number(state.document?.amount||48500),amt=w.amountReceived;
  if(/salary/.test(m))return w.origin==='salary'?'locked':w.origin!=='unknown'?'out':null;
  if(/unknown/.test(m))return w.origin==='unknown'&&state.phase!==PHASES.SOURCE?'locked':w.origin!=='unknown'?'out':null;
  if(/full/.test(m))return typeof amt==='number'?(amt===claim?'locked':'out'):null;
  if(/partial/.test(m))return typeof amt==='number'?(amt<claim?'locked':'out'):null;
  if(/pf/.test(m))return w.origin==='pf'?'locked':w.origin!=='unknown'?'out':null;
  return null;
}
function renderLens(){
  const last=state.receipts.at(-1);
  if(last?.alternatives?.length>=2)lensMem={q:state.lastReply,alts:last.alternatives,blocked:last.blocked||[],locked:false};
  const rd=state.reader;els.readers.replaceChildren();
  if(rd){
    const mk=(name,val,cls)=>{const d=document.createElement('div');d.className=`reader ${cls}`;const b=document.createElement('b');b.textContent=name;const s=document.createElement('span');s.textContent=val;d.append(b,s);return d;};
    const ok=rd.agreed!==false;
    els.readers.append(mk('Rules reader',rd.rulesKind||'—',ok?'ok':'clash'));
    els.readers.append(mk('Sarvam-105B',rd.llmKind?`${rd.llmKind} · ${Math.round((rd.confidence||0)*100)}%`:'offline',rd.llmKind?(ok?'ok':'clash'):''));
    const v=document.createElement('div');v.className=`verdict ${ok?'ok':'clash'}`;v.textContent=ok?`✓ ${rd.why||'committed'}`:`⚠ ${rd.why}: Shesh asked again instead of guessing`;els.readers.appendChild(v);
  }
  if(!lensMem)return;
  els.lens.replaceChildren();
  const q=document.createElement('div');q.className='lens-q';q.textContent=`Question asked: ${lensMem.q}`;els.lens.appendChild(q);
  let anyLocked=false;
  for(const a of lensMem.alts){const st=resolveAlt(a);if(st==='locked')anyLocked=true;
    const d=document.createElement('div');d.className=`branch ${st||'open'}`;const m=document.createElement('div');m.className='m';m.textContent=a.meaning;
    const ac=document.createElement('div');ac.className='a';ac.textContent=`→ ${a.bestAction.replaceAll('_',' ').toLowerCase()}`;d.append(m,ac);els.lens.appendChild(d);}
  if(anyLocked&&!lensMem.locked){lensMem.locked=true;lockFlash=1;}
  for(const b of lensMem.blocked){const p=document.createElement('div');p.className='blocked';p.textContent=`✕ blocked: ${b}`;els.lens.appendChild(p);}
}
function renderDraft(){
  const show=state.phase===PHASES.REVIEW&&!!state.draft;
  els.draftArea.classList.toggle('hidden',!show);els.draftEmpty.classList.toggle('hidden',show);els.draftPanel.classList.toggle('ready',show);
  if(show){if(document.activeElement!==els.draft)els.draft.value=state.draft;els.wa.href=`https://wa.me/?text=${encodeURIComponent(state.draft)}`;}
  $('#hindiBtn').classList.toggle('active',state.draftLanguage==='hi');$('#englishBtn').classList.toggle('active',state.draftLanguage==='en');
  $('#explainDraftBtn').classList.toggle('hidden',!(show&&caps.sarvamConfigured&&!['hi-IN','en-IN'].includes(replyLang)));
  if(state.final==='reported_full'){els.draftEmpty.textContent='You reported the full amount arrived, so Shesh will not draft a non-payment complaint.';}
}
function renderTrace(){
  els.trace.replaceChildren();
  for(const r of state.receipts.slice(-10).reverse()){const d=document.createElement('div');d.className='row';const b=document.createElement('b');b.textContent=r.action;d.append(b,document.createTextNode(` · ${r.reason}`));els.trace.appendChild(d);}
  const rd=state.reader;if(rd?.gloss){const d=document.createElement('div');d.className='row';d.textContent=`last heard (Sarvam gloss): “${rd.gloss}”`;els.trace.prepend(d);}
}
const CHIPS={welcome:[],evidence:[['हाँ, सही है','haan'],['नहीं, गलत है','nahi']],problem:[['Complaint close… paise nahi aaye','Complaint close ho gayi, par mere paise nahi aaye']],
  problem_confirm:[['हाँ','haan'],['Ruko, kal ek payment aaya…','Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi']],
  source:[['PF ka tha','haan EPFO likha tha'],['Salary thi','nahi, salary thi'],['Pata nahi','pata nahi']],amount:[['पूरे आए','poore aa gaye'],['दस हज़ार','das hazaar'],['पता नहीं','pata nahi']],
  consent:[['हाँ, बनाओ','haan bana do'],['नहीं','nahi']],review:[['English में','English mein'],['छोटा करो','short karo'],['दोबारा सुनाओ','dobara sunao']],summary:[]};
function renderChips(){els.chips.replaceChildren();for(const [label,val] of CHIPS[state.phase]||[]){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=label;b.title='Typed shortcut (same as saying it)';b.onclick=()=>handleUtterance(val,{via:'typed shortcut'});els.chips.appendChild(b);}}
function renderDocFields(){const d=state.document;els.editDoc.classList.toggle('hidden',!d&&!docSource);if(d){$('#amountField').value=d.amount||'';$('#settleField').value=d.settledDate||'';$('#disposeField').value=d.disposedDate||'';}}

/* ---------- screenshot reading (Sarvam Vision) ---------- */
function fileToDataUrl(blob,max=1600){return new Promise((res,rej)=>{const img=new Image();const u=URL.createObjectURL(blob);img.onload=()=>{const k=Math.min(1,max/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*k);c.height=Math.round(img.height*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);res(c.toDataURL('image/jpeg',0.9));};img.onerror=rej;img.src=u;});}
function showDoc(thumb,doc,note,scanning=false){
  els.docView.replaceChildren();const card=document.createElement('div');card.className='doc-card';
  const wrap=document.createElement('div');wrap.className=scanning?'scan':'';const img=document.createElement('img');img.src=thumb;img.alt='Screenshot being read';wrap.appendChild(img);
  const dl=document.createElement('dl');dl.className='doc-fields';
  if(doc){for(const [k,v] of [['Amount',doc.amount?rupees(doc.amount):'—'],['Status',doc.status||'—'],['Settled',doc.settledDate||'—'],['Grievance',`${doc.grievanceStatus||'—'} ${doc.disposedDate||''}`]]){const dt=document.createElement('dt');dt.textContent=k;const dd=document.createElement('dd');dd.textContent=v;dl.append(dt,dd);}}
  const src=document.createElement('div');src.className='doc-src';src.textContent=note;dl.appendChild(src);
  card.append(wrap,dl);els.docView.appendChild(card);
  const again=document.createElement('div');again.className='doc-actions';const b=document.createElement('button');b.className='ghost-btn';b.textContent='Start over';b.onclick=()=>reset();again.appendChild(b);els.docView.appendChild(again);
}
async function readScreenshot(blob,{sample=false}={}){
  reset(false);docSource=sample?'sample':'upload';
  const thumb=URL.createObjectURL(blob);showDoc(thumb,null,'Reading with Sarvam Vision…',true);setMode('thinking');status('Reading the screenshot','Sarvam Vision');
  try{
    if(!caps.sarvamConfigured)throw new Error('offline');
    const doc=await api('/api/read-document',{image:await fileToDataUrl(blob)},{timeout:40000});
    showDoc(thumb,doc,`Read by Sarvam Vision (${doc.model}) · confirm by voice`);
    const r=startFromDocument(newSession(),doc);apply(r);
  }catch(e){
    if(sample){const r=startDemo(newSession());showDoc(thumb,r.state.document,'Vision unavailable: sample values loaded. Please confirm.');apply(r);}
    else{showDoc(thumb,null,'Could not read it. Type the amount and dates below, then Save.');els.editDoc.classList.remove('hidden');els.editDoc.open=true;setMode('idle');}
  }
}

/* ---------- session ---------- */
function reset(full=true){
  stopSpeaking();stopListening(false);state=newSession();lensMem=null;seenFacts=new Set();docSource=null;
  if(full){els.log.replaceChildren();turns=0;els.turns.textContent='0';replyLang=els.lang.value==='auto'?'hi-IN':els.lang.value;
    els.docView.replaceChildren(...initialDoc.map(n=>n.cloneNode(true)));wireDocButtons();}
  els.lens.innerHTML='<p class="muted">When something you say could mean two things that lead to different next steps, the branches appear here. Shesh asks one question to lock the right one, and never guesses.</p>';
  els.readers.replaceChildren();els.caption.textContent='नमस्ते, मैं शेष हूँ। अपनी PF की परेशानी अपनी भाषा में बताइए।';els.captionSub.textContent='Namaste, I’m Shesh. Tell me your PF problem in your own language.';
  render();setMode('idle');status('Ready','');
}
function askConsent(){if(consentAsked&&!consent){toast('Mic is off. Type below, or reload to allow it.');return;}els.consent.showModal();}
let initialDoc=[];
function wireDocButtons(){
  $('#sampleBtn').onclick=async()=>{const b=await (await fetch('./sample-screenshot.png')).blob();readScreenshot(b,{sample:true});};
  $('#voiceOnlyBtn').onclick=()=>{reset(false);apply(startVoiceOnly(newSession()));};
  $('#uploadInput').onchange=e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>8*1024*1024){toast('Pick an image under 8 MB.');return;}toast('Use only fictional or your own test screenshots.');readScreenshot(f);};
}
function attach(){
  initialDoc=[...els.docView.childNodes].map(n=>n.cloneNode(true));wireDocButtons();
  els.mic.onclick=()=>{if(mode==='listening')return stopListening(true);if(mode==='speaking'){stopSpeaking();}listen();};
  $('#sendBtn').onclick=()=>{const v=els.input.value.trim();els.input.value='';if(v)handleUtterance(v,{via:'typed'});};
  els.input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#sendBtn').click();}};
  $('#resetBtn').onclick=()=>reset();
  els.handsFree.onclick=()=>{handsFree=!handsFree;els.handsFree.setAttribute('aria-pressed',String(handsFree));setMode(mode);toast(handsFree?'Hands-free on: Shesh listens after it speaks, and you can talk over it.':'Hands-free off: tap the mic each time.');};
  els.lang.onchange=()=>{const v=els.lang.value;replyLang=v==='auto'?'hi-IN':v;toast(v==='auto'?'Auto: Shesh replies in the language you speak.':`Shesh will reply in ${LANG_NAMES[v]}.`);};
  $('#consentYes').onclick=async()=>{consent=true;consentAsked=true;els.consent.close();ctx();if(await ensureMic())listen();};
  $('#consentNo').onclick=()=>{consentAsked=true;els.consent.close();els.input.focus();};
  $('#hindiBtn').onclick=()=>handleUtterance('Hindi mein',{via:'button'});
  $('#englishBtn').onclick=()=>handleUtterance('English mein',{via:'button'});
  $('#shortBtn').onclick=()=>handleUtterance('short karo',{via:'button'});
  $('#listenDraftBtn').onclick=()=>speak(els.draft.value,state.draftLanguage==='en'?'en-IN':'hi-IN');
  $('#explainDraftBtn').onclick=async()=>{try{const t=(await api('/api/translate',{text:els.draft.value.slice(0,1000),target:replyLang})).text;els.caption.textContent=t;speak(t,replyLang);}catch{toast('Translation unavailable right now.');}};
  $('#copyDraftBtn').onclick=async()=>{try{await navigator.clipboard.writeText(els.draft.value);toast('Copied. Only you decide where to send it.');}catch{els.draft.select();toast('Select and copy the text manually.');}};
  els.draft.onchange=()=>{if(state.phase===PHASES.REVIEW){state=finalizeEditedDraft(state,els.draft.value).state;render();toast('Your edit is kept.');}};
  $('#saveEvidence').onclick=()=>{
    const fields={amount:$('#amountField').value,settledDate:$('#settleField').value,disposedDate:$('#disposeField').value};
    if(!state.document){apply(startFromDocument(newSession(),{...fields,status:'Settled'}));return;}
    let work=state,last=null;for(const [k,v] of Object.entries(fields)){if(v&&String(work.document[k])!==String(v)){last=setDocumentField(work,k,v);work=last.state;}}
    if(last)apply(last);else toast('Nothing changed.');
  };
}
async function init(){
  attach();render();setMode('idle');requestAnimationFrame(drawOrb);
  try{caps=await (await fetch('/api/capabilities')).json();}catch{caps={sarvamConfigured:false};}
  if(caps.sarvamConfigured){els.badge.textContent='Sarvam live';els.badge.classList.add('live');els.badge.title=`Saaras v4 · Bulbul · ${caps.llmModel} · Vision ${caps.visionModel}`;}
  else{els.badge.textContent=SpeechRecognition?'Browser voice':'Text mode';els.badge.title='Sarvam not configured: browser speech fallback';}
}
init();
