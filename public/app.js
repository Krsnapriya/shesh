import {newSession, startDemo, startVoiceOnly, stepSession, setDocumentField, finalizeEditedDraft, explainState, getCards, buildDraft, PHASES} from './meaninglock.js';
import {rupees} from './fixture.js';
import {toSpoken, speechChunks, isMostlyEnglish, speechKey} from './speech-text.js';
const $=s=>document.querySelector(s);
let state=newSession(), messages=[], capabilities={sarvamConfigured:false}, listenMode='browser', recording=false, speaking=false,
 recognition=null, mediaRecorder=null, mediaStream=null, mediaAudio=null, mediaContext=null, audioAnalyser=null, audioTimer=null, silenceTimer=null,
 audioVoice=null, speechToken=0, consentGranted=false, timeStart=0, activeMessage='', uploadUrl=null, toastTimer=null;
const SpeechRecognition=window.SpeechRecognition||window.webkitSpeechRecognition;
const els={chat:$('#conversation'),quick:$('#quickChips'),facts:$('#factsList'),audit:$('#auditDetailsContent'),phase:$('#phaseChip'),badge:$('#modeBadge'),mic:$('#micBtn'),input:$('#textInput'),interim:$('#interimTranscript'),status:$('#statusTitle'),hint:$('#statusHint'),clock:$('#recordCount'),draftArea:$('#draftArea'),draft:$('#draftText'),placeholder:$('#draftPlaceholder'),outputDescription:$('#outputDescription')};

