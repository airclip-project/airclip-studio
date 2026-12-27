'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const icons={
 Media:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m8 15 3-4 3 3 2-2 3 4"/>',
 Audio:'<path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>',
 Text:'<path d="M4 5h16M12 5v15M8 20h8"/>',
 Effects:'<path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z"/>',
 Transitions:'<path d="m3 7 6 5-6 5m9-10 6 5-6 5M21 5v14"/>',
 Filters:'<circle cx="9" cy="9" r="5"/><circle cx="15" cy="9" r="5"/><circle cx="12" cy="15" r="5"/>',
 Styles:'<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
 undo:'<path d="M9 5 3 11l6 5M4 11h10c5 0 7 3 7 8"/>',
 redo:'<path d="m15 5 6 6-6 5M20 11H10c-5 0-7 3-7 8"/>',
 marker:'<path d="M6 22V3h12l-2 4 2 4H6"/>',
 loop:'<path d="M4 10V7h14l-3-3m5 10v3H6l3 3M18 7l-3 3M6 17l3-3"/>',
 snap:'<path d="M5 4v9a7 7 0 0 0 14 0V4h-5v9a2 2 0 0 1-4 0V4zM5 8h5m4 0h5"/>',
 split:'<path d="M12 2v20M3 7h6v10H3zM15 7h6v10h-6z"/>',
 delete:'<path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6M10 10v7m4-7v7"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 5V3H3v13h2"/>',
 video:'<rect x="3" y="5" width="14" height="14" rx="2"/><path d="m17 10 5-3v10l-5-3"/>',
 note:'<path d="M9 18V5l11-2v13"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/>'
};
const icon=n=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+(icons[n]||'')+'</svg>';
const looks=[['none','Original',1,1,1],['mono','Mono',0,1.05,1],['vivid','Vivid',1.5,1.08,1],['warm','Warm',1.15,1,1],['cool','Cool',1.1,1,1],['cinema','Cinema',.88,1.22,.96],['teal','Teal & gold',1.18,1.18,.98],['fade','Faded',.85,.82,1.12],['noir','Noir',0,1.45,.88],['vintage','Vintage',.78,1.05,1.05],['neon','Neon',1.7,1.25,.95],['pastel','Pastel',.82,.9,1.16],['punch','Punch',1.3,1.35,.95],['gold','Golden',1.2,1.08,1.03],['ice','Ice',.92,1.15,1.04],['dusk','Dusk',1.12,1.12,.9],['bleach','Bleach',.55,1.3,1],['matte','Matte',.9,.88,1.08],['crisp','Crisp',1.08,1.15,1.02]];
const effects=[['sharpen','Sharpen'],['soft','Soft focus'],['dream','Dream'],['vignette','Vignette'],['grain','Film grain'],['glitch','Chromatic shift'],['lens','Lens distortion'],['edges','Color edges'],['invert','Invert colors'],['pixel','Pixelate'],['scan','Scanlines'],['mirror','Mirror'],['clarity','Clarity'],['fadefx','Matte fade'],['halation','Warm glow'],['coolfx','Cool tone'],['mono','Black & white'],['poster','Poster contrast'],['vhs','Tape noise'],['negative','Hue shift']];
let workspace='edit',inspectorTab='all',guides=false,scopeVisible=false,lastScope=0;
const transitions=[['fade','Dissolve'],['wipeleft','Wipe left'],['wiperight','Wipe right'],['slideleft','Slide left'],['slideright','Slide right'],['circleopen','Circle open'],['circleclose','Circle close'],['smoothleft','Smooth left'],['smoothright','Smooth right'],['pixelize','Pixelize'],['radial','Radial'],['dissolve','Scatter'],['fadeblack','Dip to black'],['fadewhite','Flash white']];
const styles=[
 ['Gaming punch','punch','sharpen',true,'in'],['Cinematic','cinema','vignette',false,'none'],
 ['Retro tape','vintage','scan,grain',false,'none'],['Neon rush','neon','glitch',true,'in'],
 ['Clean esports','crisp','sharpen',false,'none'],['Dream montage','pastel','dream',true,'out'],
 ['Dark replay','noir','vignette',false,'in'],['Pixel arcade','vivid','pixel,scan',false,'none'],
 ['Golden hour','gold','soft',false,'out'],['Ice flash','ice','sharpen,glitch',true,'in'],
 ['Vintage film','fade','grain,vignette',false,'none'],['Color comic','vivid','edges',false,'none']
];
const presetQueries={};
 let media=new Map(), state={aspect:'16:9',fps:60,videos:[],audio:[],texts:[],layers:[],markers:[]}, selected=null, category='Media', pos=0, playing=false, lastTick=0, scale=45, history=[], future=[], jobId=null, currentMedia=['',''], audioPlayers=new Map(), pipPlayers=new Map(), drag=null, toastTimer, unsaved=false, loop=false, snapping=true, clipClipboard=null, importing=false;
