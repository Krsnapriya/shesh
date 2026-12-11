import {newSession, startDemo, startVoiceOnly, startFromDocument, stepSession, classifyUtterance, reconcileIntent, lockIntent, setDocumentField, finalizeEditedDraft, explainState, getCards, PHASES} from './meaninglock.js';
import {rupees, spokenDate} from './fixture.js';
import {toSpoken, extractFacts, sameFacts, protectFacts, restoreFacts} from './speech-text.js';
import {READBACK_PHRASES} from './readback-i18n.js';
import {detectMergedBank, checkIfsc, matchNames, partialReasons, detectReturned} from './diagnose.js';
import {newCase, nextStep, markFiled, addUtr, withDiagnosis, rtiDraft, icsFor, shareLink, sharedFields, syncCase, readShared, store, withPassbook, addDiary, hrMessage, smsSummary, deskSummary, deskCsv} from './casefile.js';
import {reconcile, parseStatementText, reconcileLedger} from './reconcile.js';
import {sanitize} from './redact.js';
import {loginHelp, loginSheet, HELPER_WHERE, enominationSheet, deathClaimSheet, sheetText} from './helpsheet.js';
import {classifyScope, SCOPE_TEXT} from './scope.js';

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
// Provider names come from the server (Sarvam or Google Gemini); nothing below hard-codes a vendor.
let PN={provider:'Sarvam',asr:'Sarvam Saaras v4',tts:'Sarvam Bulbul',llm:'Sarvam-105B',vision:'Sarvam Vision'};
let sarvamDown = false; // set when Sarvam refuses (credits, limit, outage): switch everything to the browser
let state = newSession();
let replyLang = 'hi-IN', handsFree = true, consent = false, consentAsked = false;
let mode = 'idle'; // idle | listening | thinking | speaking
let speechToken = 0, currentAudio = null, turns = 0;
let lensMem = null, seenFacts = new Set(), lockFlash = 0;
let docSource = null;
let docReading = null;
let passbookResult = null, pendingEvidence = null, pendingConflict = null;
let activeCase = null, helperMode = false;
let diag = {step:null, bank:null, bankText:'', nameA:'', nameB:''};
const todayISO = () => new Date().toISOString().slice(0,10);

/* ---------- small utilities ---------- */
new MutationObserver(()=>{const n=els.caption.textContent.length;els.caption.classList.toggle('long',n>110&&n<=220);els.caption.classList.toggle('xlong',n>220);}).observe(els.caption,{childList:true,characterData:true,subtree:true});
let toastTimer;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('on'),3400);}
function status(title,hint=''){els.status.textContent=title;els.hint.textContent=hint;}
function setMode(m){mode=m;els.mic.classList.toggle('listening',m==='listening');els.mic.classList.toggle('thinking',m==='thinking');
  els.orbState.textContent={idle:handsFree&&consent?'hands-free · tap to talk':'tap to talk',listening:'listening…',thinking:'understanding…',speaking:'speaking · talk to interrupt'}[m];
  els.mic.setAttribute('aria-label',m==='listening'?'Stop and send':'Start speaking');}
function markSarvamDown(why){if(sarvamDown)return;sarvamDown=true;caps={...caps,sarvamConfigured:false};els.badge.textContent=`Browser voice (${PN.provider} unavailable)`;els.badge.classList.remove('live');els.badge.title=why||'';}
async function api(path,body,{timeout=15000,raw=false,headers}={}){
  const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),timeout);
  try{const r=await fetch(path,{method:'POST',headers:headers||{'Content-Type':'application/json'},body:raw?body:JSON.stringify(body),signal:ctrl.signal});
    const j=await r.json().catch(()=>({}));if(!r.ok){const msg=j.error||`HTTP ${r.status}`;if(j.providerDown||/no credits|credit|quota|daily demo limit/i.test(msg))markSarvamDown(msg);throw new Error(msg);}return j;}
  finally{clearTimeout(t);}
}
// One redactor for every channel: public/conversation.js (mobile and Aadhaar numbers are hidden even after the word "number").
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
  if(!caps.sarvamConfigured||sarvamDown)return listenBrowser();
  if(!(await ensureMic()))return;
  const type=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
  const chunks=[];recorder=new MediaRecorder(micStream,type?{mimeType:type}:{});
  recorder.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  let heard=false,loudMs=0,quietMs=0;const started=Date.now();
  recorder.onstop=async()=>{
    clearInterval(vadTimer);const blob=new Blob(chunks,{type:(recorder?.mimeType||'audio/webm').split(';')[0]});recorder=null;
    if(!heard||blob.size<1200){setMode('idle');status('Didn’t catch anything','Tap the mic and speak, or type below.');els.interim.classList.add('hidden');return;}
    setMode('thinking');status('Transcribing',PN.asr);
    try{
      const lang=els.lang.value;const j=await api(`/api/transcribe?lang=${encodeURIComponent(lang)}`,blob,{raw:true,headers:{'Content-Type':blob.type},timeout:20000});
      if(!j.transcript?.trim()){setMode('idle');status('No words recognised','Try again a little closer to the mic.');return;}
      await handleUtterance(j.transcript,{lang:j.language_code,prob:j.language_probability,via:PN.asr});
    }catch(e){setMode('idle');
      if(/credit|limit|429|50\d|not configured/i.test(e.message)){markSarvamDown(e.message);toast('Sarvam is unavailable right now: switched to your browser’s speech. Tap the mic again.');}
      else{status('Could not transcribe',e.message);toast('Speech service hiccup. Try again or type.');}}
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
  setMode('speaking');status('Speaking',lang==='hi-IN'?`${PN.tts} · Hindi`:`${PN.tts} · ${LANG_NAMES[lang]||lang}`);
  const finish=()=>{if(token!==speechToken)return;setMode('idle');status('Your turn',handsFree&&consent?'Listening starts automatically':'Tap the mic');highlight(display.length);onDone?.();};
  if(caps.sarvamConfigured){
    const jobs=spoken.map(s=>api('/api/speak',{text:s,lang},{timeout:20000}).catch(()=>null));
    let played=0;
    for(let i=0;i<jobs.length;i++){
      const j=await jobs[i];if(token!==speechToken)return;if(!j)continue;highlight(i);played++;
      await new Promise(res=>{const a=new Audio(`data:audio/${j.codec||'mpeg'};base64,${j.audio}`);currentAudio=a;
        try{const c=ctx();const src=c.createMediaElementSource(a);src.connect(outAn);}catch{}
        a.onended=res;a.onerror=res;a.play().catch(res);});
      if(token!==speechToken)return;
    }
    if(played)return finish();
    // Sarvam refused (limit or outage): never go silent, fall back to the browser's voice.
  }
  if(!('speechSynthesis' in window))return finish();
  const voices=speechSynthesis.getVoices();const base=lang.split('-')[0];
  const voice=voices.filter(v=>v.lang.toLowerCase().startsWith(base)).sort((a,b)=>(/natural|google|online/i.test(b.name)?1:0)-(/natural|google|online/i.test(a.name)?1:0))[0];
  spoken.forEach((s,i)=>{const u=new SpeechSynthesisUtterance(s);u.lang=lang;if(voice)u.voice=voice;u.onstart=()=>highlight(i);if(i===spoken.length-1)u.onend=u.onerror=finish;speechSynthesis.speak(u);});
}
// say() decides and returns immediately; translation + speech run on their own, and a newer say() supersedes it.
let sayToken=0;
// Output gate: Shesh never speaks a translation whose amounts, dates or IDs differ from the verified Hindi.
async function gatedTranslate(hindiText,target){
  // Safety questions (read-backs) use phrases checked for meaning, not a fresh machine translation.
  {const {text:locked,vals}=protectFacts(hindiText);const fixed=READBACK_PHRASES[target]?.[locked];if(fixed)return {text:restoreFacts(fixed,vals),checked:true,reviewed:true};}
  const t1=(await api('/api/translate',{text:hindiText,target},{timeout:9000})).text||'';
  if(t1&&sameFacts(t1,hindiText))return {text:t1,checked:true};
  const {text:locked,vals}=protectFacts(hindiText);   // retry with facts locked as ⟦n⟧ placeholders
  const t2=restoreFacts((await api('/api/translate',{text:locked,target},{timeout:9000})).text||'',vals);
  if(t2&&!/⟦/.test(t2)&&sameFacts(t2,hindiText))return {text:t2,checked:true,retried:true};
  return {text:hindiText,checked:false,fellBack:true};
}
function say(hindiText,{followUp}={}){
  const my=++sayToken;
  (async()=>{
    let shown=hindiText,sub='',gate=null;const target=replyLang;const nFacts=extractFacts(hindiText).length;
    if(caps.sarvamConfigured&&target!=='hi-IN'){try{gate=await gatedTranslate(hindiText,target);shown=gate.text;sub=gate.fellBack?'':hindiText;}catch{shown=hindiText;}}
    const tag=gate?.reviewed?' · ✓ checked phrase':nFacts?(gate?.fellBack?` · ⚠ translation changed a number, so this is spoken in Hindi`:` · ✓ ${nFacts} fact${nFacts>1?'s':''} checked`):'';
    logMsg('shesh',shown,sub);
    if(my!==sayToken)return;
    els.caption.textContent=shown;els.captionSub.textContent=(sub||'')+(sub&&tag?'':'')+tag;
    if(caps.sarvamConfigured&&target==='hi-IN')api('/api/translate',{text:hindiText,target:'en-IN'},{timeout:9000}).then(j=>{if(my!==sayToken)return;
      // the English subtitle is shown only if it carries exactly the same facts
      els.captionSub.textContent=sameFacts(j.text,hindiText)?j.text+tag:(tag?tag.replace(/^ · /,''):'');}).catch(()=>{});
    const voiceLang=shown===hindiText?'hi-IN':target;
    await speak(shown,voiceLang,{onDone:()=>{if(my!==sayToken)return;if(followUp)return followUp();autoListen();}});
  })();
}
function autoListen(){if(handsFree&&!consent&&!consentAsked&&state.phase!==PHASES.WELCOME){askConsent();return;}if(handsFree&&consent&&![PHASES.SUMMARY,PHASES.WELCOME].includes(state.phase))setTimeout(()=>{if(mode==='idle')listen();},350);}

