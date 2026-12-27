#![cfg_attr(target_os="windows", windows_subsystem="windows")]
use std::{collections::HashMap, ffi::c_void, fs::{self,File}, io::{Read,Write,BufRead,BufReader,Seek,SeekFrom}, net::{TcpListener,TcpStream}, os::windows::{ffi::OsStrExt,process::CommandExt}, path::{Path,PathBuf}, process::{Command,Stdio}, sync::{Arc,Mutex,atomic::{AtomicBool,AtomicU64,Ordering}}, thread, time::{Duration,SystemTime,UNIX_EPOCH}};
type H=*mut c_void;
type W=*const u16;
#[repr(C)] struct Ofn { size:u32,owner:H,inst:H,filter:W,custom:*mut u16,maxcustom:u32,index:u32,file:*mut u16,maxfile:u32,title:*mut u16,maxtitle:u32,initial:W,caption:W,flags:u32,offset:u16,ext:u16,defext:W,data:isize,hook:H,template:W,reserved:H,reserved2:u32,flags2:u32 }
#[link(name="comdlg32")] extern "system" { fn GetOpenFileNameW(o:*mut Ofn)->i32; fn GetSaveFileNameW(o:*mut Ofn)->i32; }
#[link(name="shell32")] extern "system" { fn ShellExecuteW(h:H,op:W,file:W,params:W,dir:W,show:i32)->H; }
#[link(name="bcrypt")] extern "system" { fn BCryptGenRandom(alg:H,buf:*mut u8,len:u32,flags:u32)->i32; }
fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
fn null()->H{std::ptr::null_mut()}
fn uid()->String { let mut b=[0u8;16]; unsafe{BCryptGenRandom(null(),b.as_mut_ptr(),16,2);} b.iter().map(|x|format!("{x:02x}")).collect() }
fn dialog(mode:&str)->Vec<PathBuf> {
 let save=mode=="save"||mode=="export"||mode=="srt-save"; let mut buf=vec![0u16;65536];
 let initial=if mode=="save" {"Untitled.airclip"} else if mode=="export" {"Video.mp4"} else if mode=="srt-save" {"Captions.srt"} else {""};
 let init=wide(initial);buf[..init.len()].copy_from_slice(&init);
 let filter=wide(if mode=="media" {"Media files\0*.mp4;*.mkv;*.mov;*.avi;*.webm;*.m4v;*.ts;*.mp3;*.wav;*.m4a;*.ogg;*.png;*.jpg;*.jpeg;*.webp\0All files\0*.*\0"} else if mode=="export" {"MP4 video\0*.mp4\0"} else if mode.starts_with("srt") {"SubRip captions\0*.srt\0"} else {"AirClip projects\0*.airclip;*.cfstudio\0"});
 let ext=wide(if mode=="export" {"mp4"} else if mode.starts_with("srt") {"srt"} else {"airclip"});
 let mut o:Ofn=unsafe{std::mem::zeroed()}; o.size=std::mem::size_of::<Ofn>() as u32; o.file=buf.as_mut_ptr();o.maxfile=buf.len() as u32;o.filter=filter.as_ptr();o.defext=ext.as_ptr();
 o.flags=0x80000|0x800|0x8|if save{2}else{0x1000}|if mode=="media"{0x200} else{0};
 // Explorer-style multi-select returns a directory followed by filenames.
 let ok=unsafe{if save{GetSaveFileNameW(&mut o)}else{GetOpenFileNameW(&mut o)}};
 if ok==0{return vec![]}
 let parts:Vec<String>=buf.split(|x|*x==0).take_while(|x|!x.is_empty()).map(String::from_utf16_lossy).collect();
 if parts.len()<=1 {parts.into_iter().map(PathBuf::from).collect()} else {parts[1..].iter().map(|s|Path::new(&parts[0]).join(s)).collect()}
}
fn json(s:&str)->String {let mut r=String::from("\"");for c in s.chars(){match c{'"'=>r.push_str("\\\""),'\\'=>r.push_str("\\\\"),'\n'=>r.push_str("\\n"),'\r'=>r.push_str("\\r"),'\t'=>r.push_str("\\t"),c if c<' '=>r.push_str(&format!("\\u{:04x}",c as u32)),c=>r.push(c)}}r.push('"');r}
fn decode(s:&str)->String {let b=s.as_bytes();let mut out=Vec::new();let mut i=0;while i<b.len(){if b[i]==b'%'&&i+2<b.len(){if let Ok(hex)=std::str::from_utf8(&b[i+1..i+3]){if let Ok(v)=u8::from_str_radix(hex,16){out.push(v);i+=3;continue}}}out.push(if b[i]==b'+'{b' '}else{b[i]});i+=1;}String::from_utf8_lossy(&out).into_owned()}
fn form(s:&str)->HashMap<String,String>{s.split('&').filter_map(|p|p.split_once('=')).map(|(k,v)|(decode(k),decode(v))).collect()}
fn val<'a>(m:&'a HashMap<String,String>,k:&str)->&'a str{m.get(k).map(String::as_str).unwrap_or("")}
fn num(m:&HashMap<String,String>,k:&str,default:f64,min:f64,max:f64)->f64{val(m,k).parse::<f64>().ok().filter(|v|v.is_finite()).unwrap_or(default).clamp(min,max)}
fn hidden(name:&str)->Command{let mut c=Command::new(root().join("tools").join(format!("{name}.exe")));c.creation_flags(0x08000000);c}
fn root()->PathBuf{std::env::current_exe().unwrap().parent().unwrap().to_path_buf()}
#[derive(Clone)] struct Media {id:String,path:PathBuf,duration:f64,width:u32,height:u32,audio:bool,kind:String,preview:PathBuf,thumb:PathBuf,state:Arc<Mutex<String>>,peaks:Arc<Mutex<Vec<f32>>>}
impl Media {fn json(&self)->String{let peaks=self.peaks.lock().unwrap().iter().map(|n|format!("{n:.3}")).collect::<Vec<_>>().join(",");format!("{{\"id\":{},\"path\":{},\"name\":{},\"duration\":{:.4},\"width\":{},\"height\":{},\"audio\":{},\"kind\":{},\"state\":{},\"peaks\":[{peaks}]}}",json(&self.id),json(&self.path.to_string_lossy()),json(&self.path.file_name().unwrap_or_default().to_string_lossy()),self.duration,self.width,self.height,self.audio,json(&self.kind),json(&self.state.lock().unwrap()))}}
fn waveform(path:&Path,duration:f64)->Vec<f32>{
 if duration>1800.{return vec![]}
 let Ok(mut child)=hidden("ffmpeg").args(["-v","error","-i"]).arg(path).args(["-vn","-ac","1","-ar","8000","-f","s16le","pipe:1"]).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else{return vec![]};
 let mut out=child.stdout.take().unwrap();let mut peaks=vec![0f32;160];let mut buf=[0u8;8192];let mut sample=0usize;let mut carry=None;let expected=(duration*8000.).max(1.) as usize;
 loop{let Ok(n)=out.read(&mut buf)else{break};if n==0{break}for &byte in &buf[..n]{if let Some(lo)=carry.take(){let v=i16::from_le_bytes([lo,byte]) as f32/32768.;let bin=(sample*160/expected).min(159);peaks[bin]=peaks[bin].max(v.abs());sample+=1;}else{carry=Some(byte);}}}
 let _=child.wait();peaks
}
struct Job {progress:AtomicU64,status:Mutex<String>,cancel:AtomicBool,done:AtomicBool}
struct Upload {path:PathBuf,expected:u64,received:u64}
struct App {token:String,cache:PathBuf,media:Mutex<HashMap<String,Media>>,uploads:Mutex<HashMap<String,Upload>>,jobs:Mutex<HashMap<String,Arc<Job>>>,quit:AtomicBool,workers:Mutex<()>,disconnected:AtomicU64}
fn now()->u64{SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs()}
fn project_dir()->PathBuf {
 #[cfg(studio_test)] let base=std::env::var_os("CF_TEST_MEDIA").or_else(||std::env::var_os("LOCALAPPDATA"));
 #[cfg(not(studio_test))] let base=std::env::var_os("LOCALAPPDATA");
 base.map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("AirClip").join("Projects")
}
fn project_id(id:&str)->bool {id.len()==32&&id.bytes().all(|b|b.is_ascii_hexdigit())}
fn project_list()->String {
 let mut rows=Vec::new();
 if let Ok(entries)=fs::read_dir(project_dir()) {
  for entry in entries.flatten() {
   let path=entry.path();
   if path.extension().and_then(|x|x.to_str())!=Some("meta"){continue}
   let id=path.file_stem().and_then(|x|x.to_str()).unwrap_or("");
   if !project_id(id)||!project_dir().join(format!("{id}.airclip")).exists(){continue}
   if let Ok(meta)=fs::read_to_string(&path) {
    let (stamp,name)=meta.split_once('\n').unwrap_or(("0","Untitled project"));
    let stamp=stamp.parse::<u64>().unwrap_or(0);
    let cover=project_dir().join(format!("{id}.jpg")).is_file();
    rows.push((stamp,format!("{{\"id\":{},\"name\":{},\"modified\":{stamp},\"cover\":{cover}}}",json(id),json(name))));
   }
  }
 }
 rows.sort_by(|a,b|b.0.cmp(&a.0));
 format!("[{}]",rows.into_iter().map(|r|r.1).collect::<Vec<_>>().join(","))
}
fn probe(path:&Path)->Result<(f64,u32,u32,bool,String),String>{
 let o=hidden("ffprobe").args(["-v","error","-show_entries","format=duration:stream=codec_type,width,height","-of","default=nw=1"]).arg(path).output().map_err(|e|e.to_string())?;
 if !o.status.success(){return Err("Unsupported media file.".into())}
 let s=String::from_utf8_lossy(&o.stdout);let mut dur:f64=0.;let mut w=0;let mut h=0;let mut audio=false;
 for line in s.lines(){if let Some(v)=line.strip_prefix("duration="){dur=v.parse().unwrap_or(0.);} if line=="codec_type=audio"{audio=true} if let Some(v)=line.strip_prefix("width="){if w==0{w=v.parse().unwrap_or(0)}} if let Some(v)=line.strip_prefix("height="){if h==0{h=v.parse().unwrap_or(0)}}}
 let ext=path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
 let image=["png","jpg","jpeg","webp","bmp"].contains(&ext.as_str());
 let kind=if image{"image"}else if w>0&&h>0{"video"}else if audio{"audio"}else{return Err("No playable stream found.".into())};
 if image{dur=5.;} if !dur.is_finite()||dur<=0.{return Err("Could not read media duration.".into())}
 Ok((dur,w,h,audio,kind.into()))
}
fn register(app:&Arc<App>,path:PathBuf)->Result<Media,String>{
 if !path.is_file(){return Err("File not found.".into())}
 if let Some(m)=app.media.lock().unwrap().values().find(|m|m.path==path).cloned(){return Ok(m)}
 let (duration,width,height,audio,kind)=probe(&path)?;let id=uid();
 let m=Media{id:id.clone(),path,duration,width,height,audio,kind,preview:app.cache.join(format!("{id}.mp4")),thumb:app.cache.join(format!("{id}.jpg")),state:Arc::new(Mutex::new("processing".into())),peaks:Arc::new(Mutex::new(vec![]))};
 app.media.lock().unwrap().insert(id,m.clone());
 let item=m.clone();let a=app.clone();thread::spawn(move||{
  let _permit=a.workers.lock().unwrap();
  if item.kind!="audio" {let _=hidden("ffmpeg").args(["-v","error","-y","-ss","0","-i"]).arg(&item.path).args(["-frames:v","1","-vf","scale=240:-2","-threads","1"]).arg(&item.thumb).stdout(Stdio::null()).stderr(Stdio::null()).status();}
  let result=if item.kind=="image" {Ok(())} else {
   let mut c=hidden("ffmpeg");c.args(["-v","error","-y","-threads","2","-i"]).arg(&item.path);
   if item.kind=="audio" {c.args(["-vn","-c:a","aac","-b:a","96k","-f","mp4"]);} else {c.args(["-filter_threads","1","-vf","scale=640:360:force_original_aspect_ratio=decrease:force_divisible_by=2","-r","30","-c:v","libx264","-preset","ultrafast","-crf","25","-threads","2","-c:a","aac","-b:a","96k","-movflags","+faststart"]);}
   c.arg(&item.preview).stdout(Stdio::null()).stderr(Stdio::null()).status().map_err(|_|()).and_then(|s|if s.success(){Ok(())}else{Err(())})
  };
  if item.audio&&result.is_ok(){*item.peaks.lock().unwrap()=waveform(&item.path,item.duration);}
  *item.state.lock().unwrap()=if item.kind=="image"||result.is_ok()&&item.preview.exists(){"ready"}else{"error"}.into();
 }); Ok(m)
}
fn respond(s:&mut TcpStream,code:u16,typ:&str,body:&[u8]) {let _=write!(s,"HTTP/1.1 {code} {}\r\nContent-Type: {typ}\r\nContent-Length: {}\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",if code==200{"OK"}else{"Error"},body.len());let _=s.write_all(body);}
fn reply(s:&mut TcpStream,body:String){respond(s,200,"application/json",body.as_bytes())}
fn fail(s:&mut TcpStream,e:&str){respond(s,400,"application/json",format!("{{\"error\":{}}}",json(e)).as_bytes())}
fn serve_file(s:&mut TcpStream,p:&Path,typ:&str,range:Option<&String>){
 let Ok(mut f)=File::open(p) else {respond(s,404,"text/plain",b"Not ready");return};let len=f.metadata().map(|m|m.len()).unwrap_or(0);
 let (mut start,mut end)=(0,len.saturating_sub(1));let mut partial=false;
 if let Some(r)=range.and_then(|r|r.strip_prefix("bytes=")).and_then(|r|r.split(',').next()).and_then(|r|r.split_once('-')){
  if let Ok(n)=r.0.parse::<u64>() {start=n;end=r.1.parse::<u64>().unwrap_or(end).min(end);partial=true;} else if let Ok(n)=r.1.parse::<u64>(){start=len.saturating_sub(n);partial=true;}
 }
 if start>=len||end<start {let _=write!(s,"HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{len}\r\nConnection: close\r\n\r\n");return}
 let count=end-start+1;let _=write!(s,"HTTP/1.1 {}\r\nContent-Type: {typ}\r\nContent-Length: {count}\r\nAccept-Ranges: bytes\r\n",if partial{"206 Partial Content"}else{"200 OK"});
 if partial{let _=write!(s,"Content-Range: bytes {start}-{end}/{len}\r\n");}
 let _=write!(s,"Cache-Control: private, max-age=60\r\nConnection: close\r\n\r\n");
 if f.seek(SeekFrom::Start(start)).is_err(){return}
 let mut limited=f.take(count);let mut buf=[0u8;65536];
 loop{let Ok(n)=limited.read(&mut buf)else{break};if n==0||s.write_all(&buf[..n]).is_err(){break}}
}
fn receive_media(stream:&mut TcpStream,reader:BufReader<TcpStream>,app:&Arc<App>,name:&str,len:u64){
 if len==0||len>100*1024*1024*1024{fail(stream,"Invalid file size.");return}
 let clean=name.chars().filter(|c|!c.is_control()&&!"<>:\"/\\|?*".contains(*c)).collect::<String>();
 let clean=clean.trim().trim_end_matches('.');let path=Path::new(clean);
 let ext=path.extension().unwrap_or_default().to_string_lossy().to_lowercase();
 if clean.is_empty()||!["mp4","mkv","mov","avi","webm","m4v","ts","mp3","wav","m4a","ogg","flac","aac","png","jpg","jpeg","webp","bmp"].contains(&ext.as_str()){
  fail(stream,"Unsupported file type.");return
 }
 #[cfg(studio_test)] let local=std::env::var_os("CF_TEST_MEDIA").or_else(||std::env::var_os("LOCALAPPDATA"));
 #[cfg(not(studio_test))] let local=std::env::var_os("LOCALAPPDATA");
 let Some(local)=local else{fail(stream,"Local media folder is unavailable.");return};
 let dir=PathBuf::from(local).join("AirClip").join("Media").join(uid());
 if let Err(e)=fs::create_dir_all(&dir){fail(stream,&e.to_string());return}
 let dest=dir.join(clean);
 let result=(||->Result<Media,String>{
  let mut f=File::create(&dest).map_err(|e|e.to_string())?;
  let count=std::io::copy(&mut reader.take(len),&mut f).map_err(|e|e.to_string())?;
  drop(f);if count!=len{return Err("The file transfer was interrupted.".into())}
  register(app,dest.clone())
 })();
 match result{Ok(m)=>reply(stream,m.json()),Err(e)=>{let _=fs::remove_file(&dest);let _=fs::remove_dir(&dir);fail(stream,&e);}}
}
fn start_upload(stream:&mut TcpStream,app:&Arc<App>,name:&str,size:u64){
 if app.uploads.lock().unwrap().len()>=32{fail(stream,"Too many unfinished imports. Restart AirClip and try again.");return}
 if size==0||size>100*1024*1024*1024{fail(stream,"Invalid file size.");return}
 let clean=name.chars().filter(|c|!c.is_control()&&!"<>:\"/\\|?*".contains(*c)).collect::<String>();
 let clean=clean.trim().trim_end_matches('.');
 let ext=Path::new(clean).extension().unwrap_or_default().to_string_lossy().to_lowercase();
 if clean.is_empty()||!["mp4","mkv","mov","avi","webm","m4v","ts","mp3","wav","m4a","ogg","flac","aac","png","jpg","jpeg","webp","bmp"].contains(&ext.as_str()){fail(stream,"Unsupported file type.");return}
 #[cfg(studio_test)] let local=std::env::var_os("CF_TEST_MEDIA").or_else(||std::env::var_os("LOCALAPPDATA"));
 #[cfg(not(studio_test))] let local=std::env::var_os("LOCALAPPDATA");
 let Some(local)=local else{fail(stream,"Local media folder unavailable.");return};
 let id=uid();let dir=PathBuf::from(local).join("AirClip").join("Media").join(&id);
 if let Err(e)=fs::create_dir_all(&dir){fail(stream,&format!("Could not create media folder. {e}"));return}
 let path=dir.join(clean);
 if let Err(e)=File::create(&path){let _=fs::remove_dir(&dir);fail(stream,&format!("Could not create media file. {e}"));return}
 app.uploads.lock().unwrap().insert(id.clone(),Upload{path,expected:size,received:0});
 reply(stream,format!("{{\"id\":{}}}",json(&id)));
}
fn upload_chunk(stream:&mut TcpStream,mut reader:BufReader<TcpStream>,app:&Arc<App>,id:&str,offset:u64,len:u64){
 if len==0||len>4*1024*1024{fail(stream,"Invalid upload chunk.");return}
 let mut buf=vec![0u8;len as usize];if reader.read_exact(&mut buf).is_err(){
  fail(stream,"Upload interrupted.");return
 }
 let mut uploads=app.uploads.lock().unwrap();let Some(u)=uploads.get_mut(id)else{fail(stream,"Unknown upload.");return};
 if u.received!=offset||offset+len>u.expected{fail(stream,"Invalid upload position.");return}
 let result=(||->std::io::Result<()>{use std::fs::OpenOptions;let mut f=OpenOptions::new().write(true).open(&u.path)?;f.seek(SeekFrom::Start(offset))?;f.write_all(&buf)})();
 if let Err(e)=result{fail(stream,&format!("Could not write media. {e}"));return}
 u.received+=len;
 reply(stream,format!("{{\"received\":{}}}",u.received));
}
fn finish_upload(stream:&mut TcpStream,app:&Arc<App>,id:&str,abort:bool){
 let Some(u)=app.uploads.lock().unwrap().remove(id)else{fail(stream,"Unknown upload.");return};
 if abort||u.received!=u.expected{let _=fs::remove_file(&u.path);if let Some(d)=u.path.parent(){let _=fs::remove_dir(d);}if abort{reply(stream,"{}".into());}else{fail(stream,"Upload incomplete.");}return}
 match register(app,u.path.clone()){Ok(m)=>reply(stream,m.json()),Err(e)=>{let _=fs::remove_file(&u.path);if let Some(d)=u.path.parent(){let _=fs::remove_dir(d);}fail(stream,&e);}}
}
#[link(name="kernel32")] extern "system" {fn MoveFileExW(a:W,b:W,flags:u32)->i32;}
fn pw(p:&Path)->Vec<u16>{p.as_os_str().encode_wide().chain(Some(0)).collect()}
fn export_dialog()->Vec<PathBuf>{
 #[cfg(studio_test)] {return std::env::var_os("CF_TEST_EXPORT").map(PathBuf::from).into_iter().collect();}
 #[cfg(not(studio_test))] {dialog("export")}
}
fn run_ff(mut c:Command,dir:&Path,job:&Job,base:u64,span:u64,duration:f64)->Result<(),String>{
 let progress=dir.join("progress.txt");let log=dir.join("error.txt");
 let _=fs::remove_file(&progress);
 let err=File::create(&log).map_err(|e|e.to_string())?;
 c.current_dir(dir).args(["-hide_banner","-nostdin","-loglevel","error","-nostats","-progress"]).arg(&progress).stdout(Stdio::null()).stderr(Stdio::from(err));
 let mut p=c.spawn().map_err(|e|format!("Could not start FFmpeg. {e}"))?;
 loop {
  if job.cancel.load(Ordering::SeqCst){let _=p.kill();let _=p.wait();return Err("Export canceled.".into())}
  if let Ok(t)=fs::read_to_string(&progress){if let Some(us)=t.lines().filter_map(|l|l.strip_prefix("out_time_us=")).filter_map(|s|s.parse::<f64>().ok()).last(){job.progress.store(base+((us/1e6/duration).clamp(0.,0.99)*span as f64) as u64,Ordering::Relaxed);}}
  match p.try_wait().map_err(|e|e.to_string())?{Some(s)=>{if s.success(){job.progress.store(base+span,Ordering::Relaxed);return Ok(())} let e=fs::read_to_string(&log).unwrap_or_default();return Err(format!("Encoding failed. {}",e.chars().take(500).collect::<String>()));},None=>thread::sleep(Duration::from_millis(180))}
 }
}
fn encoder(c:&mut Command,gpu:bool,quality:&str){if gpu{c.args(["-c:v","h264_nvenc","-preset","p4","-cq",quality]);}else{c.args(["-c:v","libx264","-preset","fast","-crf",quality,"-threads","2"]);}c.args(["-pix_fmt","yuv420p"]);}
fn look(name:&str)->(f64,f64,f64,f64,f64,f64){match name{
 "mono"=>(0.,1.05,1.,0.,0.,0.),"vivid"=>(1.5,1.08,1.,0.,0.,0.),"warm"=>(1.15,1.,1.,0.06,0.,-0.04),"cool"=>(1.1,1.,1.,-0.04,0.,0.06),
 "cinema"=>(0.88,1.22,0.96,0.02,0.01,-0.025),"teal"=>(1.18,1.18,0.98,0.045,-0.005,0.035),"fade"=>(0.85,0.82,1.12,0.02,0.01,0.),
 "noir"=>(0.,1.45,0.88,0.,0.,0.),"vintage"=>(0.78,1.05,1.05,0.055,0.025,-0.06),"neon"=>(1.7,1.25,0.95,0.025,-0.025,0.055),
 "pastel"=>(0.82,0.9,1.16,0.015,0.01,0.02),"punch"=>(1.3,1.35,0.95,0.,0.,0.),"gold"=>(1.2,1.08,1.03,0.07,0.035,-0.055),
 "ice"=>(0.92,1.15,1.04,-0.05,0.01,0.07),"dusk"=>(1.12,1.12,0.9,0.035,-0.025,0.045),"bleach"=>(0.55,1.3,1.,0.,0.,0.),
 "matte"=>(0.9,0.88,1.08,0.,0.,0.),"crisp"=>(1.08,1.15,1.02,0.,0.,0.),_=>(1.,1.,1.,0.,0.,0.)
}}
fn effect(name:&str)->Option<&'static str>{match name{
 "sharpen"=>Some("unsharp=5:5:0.8:5:5:0"),"soft"=>Some("gblur=sigma=1.5"),"dream"=>Some("gblur=sigma=0.8"),
 "vignette"=>Some("vignette=angle=PI/5"),"grain"=>Some("noise=alls=10:allf=t+u"),"glitch"=>Some("chromashift=cbh=4:crh=-4"),
 "lens"=>Some("lenscorrection=k1=-0.08:k2=0.02"),"edges"=>Some("edgedetect=mode=colormix:low=0.1:high=0.3"),
 "invert"=>Some("negate"),"pixel"=>Some("scale=iw/8:ih/8,scale=iw*8:ih*8:flags=neighbor"),
 "scan"=>Some("drawgrid=width=1:height=4:thickness=1:color=black@0.22"),"mirror"=>Some("hflip"),
 "clarity"=>Some("unsharp=7:7:1.2:5:5:0"),"fadefx"=>Some("eq=contrast=0.88:brightness=0.025"),
 "halation"=>Some("gblur=sigma=0.6,colorbalance=rs=0.035:bs=-0.025"),
 "coolfx"=>Some("colorbalance=rs=-0.04:bs=0.06"),"mono"=>Some("eq=saturation=0"),
 "poster"=>Some("eq=contrast=1.5:saturation=1.3"),"vhs"=>Some("chromashift=cbh=3:crh=-3,noise=alls=8:allf=t+u"),
 "negative"=>Some("hue=h=90"),
 _=>None
}}
fn render(app:&Arc<App>,body:&str,output:&Path,job:&Job,id:&str)->Result<(),String>{
 let mut settings=HashMap::new();let mut videos=Vec::new();let mut audios=Vec::new();let mut titles=Vec::new();let mut layers=Vec::new();
 for line in body.lines(){let m=form(line);match val(&m,"type"){"settings"=>settings=m,"video"=>videos.push(m),"audio"=>audios.push(m),"text"=>titles.push(m),"layer"=>layers.push(m),_=>{}}}
 if videos.is_empty(){return Err("Add a video or image to the timeline first.".into())}
 if videos.len()>100||audios.len()>30||titles.len()>300||layers.len()>8{return Err("Timeline is too large for this version.".into())}
 let short=match val(&settings,"resolution"){"480"=>480,"1080"=>1080,"1440"=>1440,"2160"=>2160,"4320"=>4320,_=>720};
 let (ar,br)=match val(&settings,"aspect"){"9:16"=>(9,16),"1:1"=>(1,1),"4:3"=>(4,3),"3:4"=>(3,4),"4:5"=>(4,5),"21:9"=>(21,9),_=>(16,9)};
 let (width,height)=if ar>=br{(short*ar/br/2*2,short)}else{(short,short*br/ar/2*2)};
 let fps=val(&settings,"fps").parse::<u32>().unwrap_or(30).clamp(1,240);let want_gpu=val(&settings,"encoder")=="gpu";
 let quality=match val(&settings,"quality"){"17"=>"17","24"=>"24",_=>"20"};
 let dir=app.cache.join(format!("render-{id}"));fs::create_dir(&dir).map_err(|e|e.to_string())?;
 let partial=output.parent().unwrap_or(Path::new(".")).join(format!(".airclip-{id}.partial.mp4"));
 let result=(||->Result<(),String>{
 let media=app.media.lock().unwrap().clone();let mut total=0.;let mut previous_duration=0.;let mut transitions=Vec::new();
 for (i,v) in videos.iter().enumerate(){
  if job.cancel.load(Ordering::SeqCst){return Err("Export canceled.".into())}
  *job.status.lock().unwrap()=format!("Rendering clip {} of {}",i+1,videos.len());
  let m=media.get(val(v,"id")).ok_or("Missing source media.")?;
  let start=num(v,"in",0.,0.,m.duration);let end=num(v,"out",m.duration,start,m.duration);
  let speed=num(v,"speed",1.,0.1,4.);let duration=((end-start)/speed).max(0.04);
  let transition=if i==0{0.}else{num(v,"transition",0.,0.,1.5).min(previous_duration/2.).min(duration/2.)};
  transitions.push(transition);previous_duration=duration;total+=duration-transition;
  let mut c=hidden("ffmpeg");c.args(["-y","-filter_threads","1","-threads","2"]);
  if m.kind=="image"{c.args(["-loop","1","-i"]).arg(&m.path);}else{c.args(["-ss",&format!("{start:.4}"),"-t",&format!("{:.4}",end-start),"-i"]).arg(&m.path);}
  if !m.audio{c.args(["-f","lavfi","-i","anullsrc=channel_layout=stereo:sample_rate=48000"]);}
  let blur=val(v,"blur")=="1";let optical_blur=blur&&val(v,"blurMode")!="blend";
  let interpolation=val(v,"interpolation");
  let flow=optical_blur||interpolation=="flow"||interpolation=="blend";
  let oversample=if val(v,"oversample")=="8"{8}else{4};
  let work_fps=if optical_blur{fps*oversample}else{fps};
  let proc_short=if flow{match val(v,"flowResolution"){"360"=>360,"540"=>540,"1080"=>1080,"full"=>short,_=>720}.min(short)}else{short};
  let pw=((width as u64*proc_short as u64/short as u64)/2*2) as u32;
  let ph=((height as u64*proc_short as u64/short as u64)/2*2) as u32;
  let mut vf=vec![format!("setpts=(PTS-STARTPTS)/{speed:.4}")];
  if !flow{vf.push(format!("fps={fps}"));}
  match val(v,"rotate"){"90"=>vf.push("transpose=1".into()),"180"=>{vf.push("hflip".into());vf.push("vflip".into());},"270"=>vf.push("transpose=2".into()),_=>{}}
  if val(v,"flip")=="1"{vf.push("hflip".into());}
  let fill=val(v,"fit")=="fill";
  vf.push(format!("scale={pw}:{ph}:force_original_aspect_ratio={}:force_divisible_by=2",if fill{"increase"}else{"decrease"}));
  if fill{vf.push(format!("crop={pw}:{ph}"));}else{vf.push(format!("pad={pw}:{ph}:(ow-iw)/2:(oh-ih)/2"));}
  let zoom=num(v,"zoom",1.,1.,2.);if zoom>1.001{vf.push(format!("scale=trunc(iw*{zoom}/2)*2:trunc(ih*{zoom}/2)*2"));vf.push(format!("crop={pw}:{ph}"));}
  if flow{
   vf.push("format=yuv420p".into());
   if m.kind=="image"{vf.push(format!("fps={work_fps}"));}else{
    vf.push("tpad=stop_mode=clone:stop_duration=0.5".into());
    if interpolation=="blend"&&!optical_blur{vf.push(format!("minterpolate=fps={work_fps}:mi_mode=blend"));}else{
     let options=match val(v,"flowSearch"){
      "fast"=>"mi_mode=mci:mc_mode=obmc:me_mode=bilat:me=epzs:vsbmc=0",
      "high"=>"mi_mode=mci:mc_mode=aobmc:me_mode=bidir:me=umh:search_param=48:vsbmc=1",
      _=>"mi_mode=mci:mc_mode=aobmc:me_mode=bidir:me=epzs:vsbmc=1"};
     vf.push(format!("minterpolate=fps={work_fps}:{options}"));
    }
   }
  }
  let motion=val(v,"motion");let frames=(duration*work_fps as f64).round().max(1.);
  if motion=="in"||motion=="out"||motion=="custom"{
   let z=if motion=="in"{format!("1+0.25*on/{frames}")}else if motion=="out"{format!("1.25-0.25*on/{frames}")}else{
    let a=num(v,"zoomStart",1.,1.,2.);let b=num(v,"zoomEnd",1.3,1.,2.);format!("{a}+({b}-{a})*on/{frames}")
   };
   vf.push(format!("zoompan=z='{z}':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2':d=1:s={pw}x{ph}:fps={work_fps}"));
  }
  let brightness=num(v,"brightness",0.,-0.5,0.5);let contrast=num(v,"contrast",1.,0.5,1.8);
  let (sat,con,gamma,red,green,blue)=look(val(v,"filter"));
  let saturation=num(v,"saturation",1.,0.,2.);let mid=num(v,"gamma",1.,0.5,1.5);
  vf.push(format!("eq=brightness={brightness}:contrast={}:saturation={}:gamma={}",(contrast*con).clamp(0.5,2.0),(sat*saturation).clamp(0.,3.),(gamma*mid).clamp(0.5,2.)));
  if red!=0.||green!=0.||blue!=0.{vf.push(format!("colorbalance=rs={red}:gs={green}:bs={blue}"));}
  let temp=num(v,"temperature",0.,-1.,1.)*0.15;let tint=num(v,"tint",0.,-1.,1.)*0.12;
  let shadows=num(v,"shadows",0.,-1.,1.)*0.12;let highlights=num(v,"highlights",0.,-1.,1.)*0.12;
  if temp!=0.||tint!=0.||shadows!=0.||highlights!=0.{
   vf.push(format!("colorbalance=rm={temp}:gm={}:bm={}:rs={shadows}:gs={shadows}:bs={shadows}:rh={highlights}:gh={highlights}:bh={highlights}",-tint,-temp));
  }
  for fx in val(v,"fx").split(',').take(4){if let Some(f)=effect(fx){vf.push(f.into());}}
  if optical_blur{
   let shutter=num(v,"shutter",180.,90.,360.);let samples=((oversample as f64*shutter/360.).round() as usize).clamp(2,8);
   let weights=vec!["1";samples].join(" ");
   vf.push(format!("tmix=frames={samples}:weights='{weights}'"));
   vf.push(format!("select='not(mod(n,{oversample}))'"));
   vf.push(format!("setpts=N/({fps}*TB),fps={fps}"));
  }else if blur{vf.push(if val(v,"blurFrames")=="5"{"tmix=frames=5:weights=1 2 3 2 1".into()}else{"tmix=frames=3:weights=1 2 1".into()});}
  if pw!=width||ph!=height{vf.push(format!("scale={width}:{height}:flags=lanczos"));}
  let fade=num(v,"fade",0.,0.,2.).min(duration/2.);
  if fade>0.{vf.push(format!("fade=t=in:st=0:d={fade:.4}"));vf.push(format!("fade=t=out:st={:.4}:d={fade:.4}",duration-fade));}
  let volume=num(v,"volume",1.,0.,2.);
  let mut remaining=speed;let mut tempos=Vec::new();
  while remaining<0.5{tempos.push("atempo=0.5".to_string());remaining/=0.5;}
  while remaining>2.{tempos.push("atempo=2".to_string());remaining/=2.;}
  tempos.push(format!("atempo={remaining:.4}"));let tempo=tempos.join(",");
  let mut af=format!("aresample=48000,aformat=channel_layouts=stereo,{tempo},volume={volume:.4}");
  let audio_in=num(v,"audioIn",0.,0.,10.).min(duration/2.);let audio_out=num(v,"audioOut",0.,0.,10.).min(duration/2.);
  if audio_in>0.{af.push_str(&format!(",afade=t=in:st=0:d={audio_in:.4}"));}
  if audio_out>0.{af.push_str(&format!(",afade=t=out:st={:.4}:d={audio_out:.4}",duration-audio_out));}
  if fade>0.{af.push_str(&format!(",afade=t=in:st=0:d={fade:.4},afade=t=out:st={:.4}:d={fade:.4}",duration-fade));}
  c.args(["-map","0:v:0","-map",if m.audio{"0:a:0"}else{"1:a:0"},"-vf",&vf.join(","),"-af",&af,"-t",&format!("{duration:.4}")]);
  encoder(&mut c,want_gpu,quality);c.args(["-c:a","aac","-b:a","160k","-ar","48000","-ac","2","-movflags","+faststart"]).arg(dir.join(format!("seg{i}.mp4")));
  let base=i as u64*700/videos.len() as u64;let span=700/videos.len() as u64;
  let copy_args=c.get_args().map(|x|x.to_os_string()).collect::<Vec<_>>();
  if let Err(e)=run_ff(c,&dir,job,base,span,duration){
   if !want_gpu||job.cancel.load(Ordering::SeqCst){return Err(e)}
   *job.status.lock().unwrap()="NVIDIA unavailable. Using CPU encoding.".into();
   let mut args=copy_args;let at=args.iter().position(|a|a=="-c:v").ok_or("Encoder error")?;
   args.splice(at..at+6,["-c:v","libx264","-preset","fast","-crf",quality,"-threads","2"].into_iter().map(std::ffi::OsString::from));
   let mut retry=hidden("ffmpeg");retry.args(args).arg("-y");run_ff(retry,&dir,job,base,span,duration)?;
  }
 }
 // Join adjacent clips with an actual cross dissolve where requested.
 let mut groups=Vec::new();let mut group_file="seg0.mp4".to_string();
 let clip_duration=|i:usize| {let v=&videos[i];let m=&media[val(v,"id")];let a=num(v,"in",0.,0.,m.duration);let b=num(v,"out",m.duration,a,m.duration);((b-a)/num(v,"speed",1.,0.1,4.)).max(0.04)};
 let mut group_duration=clip_duration(0);
 for i in 1..videos.len(){
  let d=transitions[i];
  if d<0.01{groups.push(group_file);group_file=format!("seg{i}.mp4");group_duration=clip_duration(i);continue}
  *job.status.lock().unwrap()=format!("Building dissolve before clip {}",i+1);
  let joined=format!("join{i}.mp4");let mut c=hidden("ffmpeg");
  c.args(["-y","-filter_complex_threads","1","-threads","2","-i"]).arg(&group_file)
   .args(["-threads","2","-i"]).arg(format!("seg{i}.mp4"));
  let transition=match val(&videos[i],"transitionType"){"wipeleft"=>"wipeleft","wiperight"=>"wiperight","slideleft"=>"slideleft","slideright"=>"slideright","circleopen"=>"circleopen","circleclose"=>"circleclose","smoothleft"=>"smoothleft","smoothright"=>"smoothright","pixelize"=>"pixelize","radial"=>"radial","dissolve"=>"dissolve","fadeblack"=>"fadeblack","fadewhite"=>"fadewhite",_=>"fade"};
  let graph=format!("[0:v]fps={fps},settb=AVTB,setpts=PTS-STARTPTS[v0];[1:v]fps={fps},settb=AVTB,setpts=PTS-STARTPTS[v1];[v0][v1]xfade=transition={transition}:duration={d:.4}:offset={:.4}[v];[0:a][1:a]acrossfade=d={d:.4}[a]",group_duration-d);
  c.args(["-filter_complex",&graph,"-map","[v]","-map","[a]","-t",&format!("{:.4}",group_duration+clip_duration(i)-d)]);
  encoder(&mut c,false,quality);c.args(["-c:a","aac","-b:a","160k","-ar","48000","-ac","2"]).arg(&joined);
  let base=700+(i as u64-1)*150/(videos.len()-1) as u64;let span=150/(videos.len()-1) as u64;
  run_ff(c,&dir,job,base,span,group_duration+clip_duration(i)-d)?;
  group_file=joined;group_duration+=clip_duration(i)-d;
 }
 groups.push(group_file);
 let list=groups.iter().map(|n|format!("file '{n}'\n")).collect::<String>();fs::write(dir.join("list.txt"),list).map_err(|e|e.to_string())?;
 *job.status.lock().unwrap()="Compositing titles and audio".into();
 let mut c=hidden("ffmpeg");c.args(["-y","-filter_complex_threads","1","-f","concat","-safe","0","-i","list.txt"]);
 let mut filters=Vec::new();let mut audio_labels=vec!["[0:a]".to_string()];
 for (i,a) in audios.iter().enumerate(){
  let m=media.get(val(a,"id")).ok_or("Missing audio source.")?;
  let start=num(a,"in",0.,0.,m.duration);let end=num(a,"out",m.duration,start,m.duration);let at=num(a,"at",0.,0.,total);
  c.args(["-ss",&format!("{start:.4}"),"-t",&format!("{:.4}",end-start),"-i"]).arg(&m.path);
  let vol=num(a,"volume",1.,0.,2.);let d=(end-start).max(0.04);
  let fi=num(a,"fadeIn",0.,0.,10.).min(d/2.);let fo=num(a,"fadeOut",0.,0.,10.).min(d/2.);
  let pan=num(a,"pan",0.,-1.,1.);
  let mut af=format!("aresample=48000,aformat=channel_layouts=stereo,volume={vol},pan=stereo|FL={}*FL|FR={}*FR",1.-pan.max(0.),1.+pan.min(0.));
  if fi>0.{af.push_str(&format!(",afade=t=in:st=0:d={fi}"));}if fo>0.{af.push_str(&format!(",afade=t=out:st={}:d={fo}",d-fo));}
  filters.push(format!("[{}:a]{af},adelay={}:all=1[a{i}]",i+1,(at*1000.) as u64));audio_labels.push(format!("[a{i}]"));
 }
 let mut video_label="[0:v]".to_string();
 for (i,l) in layers.iter().enumerate(){
  let m=media.get(val(l,"id")).ok_or("Missing overlay source.")?;
  if m.kind=="audio"||m.width==0||m.height==0{continue}
  let start=num(l,"in",0.,0.,m.duration);let end=num(l,"out",m.duration,start,m.duration);let at=num(l,"at",0.,0.,total);let d=(end-start).max(0.04);
  let idx=1+audios.len()+i;
  if m.kind=="image"{c.args(["-loop","1","-t",&format!("{d:.4}"),"-i"]).arg(&m.path);}
  else{c.args(["-ss",&format!("{start:.4}"),"-t",&format!("{d:.4}"),"-i"]).arg(&m.path);}
  let scale=num(l,"scale",0.3,0.1,0.9);let w=((width as f64*scale).min(height as f64*0.9*m.width as f64/m.height as f64)/2.).floor().max(1.) as u32*2;
  let x=num(l,"x",0.9,0.,1.);let y=num(l,"y",0.9,0.,1.);let opacity=num(l,"opacity",1.,0.,1.);
  let key=if val(l,"key")=="1"{",chromakey=0x00ff00:0.18:0.08"}else{""};
  filters.push(format!("[{idx}:v]setpts=PTS-STARTPTS,scale={w}:-2{key},format=rgba,colorchannelmixer=aa={opacity},setpts=PTS+{at}/TB[ov{i}]"));
  let next=format!("[layer{i}]");
  filters.push(format!("{video_label}[ov{i}]overlay=x='(W-w)*{x}':y='(H-h)*{y}':eof_action=pass:shortest=0:enable='between(t,{at:.4},{:.4})'{next}",(at+d).min(total)));
  video_label=next;
  let vol=num(l,"volume",0.,0.,2.);if m.audio&&vol>0.{filters.push(format!("[{idx}:a]aresample=48000,aformat=channel_layouts=stereo,volume={vol},adelay={}:all=1[la{i}]",(at*1000.) as u64));audio_labels.push(format!("[la{i}]"));}
 }
 let mix=audio_labels.len()>1;
 if mix{filters.push(format!("{}amix=inputs={}:duration=first:normalize=0,alimiter=limit=0.95[aout]",audio_labels.join(""),audio_labels.len()));}
 let composite=video_label!="[0:v]";
 if !titles.is_empty(){
  let font=PathBuf::from(std::env::var_os("WINDIR").unwrap_or_else(||"C:\\Windows".into())).join("Fonts/segoeui.ttf");
  fs::copy(font,dir.join("font.ttf")).map_err(|_|"Could not load title font.")?;
  for (i,t) in titles.iter().enumerate(){
   fs::write(dir.join(format!("title{i}.txt")),val(t,"text")).map_err(|e|e.to_string())?;
   let at=num(t,"at",0.,0.,total);let end=(at+num(t,"duration",3.,0.05,3600.)).min(total);
   let size=num(t,"size",0.065,0.02,0.25);let y=num(t,"y",0.75,0.05,0.9);
   let col=val(t,"color").trim_start_matches('#');let col=if col.len()==6&&col.chars().all(|c|c.is_ascii_hexdigit()){col}else{"ffffff"};
   let next=format!("[v{i}]");
   let fontname=match val(t,"font"){"bold"=>Some("segoeuib.ttf"),"serif"=>Some("georgia.ttf"),"mono"=>Some("consola.ttf"),_=>None};
   let fontfile=if let Some(f)=fontname{let dest=dir.join(f);if !dest.exists(){let source=PathBuf::from(std::env::var_os("WINDIR").unwrap_or_else(||"C:\\Windows".into())).join("Fonts").join(f);let _=fs::copy(source,&dest);}if dest.exists(){f}else{"font.ttf"}}else{"font.ttf"};
   let boxed=if val(t,"box")=="0"{0}else{1};let outline=if val(t,"outline")=="1"{2}else{0};
   let x=num(t,"x",0.5,0.,1.);let opacity=num(t,"boxOpacity",0.55,0.,1.);
   let boxcolor=val(t,"boxColor").trim_start_matches('#');let boxcolor=if boxcolor.len()==6&&boxcolor.chars().all(|c|c.is_ascii_hexdigit()){boxcolor}else{"000000"};
   let shadow=if val(t,"shadow")=="1"{":shadowcolor=black@0.8:shadowx=3:shadowy=3"}else{""};
   let alpha=if val(t,"animate")=="1"{format!(":alpha='min(1,min((t-{at:.4})/0.25,({end:.4}-t)/0.25))'")}else{String::new()};
   filters.push(format!("{video_label}drawtext=fontfile={fontfile}:textfile=title{i}.txt:expansion=none:fontsize=h*{size}:fontcolor=0x{col}:box={boxed}:boxcolor=0x{boxcolor}@{opacity}:boxborderw=10:borderw={outline}:bordercolor=black:x=(w-text_w)*{x}:y=h*{y}{shadow}{alpha}:enable='between(t,{at:.4},{end:.4})'{next}"));video_label=next;
  }
 }
 if !filters.is_empty(){c.args(["-filter_complex",&filters.join(";")]);}
 c.args(["-map",if titles.is_empty()&&!composite{"0:v"}else{&video_label},"-map",if !mix{"0:a"}else{"[aout]"}]);
 if titles.is_empty()&&!composite{c.args(["-c:v","copy"]);}else{encoder(&mut c,false,quality);}
 c.args(["-c:a","aac","-b:a","192k","-t",&format!("{total:.4}"),"-movflags","+faststart"]).arg(&partial);
 run_ff(c,&dir,job,850,150,total)?;
 if unsafe{MoveFileExW(pw(&partial).as_ptr(),pw(output).as_ptr(),1|8)}==0{return Err("Could not save the export.".into())}Ok(())
 })();
 let _=fs::remove_file(&partial);let _=fs::remove_dir_all(&dir);result
}
fn handle(mut stream:TcpStream,app:Arc<App>){
 // Windows accepted sockets inherit the listener's nonblocking mode.
 // Request bodies can arrive after the headers, so read them in blocking mode.
 if stream.set_nonblocking(false).is_err(){return}
 let _=stream.set_read_timeout(Some(Duration::from_secs(30)));
 let mut reader=BufReader::new(match stream.try_clone(){Ok(s)=>s,Err(_)=>return});
 let mut line=String::new();if reader.read_line(&mut line).is_err(){return}
 let mut words=line.split_whitespace();let method=words.next().unwrap_or("").to_string();let target=words.next().unwrap_or("").to_string();
 let mut headers=HashMap::new();for _ in 0..100 {let mut l=String::new();if reader.read_line(&mut l).is_err()||l=="\r\n"||l=="\n"||l.len()>8192{break} if let Some((k,v))=l.split_once(':'){headers.insert(k.to_lowercase(),v.trim().to_string());}}
 let prefix=format!("/{}/",app.token);let Some(route)=target.strip_prefix(&prefix) else {respond(&mut stream,404,"text/plain",b"Not found");return};
 if let Some(origin)=headers.get("origin"){let host=headers.get("host").map(String::as_str).unwrap_or("");if origin!=&format!("http://{host}"){respond(&mut stream,403,"text/plain",b"Forbidden");return}}
 let (route,query)=route.split_once('?').unwrap_or((route,""));let q=form(query);
 if method=="GET" {
  match route {
   ""|"index.html"=>{respond(&mut stream,200,"text/html; charset=utf-8",include_bytes!("index.html"));return},
   "studio.css"=>{respond(&mut stream,200,"text/css; charset=utf-8",include_bytes!("studio.css"));return},
   "studio.js"=>{respond(&mut stream,200,"text/javascript; charset=utf-8",include_bytes!("studio.js"));return},
   "airclip-mark.png"=>{respond(&mut stream,200,"image/png",include_bytes!("airclip-mark.png"));return},
   "airclip-logo.png"=>{respond(&mut stream,200,"image/png",include_bytes!("airclip-logo.png"));return},
   "airclip-icon.png"=>{respond(&mut stream,200,"image/png",include_bytes!("airclip-icon.png"));return},
   "api/status"=>{let items=app.media.lock().unwrap().values().map(Media::json).collect::<Vec<_>>().join(",");reply(&mut stream,format!("[{items}]"));return},
   "api/projects"=>{reply(&mut stream,project_list());return},
   "api/project-open"=>{let id=val(&q,"id");if project_id(id){if let Ok(s)=fs::read_to_string(project_dir().join(format!("{id}.airclip"))){respond(&mut stream,200,"application/json",s.as_bytes());return}}fail(&mut stream,"Project not found.");return},
   "api/project-cover"=>{let id=val(&q,"id");if project_id(id){serve_file(&mut stream,&project_dir().join(format!("{id}.jpg")),"image/jpeg",None);}else{respond(&mut stream,404,"text/plain",b"Not found");}return},
   "api/heartbeat"=>{app.disconnected.store(0,Ordering::SeqCst);reply(&mut stream,"{}".into());return},
   "api/job"=>{let jobs=app.jobs.lock().unwrap();if let Some(j)=jobs.get(val(&q,"id")){reply(&mut stream,format!("{{\"progress\":{},\"done\":{},\"status\":{}}}",j.progress.load(Ordering::Relaxed) as f64/10.,j.done.load(Ordering::Acquire),json(&j.status.lock().unwrap())));}else{fail(&mut stream,"Unknown export.")}return},
   _=>{}
  }
  if let Some(id)=route.strip_prefix("media/") {
   let m=app.media.lock().unwrap().get(id).cloned();if let Some(m)=m{
    let thumb=val(&q,"thumb")=="1";let original=val(&q,"original")=="1";
    if thumb {serve_file(&mut stream,&m.thumb,"image/jpeg",headers.get("range"));} else if m.kind=="image"||original {
     let typ=match m.path.extension().unwrap_or_default().to_string_lossy().to_lowercase().as_str(){"png"=>"image/png","jpg"|"jpeg"=>"image/jpeg","webp"=>"image/webp","bmp"=>"image/bmp",_=>"video/mp4"};
     serve_file(&mut stream,&m.path,typ,headers.get("range"));
    }else{serve_file(&mut stream,&m.preview,if m.kind=="audio"{"audio/mp4"}else{"video/mp4"},headers.get("range"));}return
   }
  }
  if let Some(id)=route.strip_prefix("preview/"){
   let ready=app.jobs.lock().unwrap().get(id).map(|j|j.done.load(Ordering::Acquire)&&*j.status.lock().unwrap()=="Preview ready").unwrap_or(false);
   if ready{serve_file(&mut stream,&app.cache.join(format!("preview-{id}.mp4")),"video/mp4",headers.get("range"));}else{respond(&mut stream,404,"text/plain",b"Preview not ready");}return
  }
  respond(&mut stream,404,"text/plain",b"Not found");return
 }
 if method!="POST"{respond(&mut stream,405,"text/plain",b"Method not allowed");return}
 if route=="api/upload"{
  let len=headers.get("content-length").and_then(|v|v.parse::<u64>().ok()).unwrap_or(0);
  receive_media(&mut stream,reader,&app,val(&q,"name"),len);return
 }
 if route=="api/upload-chunk"{
  let len=headers.get("content-length").and_then(|v|v.parse::<u64>().ok()).unwrap_or(0);
  let offset=val(&q,"offset").parse::<u64>().unwrap_or(u64::MAX);
  upload_chunk(&mut stream,reader,&app,val(&q,"id"),offset,len);return
 }
 let len=headers.get("content-length").and_then(|v|v.parse::<usize>().ok()).unwrap_or(0);
 if len>16*1024*1024{fail(&mut stream,"Request too large.");return}
 let mut bytes=vec![0;len];if reader.read_exact(&mut bytes).is_err(){return}let body=String::from_utf8_lossy(&bytes);let fields=form(&body);
 match route {
  "api/project-save"=>{
   let id=val(&q,"id");if !project_id(id)||body.is_empty(){fail(&mut stream,"Invalid project.");return}
   let name=val(&q,"name").chars().filter(|c|!c.is_control()).take(120).collect::<String>();
   let dir=project_dir();
   let result=(||->std::io::Result<()>{
    fs::create_dir_all(&dir)?;
    let tmp=dir.join(format!("{id}.tmp"));fs::write(&tmp,body.as_bytes())?;
    // ReplaceFile semantics are provided by Windows rename for existing files.
    fs::rename(&tmp,dir.join(format!("{id}.airclip")))?;
    if val(&q,"cover").is_empty(){let _=fs::remove_file(dir.join(format!("{id}.jpg")));}
    if let Some(m)=app.media.lock().unwrap().get(val(&q,"cover")) {
     if m.thumb.is_file(){let _=fs::copy(&m.thumb,dir.join(format!("{id}.jpg")));}
    }
    fs::write(dir.join(format!("{id}.meta")),format!("{}\n{}",now(),if name.is_empty(){"Untitled project"}else{&name}))
   })();
   match result{Ok(())=>reply(&mut stream,"{\"saved\":true}".into()),Err(e)=>fail(&mut stream,&e.to_string())}
  },
  "api/upload-start"=>{start_upload(&mut stream,&app,val(&q,"name"),val(&q,"size").parse().unwrap_or(0));},
  "api/upload-finish"=>{finish_upload(&mut stream,&app,val(&q,"id"),false);},
  "api/upload-abort"=>{finish_upload(&mut stream,&app,val(&q,"id"),true);},
  "api/disconnect"=>{app.disconnected.store(now(),Ordering::SeqCst);reply(&mut stream,"{}".into());},
  "api/import"=>{
   let paths=dialog("media");let mut items=Vec::new();let mut errors=Vec::new();
   for p in paths {match register(&app,p){Ok(m)=>items.push(m.json()),Err(e)=>errors.push(e)}}
   reply(&mut stream,format!("{{\"items\":[{}],\"errors\":[{}]}}",items.join(","),errors.iter().map(|e|json(e)).collect::<Vec<_>>().join(",")));
  },
  "api/register"=>{
   match register(&app,PathBuf::from(val(&fields,"path"))){Ok(m)=>reply(&mut stream,m.json()),Err(e)=>fail(&mut stream,&e)}
  },
  "api/save"=>{
   if let Some(p)=dialog("save").first(){match fs::write(p,body.as_bytes()){Ok(_)=>reply(&mut stream,format!("{{\"path\":{}}}",json(&p.to_string_lossy()))),Err(e)=>fail(&mut stream,&e.to_string())}}else{reply(&mut stream,"{\"canceled\":true}".into())}
  },
  "api/load"=>{
   if let Some(p)=dialog("load").first(){match fs::read_to_string(p){Ok(s) if s.len()<16*1024*1024=>respond(&mut stream,200,"application/json",s.as_bytes()),_=>fail(&mut stream,"Could not read the project.")}}else{reply(&mut stream,"{\"canceled\":true}".into())}
  },
  "api/srt-open"=>{
   if let Some(p)=dialog("srt-open").first(){match fs::read(p){Ok(b) if b.len()<4*1024*1024=>reply(&mut stream,format!("{{\"text\":{}}}",json(String::from_utf8_lossy(&b).trim_start_matches('\u{feff}')))),_=>fail(&mut stream,"Could not read captions.")}}else{reply(&mut stream,"{\"canceled\":true}".into())}
  },
  "api/srt-save"=>{
   if let Some(p)=dialog("srt-save").first(){match fs::write(p,body.as_bytes()){Ok(())=>reply(&mut stream,"{\"saved\":true}".into()),Err(e)=>fail(&mut stream,&e.to_string())}}else{reply(&mut stream,"{\"canceled\":true}".into())}
  },
  "api/preview"=>{
   if app.jobs.lock().unwrap().values().any(|j|!j.done.load(Ordering::Acquire)){fail(&mut stream,"A render is already running.");return}
   let id=uid();let output=app.cache.join(format!("preview-{id}.mp4"));let job=Arc::new(Job{progress:AtomicU64::new(0),status:Mutex::new("Starting preview render".into()),cancel:AtomicBool::new(false),done:AtomicBool::new(false)});
   app.jobs.lock().unwrap().insert(id.clone(),job.clone());let a=app.clone();let b=body.into_owned();let jid=id.clone();
   thread::spawn(move||{let r=render(&a,&b,&output,&job,&jid);*job.status.lock().unwrap()=match r{Ok(())=>"Preview ready".into(),Err(e)=>e};job.done.store(true,Ordering::Release);});
   reply(&mut stream,format!("{{\"id\":{}}}",json(&id)));
  },
  "api/export"=>{
   if app.jobs.lock().unwrap().values().any(|j|!j.done.load(Ordering::Acquire)){fail(&mut stream,"An export is already running.");return}
   if let Some(p)=export_dialog().first(){
    if app.media.lock().unwrap().values().any(|m|m.path.to_string_lossy().to_lowercase()==p.to_string_lossy().to_lowercase()){fail(&mut stream,"Choose a destination different from the source.");return}
    let output=p.clone();let id=uid();let job=Arc::new(Job{progress:AtomicU64::new(0),status:Mutex::new("Starting export".into()),cancel:AtomicBool::new(false),done:AtomicBool::new(false)});
    app.jobs.lock().unwrap().insert(id.clone(),job.clone());let a=app.clone();let b=body.into_owned();let jid=id.clone();
    thread::spawn(move||{let r=render(&a,&b,&output,&job,&jid);*job.status.lock().unwrap()=match r{Ok(())=>format!("Saved {}",output.display()),Err(e)=>e};job.done.store(true,Ordering::Release);});
    reply(&mut stream,format!("{{\"id\":{}}}",json(&id)));
   }else{reply(&mut stream,"{\"canceled\":true}".into())}
  },
  "api/cancel"=>{if let Some(j)=app.jobs.lock().unwrap().get(val(&fields,"id")){j.cancel.store(true,Ordering::SeqCst);}reply(&mut stream,"{}".into());},
  "api/quit"=>{if app.jobs.lock().unwrap().values().any(|j|!j.done.load(Ordering::Acquire)){fail(&mut stream,"Cancel the export before closing.");}else{app.quit.store(true,Ordering::SeqCst);reply(&mut stream,"{}".into());}},
  _=>respond(&mut stream,404,"text/plain",b"Not found")
 }
}
fn main(){
 let listener=match TcpListener::bind("127.0.0.1:0"){Ok(l)=>l,Err(_)=>return};
 let port=listener.local_addr().unwrap().port();let token=uid();let cache=std::env::temp_dir().join(format!("AirClip-{token}"));
 if fs::create_dir(&cache).is_err(){return}
 let app=Arc::new(App{token:token.clone(),cache,media:Mutex::new(HashMap::new()),uploads:Mutex::new(HashMap::new()),jobs:Mutex::new(HashMap::new()),quit:AtomicBool::new(false),workers:Mutex::new(()),disconnected:AtomicU64::new(0)});
 let url=format!("http://127.0.0.1:{port}/{token}/");
 let browser=[std::env::var_os("ProgramFiles(x86)"),std::env::var_os("ProgramFiles"),std::env::var_os("LOCALAPPDATA")].into_iter().flatten()
  .flat_map(|p|["Microsoft/Edge/Application/msedge.exe","BraveSoftware/Brave-Browser/Application/brave.exe","Google/Chrome/Application/chrome.exe"].into_iter().map(move|suffix|PathBuf::from(&p).join(suffix)))
  .find(|p|p.exists());
 #[cfg(studio_test)] {if let Some(p)=std::env::var_os("CF_TEST_URL"){let _=fs::write(p,&url);}}
 #[cfg(not(studio_test))] {
 if let Some(browser)=browser {let _=Command::new(browser).arg(format!("--app={url}")).spawn();} else {unsafe{ShellExecuteW(null(),wide("open").as_ptr(),wide(&url).as_ptr(),std::ptr::null(),std::ptr::null(),1);}}
 }
 let _=listener.set_nonblocking(true);
 while !app.quit.load(Ordering::SeqCst){
  let gone=app.disconnected.load(Ordering::SeqCst);
  if gone>0&&now().saturating_sub(gone)>20&&!app.jobs.lock().unwrap().values().any(|j|!j.done.load(Ordering::Acquire)){break}
  match listener.accept(){Ok((s,_))=>{let a=app.clone();thread::spawn(move||handle(s,a));},Err(_)=>thread::sleep(Duration::from_millis(40))}
 }
 for (_,u) in app.uploads.lock().unwrap().drain(){let _=fs::remove_file(&u.path);if let Some(d)=u.path.parent(){let _=fs::remove_dir(d);}}
 let _=fs::remove_dir_all(&app.cache);
}

