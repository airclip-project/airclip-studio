'use strict';
const $=id=>document.getElementById(id);
let db,active=null,objectUrl=null,rendering=false,stopRender=null,installPrompt=null,registration=null,activateRequested=false;
const video=$('sourceVideo'),canvas=$('renderCanvas');
const id=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const duration=n=>Number.isFinite(n)?Math.round(n*10)/10:0;
const sizeText=n=>n>1073741824?(n/1073741824).toFixed(1)+' GB':Math.round(n/1048576)+' MB';
function openDb(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open('airclip-local',1);
 r.onupgradeneeded=()=>r.result.createObjectStore('clips',{keyPath:'id'});
 r.onsuccess=()=>{db=r.result;resolve();};r.onerror=()=>reject(r.error);
});}
function store(mode,action){return new Promise((resolve,reject)=>{
 const tx=db.transaction('clips',mode),r=action(tx.objectStore('clips'));let value;
 if(r)r.onsuccess=()=>{value=r.result;};
 tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Storage request failed'));
});}
function node(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function message(s){$('renderStatus').textContent=s;$('renderStatus').hidden=false;}
function once(el,event,timeout=12000){return new Promise((resolve,reject)=>{
 const done=()=>{clearTimeout(timer);el.removeEventListener(event,ok);el.removeEventListener('error',bad);};
 const ok=()=>{done();resolve();},bad=()=>{done();reject(Error('Video could not be decoded.'));};
 const timer=setTimeout(()=>{done();reject(Error('Video loading timed out.'));},timeout);
 el.addEventListener(event,ok,{once:true});el.addEventListener('error',bad,{once:true});
});}
async function thumbnail(file){
 const u=URL.createObjectURL(file),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
 try{
  const ready=once(v,'loadedmetadata');v.src=u;await ready;
  if(!Number.isFinite(v.duration)||!v.videoWidth)throw Error('Unsupported video file.');
  const t=Math.min(1,Math.max(0,v.duration/4));
  if(t>0){const seek=once(v,'seeked');v.currentTime=t;await seek;}
  else if(v.readyState<2)await once(v,'loadeddata');
  const c=document.createElement('canvas');c.width=480;c.height=Math.max(1,Math.round(480*v.videoHeight/v.videoWidth));
  c.getContext('2d').drawImage(v,0,0,c.width,c.height);
  const thumb=await new Promise(r=>c.toBlob(r,'image/jpeg',.78));
  return {duration:v.duration,width:v.videoWidth,height:v.videoHeight,thumb};
 }finally{v.removeAttribute('src');v.load();URL.revokeObjectURL(u);}
}
let cardUrls=[];
async function library(){
 if(!db)return;
 const clips=await store('readonly',s=>s.getAll());clips.sort((a,b)=>b.modified-a.modified);
 for(const u of cardUrls)URL.revokeObjectURL(u);cardUrls=[];
 const grid=$('clipGrid');grid.replaceChildren();$('empty').hidden=clips.length>0;
 for(const c of clips){
  const card=node('article','clip'),img=node('img');img.alt='';if(c.thumb){const u=URL.createObjectURL(c.thumb);cardUrls.push(u);img.src=u;}card.append(img);
  const body=node('div','clip-body'),title=node('strong','',c.name),detail=node('small','',duration(c.duration)+'s · '+c.width+'×'+c.height);
  const actions=node('div','clip-actions'),edit=node('button','outline','Edit'),remove=node('button','outline','Remove');
  edit.onclick=()=>openEditor(c.id).catch(showError);
  remove.onclick=async()=>{if(confirm('Remove this clip from AirClip? Your original file is kept.')){try{await store('readwrite',s=>s.delete(c.id));await library();}catch(e){showError(e);}}};
  actions.append(edit,remove);body.append(title,detail,actions);card.append(body);grid.append(card);
 }
}
let noticeTimer;
function showError(e){$('noticeText').textContent=e.message||String(e);$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,10000);}
$('dismissNotice').onclick=()=>$('notice').hidden=true;
const autoRenderKey='airclip-auto-render';
$('autoRender').checked=localStorage.getItem(autoRenderKey)!=='off';
$('autoRender').onchange=e=>localStorage.setItem(autoRenderKey,e.target.checked?'on':'off');
async function importFiles(files){
 if(!files.length)return;
 try{
  if(!db)throw Error('Local storage is unavailable in this browser.');
  if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
  $('empty').hidden=true;
  for(const file of files){
   const info=await thumbnail(file);
   const clip={id:id(),name:file.name.replace(/\.[^.]+$/,''),file,...info,start:0,end:info.duration,speed:'.5',height:'1080',fps:'60',blend:true,modified:Date.now()};
   await store('readwrite',s=>s.put(clip));
  }
 }catch(e){showError(e);}finally{$('fileInput').value='';await library().catch(showError);location.hash='library';}
 if($('autoRender').checked&&files.length){
  try{const clips=await store('readonly',s=>s.getAll());clips.sort((a,b)=>b.modified-a.modified);if(clips[0]){await openEditor(clips[0].id);await exportClip();}}
  catch(e){showError(e);}
 }
}
async function openEditor(clipId){
 const c=await store('readonly',s=>s.get(clipId));if(!c)throw Error('Clip not found.');
 active=c;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(c.file);video.src=objectUrl;
 $('editTitle').textContent=c.name;$('clipName').value=c.name;$('trimStart').value=duration(c.start);$('trimEnd').value=duration(c.end);
 $('trimStart').max=c.duration;$('trimEnd').max=c.duration;$('speed').value=c.speed;$('height').value=c.height;$('fps').value=c.fps;$('aspect').value=c.aspect||'original';$('blend').checked=c.blend;
 $('homeView').hidden=true;$('editorView').hidden=false;$('renderStatus').hidden=true;window.scrollTo(0,0);
}
function settings(){
 if(!active)throw Error('Open a clip first.');
 const start=Number($('trimStart').value),end=Number($('trimEnd').value);
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>active.duration+.05||end<=start)throw Error('Choose a valid trim range.');
 const fps=Number($('fps').value);if(!Number.isInteger(fps)||fps<1||fps>240)throw Error('Choose a frame rate from 1 to 240.');
 return {name:$('clipName').value.trim()||'Untitled clip',start,end:Math.min(end,active.duration),speed:$('speed').value,height:$('height').value,fps:String(fps),aspect:$('aspect').value,blend:$('blend').checked};
}
async function saveEdit(){
 const next={...active,...settings(),modified:Date.now()};await store('readwrite',s=>s.put(next));active=next;$('editTitle').textContent=next.name;
}
async function home(){
 if(rendering)return;
 try{if(active)await saveEdit();}catch(e){showError(e);return;}
 video.pause();video.removeAttribute('src');video.load();if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=null;active=null;
 $('editorView').hidden=true;$('homeView').hidden=false;location.hash='library';await library();$('library').scrollIntoView();
}
function mimeType(){
 if(!window.MediaRecorder||!canvas.captureStream)return '';
 return ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';
}
async function exportClip(){
 if(rendering)return;
 let raf=0,stream,rec,finished=false,cancelled=false,chunks=[],priorRate=1;
 try{
  await saveEdit();const opts=settings(),type=mimeType();
  if(!type)throw Error('Video recording is unavailable in this browser. Try a current browser.');
  video.pause();if(video.readyState<2)await once(video,'loadeddata');
  if(Math.abs(video.currentTime-opts.start)>.01){const seek=once(video,'seeked');video.currentTime=opts.start;await seek;}
  priorRate=video.playbackRate;video.playbackRate=Number(opts.speed);video.muted=true;
  const short=Number(opts.height),ratio=opts.aspect==='original'?video.videoWidth/video.videoHeight:opts.aspect.split(':').map(Number).reduce((a,b)=>a/b);
  canvas.width=ratio>=1?Math.round(short*ratio/2)*2:short;canvas.height=ratio>=1?short:Math.round(short/ratio/2)*2;
  const ctx=canvas.getContext('2d',{alpha:false}),previous=document.createElement('canvas');previous.width=canvas.width;previous.height=canvas.height;
  const prev=previous.getContext('2d',{alpha:false});let lastTime=-1,hasPrevious=false;
  const draw=()=>{
   if(finished)return;
   const scale=Math.min(canvas.width/video.videoWidth,canvas.height/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale,x=(canvas.width-w)/2,y=(canvas.height-h)/2;
   if(video.readyState>=2){
    ctx.fillStyle='#000';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(video,x,y,w,h);
    if(opts.blend&&Number(opts.speed)<1&&hasPrevious&&video.currentTime!==lastTime){ctx.globalAlpha=.22;ctx.drawImage(previous,0,0);ctx.globalAlpha=1;}
    if(video.currentTime!==lastTime){prev.drawImage(video,x,y,w,h);hasPrevious=true;lastTime=video.currentTime;}
   }
   if(video.currentTime>=opts.end||video.ended){finish(false);return;}
   message('Rendering locally · '+Math.min(99,Math.round(100*(video.currentTime-opts.start)/(opts.end-opts.start)))+'%');
   raf=requestAnimationFrame(draw);
  };
  function finish(cancel){
   if(finished)return;finished=true;cancelled=cancel;cancelAnimationFrame(raf);video.pause();
   if(rec&&rec.state!=='inactive')rec.stop();
  }
  rendering=true;$('cancelRender').hidden=false;$('export').disabled=true;$('backHome').disabled=true;stopRender=()=>finish(true);
  stream=canvas.captureStream(Number(opts.fps));rec=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:Math.min(80000000,Math.round(18000000*(short/1080)**2))});
  const stopped=new Promise((resolve,reject)=>{
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   rec.onerror=e=>{finish(true);reject(e.error||Error('Recording failed.'));};
   rec.onstop=resolve;
  });
  rec.start(500);await video.play();raf=requestAnimationFrame(draw);await stopped;
  if(!cancelled&&chunks.length){
   const blob=new Blob(chunks,{type:rec.mimeType||type}),u=URL.createObjectURL(blob),a=node('a');
   a.href=u;a.download=opts.name.replace(/[\\/:*?"<>|]/g,'_')+(blob.type.includes('mp4')?'.mp4':'.webm');document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);message('Export ready. Your download has started.');
  }else message('Export canceled.');
 }catch(e){message(e.message||'Export failed.');}
 finally{
  if(rec&&rec.state!=='inactive'){try{rec.stop();}catch{}}
  cancelAnimationFrame(raf);video.pause();video.playbackRate=priorRate;
  if(stream)stream.getTracks().forEach(t=>t.stop());
  rendering=false;stopRender=null;$('cancelRender').hidden=true;$('export').disabled=false;$('backHome').disabled=false;
  activateUpdate();
 }
}
function specs(){
 const c=document.createElement('canvas'),gl=c.getContext('webgl2')||c.getContext('webgl');
 let gpu=gl?'Available':'Unavailable';
 try{const ext=gl?.getExtension('WEBGL_debug_renderer_info');if(ext)gpu=gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)||gpu;}catch{}
 const list=[['CPU threads',navigator.hardwareConcurrency||'Unavailable'],['Memory estimate',navigator.deviceMemory?navigator.deviceMemory+' GB':'Not shared by browser'],['Display',screen.width+' × '+screen.height],['Graphics',gpu],['Video export',mimeType()?'Available':'Unavailable']];
 const box=$('specs');box.replaceChildren();for(const [k,v] of list){const e=node('div','spec');e.append(node('small','',k),node('b','',String(v)));box.append(e);}
 if(navigator.storage?.estimate)navigator.storage.estimate().then(s=>{const e=node('div','spec');e.append(node('small','','Browser storage'),node('b','',sizeText(s.usage||0)+' used'));box.append(e);}).catch(()=>{});
}
function scene(ctx,w,h,phase){
 const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,'#1b3341');g.addColorStop(.55,'#397e83');g.addColorStop(1,'#182633');
 ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
 for(let i=0;i<32;i++){
  const x=(i*173+phase*2)%w,y=(i*97)%h,r=Math.max(12,w*(.012+(i%5)*.004));
  ctx.fillStyle=i%2?'#8be0df70':'#f4fcff50';ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
 }
 ctx.fillStyle='#e9ffff';ctx.font='bold '+Math.round(w*.035)+'px sans-serif';ctx.fillText('AirClip preview',w*.06,h*.12);
}
async function previewBench(height,ms=1200){
 const c=document.createElement('canvas');c.width=Math.round(height*16/9);c.height=height;
 const ctx=c.getContext('2d',{alpha:false}),layer=document.createElement('canvas');layer.width=c.width;layer.height=c.height;
 const lc=layer.getContext('2d',{alpha:false});if(!ctx||!lc)throw Error('Canvas unavailable.');
 scene(lc,layer.width,layer.height,0);
 return new Promise((resolve,reject)=>{
  let start=0,last=0,frames=0,times=[];
  const frame=t=>{
   if(document.hidden){reject(Error('Keep this tab visible during the check.'));return;}
   if(!start)start=t;if(last)times.push(t-last);last=t;
   ctx.drawImage(layer,0,0);ctx.globalAlpha=.18;ctx.drawImage(layer,Math.sin(t/300)*3,0);ctx.globalAlpha=1;
   ctx.fillStyle='#ffffff70';ctx.fillRect((frames*13)%c.width,c.height*.8,c.width*.08,3);frames++;
   if(t-start>=ms){times.sort((a,b)=>a-b);resolve({fps:Math.round((frames-1)*1000/(t-start)),p95:times[Math.floor((times.length-1)*.95)]||0});}
   else requestAnimationFrame(frame);
  };requestAnimationFrame(frame);
 });
}
async function recordingBench(){
 const type=mimeType();if(!type)return null;
 const c=document.createElement('canvas');c.width=1920;c.height=1080;const ctx=c.getContext('2d',{alpha:false});
 const stream=c.captureStream(60),chunks=[];let recorder,raf=0;
 try{
  recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:18000000});
  const result=new Promise((resolve,reject)=>{recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=resolve;recorder.onerror=e=>reject(e.error||Error('Recording test failed.'));});
  recorder.start();let start=performance.now(),frames=0;
  const tick=t=>{scene(ctx,c.width,c.height,frames*7);frames++;if(t-start<1600)raf=requestAnimationFrame(tick);else recorder.stop();};
  raf=requestAnimationFrame(tick);await result;
  return {frames,seconds:(performance.now()-start)/1000,bytes:chunks.reduce((n,b)=>n+b.size,0)};
 }finally{cancelAnimationFrame(raf);if(recorder&&recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(t=>t.stop());}
}
async function benchmark(){
 const b=$('runCheck'),result=$('checkResult'),metrics=$('checkMetrics');b.disabled=true;metrics.hidden=true;
 result.classList.remove('good');result.classList.add('busy');result.textContent='Testing 1080p preview…';
 try{
  const hd=await previewBench(1080);result.textContent='Testing 720p preview…';
  const sd=await previewBench(720);result.textContent='Testing a short 1080p recording…';
  let rec=null;try{rec=await recordingBench();}catch{}
  const rate=rec?rec.frames/rec.seconds:0;
  const recommendation=!mimeType()?'Video export is unavailable in this browser.':hd.fps>=55&&hd.p95<23&&rate>=50?'Try 1080p at 60 fps.':hd.fps>=28&&hd.p95<40?'Try 1080p at 30 fps.':sd.fps>=28?'Try 720p at 30 fps.':'Use a lower-resolution source or another browser.';
  result.textContent=recommendation+' This estimates web preview performance. Real clips and effects may be slower.';
  result.classList.toggle('good',!!mimeType()&&hd.fps>=28);
  metrics.replaceChildren();
  for(const [label,value,detail] of [
   ['1080p preview',hd.fps+' fps','95th percentile frame time '+hd.p95.toFixed(1)+' ms'],
   ['720p preview',sd.fps+' fps','95th percentile frame time '+sd.p95.toFixed(1)+' ms'],
   ['1080p recording',rec?Math.round(rate)+' fps input':'Unavailable',rec?'Encoded '+sizeText(rec.bytes):'Browser recorder unavailable or failed'],
   ['Display refresh','~'+Math.max(hd.fps,sd.fps)+' fps observed','Preview is limited by display refresh']
  ]){const card=node('div','metric');card.append(node('small','',label),node('b','',value),node('small','',detail));metrics.append(card);}
  metrics.hidden=false;
 }catch(e){result.textContent=e.message;}finally{b.disabled=false;result.classList.remove('busy');}
}
function help(text){$('helpText').textContent=text;$('helpDialog').showModal();}
async function install(){
 if(installPrompt){await installPrompt.prompt();installPrompt=null;$('install').hidden=true;}
 else help('On iPhone or iPad, open this page in Safari, tap Share, then Add to Home Screen. On desktop, look for Install app in your browser’s address bar or menu.');
}
function activateUpdate(){
 if(!rendering&&!active&&registration?.waiting){activateRequested=true;registration.waiting.postMessage({type:'ACTIVATE'});}
}
async function setupUpdates(){
 if(!('serviceWorker' in navigator)||!isSecureContext)return;
 try{
  registration=await navigator.serviceWorker.register('sw.js');
  if(registration.waiting)activateUpdate();
  registration.addEventListener('updatefound',()=>{const w=registration.installing;if(w)w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)activateUpdate();});});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(activateRequested&&!active&&!rendering)location.reload();});
  const check=()=>{if(navigator.onLine)registration.update().catch(()=>{});};
  window.addEventListener('online',check);document.addEventListener('visibilitychange',()=>{if(!document.hidden){check();activateUpdate();}});
  setInterval(check,3600000);
 }catch{}
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('install').hidden=false;});
$('install').onclick=install;document.querySelectorAll('.webInstall').forEach(b=>b.onclick=install);
document.querySelectorAll('.iosHelp').forEach(b=>b.onclick=()=>help('Open AirClip in Safari on your iPhone or iPad. Tap Share, then Add to Home Screen. The web app stores clips in Safari’s local storage.'));
$('closeHelp').onclick=()=>$('helpDialog').close();
for(const name of ['importHero','importLibrary'])$(name).onclick=()=>$('fileInput').click();
$('fileInput').onchange=e=>importFiles([...e.target.files]);
$('backHome').onclick=()=>home().then(activateUpdate).catch(showError);
$('saveEdit').onclick=()=>saveEdit().then(()=>message('Settings saved on this device.')).catch(showError);
$('export').onclick=exportClip;$('cancelRender').onclick=()=>stopRender?.();
document.querySelectorAll('a[href^="#"]').forEach(a=>a.addEventListener('click',e=>{if(active){e.preventDefault();home().then(()=>{location.hash=a.hash;document.querySelector(a.hash)?.scrollIntoView();activateUpdate();}).catch(showError);}}));
document.addEventListener('visibilitychange',()=>{if(document.hidden&&rendering)stopRender?.();});
window.addEventListener('beforeunload',e=>{if(rendering){e.preventDefault();e.returnValue='';}});
(async()=>{try{await openDb();await library();}catch(e){$('empty').textContent='Local storage is unavailable. Check browser settings.';}setupUpdates();})();