/* ---------- understanding: two readers + MeaningLock gate ---------- */
// Turns are processed strictly one at a time, in the order they were spoken or typed.
let turnQueue=Promise.resolve();
function handleUtterance(raw,meta={}){const run=turnQueue.then(()=>handleUtteranceNow(raw,meta)).catch(()=>{});turnQueue=run;return run;}
async function handleUtteranceNow(raw,meta={}){
  if(docReading){status('One moment','Reading your screenshot first…');await docReading;}
  const {text,hit}=sanitize(raw);els.interim.classList.add('hidden');
  if(!text.trim()){setMode('idle');return;}
  logMsg('user',text,meta.via||'');
  if(hit){toast('Sensitive numbers hidden. Never share OTPs or passwords.');return say('OTP, पासवर्ड या खाता नंबर मुझे भी मत बताइए। मैं इनके बिना ही आपकी मदद कर सकती हूँ।');}
  // Switch reply language only on a real sentence, never on a bank or person's name ("Syndicate Bank" is not English).
  if(els.lang.value==='auto'&&meta.lang&&!diag.step&&text.trim().split(/\s+/).length>=4){
    const l=meta.lang,p=Number(meta.prob??1);
    if(l==='hi-IN')replyLang='hi-IN';else if(LANG_NAMES[l]&&l!=='en-IN'&&p>=0.6)replyLang=l;else if(l==='en-IN'&&p>=0.9&&!/[ऀ-ॿ]/.test(text))replyLang='en-IN';
    if(replyLang!=='hi-IN')els.badge.title=`Replying in ${LANG_NAMES[replyLang]}`;
  }
  // Login trouble and "where do I find a helper": answered at any point, from short utterances (same as the main app).
  const lh=loginHelp(text);
  if(lh){showSheet(loginSheet(lh.id));return say(`${lh.hi} मददगार के लिए इसका पर्चा स्क्रीन पर है।`);}
  if(text.trim().split(/\s+/).length<=12&&HELPER_WHERE.rx.test(text))return say(HELPER_WHERE.hi);
  // Nominee or a death in the family, as the first story: give the sheet and the route. Nothing is dismissed: the worker can tell it again.
  if(!activeCase&&!diag.step&&(state.phase===PHASES.WELCOME||state.phase===PHASES.PROBLEM)){
    const sc=classifyScope(text);
    if(sc.scope==='nominee'||sc.scope==='death_claim'){
      showSheet(sc.scope==='nominee'?enominationSheet(null):deathClaimSheet());
      return say(`${SCOPE_TEXT[sc.scope].refer} मददगार के लिए पर्चा स्क्रीन पर है। बात कुछ और हो, तो फिर से बताइए।`);
    }
  }
  if(pendingEvidence){
    const pe=pendingEvidence;pendingEvidence=null;const k=classifyUtterance(text,PHASES.CONSENT).kind;
    if(k==='yes'){
      const reader={mode:'evidence',agreed:true,rulesKind:pe.kind,llmKind:'passbook',confidence:pe.confidence,why:'passbook evidence, confirmed by you'};
      let r=stepSession(state,text,{intent:{kind:pe.kind},reader});
      if(pe.kind==='pf'&&pe.amount&&r.state.phase===PHASES.AMOUNT)r=stepSession(r.state,String(pe.amount),{intent:{kind:'amount',amount:pe.amount},reader});
      return apply(r);
    }
    if(k==='no'){
      // "nahi, woh PF ka hi tha" rejects the passbook reading AND answers the question: process the answer (the conflict check follows).
      const sub=classifyUtterance(text,state.phase).kind;
      if(!['pf','salary','correct_origin'].includes(sub))return say(`ठीक है, पासबुक का अनुमान छोड़ती हूँ। ${state.lastReply||''}`);
    }
  }
  if(pendingConflict){
    const pc=pendingConflict;pendingConflict=null;const k=classifyUtterance(text,PHASES.CONSENT).kind;
    if(k==='yes'){const reader={...pc.reader,agreed:true,why:'worker insists; passbook disagrees (noted in the case)'};
      if(activeCase){activeCase=store.save(addDiary(activeCase,{who:'Worker (contradicts passbook)',said:pc.said,date:todayISO()}));renderCase();}
      return apply(stepSession(state,pc.said,{intent:pc.intent,reader}));}
    return say(`ठीक है। ${state.lastReply||''}`);
  }
  if(diag.step)return handleDiag(text);
  if(activeCase&&caseCommand(text))return;
  if(state.phase===PHASES.WELCOME){state=startVoiceOnly(state).state;}
  setMode('thinking');status('Understanding',`Rules + ${PN.llm} read it independently`);
  const baseState=state;
  let rules=classifyUtterance(text,state.phase);
  let llm=null;
  if(caps.sarvamConfigured){try{llm=await api('/api/understand',{utterance:text,phase:state.phase,question:state.lastReply||'',sessionDate:state.sessionDate,claimAmount:state.document?.amount||null,language:meta.lang||null},{timeout:9000});}catch{llm=null;}}
  if(state!==baseState){llm=null;rules=classifyUtterance(text,state.phase);}
  const {intent,reader}=lockIntent(state,text,llm);
  const eff=intent.kind==='confirm_reading'?intent.proposed:intent;
  if(llm?.gloss){const last=els.log.lastElementChild;if(last&&!last.querySelector('.gloss')){const gl=document.createElement('div');gl.className='gloss';gl.textContent=`“${llm.gloss}”`;last.appendChild(gl);}}
  // Never silently let a spoken claim override the worker's own passbook evidence.
  const claimed=Number(state.document?.amount||0);
  const conflict=passbookResult&&((state.phase===PHASES.AMOUNT&&eff.kind==='amount'&&passbookResult.verdict==='NOT_FOUND'&&(eff.amount===-1||eff.amount>=claimed*0.5))
    ||(state.phase===PHASES.SOURCE&&eff.kind==='pf'&&passbookResult.observed?.label==='salary'));
  if(conflict){pendingConflict={intent:eff,reader,said:text};
    return say(eff.kind==='pf'?'आपकी पासबुक में वह पेमेंट हर महीने आने वाली सैलरी जैसा दिखता है, उस पर सैलरी लिखा है। क्या आप पक्का कह रहे हैं कि वह PF था? हाँ कहें तो मैं आपकी बात दर्ज करूँगी, और पासबुक से मेल न खाने की बात भी।'
      :'आपकी पासबुक में सेटलमेंट के बाद ऐसी कोई रकम नहीं दिखी। क्या यह पैसा किसी दूसरे खाते में आया? हाँ कहें तो मैं आपकी बात दर्ज करूँगी, और पासबुक से मेल न खाने की बात भी।');}
  const r=stepSession(state,text,{intent,reader});
  apply(r);
}
function apply(r){
  const before=state;state=r.state;render();
  if(r.reply&&state.reader?.mode==='evidence')r={...r,reply:r.reply.replace('आपके अनुसार','पासबुक और आपकी पुष्टि के अनुसार')};
  if(!r.reply){setMode('idle');return;}
  const action=state.receipts.at(-1)?.action;
  if(action==='DRAFT_CREATED'&&state.draft){if(!activeCase){const c0=newCase(state,{now:todayISO(),diagnosis:currentDiagnosis()});activeCase=store.save(passbookResult?withPassbook(c0,passbookResult):c0);}else activeCase=store.save(syncCase(activeCase,state));renderCase();
    diag={step:'bank',bank:null,bankText:'',nameA:'',nameB:'',returned:diag.returned||null};renderChips();
    return say('आपका संदेश तैयार है, नीचे देख सकते हैं। सुनना हो तो “सुनाओ” कहिए। भेजने से पहले दो छोटी जाँच, ताकि पैसा फिर न अटके: आपका खाता किस बैंक में है?');}
  // A later correction supersedes what the open case says (and its draft), so a stale message is never shared.
  if(activeCase&&!helperMode&&(JSON.stringify(before.worker)!==JSON.stringify(state.worker)||before.draft!==state.draft)){activeCase=store.save(syncCase(activeCase,state));renderCase();}
  say(r.reply);
}