let catalogId=null, saveTimer=null, saveQueue=Promise.resolve(), revision=0, projects=[];
const newCatalogId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function projectData(){return {version:1,name:$('projectName').value.trim()||'Untitled project',state,media:[...media.values()].map(m=>({id:m.id,path:m.path}))};}
function persistProject(){
 clearTimeout(saveTimer);if(!catalogId)return saveQueue;
 const id=catalogId,p=JSON.stringify(projectData()),name=$('projectName').value,rev=revision,cover=state.videos[0]?.id||'';
 saveQueue=saveQueue.catch(()=>{}).then(async()=>{
  await api('project-save?'+params({id,name,cover}),p,true);
  if(catalogId===id&&revision===rev){unsaved=false;$('projectName').previousElementSibling.style.background='#687080';}
 }).catch(e=>{toast('Could not save project: '+e.message);throw e;});
 return saveQueue;
}
function showCards(){
 const term=$('projectSearch').value.toLowerCase(),list=projects.filter(p=>p.name.toLowerCase().includes(term));
 $('projectCards').innerHTML=list.map((p,i)=>'<button class="project-card" data-id="'+esc(p.id)+'"><span class="card-art art-'+(i%4)+'" '+(p.cover?'style="background-image:url(api/project-cover?id='+esc(p.id)+')"':'')+'>'+(p.cover?'':'<span>◆</span>')+'</span><strong>'+esc(p.name)+'</strong><small>Edited '+esc(new Date(p.modified*1000).toLocaleString())+'</small></button>').join('');
 $('projectCards').querySelectorAll('button').forEach(b=>b.onclick=()=>openCatalog(b.dataset.id));
 $('homeStatus').textContent=list.length?'':term?'No matching projects.':'Your saved projects will appear here.';
}
async function showHome(){
 if(importing||jobId){toast('Finish the current operation first.');return;}
 pause();try{await persistProject();}catch{return;}
 $('homeScreen').hidden=false;$('returnEditor').hidden=!catalogId;
 try{projects=await api('projects');showCards();}catch(e){$('homeStatus').textContent=e.message;}
}
function enterEditor(){$('homeScreen').hidden=true;}
function createProject(){
 pause();exitRenderedPreview();catalogId=newCatalogId();revision=0;media=new Map();
  state={aspect:'16:9',fps:60,videos:[],audio:[],texts:[],layers:[],markers:[]};selected=null;pos=0;history=[];future=[];
 $('projectName').value='Untitled project';enterEditor();refresh();dirty();
}
async function openCatalog(id){
 try{const p=await api('project-open?'+params({id}));await restoreProject(p);catalogId=id;revision=0;enterEditor();}
 catch(e){toast(e.message);}
}
const video=$('video'), image=$('image');
function toast(s){$('toast').textContent=s;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',2800);}
async function api(path,body,raw=false){
 const o=body===undefined?{}:{method:'POST',headers:{'Content-Type':raw?'application/json':'application/x-www-form-urlencoded'},body:raw?body:String(body)};
 const r=await fetch('api/'+path,o);const j=await r.json();if(!r.ok||j.error)throw Error(j.error||'Request failed');return j;
}
function params(o){return new URLSearchParams(o).toString();}
function snapshot(){return JSON.stringify(state);}
function remember(){exitRenderedPreview();history.push(snapshot());if(history.length>80)history.shift();future=[];dirty();}
function dirty(){unsaved=true;revision++;$('projectName').previousElementSibling.style.background='var(--accent)';if(catalogId){clearTimeout(saveTimer);saveTimer=setTimeout(()=>persistProject().catch(()=>{}),800);}}
function undo(){if(!history.length)return;exitRenderedPreview();future.push(snapshot());state=JSON.parse(history.pop());selected=null;pause();refresh();dirty();}
function redo(){if(!future.length)return;exitRenderedPreview();history.push(snapshot());state=JSON.parse(future.pop());selected=null;pause();refresh();dirty();}
function collection(kind){return kind==='video'?state.videos:kind==='audio'?state.audio:kind==='layer'?state.layers:state.texts;}
function item(sel=selected){return sel?collection(sel.kind).find(x=>x.uid===sel.uid)||null:null;}
function duration(c){return Math.max(.04,(c.out-c.in)/(c.speed||1));}
function positions(){let end=0,prev=0;return state.videos.map((c,i)=>{const d=duration(c),overlap=i?Math.min(c.transition||0,prev/2,d/2):0,at=end-overlap,p={c,at,end:at+d,overlap};end=p.end;prev=d;return p;});}
function total(){return positions().at(-1)?.end||0;}
function clock(t){const n=Math.max(0,Math.floor(t*100));return [Math.floor(n/360000),Math.floor(n/6000)%60,Math.floor(n/100)%60].map(x=>String(x).padStart(2,'0')).join(':')+'.'+String(n%100).padStart(2,'0');}
function selectedIs(kind,id){return selected?.kind===kind&&selected.uid===id;}
function choose(kind,id){selected={kind,uid:id};renderInspector();renderLibrary();renderTimeline();updatePreview(true);}
function addMedia(id){
 const m=media.get(id);if(!m)return;
 remember();pause();
 if(m.kind==='audio'){const c={uid:uid(),id,in:0,out:m.duration,at:pos,volume:1};state.audio.push(c);selected={kind:'audio',uid:c.uid};}
 else{const c={uid:uid(),id,in:0,out:m.duration,speed:1,volume:1,blur:false,filter:'none',brightness:0,contrast:1,zoom:1,rotate:0,flip:false,fit:'fit',fade:0,transition:0};state.videos.push(c);selected={kind:'video',uid:c.uid};pos=positions().at(-1).at;}
 refresh();
}
function addText(){
 remember();const c={uid:uid(),text:'Your title',at:pos,duration:Math.min(3,Math.max(1,total()-pos)),size:.065,color:'#ffffff',y:.75};
 state.texts.push(c);selected={kind:'text',uid:c.uid};refresh();
}
function srtTime(s){const m=s.match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{3})/);return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000:NaN;}
function formatSrt(t){const ms=Math.max(0,Math.round(t*1000));return [Math.floor(ms/3600000),Math.floor(ms/60000)%60,Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+','+String(ms%1000).padStart(3,'0');}
async function importCaptions(){
 try{
  const r=await api('srt-open','');if(r.canceled)return;
  const cues=[];
  for(const block of r.text.replace(/\r/g,'').split(/\n\s*\n/)){
   const lines=block.split('\n'),idx=lines.findIndex(l=>l.includes('-->'));if(idx<0)continue;
   const [a,b]=lines[idx].split('-->'),at=srtTime(a),end=srtTime(b);
   const text=lines.slice(idx+1).join('\n').trim();if(Number.isFinite(at)&&end>at&&text)cues.push({uid:uid(),text,at,duration:end-at,size:.05,color:'#ffffff',y:.8,box:true,caption:true});
  }
  if(!cues.length){toast('No valid SRT captions found.');return;}
  if(state.texts.length+cues.length>300){toast('This project supports up to 300 text items.');return;}
  remember();state.texts.push(...cues);selected={kind:'text',uid:cues[0].uid};pos=cues[0].at;refresh();toast('Imported '+cues.length+' captions');
 }catch(e){toast(e.message);}
}
async function exportCaptions(){
 if(!state.texts.length){toast('Add text or import captions first.');return;}
 const text=[...state.texts].sort((a,b)=>a.at-b.at).map((t,i)=>(i+1)+'\n'+formatSrt(t.at)+' --> '+formatSrt(t.at+t.duration)+'\n'+t.text).join('\n\n')+'\n';
 try{const r=await api('srt-save',text,true);if(r.saved)toast('Captions saved');}catch(e){toast(e.message);}
}
function addLayer(id){
 const m=media.get(id);if(!m||m.kind==='audio')return;
 if(!total()){toast('Add a base video first.');return;}
 if(state.layers.length>=8){toast('This project supports eight overlay clips.');return;}
 if(pos>=total())pos=Math.max(0,total()-1);
 remember();pause();const c={uid:uid(),id,in:0,out:Math.min(m.duration,total()-pos),at:pos,scale:.3,x:.9,y:.9,opacity:1,volume:0,key:false};
 state.layers.push(c);selected={kind:'layer',uid:c.uid};refresh();
}
function importMedia(){if(!importing)$('mediaInput').click();}
async function uploadFile(file,progress){
 const {id}=await api('upload-start?'+params({name:file.name,size:file.size}),'');
 try{
  const chunk=1024*1024;
  for(let offset=0;offset<file.size;offset+=chunk){
   const bytes=await file.slice(offset,offset+chunk).arrayBuffer();
   const r=await fetch('api/upload-chunk?'+params({id,offset}),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:bytes});
   const j=await r.json();if(!r.ok||j.error)throw Error(j.error||'Import failed');
   progress(j.received/file.size);
  }
  return await api('upload-finish?'+params({id}),'');
 }catch(e){try{await api('upload-abort?'+params({id}),'');}catch{}throw Error(e.message||'Local import failed.');}
}
async function uploadFiles(files){
 if(importing||!files.length)return;importing=true;let done=0,errors=[];
 const status=s=>{const el=$('importBox')?.querySelector('span');if(el)el.textContent=s;};
 for(const file of files){
  try{
   status('Importing '+(done+1)+' of '+files.length);
   const m=await uploadFile(file,p=>status('Importing '+(done+1)+' of '+files.length+' · '+Math.round(p*100)+'%'));
   media.set(m.id,m);
  }catch(e){errors.push(file.name+': '+e.message);}
  done++;
 }
 importing=false;renderLibrary();if(done>errors.length)dirty();if(errors.length)toast(errors[0]);else toast('Imported '+done+' file'+(done===1?'':'s'));
}
function renderCategories(){
 $('categories').innerHTML=['Media','Audio','Text','Effects','Transitions','Filters','Styles'].map(n=>'<button class="category '+(n===category?'active':'')+'" data-cat="'+n+'">'+icon(n)+n+'</button>').join('');
 $('categories').querySelectorAll('button').forEach(b=>b.onclick=()=>{category=b.dataset.cat;renderCategories();renderLibrary();});
}
function renderLibrary(){
 $('libraryTitle').textContent=category;const box=$('libraryContent');let html='';
 if(category==='Media'||category==='Audio'){
  const arr=[...media.values()].filter(m=>category==='Audio'?m.kind==='audio':m.kind!=='audio');
  $('count').textContent=arr.length+' items';
  html='<button class="import-box" id="importBox"><b>＋</b><strong> Import media</strong><span>Choose files from your computer</span></button><div class="media-grid">'+arr.map(m=>
   '<div class="media-card" draggable="true" data-media="'+m.id+'"><div class="thumb" '+(m.kind!=='audio'&&m.state==='ready'?'style="background-image:url(media/'+m.id+'?thumb=1)"':'')+'>'+(m.kind==='audio'?icon('note'):m.state==='processing'?'Preparing…':m.state==='error'?'Preview unavailable':'')+(m.kind!=='audio'?'<button class="pip-add" data-pip="'+m.id+'" title="Add as overlay">Overlay</button>':'')+'<button class="add" data-add="'+m.id+'" title="Add to timeline">+</button></div><div class="media-name" title="'+esc(m.name)+'">'+esc(m.name)+'</div></div>').join('')+'</div>';
 }else{
  $('count').textContent='';
  const c=item();
  const options=category==='Text'?[['Add title','Text overlay']]:category==='Effects'?[['Motion blur','Optical shutter'],...effects.map(([id,n])=>[n,'Toggle'])]:category==='Transitions'?[['Cross dissolve','0.5 seconds'],['Quick dissolve','0.25 seconds'],['Fade to black','0.4 seconds'],['Clear transition','Off'],...transitions.slice(1).map(([id,n])=>[n,'0.5 seconds'])]:category==='Styles'?styles.map(([n])=>[n,'Style preset']):looks.map(([id,n])=>[n,'Color look']);
  const grid=category!=='Text',thumb=selected?.kind==='video'&&media.get(c?.id)?.state==='ready'?'url(media/'+c.id+'?thumb=1) center/cover':'';
  html=(category==='Text'?'<div class="small-actions"><button id="srtOpen">Import SRT captions</button><button id="srtSave">Export captions</button></div>':'<input class="preset-search" id="presetSearch" placeholder="Search presets" value="'+esc(presetQueries[category]||'')+'">')+'<div class="'+(grid?'preset-grid':'preset-list')+'">'+options.map(([a,b],i)=>{
   const look=category==='Filters'?looks[i]:null,filter=look?'saturate('+look[2]+') contrast('+look[3]+') brightness('+look[4]+')':'';
   return '<button class="preset '+(category==='Filters'&&c?.filter===looks[i]?.[0]||category==='Effects'&&i>0&&c?.fx?.split(',').includes(effects[i-1]?.[0])?'active':'')+'" data-preset="'+i+'" data-name="'+esc(a.toLowerCase())+'">'+(grid?'<span class="preset-swatch" style="'+(thumb?'background:'+thumb+';':'')+'filter:'+filter+'"></span>':'')+'<strong>'+a+'</strong><small>'+b+'</small></button>';
  }).join('')+'</div>';
  if(category!=='Text')html+='<p class="muted">Select a video clip on the timeline to apply a preset.</p>';
 }
 box.innerHTML=html;
 if($('importBox'))$('importBox').onclick=importMedia;
 if($('srtOpen'))$('srtOpen').onclick=importCaptions;
 if($('srtSave'))$('srtSave').onclick=exportCaptions;
 if($('presetSearch')){const search=$('presetSearch'),filter=()=>box.querySelectorAll('[data-preset]').forEach(b=>b.hidden=!b.dataset.name.includes(search.value.toLowerCase()));search.oninput=()=>{presetQueries[category]=search.value;filter();};filter();}
 box.querySelectorAll('[data-add]').forEach(b=>b.onclick=e=>{e.stopPropagation();addMedia(b.dataset.add);});
 box.querySelectorAll('[data-pip]').forEach(b=>b.onclick=e=>{e.stopPropagation();addLayer(b.dataset.pip);});
 box.querySelectorAll('[data-media]').forEach(b=>{b.ondragstart=e=>e.dataTransfer.setData('text/plain',b.dataset.media);b.ondblclick=()=>addMedia(b.dataset.media);});
 box.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{
  if(category==='Text'){addText();return;}const c=item();if(!c||selected.kind!=='video'){toast('Select a video clip first.');return;}
  remember();const i=Number(b.dataset.preset);
  if(category==='Effects'){if(i===0)c.blur=!c.blur;else{const fx=new Set((c.fx||'').split(',').filter(Boolean)),id=effects[i-1][0];if(fx.has(id))fx.delete(id);else if(fx.size<4)fx.add(id);else{toast('Use up to four effects per clip.');return;}c.fx=[...fx].join(',');}}
  if(category==='Transitions'){c.transition=i===1?.25:i===2||i===3?0:.5;c.fade=i===2?.4:0;c.transitionType=i>=4?transitions[i-3][0]:'fade';}
  if(category==='Filters')c.filter=looks[i][0];
  if(category==='Styles'){const [,look,fx,blur,motion]=styles[i];Object.assign(c,{filter:look,fx,blur,motion,transition:i===0?.25:0,transitionType:'fade'});}
  refresh();
 });
}
function field(label,key,type,value,min,max,step){
 return '<label class="field"><span class="field-row">'+label+'<small class="muted" id="val-'+key+'">'+esc(value)+'</small></span><input data-field="'+key+'" type="'+type+'" value="'+esc(value)+'" '+(min!==undefined?'min="'+min+'" max="'+max+'" step="'+step+'"':'')+'></label>';
}
function selectField(label,key,value,opts){
 return '<label class="field">'+label+'<select data-field="'+key+'">'+opts.map(([v,t])=>'<option value="'+esc(v)+'" '+(String(value)===String(v)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
}
function check(label,key,value){return '<label class="field field-row">'+label+'<input type="checkbox" data-field="'+key+'" '+(value?'checked':'')+'></label>';}
function renderInspectorTabs(kind){
 const nav=$('inspectorTabs');nav.hidden=kind!=='video';
 document.querySelector('.inspector').dataset.tab=kind==='video'?inspectorTab:'all';
 if(kind!=='video')return;
 nav.innerHTML=['all','video','color','audio'].map(t=>'<button data-tab="'+t+'" class="'+(inspectorTab===t?'active':'')+'">'+t[0].toUpperCase()+t.slice(1)+'</button>').join('');
 nav.querySelectorAll('button').forEach(b=>b.onclick=()=>{inspectorTab=b.dataset.tab;renderInspectorTabs('video');});
}
function setScopes(on){
 scopeVisible=on;$('scopePanel').hidden=!on;$('scopes').classList.toggle('active',on);lastScope=0;if(on)drawScopes();
}
function setWorkspace(next){
 if(next==='deliver'){
  if(!state.videos.length){toast('Add a video or image first.');return;}
  $('exportModal').hidden=false;return;
 }
 workspace=next;document.body.dataset.workspace=next;
 document.querySelectorAll('[data-workspace]').forEach(b=>b.classList.toggle('active',b.dataset.workspace===next));
 $('statusWorkspace').textContent=next[0].toUpperCase()+next.slice(1)+' workspace';
 if(next==='media'||next==='cut'){category='Media';setScopes(false);}
 if(next==='color'){
  category='Filters';inspectorTab='color';setScopes(true);
  if(selected?.kind!=='video'&&state.videos.length)selected={kind:'video',uid:state.videos[0].uid};
 }else if(next==='edit'){inspectorTab='all';setScopes(false);}
 renderCategories();refresh();
}
const scopeSample=document.createElement('canvas');scopeSample.width=96;scopeSample.height=54;
const scopeCtx=scopeSample.getContext('2d',{willReadFrequently:true});
function drawScopes(force=false){
 if(!scopeVisible||(!force&&performance.now()-lastScope<350))return;lastScope=performance.now();
 const canvas=$('scopeCanvas'),ctx=canvas.getContext('2d'),src=[$('video2'),video,$('image2'),image].find(e=>e.classList.contains('visible')&&(e.readyState>=2||e.complete&&e.naturalWidth));
 ctx.fillStyle='#15171a';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.strokeStyle='#30333a';ctx.lineWidth=1;for(let x=0;x<canvas.width;x+=48){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,canvas.height);ctx.stroke();}
 const message=$('scopeMessage');
 if(!src){message.textContent='Waiting for a video frame.';message.hidden=false;return;}
 try{
  scopeCtx.filter=src.style.filter||'none';scopeCtx.drawImage(src,0,0,96,54);
  const data=scopeCtx.getImageData(0,0,96,54).data,bins=Array.from({length:3},()=>new Uint32Array(64));
  const rgb=$('scopeType').value==='rgb';
  for(let i=0;i<data.length;i+=4){if(rgb){for(let c=0;c<3;c++)bins[c][data[i+c]>>2]++;}else bins[0][Math.min(63,Math.floor((.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/4))]++;}
  const colors=rgb?['#ec7474','#60d69a','#64a5ff']:['#63dbcf'];
  for(let c=0;c<colors.length;c++){
   const max=Math.max(1,...bins[c]);ctx.fillStyle=colors[c];ctx.globalAlpha=rgb?.55:.85;
   for(let i=0;i<64;i++){const height=Math.sqrt(bins[c][i]/max)*(canvas.height-5);ctx.fillRect(i*6,canvas.height-height,5,height);}
  }ctx.globalAlpha=1;message.hidden=true;
 }catch(e){message.textContent='Scopes unavailable: '+e.message;message.hidden=false;}
}
function renderInspector(){
 const c=item(),kind=selected?.kind;const box=$('inspectorBody');
 $('selectionKind').textContent=c?({video:'Video clip',audio:'Audio clip',text:'Text overlay',layer:'Overlay clip'}[kind]):'No selection';
 if(!c){renderInspectorTabs(null);box.innerHTML='<div class="empty-inspector">Select a clip to edit its properties.</div><div class="subhead">Workspace</div><p class="muted">Import footage, then double-click a media thumbnail to add it to the timeline.</p>';return;}
 let h='';
 if(kind==='video'){
  h='<div class="subhead">Basic</div>'+selectField('Frame fit','fit',c.fit,[['fit','Fit'],['fill','Fill']])+field('Scale','zoom','range',c.zoom,1,2,.01)+selectField('Rotation','rotate',c.rotate,[[0,'0°'],[90,'90°'],[180,'180°'],[270,'270°']])+check('Flip horizontally','flip',c.flip)+
  '<hr><div class="subhead">Speed & motion</div>'+field('Speed','speed','range',c.speed,.1,4,.05)+'<div class="quick-row">'+[.25,.5,.75,1,1.5,2].map(n=>'<button data-speed="'+n+'" class="'+(c.speed===n?'active':'')+'">'+n+'×</button>').join('')+'</div>'+selectField('Slow motion interpolation','interpolation',c.interpolation||'off',[['off','Original frames'],['blend','Frame blending'],['flow','Optical flow · smooth']])+selectField('Camera motion','motion',c.motion||'none',[['none','None'],['in','Zoom in'],['out','Zoom out'],['custom','Custom zoom keyframes']])+(c.motion==='custom'?field('Start zoom','zoomStart','range',c.zoomStart??1,1,2,.01)+field('End zoom','zoomEnd','range',c.zoomEnd??1.3,1,2,.01):'')+check('Motion blur','blur',c.blur)+(c.blur?selectField('Blur method','blurMode',c.blurMode||'optical',[['optical','Optical flow · shutter'],['blend','Frame blending']])+((c.blurMode||'optical')==='blend'?selectField('Blur frames','blurFrames',c.blurFrames||3,[[3,'3 frames'],[5,'5 frames']]):selectField('Shutter angle','shutter',c.shutter||180,[[90,'90° · crisp'],[180,'180° · natural'],[270,'270° · strong'],[360,'360° · long']])+selectField('Shutter samples','oversample',c.oversample||4,[[4,'4×'],[8,'8× · detailed']])):'')+((c.interpolation==='flow'||c.interpolation==='blend'||(c.blur&&c.blurMode!=='blend'))?selectField('Flow detail','flowResolution',c.flowResolution||'720',[['360','360p · fast'],['540','540p'],['720','720p'],['1080','1080p'],['full','Full export resolution']])+selectField('Motion search','flowSearch',c.flowSearch||'balanced',[['fast','Fast'],['balanced','Balanced'],['high','Detailed · slow']])+'<p class="muted">Optical flow is calculated during rendering. Higher detail takes longer.</p>':'')+selectField('Transition style','transitionType',c.transitionType||'fade',transitions)+selectField('Incoming duration','transition',c.transition||0,[[0,'None'],[.25,'Quick · 0.25s'],[.5,'Standard · 0.5s'],[1,'Slow · 1s'],[1.5,'Long · 1.5s']])+field('Fade in / out (sec)','fade','range',c.fade,0,2,.1)+
  '<hr><div class="subhead">Color</div>'+selectField('Filter','filter',c.filter,looks.map(([id,n])=>[id,n]))+field('Brightness','brightness','range',c.brightness,-.5,.5,.01)+field('Contrast','contrast','range',c.contrast,.5,1.8,.01)+field('Saturation','saturation','range',c.saturation??1,0,2,.01)+field('Midtones','gamma','range',c.gamma??1,.5,1.5,.01)+field('Temperature','temperature','range',c.temperature??0,-1,1,.01)+field('Tint','tint','range',c.tint??0,-1,1,.01)+field('Shadows','shadows','range',c.shadows??0,-1,1,.01)+field('Highlights','highlights','range',c.highlights??0,-1,1,.01)+'<div class="quick-row"><button data-grade="reset">Reset grade</button><button data-grade="gaming">Gaming</button><button data-grade="film">Film</button><button data-grade="neon">Neon</button></div>'+
  '<hr><div class="subhead">Audio</div>'+field('Volume','volume','range',c.volume,0,2,.05)+field('Audio fade in (sec)','audioIn','range',c.audioIn||0,0,10,.1)+field('Audio fade out (sec)','audioOut','range',c.audioOut||0,0,10,.1);
 }else if(kind==='audio'){
  h='<div class="subhead">Audio</div>'+field('Volume','volume','range',c.volume,0,2,.05)+field('Stereo balance','pan','range',c.pan||0,-1,1,.05)+field('Fade in (sec)','fadeIn','range',c.fadeIn||0,0,10,.1)+field('Fade out (sec)','fadeOut','range',c.fadeOut||0,0,10,.1)+field('Start on timeline (sec)','at','number',c.at,0,360000,.01)+field('Source in (sec)','in','number',c.in,0,media.get(c.id)?.duration||0,.01)+field('Source out (sec)','out','number',c.out,0,media.get(c.id)?.duration||0,.01);
 }else if(kind==='layer'){
  h='<div class="subhead">Picture in picture</div>'+field('Size','scale','range',c.scale,.1,.9,.01)+field('Horizontal position','x','range',c.x,0,1,.01)+field('Vertical position','y','range',c.y,0,1,.01)+field('Opacity','opacity','range',c.opacity,0,1,.01)+check('Remove green screen · export','key',c.key)+field('Overlay volume','volume','range',c.volume,0,2,.05)+
  '<hr>'+field('Start on timeline (sec)','at','number',c.at,0,total(),.01)+field('Source in (sec)','in','number',c.in,0,media.get(c.id)?.duration||0,.01)+field('Source out (sec)','out','number',c.out,0,media.get(c.id)?.duration||0,.01);
 }else{
  h='<div class="subhead">Title</div><label class="field">Text<textarea data-field="text">'+esc(c.text)+'</textarea></label>'+selectField('Font','font',c.font||'sans',[['sans','Segoe UI'],['bold','Segoe UI Bold'],['serif','Georgia'],['mono','Consolas']])+check('Background box','box',c.box!==false)+check('Outline','outline',c.outline)+check('Shadow','shadow',c.shadow)+check('Fade animation','animate',c.animate)+field('Start (sec)','at','number',c.at,0,360000,.01)+field('Duration (sec)','duration','number',c.duration,.05,3600,.01)+field('Size','size','range',c.size,.02,.25,.005)+field('Horizontal position','x','range',c.x??.5,0,1,.01)+field('Vertical position','y','range',c.y,.05,.9,.01)+'<label class="field">Text color<input data-field="color" type="color" value="'+esc(c.color)+'"></label><label class="field">Box color<input data-field="boxColor" type="color" value="'+esc(c.boxColor||'#000000')+'"></label>'+field('Box opacity','boxOpacity','range',c.boxOpacity??.55,0,1,.05);
 }
 if(kind==='video'){
  h='<section class="inspect-video">'+h.replace('<hr><div class="subhead">Speed & motion','</section><section class="inspect-video"><div class="subhead">Speed & motion').replace('<hr><div class="subhead">Color','</section><section class="inspect-color"><div class="subhead">Color').replace('<hr><div class="subhead">Audio','</section><section class="inspect-audio"><div class="subhead">Audio')+'</section>';
 }
 renderInspectorTabs(kind);box.innerHTML=h;
 box.querySelectorAll('[data-speed]').forEach(b=>b.onclick=()=>{remember();c.speed=Number(b.dataset.speed);if(c.speed<1)c.interpolation='flow';refresh();});
 box.querySelectorAll('[data-grade]').forEach(b=>b.onclick=()=>{remember();const g=b.dataset.grade;Object.assign(c,{filter:g==='film'?'cinema':g==='neon'?'neon':'none',brightness:0,contrast:g==='gaming'?1.12:1,saturation:g==='gaming'?1.15:1,gamma:1,temperature:0,tint:0,shadows:0,highlights:0});refresh();});
 box.querySelectorAll('[data-field]').forEach(el=>{
  let saved=false;
  const commit=()=>{const key=el.dataset.field;let v=el.type==='checkbox'?el.checked:el.type==='range'||el.type==='number'?Number(el.value):el.value;
   if(['rotate','transition','blurFrames','shutter','oversample'].includes(key))v=Number(v);
   if(!Number.isFinite(v)&&typeof v==='number')return;
   if(key==='in')v=clamp(v,0,c.out-.04);if(key==='out')v=clamp(v,c.in+.04,media.get(c.id)?.duration||c.out);
   if(c[key]===v)return;if(!saved){remember();saved=true;}c[key]=v;
   const label=$('val-'+key);if(label)label.textContent=v;
   renderTimeline();updatePreview(true);};
  el.onfocus=()=>{saved=false;};el.oninput=commit;el.onchange=()=>{commit();saved=false;if(['motion','blur','blurMode','interpolation'].includes(el.dataset.field))renderInspector();};el.onblur=()=>{saved=false;};
 });
}
function waveformSvg(c){
 const m=media.get(c.id),p=m?.peaks;if(!p?.length)return '';
 let d='';for(let i=0;i<80;i++){const t=c.in+(c.out-c.in)*(i+.5)/80,peak=p[clamp(Math.floor(t/m.duration*p.length),0,p.length-1)]||0,h=Math.max(1,Math.sqrt(peak)*12);d+='M'+(i*1.25+.6)+' '+(12-h)+'V'+(12+h);}
 return '<svg class="waveform" viewBox="0 0 100 24" preserveAspectRatio="none"><path d="'+d+'" stroke="currentColor" stroke-width=".75" fill="none"/></svg>';
}
function addMarker(){remember();state.markers.push({uid:uid(),at:pos,label:'Marker '+(state.markers.length+1)});renderTimeline();}
function jumpMarker(dir){const points=state.markers.map(m=>m.at).sort((a,b)=>a-b);const p=dir>0?points.find(t=>t>pos+.02):points.reverse().find(t=>t<pos-.02);if(p!==undefined){pause();setPos(p);}}
function loopBounds(){
 const c=item();if(!c)return [0,Math.max(total(),...state.audio.map(a=>a.at+a.out-a.in),...state.texts.map(t=>t.at+t.duration),0)];
 if(selected.kind==='video'){const p=positions().find(p=>p.c.uid===c.uid);return p?[p.at,p.end]:[0,total()];}
 return [c.at,c.at+(selected.kind==='text'?c.duration:c.out-c.in)];
}
function snapTime(t){
 if(!snapping)return t;const pts=[0,...state.markers.map(m=>m.at),...positions().flatMap(p=>[p.at,p.end])];
 let best=t,dist=7/scale;for(const p of pts){if(Math.abs(p-t)<dist){best=p;dist=Math.abs(p-t);}}return best;
}
function renderTimeline(){
 const inner=$('timelineInner'),len=Math.max(15,total(),...state.audio.map(c=>c.at+c.out-c.in),...state.layers.map(c=>c.at+c.out-c.in),...state.texts.map(c=>c.at+c.duration));
 const width=Math.max($('timelineScroll').clientWidth-100,Math.ceil((len+3)*scale));
 inner.style.width=(width+100)+'px';
 const step=scale<28?5:scale>90?1:2;
 let html='<div class="ruler" style="--tick:'+scale*step+'px">'+Array.from({length:Math.ceil(width/(scale*step))+1},(_,i)=>'<span class="tick" style="left:'+i*scale*step+'px">'+clock(i*step).slice(3,8)+'</span>').join('')+state.markers.map(m=>'<button class="ruler-marker" data-marker="'+m.uid+'" style="left:'+m.at*scale+'px" title="'+esc(m.label)+'">◆</button>').join('')+'</div>';
 const clip=(kind,c,at,d,name,bg='')=>'<div class="clip '+kind+(selectedIs(kind,c.uid)?' selected':'')+'" data-kind="'+kind+'" data-uid="'+c.uid+'" style="left:'+at*scale+'px;width:'+Math.max(5,d*scale)+'px;'+(bg?'background-image:linear-gradient(#0002,#0004),url(media/'+bg+'?thumb=1);':'')+'">'+
  (kind==='audio'?waveformSvg(c):'')+(selectedIs(kind,c.uid)?'<i class="handle left" data-edge="left"></i><i class="handle right" data-edge="right"></i>':'')+'<span class="clip-name">'+esc(name)+'</span></div>';
 const row=(label,kind,content,hint)=>'<div class="track"><div class="track-label">'+icon(kind==='video'||kind==='layer'?'video':kind==='audio'?'note':'Text')+label+'</div><div class="track-area" data-track="'+kind+'">'+(content||'<span class="track-hint">'+hint+'</span>')+'</div></div>';
 html+=row('Overlay','layer',state.layers.map(c=>clip('layer',c,c.at,c.out-c.in,media.get(c.id)?.name||'Overlay',c.id)).join(''),'Use Overlay on a media thumbnail');
 html+=row('Video','video',positions().map(p=>clip('video',p.c,p.at,duration(p.c),media.get(p.c.id)?.name||'Missing media',p.c.id)).join(''),'Drop or add video clips');
 html+=row('Text','text',state.texts.map(c=>clip('text',c,c.at,c.duration,c.text)).join(''),'Add a title from Text');
 html+=row('Audio','audio',state.audio.map(c=>clip('audio',c,c.at,c.out-c.in,media.get(c.id)?.name||'Audio')).join(''),'Add audio to the timeline');
 html+='<div class="playhead" id="playhead" style="left:'+(100+pos*scale)+'px"></div>';
 inner.innerHTML=html;
 inner.querySelector('.ruler').onpointerdown=e=>beginSeek(e,e.currentTarget);
 inner.querySelectorAll('[data-marker]').forEach(b=>{b.onpointerdown=e=>e.stopPropagation();b.onclick=()=>{const m=state.markers.find(m=>m.uid===b.dataset.marker);pause();setPos(m.at);};b.oncontextmenu=e=>{e.preventDefault();const m=state.markers.find(m=>m.uid===b.dataset.marker);if(m&&confirm('Remove '+m.label+'?')){remember();state.markers=state.markers.filter(x=>x!==m);renderTimeline();}};});
 inner.querySelectorAll('.track-area').forEach(area=>{
  area.onpointerdown=e=>{if(!e.target.closest('.clip'))beginSeek(e,area);};
  area.ondragover=e=>{e.preventDefault();area.classList.add('dragover');};
  area.ondragleave=()=>area.classList.remove('dragover');
  area.ondrop=e=>{e.preventDefault();e.stopPropagation();area.classList.remove('dragover');if(e.dataTransfer.files.length){uploadFiles([...e.dataTransfer.files]);return;}const id=e.dataTransfer.getData('text/plain');if(media.has(id))area.dataset.track==='layer'?addLayer(id):addMedia(id);};
 });
 inner.querySelectorAll('.clip').forEach(el=>el.onpointerdown=e=>beginClip(e,el));
 $('tool-undo').disabled=!history.length;$('tool-redo').disabled=!future.length;
 $('tool-split').disabled=!state.videos.length&&!selected;
 $('tool-delete').disabled=!selected;
}
function setPos(t,force=true){
 pos=clamp(t,0,Math.max(total(),...state.audio.map(c=>c.at+c.out-c.in),...state.texts.map(c=>c.at+c.duration),0));
 updatePreview(force);updateTransport();
}
function beginSeek(e,el){
 if(e.button!==0)return;e.preventDefault();pause();const rect=el.getBoundingClientRect();
 const move=ev=>setPos(snapTime((ev.clientX-rect.left)/scale));
 move(e);const up=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);};
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
}
function beginClip(e,el){
 if(e.button!==0)return;e.preventDefault();e.stopPropagation();pause();
 const kind=el.dataset.kind,id=el.dataset.uid,edge=e.target.dataset.edge;
 selected={kind,uid:id};renderInspector();renderLibrary();
 document.querySelectorAll('.clip').forEach(x=>x.classList.toggle('selected',x===el));
 const c=item(),x=e.clientX;let dx=0;
 const move=ev=>{dx=ev.clientX-x;if(Math.abs(dx)>3){if(edge){el.style.opacity='.7';}else if(kind!=='video'){el.style.transform='translateX('+dx+'px)';}else{el.style.opacity='.65';}}};
 const up=ev=>{
  document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);dx=ev.clientX-x;
  if(c&&Math.abs(dx)>4){
   remember();const d=dx/scale;
   if(kind==='video'){
    const m=media.get(c.id);
    if(edge==='left')c.in=clamp(c.in+d*c.speed,0,c.out-.04);
    else if(edge==='right')c.out=clamp(c.out+d*c.speed,c.in+.04,m?.duration||c.out);
    else{
     const area=el.parentElement.getBoundingClientRect(),at=(ev.clientX-area.left)/scale;
     const arr=state.videos,old=arr.indexOf(c);arr.splice(old,1);
     let j=0,t=0;while(j<arr.length&&t+duration(arr[j])/2<at){t+=duration(arr[j]);j++;}arr.splice(j,0,c);
    }
   }else if(kind==='audio'||kind==='layer'){
    if(edge==='left'){const n=clamp(c.in+d,0,c.out-.04);c.at=Math.max(0,c.at+n-c.in);c.in=n;}
    else if(edge==='right')c.out=clamp(c.out+d,c.in+.04,media.get(c.id)?.duration||c.out);
    else c.at=Math.max(0,c.at+d);
   }else{
    if(edge==='left'){const n=clamp(c.at+d,0,c.at+c.duration-.05);c.duration+=c.at-n;c.at=n;}
    else if(edge==='right')c.duration=clamp(c.duration+d,.05,3600);
    else c.at=Math.max(0,c.at+d);
   }
  }else if(kind==='video'){const p=positions().find(p=>p.c.uid===id);if(p)pos=p.at;}
  else pos=c?.at||0;
  refresh();
 };
 document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
}
function split(){
 const p=positions().find(p=>pos>p.at+.02&&pos<p.end-.02&&(!selected||selected.kind!=='video'||selected.uid===p.c.uid));
 if(selected&&selected.kind==='text'){
  const c=item();if(!c||pos<=c.at+.04||pos>=c.at+c.duration-.04){toast('Move the playhead inside the title.');return;}
  remember();const next={...c,uid:uid(),at:pos,duration:c.at+c.duration-pos};c.duration=pos-c.at;state.texts.push(next);selected={kind:'text',uid:next.uid};
 }else if(selected&&(selected.kind==='audio'||selected.kind==='layer')){
  const c=item();if(!c||pos<=c.at+.04||pos>=c.at+c.out-c.in-.04){toast('Move the playhead inside the clip.');return;}
  remember();const cut=c.in+pos-c.at,next={...c,uid:uid(),in:cut,at:pos};c.out=cut;collection(selected.kind).push(next);selected={kind:selected.kind,uid:next.uid};
 }else{
  if(!p){toast('Move the playhead inside a video clip.');return;}
  remember();const c=p.c,cut=c.in+(pos-p.at)*c.speed,next={...c,uid:uid(),in:cut,transition:0};c.out=cut;state.videos.splice(state.videos.indexOf(c)+1,0,next);selected={kind:'video',uid:next.uid};
 }
 pause();refresh();
}
function removeSelected(){
 if(!selected||!item())return;remember();const arr=collection(selected.kind);
 arr.splice(arr.findIndex(c=>c.uid===selected.uid),1);selected=null;pause();setPos(pos);refresh();
}
function copyClip(){const c=item();if(!c)return;clipClipboard={kind:selected.kind,clip:structuredClone(c)};toast('Clip copied');}
function pasteClip(){
 if(!clipClipboard)return;remember();const {kind,clip}=clipClipboard,c={...structuredClone(clip),uid:uid()};
 if(kind==='video'){const arr=state.videos,index=selected?.kind==='video'?arr.findIndex(x=>x.uid===selected.uid)+1:arr.length;arr.splice(index,0,c);pos=positions().find(p=>p.c.uid===c.uid)?.at||0;}
 else{c.at=pos;collection(kind).push(c);}
 selected={kind,uid:c.uid};pause();refresh();
}
function updateTransport(){
 $('clock').textContent=clock(pos);$('total').textContent=clock(Math.max(total(),...state.audio.map(c=>c.at+c.out-c.in),...state.texts.map(c=>c.at+c.duration),0));
 const head=$('playhead');if(head)head.style.left=(100+pos*scale)+'px';
 $('play').textContent=playing?'Ⅱ':'▶';
}
function cssFilter(c){
 const look=looks.find(l=>l[0]===c.filter)||looks[0],fx=(c.fx||'').split(',');
 let f='brightness('+Math.max(.1,(1+c.brightness)*look[4]*(1+(c.gamma??1)-1)* (1+(c.shadows||0)*.05))+') contrast('+c.contrast*look[3]*(1+(c.highlights||0)*.05)+') saturate('+look[2]*(c.saturation??1)+')';if(c.temperature)f+=' sepia('+Math.abs(c.temperature)*.12+'%)';
 if(['warm','gold','vintage','cinema'].includes(c.filter))f+=' sepia(.16)';
 if(['cool','ice','dusk','teal','neon'].includes(c.filter))f+=' hue-rotate(8deg)';
 if(fx.includes('soft'))f+=' blur(1.5px)';if(fx.includes('dream'))f+=' blur(.8px)';
 if(fx.includes('sharpen'))f+=' contrast(1.12)';if(fx.includes('invert'))f+=' invert(1)';
 if(fx.includes('glitch'))f+=' hue-rotate(18deg)';if(fx.includes('edges'))f+=' grayscale(1) contrast(2)';
 if(fx.includes('grain')||fx.includes('scan'))f+=' contrast(1.08)';
 if(fx.includes('pixel'))f+=' contrast(1.15)';return f;
}
const audioGraphs=new WeakMap();let audioContext;
function audioLevel(el,volume,pan=0){
 try{
  if(!audioContext)audioContext=new AudioContext();
  if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
  let g=audioGraphs.get(el);
  if(!g){const source=audioContext.createMediaElementSource(el),gain=audioContext.createGain(),panner=audioContext.createStereoPanner();source.connect(gain);gain.connect(panner);panner.connect(audioContext.destination);g={gain,panner};audioGraphs.set(el,g);el.volume=1;}
  g.gain.gain.value=clamp(volume,0,2);g.panner.pan.value=clamp(pan,-1,1);
 }catch{el.volume=clamp(volume,0,1);}
}
function updatePips(force){
  const active=new Set(),box=$('pipOverlays'),ratio=aspectRatio(state.aspect);
 state.layers.forEach((c,i)=>{
  const m=media.get(c.id);if(!m||pos<c.at||pos>=c.at+c.out-c.in||(m.kind!=='image'&&m.state!=='ready'))return;
  active.add(c.uid);let entry=pipPlayers.get(c.uid);
  if(!entry){const wrap=document.createElement('div'),el=document.createElement(m.kind==='image'?'img':'video');wrap.className='pip-item';if(m.kind!=='image'){el.playsInline=true;el.preload='auto';el.onloadedmetadata=()=>updatePreview(true);}el.src='media/'+m.id;wrap.append(el);box.append(wrap);entry={wrap,el};pipPlayers.set(c.uid,entry);}
  const {wrap,el}=entry,w=Math.min(c.scale,.9/ratio*(m.width/m.height)),h=w*ratio*m.height/m.width;
  Object.assign(wrap.style,{display:'block',left:(1-w)*c.x*100+'%',top:(1-h)*c.y*100+'%',width:w*100+'%',height:h*100+'%',opacity:c.opacity,zIndex:String(i+1)});
  if(m.kind!=='image'){
   if(el.readyState>=1&&(force||Math.abs(el.currentTime-(c.in+pos-c.at))>.18)){try{el.currentTime=c.in+pos-c.at;}catch{}}
   if(playing){audioLevel(el,c.volume);if(el.paused)el.play().catch(()=>{});}else el.pause();
  }
 });
 for(const [id,p] of pipPlayers){if(!active.has(id)){if(p.el.pause)p.el.pause();p.wrap.style.display='none';if(!state.layers.some(c=>c.uid===id)){p.wrap.remove();pipPlayers.delete(id);}}}
}
function updatePreview(force=false){
 const active=positions().filter(p=>pos>=p.at&&pos<p.end).slice(-2);
 const blend=active.length===2?clamp((pos-active[1].at)/Math.max(.001,active[1].overlap),0,1):1;
 let available=false, name='';
 [[video,image],[$('video2'),$('image2')]].forEach(([v,img],i)=>{
  const p=active[i],c=p?.c,m=c?media.get(c.id):null,key=m?c.uid+':'+m.state:'';
  let reload=force;
  if(key!==currentMedia[i]){
   v.pause();v.removeAttribute('src');v.load();img.removeAttribute('src');currentMedia[i]=key;
   v.classList.remove('visible');img.classList.remove('visible');
   if(m?.kind==='image'){img.src='media/'+m.id;img.classList.add('visible');}
   else if(m&&m.state==='ready'){v.src='media/'+m.id;v.classList.add('visible');}
   reload=true;
  }
  const ready=!!m&&(m.kind==='image'||m.state==='ready');
  if(!c||!m||!ready){v.pause();return;}
  available=true;name=m.name;
  const el=m.kind==='image'?img:v;
  el.style.objectFit=c.fit==='fill'?'cover':'contain';
  const progress=clamp((pos-p.at)/duration(c),0,1),motion=c.motion==='in'?1+.25*progress:c.motion==='out'?1.25-.25*progress:c.motion==='custom'?(c.zoomStart??1)+((c.zoomEnd??1.3)-(c.zoomStart??1))*progress:1;
  const type=c.transitionType||'fade',wipe=i===1&&['wipeleft','wiperight','circleopen','circleclose','smoothleft','smoothright','slideleft','slideright'].includes(type);
  const slide=wipe&&type.startsWith('slide')?' translateX('+((1-blend)*100*(type==='slideleft'?1:-1))+'%)':'';
  el.style.transform='rotate('+c.rotate+'deg) scale('+c.zoom*motion+')'+(c.flip!==((c.fx||'').split(',').includes('mirror'))?' scaleX(-1)':'')+slide;
  el.style.clipPath=wipe&&!type.startsWith('slide')?(type==='circleopen'||type==='circleclose'?'circle('+blend*75+'%)':type==='wiperight'||type==='smoothright'?'inset(0 0 0 '+(1-blend)*100+'%)':'inset(0 '+(1-blend)*100+'% 0 0)'):'none';
  el.style.filter=cssFilter(c);
  const fade=c.fade>0?Math.min(1,(pos-p.at)/c.fade,(p.end-pos)/c.fade):1;
  const gain=i===1?blend:1;
  el.style.opacity=String(clamp(fade*(wipe?1:gain),0,1));
  if(m.kind!=='image'){
   v.playbackRate=c.speed;v.volume=clamp(c.volume*(i===0&&active.length===2?1-blend:gain),0,1);
   const src=c.in+(pos-p.at)*c.speed;
   if(v.readyState>=1&&(reload||Math.abs(v.currentTime-src)>.18)){try{v.currentTime=src;}catch{}}
   if(playing&&v.paused)v.play().catch(()=>{});else if(!playing&&!v.paused)v.pause();
  }
 });
 $('emptyPlayer').style.display=available?'none':'flex';
 $('emptyPlayer').querySelector('strong').textContent=active.length&&!available?'Preparing preview':'Preview your edit';
 $('screen').setAttribute('aria-label',name||'Preview');
 updatePips(force);
 drawScopes(force);
 const overlay=state.texts.filter(t=>pos>=t.at&&pos<t.at+t.duration).map(t=>{
  const x=t.x??.5,bg='color-mix(in srgb, '+(t.boxColor||'#000000')+' '+(t.boxOpacity??.55)*100+'%, transparent)';
  return '<div class="overlay-text" style="top:'+t.y*100+'%;left:'+x*100+'%;transform:translateX(-'+x*100+'%);font-size:'+Math.max(10,$('screen').clientHeight*t.size)+'px;color:'+esc(t.color)+';background:'+(t.box===false?'transparent':bg)+';font-family:'+({bold:'Segoe UI',serif:'Georgia',mono:'Consolas'}[t.font]||'Segoe UI')+';font-weight:'+(t.font==='bold'?700:500)+';opacity:'+(t.animate?clamp(Math.min((pos-t.at)/.25,(t.at+t.duration-pos)/.25),0,1):1)+';text-shadow:'+(t.outline||t.shadow?'0 0 3px black,3px 3px 3px black':'none')+'">'+esc(t.text)+'</div>';
 }).join('');
 if($('overlays').innerHTML!==overlay)$('overlays').innerHTML=overlay;
 const activeAudio=new Set();
 state.audio.forEach(a=>{
  if(pos<a.at||pos>=a.at+a.out-a.in||!playing)return;
  const m=media.get(a.id);if(!m||m.state!=='ready')return;activeAudio.add(a.uid);
  let el=audioPlayers.get(a.uid);if(!el){el=new Audio('media/'+a.id);audioPlayers.set(a.uid,el);}
  const t=a.in+pos-a.at,d=a.out-a.in,local=pos-a.at,fade=Math.min(1,a.fadeIn?local/a.fadeIn:1,a.fadeOut?(d-local)/a.fadeOut:1);audioLevel(el,a.volume*clamp(fade,0,1),a.pan||0);
  if(el.readyState>=1&&(force||Math.abs(el.currentTime-t)>.18))el.currentTime=t;
  if(el.paused)el.play().catch(()=>{});
 });
 for(const [id,el] of audioPlayers){if(!activeAudio.has(id)){el.pause();if(!state.audio.some(a=>a.uid===id)){el.removeAttribute('src');audioPlayers.delete(id);}}}
}
video.addEventListener('loadedmetadata',()=>updatePreview(true));
$('video2').addEventListener('loadedmetadata',()=>updatePreview(true));
for(const el of [video,$('video2')])el.addEventListener('loadeddata',()=>drawScopes(true));
for(const el of [image,$('image2')])el.addEventListener('load',()=>drawScopes(true));
setInterval(()=>{if(scopeVisible)drawScopes();},500);
function pause(){playing=false;$('renderedPreview').pause();video.pause();$('video2').pause();for(const p of pipPlayers.values())if(p.el.pause)p.el.pause();for(const el of audioPlayers.values())el.pause();updateTransport();}
function togglePlay(){
 const rendered=$('renderedPreview');if(!rendered.hidden){if(rendered.paused)rendered.play().catch(()=>{});else rendered.pause();return;}
 if(playing){pause();return;}const end=Math.max(total(),...state.audio.map(c=>c.at+c.out-c.in),...state.texts.map(c=>c.at+c.duration),0);
 if(!end)return;if(loop){const [a,b]=loopBounds();if(pos<a||pos>=b-.02)pos=a;}else if(pos>=end-.02)pos=0;playing=true;lastTick=performance.now();updatePreview(true);updateTransport();
}
function tick(now){
 if(playing){
  const dt=Math.min(.1,(now-lastTick)/1000);lastTick=now;pos+=dt;
  const end=Math.max(total(),...state.audio.map(c=>c.at+c.out-c.in),...state.texts.map(c=>c.at+c.duration),0);
  if(loop){const [a,b]=loopBounds();if(b>a&&pos>=b){pos=a;updatePreview(true);}}
  else if(pos>=end){pos=end;pause();}updatePreview();updateTransport();
 }
 requestAnimationFrame(tick);
}
function aspectRatio(a){const [w,h]=(a||'16:9').split(':').map(Number);return w>0&&h>0?w/h:16/9;}
function refresh(){
 const aspect=state.aspect||'16:9';$('aspect').value=aspect;
 $('timelineFps').value=state.fps||60;
 document.documentElement.style.setProperty('--ratio',String(aspectRatio(aspect)));
 renderTimeline();renderInspector();renderLibrary();updatePreview(true);updateTransport();
}
function exportBody(overrides={}){
 const lines=[params({type:'settings',resolution:overrides.resolution||$('resolution').value,fps:overrides.fps||$('fps').value,quality:$('quality').value,encoder:$('encoder').value,aspect:state.aspect||'16:9'})];
 state.videos.forEach(c=>lines.push(params({type:'video',id:c.id,in:c.in,out:c.out,speed:c.speed,volume:c.volume,blur:c.blur?1:0,saturation:c.saturation??1,gamma:c.gamma??1,temperature:c.temperature||0,tint:c.tint||0,shadows:c.shadows||0,highlights:c.highlights||0,audioIn:c.audioIn||0,audioOut:c.audioOut||0,blurFrames:c.blurFrames||3,blurMode:c.blurMode||'optical',interpolation:c.interpolation||'off',shutter:c.shutter||180,oversample:c.oversample||4,flowResolution:c.flowResolution||'720',flowSearch:c.flowSearch||'balanced',motion:c.motion||'none',zoomStart:c.zoomStart??1,zoomEnd:c.zoomEnd??1.3,fx:c.fx||'',filter:c.filter,brightness:c.brightness,contrast:c.contrast,zoom:c.zoom,rotate:c.rotate,flip:c.flip?1:0,fit:c.fit,fade:c.fade,transition:c.transition||0,transitionType:c.transitionType||'fade'})));
 state.audio.forEach(c=>lines.push(params({type:'audio',id:c.id,in:c.in,out:c.out,at:c.at,volume:c.volume,pan:c.pan||0,fadeIn:c.fadeIn||0,fadeOut:c.fadeOut||0})));
 state.layers.forEach(c=>lines.push(params({type:'layer',id:c.id,in:c.in,out:c.out,at:c.at,scale:c.scale,x:c.x,y:c.y,opacity:c.opacity,volume:c.volume,key:c.key?1:0})));
 state.texts.forEach(c=>lines.push(params({type:'text',text:c.text,at:c.at,duration:c.duration,size:c.size,color:c.color,x:c.x??.5,y:c.y,font:c.font||'sans',box:c.box===false?0:1,boxColor:c.boxColor||'#000000',boxOpacity:c.boxOpacity??.55,outline:c.outline?1:0,shadow:c.shadow?1:0,animate:c.animate?1:0})));
 return lines.join('\n');
}
async function saveProject(){
 try{if(catalogId){await persistProject();toast('Project saved');return;}
  const r=await api('save',JSON.stringify(projectData()),true);if(!r.canceled){unsaved=false;toast('Project saved');}
 }catch(e){toast(e.message);}
}
async function restoreProject(p){
  if(p.version!==1||!Array.isArray(p.state?.videos)||!Array.isArray(p.media))throw Error('Unsupported project file.');
  pause();exitRenderedPreview();const mapping=new Map(),nextMedia=new Map();
  for(const old of p.media){const m=await api('register',params({path:old.path}));mapping.set(old.id,m.id);nextMedia.set(m.id,m);}
  const next=p.state;for(const c of [...next.videos,...(next.audio||[]),...(next.layers||[])]){if(!mapping.has(c.id))throw Error('A source file is missing.');c.id=mapping.get(c.id);}
  media=nextMedia;
  state={aspect:next.aspect||'16:9',fps:Math.min(240,Math.max(1,Number(next.fps)||60)),videos:next.videos,audio:next.audio||[],texts:next.texts||[],layers:next.layers||[],markers:next.markers||[]};selected=null;pos=0;history=[];future=[];
  $('projectName').value=p.name||'Untitled project';unsaved=false;$('projectName').previousElementSibling.style.background='#687080';refresh();toast('Project opened');
}
async function loadProject(){
 try{
  if(importing||jobId)return;
  await persistProject();const p=await api('load','');if(p.canceled)return;
  await restoreProject(p);catalogId=newCatalogId();revision=0;await persistProject();enterEditor();
 }catch(e){toast(e.message);}
}
async function startExport(){
 if(!state.videos.length){toast('Add a video or image first.');return;}
 pause();$('startExport').disabled=true;
 try{
  const r=await api('export',exportBody());if(r.canceled)return;
  jobId=r.id;$('exportProgress').hidden=false;$('cancelExport').hidden=false;$('startExport').hidden=true;$('closeExport').disabled=true;
  $('jobStatus').textContent='Starting export';$('progressBar').style.width='0%';
  const poll=async()=>{if(!jobId)return;try{
   const j=await api('job?id='+jobId);$('progressBar').style.width=j.progress+'%';$('jobStatus').textContent=j.status+' · '+Math.round(j.progress)+'%';
   if(j.done){jobId=null;$('cancelExport').hidden=true;$('closeExport').disabled=false;$('startExport').hidden=false;$('startExport').disabled=false;
    $('startExport').textContent='Export again';toast(j.status);return;}
   setTimeout(poll,700);
  }catch(e){$('jobStatus').textContent=e.message;setTimeout(poll,1500);}};
  poll();
 }catch(e){toast(e.message);}finally{$('startExport').disabled=false;}
}
function closeExport(){if(jobId)return;$('exportModal').hidden=true;$('exportProgress').hidden=true;$('startExport').textContent='Export MP4';}
function exitRenderedPreview(){
 const v=$('renderedPreview');if(!v||v.hidden)return;
 v.pause();v.hidden=true;v.removeAttribute('src');v.load();$('exitPreview').hidden=true;$('renderPreview').hidden=false;
}
async function renderPreview(){
 if(!state.videos.length){toast('Add a video or image first.');return;}
 pause();exitRenderedPreview();$('previewModal').hidden=false;$('closePreview').hidden=true;$('cancelPreview').hidden=false;
 $('previewBar').style.width='0%';$('previewStatus').textContent='Starting preview';
 try{
  const resolution=$('previewResolution').value;
   $('previewDescription').textContent='Motion processing can take a while. Rendering '+resolution+'p at '+(state.fps||60)+' fps.';
   const r=await api('preview',exportBody({resolution,fps:String(state.fps||60)}));jobId=r.id;
  const poll=async()=>{if(!jobId)return;try{
   const j=await api('job?id='+jobId);$('previewBar').style.width=j.progress+'%';$('previewStatus').textContent=j.status+' · '+Math.round(j.progress)+'%';
   if(j.done){const id=jobId;jobId=null;$('cancelPreview').hidden=true;$('closePreview').hidden=false;
    if(j.status==='Preview ready'){const v=$('renderedPreview');v.src='preview/'+id;v.hidden=false;$('exitPreview').hidden=false;$('renderPreview').hidden=true;$('previewModal').hidden=true;v.play().catch(()=>{});}
    return;
   }setTimeout(poll,700);
  }catch(e){$('previewStatus').textContent=e.message;setTimeout(poll,1500);}};
  poll();
 }catch(e){$('previewStatus').textContent=e.message;$('cancelPreview').hidden=true;$('closePreview').hidden=false;}
}
function init(){
 document.body.dataset.workspace='edit';
 $('homeButton').onclick=showHome;$('newProject').onclick=createProject;$('homeOpen').onclick=loadProject;
 $('returnEditor').onclick=enterEditor;$('projectSearch').oninput=showCards;showHome();
 document.querySelectorAll('[data-workspace]').forEach(b=>b.onclick=()=>setWorkspace(b.dataset.workspace));
 $('guides').onclick=()=>{guides=!guides;$('frameGuides').hidden=!guides;$('guides').classList.toggle('active',guides);};
 $('scopes').onclick=()=>setScopes(!scopeVisible);$('hideScopes').onclick=()=>setScopes(false);
 $('scopeType').onchange=()=>{lastScope=0;drawScopes();};
 $('shortcutHelp').onclick=()=>{$('helpModal').hidden=false;};
 $('closeHelp').onclick=()=>{$('helpModal').hidden=true;};
 $('fitTimeline').onclick=()=>{const width=$('timelineScroll').clientWidth-120;scale=clamp(Math.floor(width/Math.max(1,total())),15,150);$('zoom').value=scale;renderTimeline();$('timelineScroll').scrollLeft=0;};
 $('renderPreview').onclick=renderPreview;$('exitPreview').onclick=exitRenderedPreview;
 $('closePreview').onclick=()=>{$('previewModal').hidden=true;};
 $('cancelPreview').onclick=async()=>{if(jobId){try{await api('cancel',params({id:jobId}));$('previewStatus').textContent='Canceling…';}catch(e){toast(e.message);}}};
 $('mediaInput').onchange=e=>{const files=[...e.target.files];e.target.value='';uploadFiles(files);};
 document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();});
 document.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();uploadFiles([...e.dataTransfer.files]);}});
 const tools=[['undo','Undo','Ctrl+Z',undo],['redo','Redo','Ctrl+Y',redo],['split','Split','Ctrl+B',split],['delete','Delete','Delete',removeSelected],['copy','Copy','Ctrl+C',copyClip],['marker','Marker','M',addMarker],['loop','Loop','L',()=>{loop=!loop;$('tool-loop').classList.toggle('active',loop);}],['snap','Snap','N',()=>{snapping=!snapping;$('tool-snap').classList.toggle('active',snapping);}]];
 $('timelineTools').innerHTML=tools.map(([n,label,key],i)=>(i===2?'<span class="tool-sep"></span>':'')+'<button class="tool" id="tool-'+n+'" title="'+key+'">'+icon(n)+'<span class="tool-label">'+label+'</span></button>').join('');
 tools.forEach(([n,, ,fn])=>$('tool-'+n).onclick=fn);
 $('tool-snap').classList.add('active');
  $('play').onclick=togglePlay;$('back').onclick=()=>{exitRenderedPreview();pause();setPos(pos-1/(state.fps||60));};$('forward').onclick=()=>{exitRenderedPreview();pause();setPos(pos+1/(state.fps||60));};
 $('timelineFps').onchange=e=>{const n=Math.min(240,Math.max(1,Math.round(Number(e.target.value)||60)));remember();state.fps=n;e.target.value=n;$('fps').value=n;dirty();};
 $('zoom').oninput=e=>{scale=Number(e.target.value);renderTimeline();};
 $('aspect').onchange=e=>{remember();state.aspect=e.target.value;refresh();};
 $('save').onclick=saveProject;$('load').onclick=loadProject;
 $('projectName').oninput=dirty;
 $('export').onclick=()=>{if(!state.videos.length){toast('Add a video or image first.');return;}$('fps').value=state.fps||60;$('exportModal').hidden=false;};
 $('closeExport').onclick=closeExport;$('startExport').onclick=startExport;
 $('cancelExport').onclick=async()=>{if(jobId){try{await api('cancel',params({id:jobId}));$('jobStatus').textContent='Canceling…';}catch(e){toast(e.message);}}};
 $('quit').onclick=async()=>{if(jobId||importing){toast('Finish the current operation before closing.');return;}
  try{await persistProject();await api('quit','');unsaved=false;pause();document.body.innerHTML='<div style="margin:auto;text-align:center"><h2>Studio closed</h2><p>You can close this window.</p></div>';window.close();}catch(e){toast(e.message);}
 };
 let resizing=false;
 $('divider').onpointerdown=e=>{e.preventDefault();resizing=true;};
 document.addEventListener('pointermove',e=>{if(resizing){const h=clamp(window.innerHeight-e.clientY,175,window.innerHeight*.55);document.documentElement.style.setProperty('--timeline',h+'px');}});
 document.addEventListener('pointerup',()=>{resizing=false;});
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!$('helpModal').hidden){$('helpModal').hidden=true;return;}
  if(!$('homeScreen').hidden||e.target.matches('input,textarea,select')||!$('exportModal').hidden||!$('previewModal').hidden||!$('helpModal').hidden)return;
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&['1','2','3','4'].includes(e.key)){e.preventDefault();setWorkspace(['media','cut','edit','color'][Number(e.key)-1]);return;}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='b'){e.preventDefault();split();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();saveProject();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='c'){e.preventDefault();copyClip();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='v'){e.preventDefault();pasteClip();}
  else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='d'){e.preventDefault();copyClip();pasteClip();}
  else if(e.code==='Space'){e.preventDefault();togglePlay();}
  else if(!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='m'){e.preventDefault();addMarker();}
  else if(!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='l'){$('tool-loop').click();}
  else if(!e.ctrlKey&&!e.metaKey&&e.key.toLowerCase()==='n'){$('tool-snap').click();}
  else if(e.key==='['||e.key===']'){e.preventDefault();jumpMarker(e.key===']'?1:-1);}
  else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removeSelected();}
   else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();pause();setPos(pos+(e.key==='ArrowLeft'?-1:1)/(state.fps||60));}
 });
 window.addEventListener('resize',()=>renderTimeline());
 renderCategories();refresh();requestAnimationFrame(tick);
 const heartbeat=()=>fetch('api/heartbeat').catch(()=>{});heartbeat();setInterval(heartbeat,5000);
 window.addEventListener('beforeunload',e=>{if(unsaved||jobId){e.preventDefault();e.returnValue='';}});
 window.addEventListener('pagehide',()=>navigator.sendBeacon('api/disconnect',''));
 setInterval(async()=>{try{
  const list=await api('status');let changed=false;
  for(const m of list){const old=media.get(m.id);if(old&&old.state!==m.state){media.set(m.id,m);changed=true;}}
  if(changed){renderLibrary();renderTimeline();updatePreview(true);if(catalogId&&state.videos[0])dirty();}
 }catch{}},1800);
}
init();





