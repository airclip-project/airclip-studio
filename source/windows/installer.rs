#![windows_subsystem = "windows"]
#![allow(dead_code)]
use std::{cell::RefCell,ffi::c_void,fs,path::{Path,PathBuf},process::{Command,Stdio},time::{SystemTime,UNIX_EPOCH}};
type H=*mut c_void;
type W=*const u16;
type L=isize;
fn w(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
fn null()->H{std::ptr::null_mut()}
#[repr(C)] struct Point{x:i32,y:i32}
#[repr(C)] struct Msg{hwnd:H,message:u32,wparam:usize,lparam:isize,time:u32,pt:Point,private:u32}
type Proc=unsafe extern "system" fn(H,u32,usize,isize)->isize;
#[repr(C)] struct Wc{style:u32,proc:Option<Proc>,cls_extra:i32,wnd_extra:i32,instance:H,icon:H,cursor:H,brush:H,menu:W,name:W}
#[link(name="user32")] extern "system" {
 fn RegisterClassW(c:*const Wc)->u16;
 fn CreateWindowExW(ex:u32,cls:W,title:W,style:u32,x:i32,y:i32,ww:i32,hh:i32,parent:H,menu:H,inst:H,param:H)->H;
 fn DefWindowProcW(h:H,m:u32,wp:usize,lp:isize)->L;
 fn GetMessageW(m:*mut Msg,h:H,min:u32,max:u32)->i32;
 fn TranslateMessage(m:*const Msg)->i32; fn DispatchMessageW(m:*const Msg)->L;
 fn IsDialogMessageW(h:H,m:*mut Msg)->i32;
 fn ShowWindow(h:H,cmd:i32)->i32; fn UpdateWindow(h:H)->i32;
 fn DestroyWindow(h:H)->i32; fn PostQuitMessage(n:i32);
 fn SendMessageW(h:H,m:u32,wp:usize,lp:isize)->L;
 fn PostMessageW(h:H,m:u32,wp:usize,lp:isize)->i32;
 fn SetWindowTextW(h:H,t:W)->i32; fn EnableWindow(h:H,v:i32)->i32;
 fn MessageBoxW(h:H,t:W,caption:W,flags:u32)->i32;
 fn GetSystemMetrics(n:i32)->i32; fn LoadCursorW(inst:H,name:W)->H;
 fn LoadIconW(inst:H,name:W)->H;
}
#[link(name="kernel32")] extern "system" {fn GetModuleHandleW(s:W)->H;}
#[link(name="gdi32")] extern "system" {
 fn GetStockObject(n:i32)->H;
 fn CreateFontW(height:i32,width:i32,esc:i32,orient:i32,weight:i32,italic:u32,under:u32,strike:u32,charset:u32,out:u32,clip:u32,quality:u32,pitch:u32,face:W)->H;
}
#[link(name="shell32")] extern "system" {fn SHGetFolderPathW(h:H,folder:i32,token:H,flags:u32,path:*mut u16)->i32;}
#[link(name="ole32")] extern "system" {fn CoInitializeEx(res:H,flags:u32)->i32;fn CoUninitialize();fn CoCreateInstance(cl:*const Guid,outer:H,ctx:u32,iid:*const Guid,out:*mut H)->i32;}
#[repr(C)] #[derive(Clone,Copy)] struct Guid{a:u32,b:u16,c:u16,d:[u8;8]}
const LINK:Guid=Guid{a:0x00021401,b:0,c:0,d:[0xc0,0,0,0,0,0,0,0x46]};
const LINK_W:Guid=Guid{a:0x000214f9,..LINK};
const PERSIST:Guid=Guid{a:0x0000010b,b:0,c:0,d:[0xc0,0,0,0,0,0,0,0x46]};
unsafe fn method<T:Copy>(obj:H,index:usize)->T{let table=*(obj as *const *const usize);std::mem::transmute_copy(&*table.add(index))}
unsafe fn release(obj:H){let f:unsafe extern "system" fn(H)->u32=method(obj,2);f(obj);}
fn desktop()->Option<PathBuf>{unsafe{let mut b=[0u16;32768];if SHGetFolderPathW(null(),0x10,null(),0,b.as_mut_ptr())<0{return None}let n=b.iter().position(|v|*v==0)?;Some(PathBuf::from(String::from_utf16_lossy(&b[..n])))}}
fn shortcut(dir:&Path)->Result<(),String>{unsafe{
 let dest=desktop().ok_or("Desktop folder unavailable.")?.join("AirClip Studio.lnk");
 if dest.exists()&&!dir.join(".desktop-shortcut").exists(){return Err("A desktop shortcut with this name already exists. It was left unchanged.".into())}
 struct Com;impl Drop for Com{fn drop(&mut self){unsafe{CoUninitialize();}}}
 if CoInitializeEx(null(),2)<0{return Err("Could not initialize desktop shortcuts.".into())}let _com=Com;
 let mut link=null();if CoCreateInstance(&LINK,null(),1,&LINK_W,&mut link)<0{return Err("Could not create the desktop shortcut.".into())}
 let set:unsafe extern "system" fn(H,W)->i32=method(link,20);
 let work:unsafe extern "system" fn(H,W)->i32=method(link,9);
 let desc:unsafe extern "system" fn(H,W)->i32=method(link,7);
 let path=w(&dir.join("AirClip.exe").to_string_lossy());let folder=w(&dir.to_string_lossy());
 let mut persist=null();let query:unsafe extern "system" fn(H,*const Guid,*mut H)->i32=method(link,0);
 let result=if set(link,path.as_ptr())<0||work(link,folder.as_ptr())<0||desc(link,w("AirClip Studio").as_ptr())<0||query(link,&PERSIST,&mut persist)<0{Err("Could not configure the desktop shortcut.".into())}else{
  let save:unsafe extern "system" fn(H,W,i32)->i32=method(persist,6);
  let hr=save(persist,w(&dest.to_string_lossy()).as_ptr(),1);release(persist);
  if hr<0{Err("Could not save the desktop shortcut.".into())}else{let _=fs::write(dir.join(".desktop-shortcut"),b"AirClip");Ok(())}
 };release(link);result
}}
#[link(name="advapi32")] extern "system" {
 fn RegCreateKeyExW(key:H,sub:W,res:u32,class:W,opts:u32,access:u32,sec:H,out:*mut H,disp:*mut u32)->i32;
 fn RegSetValueExW(key:H,name:W,res:u32,typ:u32,data:*const u8,len:u32)->i32;
 fn RegCloseKey(key:H)->i32;fn RegDeleteKeyW(key:H,sub:W)->i32;
}
const REG_PATH:&str="Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\AirClipStudio";
fn hkcu()->H{0x80000001u32 as i32 as isize as H}
fn register(dir:&Path){unsafe{
 let mut key=null();if RegCreateKeyExW(hkcu(),w(REG_PATH).as_ptr(),0,std::ptr::null(),0,0x20006,null(),&mut key,std::ptr::null_mut())!=0{return}
 for (name,value) in [("DisplayName","AirClip Studio".to_string()),("DisplayVersion","1.5.0".into()),("Publisher","AirClip".into()),("InstallLocation",dir.to_string_lossy().into_owned()),("UninstallString",format!("\"{}\"",dir.join("Uninstall.exe").display()))]{
  let buf=w(&value);RegSetValueExW(key,w(name).as_ptr(),0,1,buf.as_ptr() as *const u8,(buf.len()*2) as u32);
 }
 for name in ["NoModify","NoRepair"]{let v=1u32;RegSetValueExW(key,w(name).as_ptr(),0,4,&v as *const u32 as *const u8,4);}
 RegCloseKey(key);
}}
fn install_dir()->Result<PathBuf,String>{std::env::var_os("LOCALAPPDATA").map(|p|PathBuf::from(p).join("Programs").join("AirClip")).ok_or("Local application folder unavailable.".into())}
fn temp()->Result<PathBuf,String>{let n=SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_nanos();let p=std::env::temp_dir().join(format!("AirClipSetup-{}-{n}",std::process::id()));fs::create_dir(&p).map_err(|e|e.to_string())?;Ok(p)}
const FILES:&[&str]=&["AirClip.exe","Uninstall.exe","README.md","tools/AirStudio.exe","tools/ffmpeg.exe","tools/ffprobe.exe","tools/FFmpeg-LICENSE.txt","source/main.rs","source/index.html","source/studio.css","source/studio.js","source/installer.rs","source/airclip-logo.png","source/airclip-mark.png","source/airclip-icon.png","source/airclip.ico","source/app.rc","source/make-logo.ps1"];
#[cfg(not(uninstaller))]
static PAYLOAD:&[u8]=include_bytes!("payload.zip");
#[cfg(not(uninstaller))]
fn unpack(to:&Path)->Result<(),String>{
 let zip=to.join("payload.zip");fs::write(&zip,PAYLOAD).map_err(|e|e.to_string())?;
 let tar=PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(||"C:\\Windows".into())).join("System32/tar.exe");
 let out=Command::new(tar).args(["-xf"]).arg(&zip).arg("-C").arg(to).creation_flags_hidden().stdout(Stdio::null()).stderr(Stdio::piped()).output().map_err(|e|format!("Windows extraction tool unavailable. {e}"))?;
 if !out.status.success(){return Err(format!("Could not extract AirClip. {}",String::from_utf8_lossy(&out.stderr)))}Ok(())
}
trait Hidden{fn creation_flags_hidden(&mut self)->&mut Self;}
impl Hidden for Command{fn creation_flags_hidden(&mut self)->&mut Self{use std::os::windows::process::CommandExt;self.creation_flags(0x08000000)}}
// Only processes whose executable is inside this exact installation are stopped.
#[cfg(not(uninstaller))]
mod running {
 use super::*;
 use std::time::Duration;
 #[repr(C)] struct Entry {
  size:u32,usage:u32,pid:u32,heap:usize,module:u32,threads:u32,parent:u32,
  priority:i32,flags:u32,exe:[u16;260]
 }
 #[link(name="kernel32")] extern "system" {
  fn CreateToolhelp32Snapshot(flags:u32,pid:u32)->H;
  fn Process32FirstW(snapshot:H,entry:*mut Entry)->i32;
  fn Process32NextW(snapshot:H,entry:*mut Entry)->i32;
  fn OpenProcess(access:u32,inherit:i32,pid:u32)->H;
  fn QueryFullProcessImageNameW(process:H,flags:u32,name:*mut u16,size:*mut u32)->i32;
  fn WaitForSingleObject(handle:H,ms:u32)->u32;
  fn TerminateProcess(process:H,code:u32)->i32;
  fn CloseHandle(handle:H)->i32;
 }
 #[link(name="user32")] extern "system" {
  fn EnumWindows(callback:unsafe extern "system" fn(H,isize)->i32,param:isize)->i32;
  fn GetWindowThreadProcessId(window:H,pid:*mut u32)->u32;
 }
 struct Handle(H);
 impl Drop for Handle {fn drop(&mut self){unsafe{CloseHandle(self.0);}}}
 unsafe extern "system" fn close_window(window:H,pid:isize)->i32{
  let mut owner=0;GetWindowThreadProcessId(window,&mut owner);
  if owner==pid as u32{PostMessageW(window,0x0010,0,0);}1
 }
 fn normalized(path:&Path)->String{
  let s=path.to_string_lossy().replace('/',"\\").to_lowercase();
  s.strip_prefix("\\\\?\\").unwrap_or(&s).to_string()
 }
 pub fn close(dir:&Path)->Result<(),String>{unsafe{
  let targets=["AirClip.exe","tools/ffmpeg.exe","tools/ffprobe.exe","Uninstall.exe"]
   .map(|name|normalized(&dir.join(name)));
  let snapshot=CreateToolhelp32Snapshot(2,0);
  if snapshot as isize == -1{return Err("Could not check running AirClip processes.".into())}
  let snapshot=Handle(snapshot);
  let mut entry:Entry=std::mem::zeroed();entry.size=std::mem::size_of::<Entry>() as u32;
  let mut found=Vec::new();
  let mut more=Process32FirstW(snapshot.0,&mut entry);
  while more!=0{
   // The process name is only a fast filter. The full path decides ownership.
   let n=entry.exe.iter().position(|v|*v==0).unwrap_or(entry.exe.len());
   let name=String::from_utf16_lossy(&entry.exe[..n]).to_lowercase();
   if ["airclip.exe","ffmpeg.exe","ffprobe.exe","uninstall.exe"].contains(&name.as_str())
      && entry.pid!=std::process::id(){
    let h=OpenProcess(0x1000|0x100000|1,0,entry.pid);
    if !h.is_null(){
     let h=Handle(h);let mut buf=[0u16;32768];let mut len=buf.len() as u32;
     if QueryFullProcessImageNameW(h.0,0,buf.as_mut_ptr(),&mut len)!=0
      && targets.contains(&normalized(Path::new(&String::from_utf16_lossy(&buf[..len as usize])))){
      found.push((entry.pid,h));
     }
    }
   }
   more=Process32NextW(snapshot.0,&mut entry);
  }
  // Give the editor a chance to save and exit before ending a stuck process.
  for (pid,_) in &found{EnumWindows(close_window,*pid as isize);}
  for (_,h) in found{
   if WaitForSingleObject(h.0,6000)==258{
    if TerminateProcess(h.0,1)==0||WaitForSingleObject(h.0,5000)!=0{
     return Err("A running AirClip process could not be closed. Close it and retry setup.".into())
    }
   }
  }
  // Allow file handles from recently exited processes to be released.
  std::thread::sleep(Duration::from_millis(250));Ok(())
 }}
}
#[cfg(not(uninstaller))]
fn install(link:bool)->Result<String,String>{
 let dir=install_dir()?;let stage=temp()?;
 let result=(||{unpack(&stage)?;
  for f in FILES{if !stage.join(f).is_file(){return Err(format!("Setup is missing {f}. Download it again."))}}
  running::close(&dir)?;
  fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
  for f in FILES.iter().filter(|f|**f!="AirClip.exe").chain(std::iter::once(&"AirClip.exe")){
   let dest=dir.join(f);if let Some(p)=dest.parent(){fs::create_dir_all(p).map_err(|e|e.to_string())?;}
   fs::copy(stage.join(f),&dest).map_err(|e|format!("Could not replace {f}. Close AirClip and retry setup. {e}"))?;
  }
  #[cfg(not(installer_test))] register(&dir);
  let mut note=String::new();
  if link{if let Err(e)=shortcut(&dir){note=e;}}Ok(note)
 })();let _=fs::remove_dir_all(stage);result
}
#[cfg(uninstaller)]
fn remove()->Result<(),String>{
 let dir=install_dir()?;std::thread::sleep(std::time::Duration::from_secs(2));
 for f in FILES{let p=dir.join(f);if p.exists(){fs::remove_file(p).map_err(|e|format!("Close AirClip and try again. {e}"))?;}}
 for d in ["tools","source"]{let _=fs::remove_dir(dir.join(d));}let _=fs::remove_dir(&dir);
 if dir.join(".desktop-shortcut").exists(){
  if let Some(d)=desktop(){let p=d.join("AirClip Studio.lnk");if p.exists(){let _=fs::remove_file(p);}}
  let _=fs::remove_file(dir.join(".desktop-shortcut"));let _=fs::remove_dir(&dir);
 }
 unsafe{RegDeleteKeyW(hkcu(),w(REG_PATH).as_ptr());}Ok(())
}
#[repr(C)] #[derive(Clone,Copy)] struct Rect {left:i32,top:i32,right:i32,bottom:i32}
#[repr(C)] struct Paint {dc:H,erase:i32,rect:Rect,restore:i32,update:i32,reserved:[u8;32]}
#[repr(C)] struct DrawItem {kind:u32,id:u32,item:u32,action:u32,state:u32,hwnd:H,dc:H,rect:Rect,data:usize}
#[link(name="user32")] extern "system" {
 fn BeginPaint(h:H,p:*mut Paint)->H;fn EndPaint(h:H,p:*const Paint)->i32;
 fn FillRect(dc:H,r:*const Rect,b:H)->i32;fn DrawTextW(dc:H,s:W,n:i32,r:*mut Rect,flags:u32)->i32;
 fn DrawIconEx(dc:H,x:i32,y:i32,icon:H,cx:i32,cy:i32,step:u32,brush:H,flags:u32)->i32;
 fn GetWindowTextW(h:H,s:*mut u16,n:i32)->i32;fn GetDlgCtrlID(h:H)->i32;
 fn InvalidateRect(h:H,r:*const Rect,erase:i32)->i32;
}
#[link(name="gdi32")] extern "system" {
 fn CreateSolidBrush(color:u32)->H;fn CreatePen(style:i32,width:i32,color:u32)->H;
 fn SelectObject(dc:H,obj:H)->H;fn DeleteObject(obj:H)->i32;fn RoundRect(dc:H,l:i32,t:i32,r:i32,b:i32,rx:i32,ry:i32)->i32;
 fn SetTextColor(dc:H,c:u32)->u32;fn SetBkMode(dc:H,m:i32)->i32;
}
const fn rgb(r:u32,g:u32,b:u32)->u32{r|(g<<8)|(b<<16)}
const BG:u32=rgb(23,29,35);const SIDE:u32=rgb(29,38,45);const LINE:u32=rgb(52,68,77);
const WHITE:u32=rgb(234,242,245);const MUTED:u32=rgb(161,179,189);const ACC:u32=rgb(139,224,223);
fn brush(c:u32)->H{unsafe{CreateSolidBrush(c)}}
unsafe fn fill(dc:H,r:Rect,c:u32){let b=brush(c);FillRect(dc,&r,b);DeleteObject(b);}
unsafe fn label(dc:H,s:&str,mut r:Rect,color:u32,font:H,flags:u32){
 let old=SelectObject(dc,font);SetBkMode(dc,1);SetTextColor(dc,color);
 let t=w(s);DrawTextW(dc,t.as_ptr(),-1,&mut r,flags);SelectObject(dc,old);
}
unsafe fn round(dc:H,r:Rect,color:u32,border:u32,radius:i32){
 let b=brush(color);let p=CreatePen(0,1,border);
 let ob=SelectObject(dc,b);let op=SelectObject(dc,p);
 RoundRect(dc,r.left,r.top,r.right,r.bottom,radius,radius);
 SelectObject(dc,op);SelectObject(dc,ob);DeleteObject(p);DeleteObject(b);
}
struct Ui{page:u8,controls:Vec<H>,check:H,choice:bool,font:H,heading:H,small:H,inst:H,icon:H}
thread_local!{static UI:RefCell<Option<Ui>>=const{RefCell::new(None)};}
unsafe fn control(ui:&mut Ui,hw:H,cls:&str,txt:&str,style:u32,x:i32,y:i32,ww:i32,hh:i32,id:usize,font:H)->H{
 let h=CreateWindowExW(0,w(cls).as_ptr(),w(txt).as_ptr(),0x50000000|style,x,y,ww,hh,hw,id as H,ui.inst,null());
 SendMessageW(h,0x30,font as usize,1);ui.controls.push(h);h
}
unsafe fn page(ui:&mut Ui,hw:H){
 for h in ui.controls.drain(..){DestroyWindow(h);}ui.check=null();
 let title=match ui.page{0=>"Welcome to AirClip",1=>"Installation options",2=>"Installing AirClip",_=>"AirClip is ready"};
 control(ui,hw,"STATIC",title,0,254,45,490,43,10,ui.heading);
 match ui.page{
  0=>{
   control(ui,hw,"STATIC","Install AirClip Studio on this computer.",0,254,109,490,28,11,ui.font);
   control(ui,hw,"STATIC","Your local video editor includes a timeline, motion blur,\noptical-flow slow motion and 1080p exports.",0,254,148,490,62,11,ui.font);
   control(ui,hw,"STATIC","Setup can reinstall over an existing installation.\nRunning AirClip windows will be closed.",0,254,232,490,62,11,ui.font);
  }
  1=>{
   control(ui,hw,"STATIC","INSTALL LOCATION",0,254,110,490,22,12,ui.small);
   let d=install_dir().map(|p|p.display().to_string()).unwrap_or_default();
   control(ui,hw,"STATIC",&d,0,254,139,490,40,11,ui.font);
   ui.choice=true;
   ui.check=control(ui,hw,"BUTTON","Create a desktop shortcut",0x1000b,254,210,470,40,2,ui.font);
   control(ui,hw,"STATIC","Save your work first. Setup will close AirClip and may\nend it if it does not close within a few seconds.",0,254,272,490,55,11,ui.font);
  }
  2=>{control(ui,hw,"STATIC","Extracting video tools and editor files. Please wait.",0,254,112,490,50,11,ui.font);}
  _=>{
   control(ui,hw,"STATIC","Installation completed successfully.",0,254,109,490,32,11,ui.font);
   ui.choice=true;
   ui.check=control(ui,hw,"BUTTON","Launch AirClip Studio",0x1000b,254,180,470,40,2,ui.font);
  }
 }
 if ui.page!=2{
  control(ui,hw,"BUTTON","Cancel",0x1000b,254,391,100,39,4,ui.font);
  if ui.page==1{control(ui,hw,"BUTTON","Back",0x1000b,504,391,100,39,3,ui.font);}
  let text=match ui.page{0=>"Next",1=>"Install",_=>"Finish"};
  control(ui,hw,"BUTTON",text,0x1000b,622,391,124,39,1,ui.font);
 }
 InvalidateRect(hw,std::ptr::null(),1);
}
unsafe fn paint_window(hw:H){
 let mut p:Paint=std::mem::zeroed();let dc=BeginPaint(hw,&mut p);
 fill(dc,Rect{left:0,top:0,right:800,bottom:480},BG);
 fill(dc,Rect{left:0,top:0,right:222,bottom:480},SIDE);
 fill(dc,Rect{left:221,top:0,right:222,bottom:480},LINE);
 fill(dc,Rect{left:254,top:370,right:746,bottom:371},LINE);
 UI.with(|cell|{if let Ok(state)=cell.try_borrow(){if let Some(ui)=state.as_ref(){
  DrawIconEx(dc,24,25,ui.icon,48,48,0,null(),3);
  label(dc,"AirClip",Rect{left:24,top:86,right:204,bottom:119},WHITE,ui.heading,0x20);
  label(dc,"STUDIO SETUP",Rect{left:25,top:123,right:200,bottom:145},ACC,ui.small,0x20);
  for (i,s) in ["Welcome","Options","Install","Complete"].iter().enumerate(){
   let y=184+i as i32*43;
   if i==ui.page as usize{round(dc,Rect{left:15,top:y-3,right:207,bottom:y+35},rgb(40,66,71),rgb(40,66,71),12);}
   label(dc,&format!("{:02}",i+1),Rect{left:27,top:y,right:53,bottom:y+30},if i==ui.page as usize{ACC}else{MUTED},ui.small,0x24);
   label(dc,s,Rect{left:62,top:y,right:198,bottom:y+30},if i==ui.page as usize{WHITE}else{MUTED},ui.font,0x24);
  }
 }}});EndPaint(hw,&p);
}
unsafe fn draw_button(d:&DrawItem){
 let mut text=[0u16;128];let n=GetWindowTextW(d.hwnd,text.as_mut_ptr(),128).max(0) as usize;
 let s=String::from_utf16_lossy(&text[..n]);
 UI.with(|cell|{if let Ok(state)=cell.try_borrow(){if let Some(ui)=state.as_ref(){
  let primary=d.id==1;let down=d.state&1!=0;let focus=d.state&0x10!=0;
  if d.id==2{
   fill(d.dc,d.rect,BG);
   let r=Rect{left:d.rect.left+3,top:d.rect.top+9,right:d.rect.left+25,bottom:d.rect.top+31};
   round(d.dc,r,if ui.choice{ACC}else{SIDE},if ui.choice{ACC}else{LINE},6);
   if ui.choice{label(d.dc,"✓",r,BG,ui.font,0x25);}
   let t=Rect{left:d.rect.left+37,..d.rect};label(d.dc,&s,t,WHITE,ui.font,0x24);
  }else{
   let color=if primary{if down{rgb(105,193,192)}else{ACC}}else if down{LINE}else{SIDE};
   round(d.dc,d.rect,color,if focus{ACC}else{if primary{ACC}else{LINE}},12);
   label(d.dc,&s,d.rect,if primary{BG}else{WHITE},ui.font,0x25);
  }
 }}});
}
unsafe extern "system" fn wnd(hw:H,m:u32,wp:usize,lp:isize)->L{
 match m{
  0x0014=>1,
  0x000f=>{paint_window(hw);0}
  0x0138=>{SetBkMode(wp as H,1);SetTextColor(wp as H,if GetDlgCtrlID(lp as H)==10{WHITE}else{MUTED});
   static B:std::sync::OnceLock<usize>=std::sync::OnceLock::new();*B.get_or_init(||brush(BG) as usize) as isize}
  0x002b=>{if lp!=0{draw_button(&*(lp as *const DrawItem));}1}
  0x0111=>{UI.with(|cell|{let mut s=cell.borrow_mut();let Some(ui)=s.as_mut()else{return};match wp&0xffff{
   2=>{ui.choice=!ui.choice;InvalidateRect(ui.check,std::ptr::null(),1);}
   1=>match ui.page{
    0=>{ui.page=1;page(ui,hw);}
    1=>{let link=ui.choice;ui.page=2;page(ui,hw);let h=hw as usize;std::thread::spawn(move||{
     #[cfg(not(uninstaller))] let result=std::panic::catch_unwind(||install(link)).unwrap_or_else(|_|Err("Installation failed.".into()));
     #[cfg(uninstaller)] let result:Result<String,String>=Err("Unavailable.".into());
     PostMessageW(h as H,0x8001,0,Box::into_raw(Box::new(result)) as isize);
    });}
    3=>{if ui.choice{if let Ok(dir)=install_dir(){let _=Command::new(dir.join("AirClip.exe")).current_dir(dir).spawn();}}DestroyWindow(hw);}
    _=>{}
   },
   3 if ui.page==1=>{ui.page=0;page(ui,hw);}
   4 if ui.page!=2=>{DestroyWindow(hw);}
   _=>{}
  }});0}
  0x8001=>{let result=Box::from_raw(lp as *mut Result<String,String>);UI.with(|cell|{let mut s=cell.borrow_mut();if let Some(ui)=s.as_mut(){match *result{
   Ok(note)=>{ui.page=3;page(ui,hw);if !note.is_empty(){MessageBoxW(hw,w(&note).as_ptr(),w("AirClip Setup").as_ptr(),0x30);}}
   Err(e)=>{MessageBoxW(hw,w(&e).as_ptr(),w("AirClip Setup").as_ptr(),0x10);ui.page=1;page(ui,hw);}
  }}});0}
  0x0010=>{if !UI.with(|c|c.borrow().as_ref().map(|u|u.page==2).unwrap_or(false)){DestroyWindow(hw);}0}
  0x0002=>{PostQuitMessage(0);0}
  _=>DefWindowProcW(hw,m,wp,lp)
 }
}