/* ---------- rendering ---------- */
function render(){renderFacts();renderLens();renderDraft();renderTrace();renderChips();renderDocFields();renderCase();}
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
    els.readers.append(mk(PN.llm,rd.llmKind?`${rd.llmKind} · self-rated ${Math.round((rd.confidence||0)*100)}% (shown, never used to decide)`:'offline',rd.llmKind?(ok?'ok':'clash'):''));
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
  const rd=state.reader;if(rd?.gloss){const d=document.createElement('div');d.className='row';d.textContent=`last heard (${PN.llm} gloss): “${rd.gloss}”`;els.trace.prepend(d);}
}
const CHIPS={full_confirm:[['हाँ, पूरे आ गए','haan'],['नहीं, पूरे नहीं','nahi']],welcome:[['📄 Try the sample screenshot','__sample'],['🎙 Just talk','__talk']],evidence:[['हाँ, सही है','haan'],['नहीं, गलत है','nahi']],problem:[['Complaint close… paise nahi aaye','Complaint close ho gayi, par mere paise nahi aaye']],
  problem_confirm:[['हाँ','haan'],['Ruko, kal ek payment aaya…','Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi']],
  source:[['📷 Sample passbook','__passbook'],['PF ka tha','haan EPFO likha tha'],['Salary thi','nahi, salary thi'],['Pata nahi','pata nahi']],amount:[['पूरे आए','poore aa gaye'],['दस हज़ार','das hazaar'],['पता नहीं','pata nahi']],
  consent:[['हाँ, बनाओ','haan bana do'],['नहीं','nahi']],review:[['English में','English mein'],['छोटा करो','short karo'],['दोबारा सुनाओ','dobara sunao']],summary:[]};
const DIAG_CHIPS={bank:[['SBI','SBI'],['Andhra Bank','Andhra Bank'],['छोड़ें','skip']],name_bank:[['Ramesh Kumar Yadav','Ramesh Kumar Yadav'],['छोड़ें','skip']],name_epfo:[['R. K. Yadav','R. K. Yadav'],['पता नहीं','pata nahi']]};
const CASE_CHIPS=[['आगे क्या करूँ?','aage kya karun'],['बैंक और नाम जाँचें','__diag'],['File kar diya…','file kar diya, number EPFIGMS/E/2026/0012345'],['UTR mila…','UTR mila N326261234567890']];
function renderChips(){els.chips.replaceChildren();const list=diag.step?DIAG_CHIPS[diag.step]:activeCase&&[PHASES.REVIEW,PHASES.SUMMARY,PHASES.WELCOME].includes(state.phase)?CASE_CHIPS:CHIPS[state.phase];for(const [label,val] of list||[]){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=label;b.title='Typed shortcut (same as saying it)';b.onclick=()=>{if(val==='__sample')return $('#sampleBtn').click();if(val==='__diag')return startDiag();if(val==='__passbook')return $('#samplePassbookBtn').click();if(val==='__talk'){reset(false);return apply(startVoiceOnly(newSession()));}handleUtterance(val,{via:'typed shortcut'});};els.chips.appendChild(b);}}
function renderDocFields(){const d=state.document;els.editDoc.classList.toggle('hidden',!d&&!docSource);if(d){$('#amountField').value=d.amount||'';$('#settleField').value=d.settledDate||'';$('#disposeField').value=d.disposedDate||'';}}

/* ---------- after the draft: two root-cause checks by voice ---------- */
const SKIP=/^(skip|chhodo|छोड़ो|छोड़ें|baad mein|बाद में)$|pata nahi|पता नहीं|nahi pata|नहीं पता|don.?t know|rehne do|रहने दो|chhod do|छोड़ दो|skip karo/i;
const cleanName=t=>String(t).replace(/^(mera|meri|मेरा|मेरी|my)\s+(naam|नाम|name)\s*(hai|है|is)?\s*/i,'').replace(/\s*(hai|है|likha hai|लिखा है|likha|लिखा)\s*[।.]?$/i,'').replace(/[।.]$/,'').trim();
function startDiag(){diag={step:'bank',bank:null,bankText:'',nameA:'',nameB:'',returned:diag.returned||null};renderChips();
  say('भेजने से पहले दो छोटी जाँच, ताकि पैसा फिर न अटके। आपका खाता किस बैंक में है?');}
