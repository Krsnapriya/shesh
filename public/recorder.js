let rec, chunks=[], streams=[], ctx, timer, t0;
const $=id=>document.getElementById(id), msg=s=>$('msg').textContent=s;
function meter(stream,el){const a=ctx.createAnalyser();a.fftSize=512;ctx.createMediaStreamSource(stream).connect(a);const d=new Uint8Array(a.fftSize);
 (function loop(){if(!ctx||ctx.state==='closed')return;a.getByteTimeDomainData(d);let m=0;for(const v of d)m=Math.max(m,Math.abs(v-128));el.style.width=Math.min(100,m/1.28*1.6)+'%';requestAnimationFrame(loop);})();}
$('start').onclick=async()=>{
 try{
  const display=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:30,width:{ideal:1920},height:{ideal:1080}},audio:{suppressLocalAudioPlayback:false},preferCurrentTab:false,selfBrowserSurface:'exclude',surfaceSwitching:'include'});
  const mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  streams=[display,mic];ctx=new AudioContext();const dest=ctx.createMediaStreamDestination();
  const micGain=ctx.createGain();micGain.gain.value=1.0;ctx.createMediaStreamSource(mic).connect(micGain).connect(dest);meter(mic,$('mic'));
  if(display.getAudioTracks().length){const tabGain=ctx.createGain();tabGain.gain.value=0.9;ctx.createMediaStreamSource(display).connect(tabGain).connect(dest);meter(display,$('tab'));}
  else msg('⚠ No tab audio: stop and start again, and keep “Also share tab audio” ON.');
  const out=new MediaStream([...display.getVideoTracks(),...dest.stream.getAudioTracks()]);
  const type=['video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  rec=new MediaRecorder(out,{mimeType:type,videoBitsPerSecond:6e6,audioBitsPerSecond:192000});chunks=[];
  rec.ondataavailable=e=>e.data.size&&chunks.push(e.data);
  rec.onstop=()=>{const blob=new Blob(chunks,{type:'video/webm'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='shesh-demo.webm';a.click();
   streams.forEach(s=>s.getTracks().forEach(t=>t.stop()));ctx.close();clearInterval(timer);msg(`Saved shesh-demo.webm (${(blob.size/1e6).toFixed(1)} MB) to Downloads.`);$('start').disabled=false;$('stop').disabled=true;};
  display.getVideoTracks()[0].onended=()=>rec.state==='recording'&&rec.stop();
  rec.start(1000);t0=Date.now();timer=setInterval(()=>{const s=Math.round((Date.now()-t0)/1000);$('t').textContent=`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;$('t').style.color=s>170?'#c0392b':'';},500);
  $('start').disabled=true;$('stop').disabled=false;if(display.getAudioTracks().length)msg('Recording… keep it under 3:00.');
 }catch(e){msg('Could not start: '+e.message);}
};
$('stop').onclick=()=>rec&&rec.state==='recording'&&rec.stop();