fn main(){
 #[cfg(all(installer_test,not(uninstaller)))] {
  if std::env::args().any(|a|a=="--test-install"){
   match install(false){Ok(_)=>std::process::exit(0),Err(e)=>{
    if let Some(p)=std::env::var_os("AIRCLIP_TEST_ERROR"){let _=fs::write(p,e);}
    std::process::exit(1)
   }}
  }
 }
 #[cfg(uninstaller)] {
  let args:Vec<_>=std::env::args().collect();
  if args.iter().any(|a|a=="--remove"){let r=remove();unsafe{MessageBoxW(null(),w(&r.err().unwrap_or_else(||"AirClip was uninstalled.".into())).as_ptr(),w("AirClip").as_ptr(),0x40);}return}
  unsafe{if MessageBoxW(null(),w("Uninstall AirClip Studio? Your imported media will be kept.").as_ptr(),w("AirClip Uninstall").as_ptr(),0x24)!=6{return}}
  if let Ok(t)=temp(){if let Ok(exe)=std::env::current_exe(){let copy=t.join("remove.exe");if fs::copy(exe,&copy).is_ok(){let _=Command::new(copy).arg("--remove").creation_flags_hidden().spawn();}}}return
 }
 #[cfg(not(uninstaller))] {
  let args:Vec<_>=std::env::args().collect();
  if args.len()==3&&args[1]=="--verify"{let _=fs::create_dir_all(&args[2]);if unpack(Path::new(&args[2])).is_err(){std::process::exit(1)}return}
  unsafe{
   CoInitializeEx(null(),2);let inst=GetModuleHandleW(std::ptr::null());
   let font=CreateFontW(-17,0,0,0,400,0,0,0,1,0,0,5,0,w("Segoe UI").as_ptr());
   let heading=CreateFontW(-28,0,0,0,600,0,0,0,1,0,0,5,0,w("Segoe UI").as_ptr());
   let small=CreateFontW(-13,0,0,0,600,0,0,0,1,0,0,5,0,w("Segoe UI").as_ptr());
   let icon=LoadIconW(inst,1usize as W);
   let cls=w("AirClipModernSetup");let wc=Wc{style:0,proc:Some(wnd),cls_extra:0,wnd_extra:0,instance:inst,icon,cursor:LoadCursorW(null(),32512usize as W),brush:brush(BG),menu:std::ptr::null(),name:cls.as_ptr()};
   RegisterClassW(&wc);let x=(GetSystemMetrics(0)-816)/2;let y=(GetSystemMetrics(1)-520)/2;
   let hw=CreateWindowExW(0,cls.as_ptr(),w("AirClip Studio Setup").as_ptr(),0x00ca0000,x,y,816,520,null(),null(),inst,null());
   if hw.is_null(){return}
   UI.with(|c|{let mut ui=Ui{page:0,controls:vec![],check:null(),choice:true,font,heading,small,inst,icon};page(&mut ui,hw);*c.borrow_mut()=Some(ui);});
   ShowWindow(hw,5);UpdateWindow(hw);let mut msg:Msg=std::mem::zeroed();while GetMessageW(&mut msg,null(),0,0)>0{if IsDialogMessageW(hw,&mut msg)==0{TranslateMessage(&msg);DispatchMessageW(&msg);}}
   CoUninitialize();
  }
 }
}