function handleDiag(text){
  if(/sunao|सुनाओ|padho|पढ़ो|read it|dobara/i.test(text)&&state.draft){speak(state.draft,state.draftLanguage==='en'?'en-IN':'hi-IN',{onDone:()=>say(diag.step==='bank'?'अब बताइए, आपका खाता किस बैंक में है?':diag.step==='name_bank'?'बैंक पासबुक पर आपका नाम कैसे लिखा है?':'EPFO में आपका नाम कैसे लिखा है?')});return;}
  const skip=SKIP.test(text.trim());
  if(diag.step==='bank'){
    diag.bankText=skip?'':text;const merged=skip?null:detectMergedBank(text);diag.bank=merged;
    const m=text.toUpperCase().match(/\b[A-Z]{4}0[A-Z0-9]{6}\b/);const ifsc=m?checkIfsc(m[0]):null;
    renderDiag({bankText:diag.bankText,merged,ifsc});
    diag.step='name_bank';updateCaseDiagnosis();renderChips();
    const lead=merged?`ध्यान दीजिए: ${merged.names[0].replace(/\b\w/g,c=>c.toUpperCase())} अब ${merged.into} का हिस्सा है। अगर UAN में पुराना IFSC है, तो पैसा वापस लौट सकता है। इसे सबसे पहले ठीक करना होगा।`:skip?'ठीक है।':'ठीक है, यह बैंक किसी विलय से नहीं बदला है।';
    return say(`${lead} अब बताइए, बैंक पासबुक पर आपका नाम ठीक कैसे लिखा है?`);
  }
  if(diag.step==='name_bank'){
    diag.nameA=skip?'':cleanName(text);diag.step='name_epfo';renderChips();
    if(skip){diag.step=null;return finishDiag('');}
    return say('और EPFO या UAN में आपका नाम कैसे लिखा है? पता न हो तो “पता नहीं” कहिए।');
  }
  if(diag.step==='name_epfo'){
    diag.step=null;
    if(skip||!diag.nameA)return finishDiag('');
    diag.nameB=cleanName(text);const r=matchNames(diag.nameA,diag.nameB);
    renderDiag({bankText:diag.bankText,merged:diag.bank,name:r,a:diag.nameA,b:diag.nameB});
    const line=r.verdict==='same'?'दोनों नाम एक ही हैं, बस लिखावट या लिपि अलग है। यह रुकावट की वजह नहीं लगती।'
      :r.verdict==='variant'?'नाम लगभग एक जैसे हैं, पर पूरी तरह नहीं, जैसे छोटा अक्षर या अधूरा नाम। EPFO इसे mismatch मान सकता है, इसलिए HR से ठीक करवाना अच्छा रहेगा।'
      :'बैंक और EPFO में नाम अलग हैं। यह पैसा अटकने की असली वजह हो सकती है। इसे केस में पहले कदम में रखा है।';
    return finishDiag(line);
  }
}
function currentDiagnosis(){const d={};if(diag.returned)d.returned=diag.returned;if(diag.bank)d.bankName={into:diag.bank.into,name:diag.bank.names[0]};
  if(diag.nameA&&diag.nameB){const r=matchNames(diag.nameA,diag.nameB);d.name={verdict:r.verdict,score:r.score,a:diag.nameA,b:diag.nameB};}return d;}