function sanitize(raw){
 let s=String(raw||''); let wasSensitive=false;
 // These are heuristic filters, not a promise to catch every secret.
 s=s.replace(/(?<![A-Za-z])(?:otp|one\s*time\s*password|pin|ओटीपी|पिन)\s*(?:is|hai|है|:)?\s*(?:[0-9०-९][ -]?){3,7}[0-9०-९]/gi,()=>{wasSensitive=true;return '[REDACTED]';});s=s.replace(/(?<![A-Za-z])(?:password|पासवर्ड)\s*(?:is|hai|है|:)?\s*[A-Za-z0-9@#$!]{4,}/gi,()=>{wasSensitive=true;return '[REDACTED]';});
 s=s.replace(/(?:[0-9०-९][ -]?){9,18}[0-9०-९]/g,()=>{wasSensitive=true;return '[REDACTED]';});
 if(wasSensitive)toast('Sensitive numbers were hidden. Never share OTPs or passwords.');
 return s;
}
function escapeHTML(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function toast(message){const node=$('#toast');node.textContent=message;node.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>node.classList.remove('visible'),3300);}
function appendBubble(role,text,meta=''){
 const item={role,text:String(text),meta};messages.push(item);
 const el=document.createElement('div');el.className=`message ${role==='user'?'user':'assistant'}`;
 const avatar=document.createElement('div');avatar.className='avatar';avatar.textContent=role==='user'?'YOU':'✦';
 const c=document.createElement('div');c.className='message-content';
 const label=document.createElement('div');label.className='message-label';label.textContent=role==='user'?'YOU · '+(meta||'SPEECH / TEXT'):'SHESH · GUIDANCE';
 const bubble=document.createElement('div');bubble.className='bubble';bubble.textContent=String(text);c.append(label,bubble);el.append(avatar,c);els.chat.appendChild(el);els.chat.scrollTop=els.chat.scrollHeight;
}
function updateStatus(title,hint=''){els.status.textContent=title;els.hint.textContent=hint;}
function setPhase(){const labels={welcome:'Start',evidence:'Review evidence',evidence_edit:'Correct fields',problem:'Speak your concern',problem_confirm:'Confirm meaning',source:'Identify payment',amount:'Check amount',consent:'Your choice',review:'Review draft',summary:'Summary'};els.phase.textContent=labels[state.phase]||state.phase;}
function cards(){const items=getCards(state);els.facts.replaceChildren();if(!items.length){const p=document.createElement('p');p.className='empty-fact';p.textContent='Start a conversation to see source-linked facts here.';els.facts.appendChild(p);return;}
 for(const item of items){const box=document.createElement('div');box.className='fact';box.dataset.source=item.tag;const top=document.createElement('div');top.className='fact-top';const source=document.createElement('span');source.className='fact-source';source.textContent=item.tag;const id=document.createElement('span');id.className='fact-id';id.textContent=item.sourceId;top.append(source,id);const label=document.createElement('strong');label.textContent=item.label;const value=document.createElement('small');value.textContent=item.value;box.append(top,label,value);els.facts.appendChild(box);}}
function audit(){const data=explainState(state);els.audit.replaceChildren();const entries=[['Current action',data.action],['Rule / reason',data.reason],['Claim events',`${data.eventCount} stored only in this session`]];
 const grid=document.createElement('div');grid.className='audit-grid';for(const [title,text] of entries){const line=document.createElement('div');const s=document.createElement('strong');s.textContent=title;const t=document.createElement('span');t.textContent=text;line.append(s,t);grid.appendChild(line);}els.audit.appendChild(grid);
 if(data.alternatives.length){const h=document.createElement('p');h.textContent='Candidate meanings & preferred actions';els.audit.appendChild(h);for(const a of data.alternatives){const p=document.createElement('p');p.textContent=`${a.id}: ${a.meaning} → ${a.bestAction}`;els.audit.appendChild(p);}}
 if(data.blocked.length){const h=document.createElement('p');h.textContent='Blocked claims';els.audit.appendChild(h);const ul=document.createElement('ul');for(const a of data.blocked){const li=document.createElement('li');li.textContent=a;ul.appendChild(li);}els.audit.appendChild(ul);}
}
function draftView(){const show=state.phase===PHASES.REVIEW&&!!state.draft;els.draftArea.classList.toggle('hidden',!show);els.placeholder.classList.toggle('hidden',show);els.draft.value=show?state.draft:'';
 $('#hindiBtn').classList.toggle('active',state.draftLanguage==='hi');$('#englishBtn').classList.toggle('active',state.draftLanguage==='en');
 els.outputDescription.textContent=show?'Review every word. Nothing is submitted without your action.':state.final==='reported_full'?'Worker reported full payment; no false nonpayment draft.':'When you’re ready, Shesh writes a follow-up you can review and use yourself.';
}
const CHIPS={welcome:[['Use demo screenshot','__demo'],['Start voice only','__voice']],evidence:[['हाँ','हाँ'],['बदलें','बदलें']],evidence_edit:[['Open field editor','__fields']],problem:[['“Complaint close... paise nahi aaye”','Complaint close ho gayi, par paise nahi aaye']],problem_confirm:[['हाँ','हाँ'],['नहीं','नहीं'],['“Ruko, ek payment aaya…”','Ruko, kal ek payment aaya tha, PF ka tha ya salary ka, pata nahi']],source:[['PF का था','Haan PF ka tha'],['सैलरी थी','Nahi salary thi'],['पता नहीं','Pata nahi'],['सिर्फ “नहीं”','Nahi']],amount:[['₹48,500','48500'],['₹10,000','10000'],['पता नहीं','Pata nahi']],consent:[['हाँ, बनाओ','Haan banao'],['नहीं','Nahi']],review:[['दोबारा सुनाओ','dobara sunao'],['English में','English mein'],['छोटा करो','short karo']],summary:[['Start again','__reset'],['What we know','__facts']]};
function renderChips(){els.quick.replaceChildren();for(const [title,value] of CHIPS[state.phase]||[]){const b=document.createElement('button');b.className='chip';b.type='button';b.textContent=title;b.title='Typed demonstration input';b.addEventListener('click',()=>specialOrMessage(value,'Typed demo example'));els.quick.appendChild(b);}}
function renderAll(){setPhase();cards();audit();draftView();renderChips();const ed=$('#editDocumentDetails');ed.classList.toggle('hidden',!state.document);if(state.document){$('#amountField').value=state.document.amount;$('#settleField').value=state.document.settledDate;$('#disposeField').value=state.document.disposedDate;}}
function useResult(r,{speak=true}={}){state=r.state;renderAll();if(r.reply){appendBubble('assistant',r.reply);if(speak)playSpeech(r.reply);}if(state.phase===PHASES.REVIEW&&state.draft){setTimeout(()=>{const a=els.draft; if(a) a.scrollIntoView({behavior:'smooth',block:'nearest'});},100);}}
function specialOrMessage(value,meta='Typed demo'){
 if(value==='__demo'){onUseDemo();return;}if(value==='__voice'){onVoiceOnly();return;}if(value==='__fields'){$('#editDocumentDetails').open=true;$('#amountField').focus();return;}if(value==='__reset'){reset();return;}if(value==='__facts'){$('#factsCard').scrollIntoView({behavior:'smooth'});return;}
 processUtterance(value,meta);
}
function processUtterance(raw,meta='Text input'){
 const text=sanitize(raw).trim();if(!text)return;
 if(text.includes('[REDACTED]')){appendBubble('user',text,meta);appendBubble('assistant','OTP या पासवर्ड मुझे भी मत बताइए। कृपया बिना निजी विवरण के अपनी बात कहिए।');playSpeech('OTP या पासवर्ड मुझे भी मत बताइए।');return;}
 stopPlayback();appendBubble('user',text,meta);const output=stepSession(state,text);useResult(output);
}
function onUseDemo(){stopPlayback();if(state.phase!==PHASES.WELCOME){state=newSession();messages=[];els.chat.replaceChildren();}const r=startDemo(state);useResult(r);updateStatus('Fictional evidence ready','Please confirm the displayed amount and dates.');}
function onVoiceOnly(){stopPlayback();if(state.phase!==PHASES.WELCOME){state=newSession();messages=[];els.chat.replaceChildren();}useResult(startVoiceOnly(state));updateStatus('Voice-only flow','You can speak the issue without uploading a document.');}
function reset(notify=true){stopPlayback();stopRecognition(false);if(uploadUrl){URL.revokeObjectURL(uploadUrl);uploadUrl=null;}state=newSession();messages=[];els.chat.replaceChildren();els.interim.classList.add('hidden');els.interim.textContent='';appendBubble('assistant','नमस्ते, मैं शेष हूँ। अपने PF क्लेम की परेशानी बताइए या जवाब का स्क्रीनशॉट भेजिए।');renderAll();updateStatus('Ready when you are','Choose the demo screenshot, or start with your voice.');if(notify)toast('Session cleared. No server-side case history retained.');}
// Speech playback: Sarvam if configured, browser synthesis otherwise. Both are actual speech, never pre-recorded mock audio.
function stopPlayback(){speechToken++;if(audioVoice){audioVoice.pause();audioVoice.src='';audioVoice=null;}if('speechSynthesis' in window)window.speechSynthesis.cancel();speaking=false;els.mic.classList.remove('playing');}
// Natural speech: display text is rewritten into spoken words, split into sentences, and voiced by the best available engine.
const sarvamCache=new Map();
let browserVoice=null;
function pickBrowserVoice(){
 if(!('speechSynthesis' in window))return null;
 const all=window.speechSynthesis.getVoices().filter(v=>/^hi(-|_|$)/i.test(v.lang));
 const score=v=>(/natural|neural|online/i.test(v.name)?40:0)+(/google/i.test(v.name)?30:0)+(/premium|enhanced/i.test(v.name)?20:0)+(/swara|lekha|kalpana|heera/i.test(v.name)?5:0)-(/compact/i.test(v.name)?10:0)+(v.localService?0:3);
 browserVoice=all.sort((x,y)=>score(y)-score(x))[0]||null;return browserVoice;
}
if('speechSynthesis' in window){pickBrowserVoice();window.speechSynthesis.addEventListener?.('voiceschanged',pickBrowserVoice);}
function speechDone(token){if(token!==speechToken)return;speaking=false;els.mic.classList.remove('playing');updateStatus('Your turn','Tap the mic or choose a response below.');}
async function sarvamAudio(spoken){
 if(sarvamCache.has(spoken))return sarvamCache.get(spoken);
 const p=fetch('/api/speak',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:spoken})})
  .then(r=>{if(!r.ok)throw new Error('Sarvam voice unavailable');return r.json();})
  .then(d=>`data:audio/${d.codec||'wav'};base64,${d.audio}`);
 sarvamCache.set(spoken,p);p.catch(()=>sarvamCache.delete(spoken));return p;
}
// Pre-rendered Sarvam Bulbul audio (built by tools/prerender-voice.mjs in CI); the API key never reaches the browser.
const voiceLines=new Set();
fetch('./voice/manifest.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).then(j=>{if(j?.lines)for(const k of Object.keys(j.lines))voiceLines.add(k);}).catch(()=>{});
function playFile(src,token){return new Promise((ok,fail)=>{const audio=new Audio(src);audioVoice=audio;audio.onended=()=>{speechDone(token);ok();};audio.onerror=()=>fail(new Error('audio failed'));audio.play().catch(fail);});}
async function playSpeech(text){
 stopPlayback();if(!text)return;const token=speechToken;
 const spoken=toSpoken(text);const english=isMostlyEnglish(text);
 speaking=true;els.mic.classList.add('playing');updateStatus('Shesh is speaking','Tap microphone to interrupt and start recording.');
 const key=speechKey(spoken);
 if(voiceLines.has(key)){try{await playFile(`./voice/${key}.mp3`,token);return;}catch{if(token!==speechToken)return;}}
 if(capabilities.sarvamConfigured){try{
   const src=await sarvamAudio(spoken);if(token!==speechToken)return;
   const audio=new Audio(src);audioVoice=audio;audio.onended=()=>speechDone(token);await audio.play();return;
 }catch(e){if(token!==speechToken)return;toast('Sarvam voice unavailable; using browser speech if supported.');}}
 if(!('speechSynthesis' in window)){speaking=false;els.mic.classList.remove('playing');updateStatus('Text response ready','No speech synthesis available in this browser.');return;}
 const voice=english?null:(browserVoice||pickBrowserVoice());
 const chunks=speechChunks(spoken);
 chunks.forEach((chunk,i)=>{
  const u=new SpeechSynthesisUtterance(chunk);u.lang=english?'en-IN':'hi-IN';if(voice)u.voice=voice;u.rate=english?1:.97;u.pitch=1;u.volume=1;
  if(i===chunks.length-1)u.onend=u.onerror=()=>speechDone(token);
  window.speechSynthesis.speak(u);
 });
}
function getMicConsent(){if(consentGranted)return true;const msg='Microphone consent: speech recognition may send your audio to the configured Sarvam provider or browser speech service. This is a fictional demo: do NOT speak real bank details, OTPs, passwords, or account numbers. Continue?';if(window.confirm(msg)){consentGranted=true;return true;}return false;}
function micState(on){recording=on;els.mic.classList.toggle('recording',on);els.mic.setAttribute('aria-label',on?'Stop recording':'Start speaking');els.clock.textContent='';els.wave=$('#waveIcon');els.wave.classList.toggle('active',on);}
async function onMic(){
 if(recording){stopRecognition(true);return;}
 if(speaking)stopPlayback();
 if(listenMode==='text'){els.input.focus();toast('Typed demo selected. Choose Browser or Sarvam for real speech.');return;}
 if(!getMicConsent())return;
 if(listenMode==='sarvam'){if(!capabilities.sarvamConfigured){toast('Sarvam requires SARVAM_API_KEY. Try Browser voice or typed demo.');return;}await startSarvamRecording();return;}
 startBrowserRecognition();
}
function startBrowserRecognition(){
 if(!SpeechRecognition){toast('This browser does not offer speech recognition. Choose Sarvam or typed input.');updateStatus('Speech unavailable','Use typed demo or a supported browser.');return;}
 try{
  recognition=new SpeechRecognition();recognition.lang='hi-IN';recognition.interimResults=true;recognition.continuous=false;recognition.maxAlternatives=1;
  let final='',interim='',cancelled=false;
  recognition.onresult=e=>{interim='';for(let i=e.resultIndex;i<e.results.length;i++){const transcript=e.results[i][0].transcript;if(e.results[i].isFinal)final+=transcript;else interim+=transcript;}els.interim.classList.remove('hidden');els.interim.textContent=sanitize(final||interim);};
  recognition.onerror=e=>{cancelled=true;toast(`Microphone recognition: ${e.error||'error'}. Try again or use text.`);};
  recognition.onend=()=>{micState(false);els.interim.classList.add('hidden');els.interim.textContent='';recognition=null;if(cancelled)return;const phrase=final||interim;if(phrase.trim())processUtterance(phrase,'Live browser speech');else updateStatus('No clear words detected','Please speak again or type your response.');};
  recognition.start();micState(true);updateStatus('Listening now','Actual browser recognition. Speak naturally in Hindi or Hinglish.');
 }catch(e){micState(false);toast('Could not start microphone. Try typed input.');}
}
function cleanupRecorder(){clearInterval(audioTimer);clearInterval(silenceTimer);audioTimer=null;silenceTimer=null;if(mediaStream){mediaStream.getTracks().forEach(t=>t.stop());mediaStream=null;}if(mediaContext){mediaContext.close().catch(()=>{});mediaContext=null;}mediaAudio=null;audioAnalyser=null;}
async function startSarvamRecording(){
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){toast('Audio recording is not supported here.');return;}
 try{mediaStream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  const types=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'];const format=types.find(t=>MediaRecorder.isTypeSupported(t));
  mediaRecorder=new MediaRecorder(mediaStream,format?{mimeType:format}:{});
  const chunks=[];mediaRecorder.ondataavailable=e=>{if(e.data.size>0)chunks.push(e.data);};
  mediaRecorder.onstop=async()=>{micState(false);const blob=new Blob(chunks,{type:mediaRecorder.mimeType||'audio/webm'});cleanupRecorder();if(blob.size<200){toast('Recording was empty.');return;}updateStatus('Transcribing speech','Sarvam Saaras v4 · codemix');
   try{const resp=await fetch('/api/transcribe',{method:'POST',headers:{'Content-Type':blob.type},body:blob});const j=await resp.json();if(!resp.ok)throw new Error(j.error||'Transcription failed');if(j.transcript?.trim())processUtterance(j.transcript,'Live Sarvam Saaras v4');else toast('No words recognized. Try again.');}
   catch(e){updateStatus('Voice unavailable','Transcript not submitted. Try again or type it.');toast(e?.message||'Transcription error');}
  };
  // Local energy-based check is a best-effort UX aid, not a model confidence score.
  try{mediaContext=new AudioContext();const source=mediaContext.createMediaStreamSource(mediaStream);audioAnalyser=mediaContext.createAnalyser();audioAnalyser.fftSize=1024;source.connect(audioAnalyser);}catch{}
  mediaRecorder.start();micState(true);timeStart=Date.now();updateStatus('Listening with noise suppression','Tap again to finish · maximum 25 seconds.');
  let seenVoice=false;let silencePrompted=false;
  audioTimer=setInterval(()=>{const sec=Math.floor((Date.now()-timeStart)/1000);els.clock.textContent=`0:${String(sec).padStart(2,'0')} / 0:25`;if(sec>=25)stopRecognition(true);},250);
  silenceTimer=setInterval(()=>{if(!audioAnalyser||!mediaRecorder||mediaRecorder.state!=='recording')return;const data=new Uint8Array(audioAnalyser.fftSize);audioAnalyser.getByteTimeDomainData(data);let sum=0;for(const x of data){const f=(x-128)/128;sum+=f*f;}const rms=Math.sqrt(sum/data.length);if(rms>.035)seenVoice=true;
    if(!seenVoice&&!silencePrompted&&Date.now()-timeStart>8000){silencePrompted=true;toast('आप बोलिए, मैं सुन रही हूँ · No speech detected yet.');}
  },250);
 }catch(e){cleanupRecorder();micState(false);toast('Microphone permission denied or audio device unavailable.');updateStatus('Microphone unavailable','Use typed input or change your browser permission.');}
}
function stopRecognition(submit=true){
 if(recognition){if(!submit){recognition.onend=null;recognition.abort();micState(false);}else recognition.stop();return;}
 if(mediaRecorder&&mediaRecorder.state==='recording'){if(!submit){mediaRecorder.onstop=()=>{cleanupRecorder();micState(false);};}mediaRecorder.stop();return;}
 micState(false);
}
function attachEvents(){
 $('#useDemoBtn').addEventListener('click',onUseDemo);$('#voiceOnlyBtn').addEventListener('click',onVoiceOnly);
 els.mic.addEventListener('click',onMic);$('#sendBtn').addEventListener('click',()=>{const v=els.input.value;els.input.value='';processUtterance(v);});els.input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('#sendBtn').click();}});
 $('#resetBtn').addEventListener('click',()=>{if(window.confirm('Clear this fictional session and all its local conversation data?'))reset();});
 $('#repeatBtn').addEventListener('click',()=>{if(state.draft&&state.phase===PHASES.REVIEW)playSpeech(state.draft);else playSpeech(state.lastReply||'मैं सुन रही हूँ।');});
 $('#toggleTranscript').addEventListener('click',()=>{$('#stepsBox').classList.toggle('hidden');});
 $('#toggleFacts').addEventListener('click',()=>{$('#factsList').classList.toggle('hidden');});
 $('#demoGuideBtn').addEventListener('click',()=>$('#guideDialog').showModal());$('#closeGuide').addEventListener('click',()=>$('#guideDialog').close());$('#guideStart').addEventListener('click',()=>{$('#guideDialog').close();onUseDemo();});
 $('#uploadInput').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(!file.type.startsWith('image/')||file.size>5*1024*1024){toast('Choose a fictional image under 5 MB.');return;}
  if(uploadUrl)URL.revokeObjectURL(uploadUrl);uploadUrl=URL.createObjectURL(file);
  const m=$('#uploadMessage');m.classList.remove('hidden');m.replaceChildren();const img=document.createElement('img');img.src=uploadUrl;img.alt='Uploaded fictional document';img.style.cssText='max-width:100%;max-height:200px;display:block;border-radius:7px;margin-bottom:8px';const p=document.createElement('p');p.textContent='This local preview is NOT automatically verified or sent to any OCR provider. Use the manual fields below or explain the information by voice.';m.append(img,p);$('#editDocumentDetails').classList.remove('hidden');$('#editDocumentDetails').open=true;toast('Image preview is local only. Do not upload real financial documents.');
 });
 $('#saveEvidence').addEventListener('click',()=>{if(!state.document){onUseDemo();toast('No OCR configured: using the explicitly fictional fixture as an editable template. Uploaded image was not parsed.');}
  let work=state;let lastResult=null;for(const [key,id] of [['amount','amountField'],['settledDate','settleField'],['disposedDate','disposeField']]){const value=$('#'+id).value;if(String(work.document[key])!==String(value)){const r=setDocumentField(work,key,value);work=r.state;lastResult=r;}}
  if(lastResult){useResult(lastResult);}else{state=work;renderAll();}toast(lastResult?'Corrections logged; confirm the revised fields.':'No evidence field changed.');
 });
 $('#hindiBtn').addEventListener('click',()=>processUtterance('Hindi mein','Voice-equivalent click'));
 $('#englishBtn').addEventListener('click',()=>processUtterance('English mein','Voice-equivalent click'));
 $('#shortBtn').addEventListener('click',()=>processUtterance('short karo','Voice-equivalent click'));
 $('#listenDraftBtn').addEventListener('click',()=>playSpeech(els.draft.value));
 els.draft.addEventListener('change',()=>{if(state.phase===PHASES.REVIEW){const r=finalizeEditedDraft(state,els.draft.value);state=r.state;renderAll();toast('Your manual edit was recorded in the session.');}});
 $('#copyDraftBtn').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(els.draft.value);toast('Copied. Only you can submit it to the official site.');}catch{els.draft.select();toast('Clipboard unavailable. Select the text and copy manually.');}});
 $('#speechMode').addEventListener('change',e=>{listenMode=e.target.value;const hints={browser:'Live browser speech service (supported browsers)',sarvam:'Sarvam Saaras v4, external provider (needs server key)',text:'Typed offline demonstration — no speech recognition'};$('#voiceModeHint').textContent=hints[listenMode];if(listenMode==='sarvam'&&!capabilities.sarvamConfigured)toast('Sarvam API key not set; use browser or typed demo.');});
}
async function init(){attachEvents();reset(false);try{const res=await fetch('/api/capabilities');capabilities=await res.json();}catch{}
 if(capabilities.sarvamConfigured){els.badge.textContent='SARVAM ENABLED';listenMode='sarvam';$('#speechMode').value='sarvam';$('#voiceModeHint').textContent='Saaras v4 · external provider (consent required)';}
 else if(SpeechRecognition){els.badge.textContent='BROWSER VOICE AVAILABLE';listenMode='browser';$('#speechMode').value='browser';$('#voiceModeHint').textContent='Real browser speech, not simulated';}
 else{els.badge.textContent='TYPED DEMO MODE';listenMode='text';$('#speechMode').value='text';$('#voiceModeHint').textContent='No speech recognition available; typed demo only';}
}
init();
