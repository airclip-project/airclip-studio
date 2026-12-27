'use strict';
const $=id=>document.getElementById(id),tool=document.body.dataset.tool;
const canvas=$('preview'),ctx=canvas.getContext('2d'),status=$('status');
let image=null,rotation=0,audio=null,audioUrl=null;
const label=(name,html)=>'<label>'+name+html+'</label>';
const select=(id,items)=>'<select id="'+id+'">'+items.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select>';
const range=(id,min,max,value,step=1)=>'<input type="range" id="'+id+'" min="'+min+'" max="'+max+'" value="'+value+'" step="'+step+'">';
const ratios=[['original','Original'],['1:1','Square · 1:1'],['16:9','Landscape · 16:9'],['9:16','Vertical · 9:16'],['4:5','Portrait · 4:5'],['4:3','Classic · 4:3']];
const file=type=>label('Open file','<input id="file" type="file" accept="'+type+'">');
function download(blob,name){if(!blob){status.textContent='Could not create file.';return;}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent='Download ready.';}
function dimensions(){
 const ratio=$('ratio').value,base=Number($('size').value);
 let r=ratio==='original'?(image?image.width/image.height:16/9):ratio.split(':').map(Number).reduce((a,b)=>a/b);
 if(image&&rotation%180&&ratio==='original')r=1/r;
 return r>=1?[base,Math.max(1,Math.round(base/r))]:[Math.max(1,Math.round(base*r)),base];
}
function draw(){
 if(tool==='audio')return;
 const [w,h]=dimensions();canvas.width=w;canvas.height=h;
 if(tool==='photo'){
  if(!image){ctx.fillStyle='#25333d';ctx.fillRect(0,0,w,h);ctx.fillStyle='#adbec8';ctx.font=Math.round(w/30)+'px sans-serif';ctx.textAlign='center';ctx.fillText('Open a photo to begin',w/2,h/2);return;}
  ctx.save();ctx.translate(w/2,h/2);ctx.rotate(rotation*Math.PI/180);
  const sideways=rotation%180!==0,scale=Math.max((sideways?h:w)/image.width,(sideways?w:h)/image.height);
  ctx.filter='brightness('+$('bright').value+'%) contrast('+$('contrast').value+'%) saturate('+$('sat').value+'%)';
  ctx.drawImage(image,-image.width*scale/2,-image.height*scale/2,image.width*scale,image.height*scale);ctx.restore();
 }else{
  ctx.fillStyle=$('bg').value;ctx.fillRect(0,0,w,h);
  if(image){const s=Math.max(w/image.width,h/image.height);ctx.globalAlpha=.6;ctx.drawImage(image,(w-image.width*s)/2,(h-image.height*s)/2,image.width*s,image.height*s);ctx.globalAlpha=1;}
  const text=$('headline').value.split('\n'),font=Math.min(w/Math.max(5,...text.map(t=>t.length)) * 1.65,h/(text.length*1.6));
  ctx.fillStyle=$('ink').value;ctx.font='bold '+font+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
  text.forEach((t,i)=>ctx.fillText(t,w/2,h/2+(i-(text.length-1)/2)*font*1.2,w*.9));
 }
}
async function loadImage(e){const f=e.target.files[0];if(!f)return;try{const next=await createImageBitmap(f);image?.close();image=next;rotation=0;draw();status.textContent='Photo loaded locally.';}catch{status.textContent='This image format could not be opened.';}}
function imageControls(){
 const photo=tool==='photo';
 $('description').textContent=photo?'Adjust and crop a photo, then download a PNG.':'Create a poster with text, colors and an optional background photo.';
 $('controls').innerHTML=file('image/*')+label('Aspect ratio',select('ratio',ratios))+label('Longest side',select('size',[['1080','1080 px'],['2048','2048 px'],['4096','4096 px']]))+
 (photo?label('Brightness',range('bright',25,175,100))+label('Contrast',range('contrast',25,175,100))+label('Saturation',range('sat',0,200,100))+'<button class="outline" id="rotate">Rotate 90°</button><button class="outline" id="reset">Reset adjustments</button>':
 label('Poster text','<textarea id="headline" rows="3">Create something</textarea>')+label('Background','<input id="bg" type="color" value="#24495a">')+label('Text color','<input id="ink" type="color" value="#ffffff">'))+
 '<button class="primary" id="save">Download PNG</button>';
 if(!photo)$('ratio').value='1:1';
 $('file').onchange=loadImage;
 $('controls').addEventListener('input',e=>{if(e.target.id!=='file')draw();});
 if(photo){$('rotate').onclick=()=>{rotation=(rotation+90)%360;draw();};$('reset').onclick=()=>{rotation=0;for(const id of ['bright','contrast','sat'])$(id).value=100;draw();};}
 $('save').onclick=()=>{if(photo&&!image){status.textContent='Open a photo first.';return;}canvas.toBlob(b=>download(b,photo?'AirPhoto.png':'AirDesign.png'),'image/png');};draw();
}
function waveform(){
 canvas.width=800;canvas.height=260;ctx.fillStyle='#1b2832';ctx.fillRect(0,0,800,260);if(!audio)return;
 const data=audio.getChannelData(0),step=Math.max(1,Math.floor(data.length/800));ctx.strokeStyle='#a1dce4';ctx.beginPath();
 for(let x=0;x<800;x++){let peak=0;for(let i=x*step;i<Math.min(data.length,(x+1)*step);i++)peak=Math.max(peak,Math.abs(data[i]));ctx.moveTo(x,130-peak*120);ctx.lineTo(x,130+peak*120);}ctx.stroke();
}
function wav(channels,rate){
 const n=channels[0].length,c=channels.length,b=new ArrayBuffer(44+n*c*2),v=new DataView(b);
 const str=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
 str(0,'RIFF');v.setUint32(4,36+n*c*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,c,true);v.setUint32(24,rate,true);v.setUint32(28,rate*c*2,true);v.setUint16(32,c*2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,n*c*2,true);
 let o=44;for(let i=0;i<n;i++)for(let j=0;j<c;j++){const s=Math.max(-1,Math.min(1,channels[j][i]));v.setInt16(o,s<0?s*32768:s*32767,true);o+=2;}return new Blob([b],{type:'audio/wav'});
}
function audioControls(){
 $('description').textContent='Trim a sound and adjust its volume. Export as a WAV file.';
 $('controls').innerHTML=file('audio/*')+label('Start (seconds)','<input id="start" type="number" min="0" step=".01" value="0">')+label('End (seconds)','<input id="end" type="number" min="0" step=".01" value="0">')+label('Volume (%)',range('volume',0,200,100))+'<button class="primary" id="save">Download WAV</button>';
 $('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(f.size>100*1024*1024){status.textContent='Choose an audio file under 100 MB.';return;}let ac;try{ac=new AudioContext();audio=await ac.decodeAudioData(await f.arrayBuffer());$('end').value=audio.duration.toFixed(2);$('start').value=0;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=URL.createObjectURL(f);$('audioPreview').src=audioUrl;$('audioPreview').hidden=false;waveform();status.textContent='Audio loaded locally.';}catch{status.textContent='Could not decode audio.';}finally{ac?.close();}};
 $('save').onclick=()=>{if(!audio){status.textContent='Open audio first.';return;}const a=Number($('start').value),b=Number($('end').value),r=audio.sampleRate,g=Number($('volume').value)/100;if(a<0||b<=a||b>audio.duration+.01){status.textContent='Choose a valid trim range.';return;}const channels=Array.from({length:Math.min(2,audio.numberOfChannels)},(_,c)=>audio.getChannelData(c).slice(Math.floor(a*r),Math.floor(b*r)).map(x=>x*g));download(wav(channels,r),'AirAudio.wav');};
 waveform();
}
if(tool==='audio')audioControls();else imageControls();