function updateCaseDiagnosis(){if(!activeCase)return;activeCase=store.save(withDiagnosis(activeCase,currentDiagnosis()));renderCase();}
function finishDiag(line){
  diag.step=null;if(!activeCase)activeCase=store.save(newCase(state,{diagnosis:currentDiagnosis(),now:todayISO()}));else updateCaseDiagnosis();renderChips();
  const first=nextStep(activeCase);const who=first.id==='file'?' इसे आपके EPFO क्षेत्रीय कार्यालय की शिकायत शाखा पढ़ेगी।':'';
  say(`${line?line+' ':''}आपका केस ${activeCase.id.replaceAll('-',' ')} तैयार है। पहला कदम: ${first.hi}${who} नीचे पूरा रास्ता है: कहाँ जाएगा, कौन देखेगा, और कब आगे बढ़ना है।`);
}
function caseCommand(text){
  const t=text.toLowerCase();
  // Case-changing commands are short: a long story mentioning "file" or "madad" is not a command.
  const shortCmd=text.trim().split(/\s+/).length<=12;
  if(shortCmd&&/utr|यूटीआर|यू टी आर/.test(t)){const m=text.match(/[A-Za-z]{0,6}\d[A-Za-z0-9]{7,}/);if(!m){say('UTR नंबर साफ नहीं सुना। एक-एक अक्षर बोलिए या नीचे लिखिए।');return true;}
    activeCase=store.save(addUtr(activeCase,m[0],todayISO()));renderCase();say('UTR दर्ज कर लिया। अब बैंक से पूछिए कि यह पैसा किस खाते में गया। यह कदम केस में जोड़ दिया है।');return true;}
  if(shortCmd&&/(file|फ़ाइल|फाइल|submit|भेज|bhej|darj|दर्ज)/.test(t)&&/(kar diya|कर दिया|diya|दिया|ho gaya|हो गया|done|kiya|किया)/.test(t)){
    const m=text.match(/[A-Za-z0-9][A-Za-z0-9\/-]{5,}/g);const reg=m?m.find(x=>/\d/.test(x)):null;
    activeCase=store.save(markFiled(activeCase,reg||'',todayISO()));renderCase();const n=activeCase.ladder.find(r=>r.id==='remind');
    say(`बहुत बढ़िया, दर्ज कर लिया${reg?`, नंबर ${reg}`:''}। अगर ${n?.due?spokenDate(n.due):'7 कामकाजी दिन'} तक काम का जवाब न आए, तो रिमाइंडर भेजिए और 14470 पर फ़ोन कीजिए। कैलेंडर में याद दिलाने के लिए Add reminders दबाइए।`);return true;}
  if(/rti|आरटीआई|आर टी आई/.test(t)){showRti();say('RTI का मसौदा नीचे तैयार है। इसमें भुगतान की तारीख, IFSC, UTR और पैसा लौटा या नहीं, यह सब माँगा गया है।');return true;}
  if(/(aage kya|आगे क्या|kya karun|क्या करूँ|mera case|मेरा केस|status|next step|kahan tak|कहाँ तक)/.test(t)){const n=nextStep(activeCase);
    say(n?`अगला कदम: ${n.hi}`:'सारे कदम पूरे हो गए हैं। अगर पैसा आ गया हो, तो केस बंद कर सकते हैं।');return true;}
  if(/(ne|ने)\s+(bola|kaha|बोला|कहा|bataya|बताया)|unhone|उन्होंने/.test(t)){
    const who=/14470|helpline|हेल्पलाइन/.test(t)?'Helpline 14470':/office|ऑफिस|daftar|दफ़्तर|camp|कैंप/.test(t)?'EPFO office':/bank|बैंक/.test(t)?'Bank':/hr|एचआर|company|कंपनी/.test(t)?'HR':'Official';
    activeCase=store.save(addDiary(activeCase,{who,said:text,date:todayISO()}));renderCase();
    say('लिख लिया, आज की तारीख के साथ। यह RTI और आगे की शिकायत में सबूत की तरह जाएगा।');return true;}
  if(/(hr|एचआर|company|कंपनी)/.test(t)&&/(message|मैसेज|संदेश|likho|लिखो|bhejo|भेजो)/.test(t)){showHr('hi');say('HR के लिए संदेश नीचे तैयार है, हिंदी और अंग्रेज़ी में।');return true;}
  if(shortCmd&&/(helper|madadgar|मददगार|share|शेयर)/.test(t)){shareCase();return true;}
  return false;
}
function renderDiag({bankText,merged,ifsc,name,a,b}){
  const out=$('#diagOut');out.replaceChildren();
  const card=(cls,title,body)=>{const d=document.createElement('div');d.className=`verdict-card ${cls}`;const h=document.createElement('b');h.textContent=title;d.append(h);if(typeof body==='string')d.append(document.createTextNode(body));else d.append(body);out.appendChild(d);return d;};
  if(ifsc&&ifsc.status!=='missing')card(ifsc.status==='ok'?'good':'bad',`IFSC ${ifsc.code||''}`,ifsc.status==='ok'?'Valid format, not from a merged bank.':ifsc.why);
  if(merged)card('bad','Bank merged',`${merged.names[0].replace(/\b\w/g,c=>c.toUpperCase())} became part of ${merged.into} (${merged.year}). If your UAN still has the old IFSC, NEFT can bounce. Update KYC in UAN; your employer approves.`);
  else if(bankText)card('good','Bank',`“${bankText}”: no merger found.`);
  if(name){const c=card(name.verdict==='same'?'good':name.verdict==='variant'?'warn':'bad',name.verdict==='same'?'Same name':name.verdict==='variant'?'Probably same, records may still reject it':'Names do not match',`“${a}” vs “${b}” → ${name.latin[0]} / ${name.latin[1]} · score ${name.score}`);
    const tk=document.createElement('div');tk.className='tokens';for(const [x,y] of name.pairs){const s=document.createElement('span');s.className=`tok ${x&&y?'ok':'no'}`;s.textContent=x&&y?`${x} = ${y}`:`${x||'∅'} ≠ ${y||'∅'}`;tk.appendChild(s);}c.appendChild(tk);
    for(const n of name.notes){const p=document.createElement('div');p.className='muted';p.textContent=n;c.appendChild(p);}}
  const w=state.worker||{};const pr=partialReasons({claimed:Number(state.document?.amount),received:w.amountReceived});
  if(pr.length){const c=card('warn','Partial amount: ask EPFO about','');for(const r of pr){const p=document.createElement('div');p.textContent=`• ${r.en}`;c.appendChild(p);}}
}
function renderCase(){
  const has=!!activeCase;$('#caseArea').classList.toggle('hidden',!has);$('#caseEmpty').classList.toggle('hidden',has);$('#casePanel').classList.toggle('ready',has);
  if(!has)return;$('#caseId').textContent=activeCase.id+(activeCase.regNo?` · ${activeCase.regNo}`:'');
  const ol=$('#ladder');ol.replaceChildren();const nxt=nextStep(activeCase);
  for(const r of activeCase.ladder){const li=document.createElement('li');li.className=`rung ${r.done?'done':nxt&&r.id===nxt.id?'next':''}`;
    const h=document.createElement('h3');h.textContent=r.title;const dl=document.createElement('dl');
    for(const [k,v] of [['Where',r.where],['Who sees it',r.who],['What',r.what],['When',r.when]]){const dt=document.createElement('dt');dt.textContent=k;const dd=document.createElement('dd');dd.textContent=v;dl.append(dt,dd);}
    li.append(h,dl);if(r.link){const a=document.createElement('a');a.href=r.link;a.target='_blank';a.rel='noopener noreferrer';a.textContent=`Open ${new URL(r.link).hostname} ↗`;li.appendChild(a);}
    if(r.tel){const a=document.createElement('a');a.href=`tel:${r.tel}`;a.textContent=` · Call ${r.tel}`;li.appendChild(a);}
    ol.appendChild(li);}
  renderDiary();
}
function renderDiary(){const ul=$('#diaryList');if(!ul)return;ul.replaceChildren();for(const d of activeCase?.diary||[]){const li=document.createElement('li');li.textContent=`${d.date} · ${d.who}: “${d.said}”`;ul.appendChild(li);}}
function showCaseText(tabs,active){
  const wrap=$('#caseTextWrap');wrap.classList.remove('hidden');const tb=$('#caseTextTabs');tb.replaceChildren();
  const show=k=>{const t=tabs[k];$('#caseText').value=t.text;$('#caseTextWa').href=`https://wa.me/?text=${encodeURIComponent(t.text)}`;
    $('#caseTextSms').classList.toggle('hidden',!t.sms);if(t.sms)$('#caseTextSms').href=`sms:?&body=${encodeURIComponent(t.text)}`;$('#voiceNoteBtn').classList.toggle('hidden',!t.voice);
    [...tb.children].forEach(b=>b.classList.toggle('active',b.dataset.k===k));};
  for(const k of Object.keys(tabs)){const b=document.createElement('button');b.type='button';b.className='tab';b.dataset.k=k;b.textContent=tabs[k].label;b.onclick=()=>show(k);tb.appendChild(b);}
  show(active||Object.keys(tabs)[0]);wrap.scrollIntoView({behavior:'smooth',block:'nearest'});
}
function showHr(lang){if(!activeCase)return;showCaseText({en:{label:'HR (English)',text:hrMessage(activeCase,'en')},hi:{label:'HR (हिंदी)',text:hrMessage(activeCase,'hi')}},lang);}
function showBasic(){if(!activeCase)return;showCaseText({sms:{label:'SMS (basic phone)',text:smsSummary(activeCase),sms:true,voice:true}});}
async function voiceNote(){
  const n=activeCase&&nextStep(activeCase);if(!n||!caps.sarvamConfigured){toast('Voice notes need Sarvam.');return;}
  try{let text=`शेष केस ${activeCase.id.replaceAll('-',' ')}। अगला कदम: ${n.hi}`;const lang=replyLang;
    if(lang!=='hi-IN'){text=(await api('/api/translate',{text,target:lang})).text||text;}
    const j=await api('/api/speak',{text:lang==='hi-IN'?toSpoken(text):text,lang});
    const a=document.createElement('a');a.href=`data:audio/${j.codec||'mpeg'};base64,${j.audio}`;a.download=`shesh-${activeCase.id}-next-step.${j.codec==='wav'?'wav':'mp3'}`;a.click();
    toast('Voice note saved. Forward it on WhatsApp to someone without a smartphone.');}catch{toast('Could not make the voice note.');}
}
function showSheet(sh){const p=$('#sheetPanel');if(!p)return;$('#sheetTitle').textContent=sh.title;$('#sheetText').value=sheetText(sh);p.classList.remove('hidden');p.scrollIntoView({behavior:'smooth',block:'nearest'});}
$('#sheetCopy')?.addEventListener('click',()=>{navigator.clipboard?.writeText($('#sheetText').value).then(()=>toast('Copied'),()=>{});});
function showRti(){const t=$('#rtiText');t.value=rtiDraft(activeCase);t.classList.remove('hidden');t.scrollIntoView({behavior:'smooth',block:'nearest'});}
let shareArmed=0;
async function shareCase(){
  if(!activeCase)return;
  // Informed consent: say exactly what the link reveals, then share on the second tap.
  if(Date.now()-shareArmed>20000){shareArmed=Date.now();const f=sharedFields(activeCase);
    toast(`Anyone with this link can read: ${f.join(', ')}. No names. Tap “Share with a helper” again to share.`);
    return say('इस लिंक को जिसके पास भी भेजेंगे, वह रकम, तारीखें और शिकायत का संदेश पढ़ सकेगा। नाम नहीं जाएँगे। भेजना हो तो फिर से दबाइए।');}
  shareArmed=0;const url=shareLink(activeCase,location.origin);
  const text=`Shesh case ${activeCase.id}: PF shows Settled but money not received. Next step: ${nextStep(activeCase)?.title||'done'}.`;
  try{if(navigator.share){await navigator.share({title:'Shesh case',text,url});return;}}catch{}
  try{await navigator.clipboard.writeText(url);}catch{}
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`,'_blank','noopener');
  say('मदद करने वाले के लिए लिंक तैयार है। केस सिर्फ उसी लिंक में है, हमारे सर्वर पर नहीं।');
}

/* ---------- PassbookMatch ---------- */
const VERDICT_UI={MATCH_FULL:['found','PF found in your passbook'],MATCH_TDS:['found','PF found (after TDS)'],MATCH_SPLIT:['found','PF arrived in parts'],PARTIAL:['unsure','Only part of the PF arrived'],NOT_FOUND:['missing','No PF credit in this passbook'],LIKELY:['unsure','Probably your PF: confirm the sender with your bank'],INSUFFICIENT:['unsure','This page does not cover the settlement'],AMBIGUOUS:['unsure','Two readings fit: ask the bank']};
function claimForMatch(){const d=state.document;if(d?.amount&&d?.settledDate)return {amount:d.amount,settledDate:d.settledDate};const s=activeCase?.summary;if(s?.claimAmount&&s?.settledDate)return {amount:s.claimAmount,settledDate:s.settledDate};return null;}
function renderPassbook(r){
  const out=$('#passbookOut');out.replaceChildren();$('#passbookPanel').classList.add('ready');
  const [cls,title]=VERDICT_UI[r.verdict]||['unsure',r.verdict];
  const v=document.createElement('div');v.className=`pb-verdict ${cls}`;const b=document.createElement('b');b.textContent=`${title}`;const p=document.createElement('p');p.textContent=r.explainEn;v.append(b,p);out.appendChild(v);
  if(r.observed){const o=document.createElement('div');o.className='pb-verdict unsure';o.innerHTML='<b>The payment you noticed</b>';const q=document.createElement('p');q.textContent=`₹${r.observed.credit.toLocaleString('en-IN')} on ${r.observed.date}: ${r.observed.label==='salary'?'looks like salary':r.observed.label==='pf'?'looks like your PF':'unclear'} (${r.observed.reasons.join('; ')})`;o.appendChild(q);out.appendChild(o);}
  const cov=document.createElement('div');cov.className='pb-cov';cov.textContent=`Passbook covers ${r.coverage?.from||'?'} → ${r.coverage?.to||'?'} · claim ₹${Number(r.claim.amount).toLocaleString('en-IN')} settled ${r.claim.settledDate}`;out.appendChild(cov);
  const t=document.createElement('table');t.className='pb-table';
  const rows=[...r.credits.map(c=>({...c,kind:'credit'})),...(r._debits||[])].sort((a,b)=>a.date.localeCompare(b.date));
  for(const c of rows){const tr=document.createElement('tr');if(c.kind!=='credit')tr.className='debit';
    const d=document.createElement('td');d.textContent=c.date.slice(5);const m=document.createElement('td');m.textContent=c.desc||c.description||'';
    if(c.kind==='credit'&&c.reasons?.length){const w=document.createElement('div');w.className='pb-why';w.textContent=c.reasons.join(' · ');m.appendChild(w);const bar=document.createElement('div');bar.className='pb-bar';const i=document.createElement('i');i.style.width=`${Math.round(c.pPF*100)}%`;bar.appendChild(i);m.appendChild(bar);}
    const n=document.createElement('td');n.className='n';n.textContent=c.kind==='credit'?`+${c.credit.toLocaleString('en-IN')}`:`−${(c.debit||0).toLocaleString('en-IN')}`;
    const g=document.createElement('td');if(c.kind==='credit'){const tag=document.createElement('span');tag.className=`pb-tag ${c.label}`;tag.textContent=c.label==='pf-part'?'PF part':c.label==='pf'?'PF':c.label;g.appendChild(tag);}
    tr.append(d,m,n,g);t.appendChild(tr);}
  out.appendChild(t);
}
function finishPassbook(txs){
  const claim=claimForMatch();
  if(!claim){toast('First show the claim screenshot (or start a case) so Shesh knows the amount and settlement date.');return;}
  const observedDate=state.worker?.paymentDate&&state.worker.paymentDate!=='unknown'?state.worker.paymentDate:null;
  const r=reconcile({claim,transactions:txs,observedDate});r._debits=txs.filter(t=>t.debit&&!t.credit).map(t=>({...t,desc:t.desc??t.description,kind:'debit'}));
  passbookResult=r;renderPassbook(r);
  if(activeCase){activeCase=store.save(withPassbook(activeCase,r));renderCase();}
  let line=r.explainEn&&r.explainHi;
  const obs=r.observed;
  if(state.phase===PHASES.SOURCE&&obs&&(obs.proposal==='salary'||obs.proposal==='pf')){
    pendingEvidence={kind:obs.proposal,amount:obs.proposal==='pf'&&r.verdict==='MATCH_FULL'?obs.credit:null,confidence:obs.proposal==='pf'?obs.pPF:obs.pSalary};
    const what=obs.proposal==='salary'?`${obs.date.slice(8)} तारीख का ${obs.credit} रुपये वाला पैसा हर महीने आता है और उस पर सैलरी लिखा है, यह सैलरी लगती है।`:`${obs.date.slice(8)} तारीख का ${obs.credit} रुपये वाला पैसा आपका PF लगता है।`;
    return say(`पासबुक देख ली। ${what} ${r.explainHi} क्या यह सही है?`);
  }
  say(`पासबुक देख ली। ${r.explainHi}`);
}
/* ---------- Two-ledger check: EPFO passbook ↔ bank passbook ---------- */
const LEDGER_TAG={MATCH_FULL:['ok','arrived'],MATCH_TDS:['ok','arrived (TDS)'],MATCH_SPLIT:['ok','arrived in parts'],LIKELY:['unsure','probably · confirm'],PARTIAL:['unsure','part only'],NOT_FOUND:['miss','NOT in account'],AMBIGUOUS:['unsure','unclear · ask bank'],INSUFFICIENT:['unsure','page too short'],NOT_SETTLED:['pending','not paid yet']};
async function renderLedger(L){
  const out=$('#passbookOut');out.replaceChildren();$('#passbookPanel').classList.add('ready');
  const head=document.createElement('div');head.className=`pb-verdict ${L.missing?'missing':L.unsure?'unsure':'found'}`;
  const b=document.createElement('b');b.textContent=L.missing?`₹${L.missing.toLocaleString('en-IN')} paid by EPFO is not in your account`:L.unsure?'Some parts need confirming with your bank':'Everything EPFO paid has arrived';
  const p=document.createElement('p');p.textContent=L.explainEn;head.append(b,p);out.appendChild(head);
  const t=document.createElement('table');t.className='ledger';t.innerHTML='<tr><th>EPFO says it paid</th><th>Amount</th><th>Bank</th><th></th></tr>';out.appendChild(t);
  for(const part of L.parts){ // parts tick off one by one: the stage moment
    await new Promise(r=>setTimeout(r,700));
    const tr=document.createElement('tr');tr.className='reveal';
    const a=document.createElement('td');a.textContent=`${part.label}${part.settledDate?` · ${part.settledDate}`:''}`;
    const n=document.createElement('td');n.className='n';n.textContent=`₹${part.amount.toLocaleString('en-IN')}`;
    const bk=document.createElement('td');bk.textContent=part.match?`₹${part.match.credit.toLocaleString('en-IN')} · ${part.match.date}`:part.split?part.split.parts.map(x=>`₹${x.credit.toLocaleString('en-IN')}`).join(' + '):'—';
    const tg=document.createElement('td');const [cls,lab]=LEDGER_TAG[part.verdict]||['unsure',part.verdict];const sp=document.createElement('span');sp.className=`lg ${cls}`;sp.textContent=lab;tg.appendChild(sp);
    tr.append(a,n,bk,tg);t.appendChild(tr);
  }
}
async function runLedger(epfoBlobOrPromise,bankBlobOrPromise){
  let done;docReading=new Promise(r=>done=r);
  try{
    if(!caps.sarvamConfigured)throw new Error('The two-ledger check needs Sarvam Vision.');
    setMode('thinking');status('Reading both passbooks',`${PN.vision} → two-ledger match`);
    $('#passbookOut').innerHTML='<div class="pb-verdict unsure"><b>Reading both documents…</b><p>EPFO side: what was paid, part by part. Bank side: what arrived.</p></div>';
    const [epfoBlob,bankBlob]=await Promise.all([epfoBlobOrPromise,bankBlobOrPromise]);
    const [e,bnk]=await Promise.all([api('/api/read-epfo',{image:await fileToDataUrl(epfoBlob,2000)},{timeout:45000}),bankBlob?api('/api/read-statement',{image:await fileToDataUrl(bankBlob,2000)},{timeout:45000}):Promise.resolve({transactions:[]})]);
    const expected=(e.payouts||[]).filter(x=>x.type!=='advance'||x.settledDate).map(x=>({label:x.label,amount:x.amount,settledDate:x.settledDate}));
    if(!expected.length)throw new Error('No payouts found on the EPFO document.');
    const L=reconcileLedger({expected,transactions:bnk.transactions||[],claimTotal:state.document?.amount||activeCase?.summary?.claimAmount||null});
    setMode('idle');await renderLedger(L);
    if(activeCase){activeCase=store.save(withPassbook(activeCase,{verdict:L.missing?'NOT_FOUND':L.unsure?'AMBIGUOUS':'MATCH_FULL',confidence:0.8,claim:{amount:expected.reduce((s,x)=>s+x.amount,0),settledDate:expected[0].settledDate},coverage:L.parts[0]?.coverage||{},explainEn:L.explainEn,evidence:L.evidence}));renderCase();}
    passbookResult={...L,verdict:L.missing?'NOT_FOUND':'LEDGER',explainEn:L.explainEn,evidence:L.evidence};
    say(`दोनों पासबुक मिला लीं। ${L.explainHi}`);
  }catch(err){setMode('idle');$('#passbookOut').innerHTML='';toast(err.message||'Could not read the documents.');}
  finally{docReading=null;done();}
}

async function runPassbookImage(blobOrPromise){
  let done;docReading=new Promise(res=>done=res);
  try{const blob=await blobOrPromise;setMode('thinking');status('Reading the passbook',`${PN.vision} → PassbookMatch`);
    $('#passbookOut').innerHTML=`<div class="pb-verdict unsure"><b>Reading…</b><p>${PN.vision} is reading every line.</p></div>`;
    if(!caps.sarvamConfigured)throw new Error('Sarvam is offline: paste the bank SMS instead.');
    const j=await api('/api/read-statement',{image:await fileToDataUrl(blob,2000)},{timeout:45000});
    setMode('idle');finishPassbook(j.transactions||[]);
  }catch(e){setMode('idle');$('#passbookOut').innerHTML='';toast(e.message||'Could not read the passbook.');}
  finally{docReading=null;done();}
}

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
async function readScreenshot(blobOrPromise,opts){let done;docReading=new Promise(r=>done=r);try{await readScreenshotInner(await blobOrPromise,opts);}catch{toast('Could not load the image.');}finally{docReading=null;done();}}
async function readScreenshotInner(blob,{sample=false}={}){
  reset(false);docSource=sample?'sample':'upload';
  const thumb=URL.createObjectURL(blob);showDoc(thumb,null,`Reading with ${PN.vision}…`,true);setMode('thinking');status('Reading the screenshot',PN.vision);
  try{
    if(!caps.sarvamConfigured)throw new Error('offline');
    const doc=await api('/api/read-document',{image:await fileToDataUrl(blob)},{timeout:40000});
    showDoc(thumb,doc,`Read by ${PN.vision} (${doc.model}) · confirm by voice`);
    const ret=detectReturned(doc.status,doc.remarks,doc.grievanceStatus);
    if(ret){diag.returned=ret;toast('EPFO’s own status says the payment was RETURNED.');}
    const r=startFromDocument(newSession(),doc);apply(r);
    if(ret)setTimeout(()=>say(`ज़रूरी बात: EPFO की स्थिति में लिखा है कि पैसा वापस लौट गया${ret.date?`, ${ret.date} को`:''}। यानी पैसा खोया नहीं, बैंक ने लौटा दिया। अक्सर खाता बंद होने या IFSC/नाम न मिलने से ऐसा होता है।`),200);
  }catch(e){
    if(sample){const r=startDemo(newSession());showDoc(thumb,r.state.document,'Vision unavailable: sample values loaded. Please confirm.');apply(r);}
    else{showDoc(thumb,null,'Could not read it. Type the amount and dates below, then Save.');els.editDoc.classList.remove('hidden');els.editDoc.open=true;setMode('idle');}
  }
}

/* ---------- session ---------- */
function reset(full=true){
  stopSpeaking();stopListening(false);state=newSession();lensMem=null;seenFacts=new Set();docSource=null;diag={step:null,bank:null,bankText:'',nameA:'',nameB:'',returned:null};if(full)activeCase=null;$('#diagOut')?.replaceChildren();$('#rtiText')?.classList.add('hidden');
  if(full){els.log.replaceChildren();turns=0;els.turns.textContent='0';replyLang=els.lang.value==='auto'?'hi-IN':els.lang.value;
    els.docView.replaceChildren(...initialDoc.map(n=>n.cloneNode(true)));wireDocButtons();}
  els.lens.innerHTML='<p class="muted">When something you say could mean two things that lead to different next steps, the branches appear here. Shesh asks one question to lock the right one, and never guesses.</p>';
  els.readers.replaceChildren();els.caption.textContent='नमस्ते, मैं शेष हूँ। अपनी PF की परेशानी अपनी भाषा में बताइए।';els.captionSub.textContent='Namaste, I’m Shesh. Tell me your PF problem in your own language.';
  render();setMode('idle');status('Ready','');
}
function openDesk(){
  const cases=store.all();const d=deskSummary(cases,todayISO());const body=$('#deskBody');body.replaceChildren();
  const add=(h,obj)=>{const t=document.createElement('h3');t.textContent=h;body.appendChild(t);const tb=document.createElement('table');for(const [k,v] of Object.entries(obj)){const tr=document.createElement('tr');const a=document.createElement('td');a.textContent=k;const b=document.createElement('td');b.textContent=v;tr.append(a,b);tb.appendChild(tr);}if(!Object.keys(obj).length){const tr=document.createElement('tr');tr.innerHTML='<td>none yet</td>';tb.appendChild(tr);}body.appendChild(tb);};
  add('Overview',{'Cases on this device':d.total,'Filed on EPFiGMS':d.filed,'Name mismatches found':d.names});
  add('Root causes found',d.causes);add('Passbook verdicts',d.passbook);add('Where cases are now',d.nextSteps);
  add('Overdue follow-ups',Object.fromEntries(d.overdue.map(o=>[`${o.id}`,`${o.step} (due ${o.due})`])));
  const note=document.createElement('p');note.className='muted small';note.textContent='Everything here stays on this device. Workers share cases with a desk through their helper link; the CSV export leaves out names.';body.appendChild(note);
  $('#deskDialog').showModal();
}
function askConsent(){if(consentAsked&&!consent){toast('Mic is off. Type below, or reload to allow it.');return;}els.consent.showModal();}
let initialDoc=[];
function wireDocButtons(){
  $('#sampleBtn').onclick=()=>readScreenshot(fetch('./sample-screenshot.png').then(r=>r.blob()),{sample:true});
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
  $('#sampleLedgerBtn').onclick=()=>runLedger(fetch('./sample-epfo.png').then(r=>r.blob()),fetch('./sample-passbook-2.png').then(r=>r.blob()));
  $('#epfoInput').onchange=e=>{const f=e.target.files?.[0];if(!f)return;toast('Now add the bank passbook photo (or the sample is used if you cancel).');const pick=document.createElement('input');pick.type='file';pick.accept='image/*';pick.onchange=ev=>{const g=ev.target.files?.[0];runLedger(f,g||fetch('./sample-passbook-2.png').then(r=>r.blob()));};pick.click();};
  $('#samplePassbookBtn').onclick=()=>runPassbookImage(fetch('./sample-passbook.png').then(r=>r.blob()));
  $('#passbookInput').onchange=e=>{const f=e.target.files?.[0];if(f)runPassbookImage(f);};
  $('#smsToggle').onclick=()=>$('#smsBox').classList.toggle('hidden');
  $('#smsCheckBtn').onclick=()=>{const t=parseStatementText($('#smsText').value,new Date().getUTCFullYear());if(!t.length){toast('No credit or debit SMS found in that text.');return;}finishPassbook(t);};
  $('#hrBtn').onclick=()=>showHr('en');
  $('#basicBtn').onclick=showBasic;
  $('#voiceNoteBtn').onclick=voiceNote;
  $('#caseTextCopy').onclick=async()=>{try{await navigator.clipboard.writeText($('#caseText').value);toast('Copied.');}catch{$('#caseText').select();}};
  $('#diaryBtn').onclick=()=>$('#diaryBox').classList.toggle('hidden');
  $('#diarySave').onclick=()=>{if(!activeCase)return;const said=$('#diarySaid').value.trim();if(!said)return;activeCase=store.save(addDiary(activeCase,{who:$('#diaryWho').value.trim()||'Official',said,date:todayISO()}));$('#diarySaid').value='';renderCase();toast('Saved with today’s date. It goes into the RTI.');};
  $('#deskBtn').onclick=openDesk;$('#deskClose').onclick=()=>$('#deskDialog').close();
  $('#deskCsv').onclick=()=>{const blob=new Blob([deskCsv(store.all())],{type:'text/csv'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='shesh-desk-cases.csv';a.click();};
  $('#filedBtn').onclick=()=>{els.input.value='file kar diya, number ';els.input.focus();};
  $('#utrBtn').onclick=()=>{els.input.value='UTR mila ';els.input.focus();};
  $('#rtiBtn').onclick=()=>{if(activeCase)showRti();};
  $('#icsBtn').onclick=()=>{if(!activeCase)return;const blob=new Blob([icsFor(activeCase)],{type:'text/calendar'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`shesh-${activeCase.id}.ics`;a.click();toast('Reminders saved: open the file to add them to your calendar.');};
  $('#helperBtn').onclick=shareCase;
  $('#diagBtn').onclick=()=>{
    const bankText=$('#bankInput').value.trim(),a=$('#nameBankInput').value.trim(),b=$('#nameEpfoInput').value.trim();
    const merged=detectMergedBank(bankText);const m=bankText.toUpperCase().match(/[A-Z]{4}0[A-Z0-9]{6}/);const ifsc=m?checkIfsc(m[0]):bankText&&/^[A-Za-z]{4}\d/.test(bankText)?checkIfsc(bankText):null;
    diag.bank=merged;diag.nameA=a;diag.nameB=b;
    renderDiag({bankText,merged,ifsc,name:a&&b?matchNames(a,b):null,a,b});
    if(activeCase){activeCase=store.save(withDiagnosis(activeCase,currentDiagnosis()));renderCase();}
  };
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
  if(caps.provider==='vaani')PN={provider:caps.providerName,asr:caps.providerName,tts:caps.providerName,llm:caps.llmLabel,vision:caps.visionLabel};
  if(caps.provider==='gemini')PN={provider:caps.providerName,asr:caps.providerName,tts:caps.providerName,llm:caps.llmLabel||caps.providerName,vision:caps.visionLabel||caps.providerName};
  if(caps.sarvamConfigured&&caps.provider==='vaani'){els.badge.textContent='VAANI live';els.badge.classList.add('live');els.badge.title=`${caps.asrModel} · ${caps.ttsModel} · off: ${(caps.off||[]).join(', ')}`;}
  else if(caps.sarvamConfigured){els.badge.textContent='Sarvam live';els.badge.classList.add('live');els.badge.title=`Saaras v4 · Bulbul · ${caps.llmModel} · Vision ${caps.visionModel}`;}
  else{els.badge.textContent=`${PN.provider} key not set`;els.badge.title=SpeechRecognition?'Using browser speech and the rules reader until SARVAM_API_KEY is set':'Text mode until SARVAM_API_KEY is set';}
  const shared=readShared(location.hash);
  if(shared){helperMode=true;activeCase=shared;renderCase();renderChips();const n=nextStep(shared);
    const bn=$('#helperBanner');bn.textContent=`Helper view · case ${shared.id} was shared with you. It lives only in this link: nothing is stored on a server.`;bn.classList.remove('hidden');
    els.caption.textContent=`आपके साथ एक केस साझा किया गया है। अगला कदम: ${n?.hi||'सारे कदम पूरे'}`;els.captionSub.textContent=n?`Next step: ${n.title}. Where: ${n.where}.`:'All steps done.';
    const keep=document.createElement('button');keep.className='ghost-btn';keep.style.marginLeft='12px';keep.textContent='Save to this help desk';keep.onclick=()=>{store.save(shared);toast('Saved to this device’s help desk list.');keep.disabled=true;};bn.appendChild(keep);
    if(shared.draft){els.draftArea.classList.remove('hidden');els.draftEmpty.classList.add('hidden');els.draft.value=shared.draft;els.wa.href=`https://wa.me/?text=${encodeURIComponent(shared.draft)}`;}
    $('#casePanel').scrollIntoView({behavior:'smooth'});return;}
  const mine=store.all()[0];
  if(mine){activeCase=mine;renderCase();renderChips();const n=nextStep(mine);
    els.caption.textContent=`वापसी पर स्वागत है। आपका केस ${mine.id}: अगला कदम: ${n?.hi||'सारे कदम पूरे'}`;els.captionSub.textContent=n?`Welcome back. Case ${mine.id}, next: ${n.title}`:'';}
}
init().then(()=>{
  // Demo-recording hooks (only with ?demo=1): lets a script play a worker's line and send that same audio
  // through the real pipeline (Saaras STT → two readers → Bulbul). Nothing here runs for normal visitors.
  if(!new URLSearchParams(location.search).has('demo'))return;
  consentAsked=true;handsFree=false;els.handsFree.setAttribute('aria-pressed','false');
  const bar=document.createElement('div');bar.id='demoCaption';document.body.appendChild(bar);
  window.__shesh={
    caption:(t)=>{bar.textContent=t||'';bar.classList.toggle('on',!!t);},
    interrupt:()=>stopSpeaking(),
    speaking:()=>mode==='speaking',
    phase:()=>state.phase,
    async worker(text,speaker){
      const j=await api('/api/speak',{text,speaker},{timeout:20000});
      const src=`data:audio/${j.codec||'mpeg'};base64,${j.audio}`;const bin=atob(j.audio);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);const blob=new Blob([bytes],{type:'audio/mpeg'});
      stopSpeaking();setMode('listening');els.interim.textContent='● '+text;els.interim.classList.remove('hidden');
      await new Promise(res=>{const a=new Audio(src);a.onended=res;a.onerror=res;a.play().catch(res);});
      setMode('thinking');status('Transcribing',PN.asr);
      const t=await api('/api/transcribe?lang=auto',blob,{raw:true,headers:{'Content-Type':'audio/mpeg'},timeout:20000});
      await handleUtterance(t.transcript,{lang:t.language_code,prob:t.language_probability,via:PN.asr+' (demo voice)'});
      return t;
    },
    async narrate(text){const j=await api('/api/speak',{text,speaker:'simran_en_customer'},{timeout:20000});await new Promise(res=>{const a=new Audio(`data:audio/${j.codec||'mpeg'};base64,${j.audio}`);a.onended=res;a.onerror=res;a.play().catch(res);});},
    click:(sel)=>document.querySelector(sel)?.click(),
    scroll:(sel)=>document.querySelector(sel)?.scrollIntoView({behavior:'smooth',block:'start'}),
    reset:()=>reset(),
    voiceOnly:()=>{reset(false);apply(startVoiceOnly(newSession()));},
  };
});
