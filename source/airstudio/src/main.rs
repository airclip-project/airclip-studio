#![windows_subsystem = "windows"]
use std::{ffi::c_void, path::PathBuf, process::Command, sync::OnceLock};
type H=*mut c_void; type W=*const u16; type L=isize;
fn w(s:&str)->Vec<u16>{s.encode_utf16().chain(Some(0)).collect()}
fn null()->H{std::ptr::null_mut()} fn wnull()->W{std::ptr::null()}
#[repr(C)]struct Pt{x:i32,y:i32}
#[repr(C)]struct Msg{hwnd:H,message:u32,wparam:usize,lparam:isize,time:u32,pt:Pt,private:u32}
type Proc=unsafe extern "system" fn(H,u32,usize,isize)->L;
#[repr(C)]struct Wc{style:u32,proc:Option<Proc>,ce:i32,we:i32,inst:H,icon:H,cursor:H,brush:H,menu:W,name:W}
#[link(name="user32")]extern "system"{
 fn RegisterClassW(c:*const Wc)->u16;fn CreateWindowExW(ex:u32,cl:W,ti:W,st:u32,x:i32,y:i32,ww:i32,hh:i32,pa:H,me:H,ins:H,lp:H)->H;
 fn DefWindowProcW(h:H,m:u32,wp:usize,lp:isize)->L;fn GetMessageW(m:*mut Msg,h:H,a:u32,b:u32)->i32;
 fn TranslateMessage(m:*const Msg)->i32;fn DispatchMessageW(m:*const Msg)->L;fn ShowWindow(h:H,n:i32)->i32;fn UpdateWindow(h:H)->i32;
 fn DestroyWindow(h:H)->i32;fn PostQuitMessage(n:i32);fn SendMessageW(h:H,m:u32,wp:usize,lp:isize)->L;
 fn GetModuleHandleW(s:W)->H;fn LoadCursorW(i:H,n:W)->H;fn LoadIconW(i:H,n:W)->H;fn MessageBoxW(h:H,t:W,c:W,f:u32)->i32;
}
#[link(name="gdi32")]extern "system"{fn CreateFontW(h:i32,w:i32,e:i32,o:i32,weight:i32,i:u32,u:u32,s:u32,ch:u32,out:u32,cl:u32,q:u32,p:u32,f:W)->H;fn GetStockObject(n:i32)->H;}
#[link(name="shell32")]extern "system"{fn ShellExecuteW(h:H,op:W,f:W,p:W,d:W,s:i32)->H;}
#[link(name="comdlg32")]extern "system"{fn GetOpenFileNameW(p:*mut Ofn)->i32;}
#[repr(C)]struct Ofn{size:u32,owner:H,inst:H,filter:W,custom:*mut u16,maxcustom:u32,index:u32,file:*mut u16,maxfile:u32,title:*mut u16,maxtitle:u32,initial:W,caption:W,flags:u32,offset:u16,ext:u16,defext:W,data:isize,hook:H,template:W,reserved:H,r2:u32,f2:u32}
static mut WINDOW:H=std::ptr::null_mut(); static FONT:OnceLock<usize>=OnceLock::new();
unsafe fn button(text:&str,id:usize,x:i32,y:i32,width:i32){let h=CreateWindowExW(0,w("BUTTON").as_ptr(),w(text).as_ptr(),0x50000000|0x1000b,x,y,width,45,WINDOW,id as H,GetModuleHandleW(wnull()),null());SendMessageW(h,0x30,*FONT.get().unwrap(),1);}
unsafe fn label(text:&str,x:i32,y:i32,width:i32,height:i32){let h=CreateWindowExW(0,w("STATIC").as_ptr(),w(text).as_ptr(),0x50000000,x,y,width,height,WINDOW,null(),GetModuleHandleW(wnull()),null());SendMessageW(h,0x30,*FONT.get().unwrap(),1);}
fn install_dir()->PathBuf{std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir).join("Programs").join("AirClip")}
fn launch(name:&str){let p=install_dir().join("tools").join(name);if p.exists(){let _=Command::new(p).spawn();}else{unsafe{MessageBoxW(WINDOW,w(&format!("{name} is missing. Run AirStudio setup to repair the installation.")).as_ptr(),w("AirStudio").as_ptr(),0x30);}}}
fn choose_pdf()->Option<PathBuf>{unsafe{let mut b=vec![0u16;32768];let filter=w("PDF files\0*.pdf\0All files\0*.*\0\0");let mut o:Ofn=std::mem::zeroed();o.size=std::mem::size_of::<Ofn>() as u32;o.owner=WINDOW;o.filter=filter.as_ptr();o.file=b.as_mut_ptr();o.maxfile=b.len() as u32;let caption=w("Open a PDF");o.caption=caption.as_ptr();o.flags=0x80000|0x800|0x1000;if GetOpenFileNameW(&mut o)==0{return None};let n=b.iter().position(|v|*v==0)?;Some(PathBuf::from(String::from_utf16_lossy(&b[..n])))}}
unsafe extern "system" fn proc(h:H,m:u32,wp:usize,lp:isize)->L{match m{
 0x0111=>{let id=wp&0xffff;match id{1=>launch("AirClip.exe"),2=>launch("AirPhoto.exe"),3=>launch("AirAudio.exe"),4=>launch("AirDesign.exe"),5=>launch("AirColor.exe"),6=>launch("AirCGI.exe"),7=>{if let Some(p)=choose_pdf(){if let Err(e)=pdf_merge(&[p.clone()],&p.with_file_name(format!("{}-optimized.pdf",p.file_stem().unwrap_or_default().to_string_lossy()))){MessageBoxW(h,w(&e).as_ptr(),w("AirPDF").as_ptr(),0x10);}}else{launch("AirPDF.exe")}},8=>{let _=ShellExecuteW(h,w("open").as_ptr(),w("https://airclip-project.github.io/airclip-studio/").as_ptr(),wnull(),wnull(),1);},_=>{}}0}
 0x0010=>{DestroyWindow(h);0},0x0002=>{PostQuitMessage(0);0},_=>DefWindowProcW(h,m,wp,lp)
}}
fn pdf_merge(inputs:&[PathBuf],out:&PathBuf)->Result<(),String>{use lopdf::{Document,Object};if inputs.is_empty(){return Err("Select one or more PDF files.".into())}let mut docs=Vec::new();for p in inputs{let mut d=Document::load(p).map_err(|e|format!("Could not open {}: {e}",p.display()))?;d.renumber_objects();docs.push(d);}if docs.len()==1{docs.remove(0).save(out).map_err(|e|e.to_string())?;return Ok(())}let mut dst=Document::with_version("1.5");let pages_id=dst.new_object_id();let mut kids=Vec::new();for mut doc in docs{let pages=doc.get_pages();let ids=pages.values().copied().collect::<Vec<_>>();doc.renumber_objects_with(dst.max_id+1);let offset=dst.max_id;for id in ids{let new=(id.0+offset,id.1);if let Some(Object::Dictionary(page))=doc.objects.get_mut(&new){page.set("Parent",pages_id);}kids.push(Object::Reference(new));}dst.objects.extend(doc.objects);}let pages=kids.len();dst.objects.insert(pages_id,Object::Dictionary(lopdf::Dictionary::from_iter([("Type",Object::Name(b"Pages".to_vec())),("Kids",Object::Array(kids)),("Count",Object::Integer(pages as i64))])));let catalog=dst.add_object(lopdf::dictionary!{"Type"=>"Catalog","Pages"=>pages_id});dst.trailer.set("Root",catalog);dst.compress();dst.save(out).map_err(|e|e.to_string())?;Ok(())}
fn main(){unsafe{let ins=GetModuleHandleW(wnull());let _=FONT.set(CreateFontW(-19,0,0,0,500,0,0,0,1,0,0,5,0,w("Segoe UI").as_ptr()) as usize);let class=w("AirStudioNative");let wc=Wc{style:0,proc:Some(proc),ce:0,we:0,inst:ins,icon:LoadIconW(null(),32512usize as W),cursor:LoadCursorW(null(),32512usize as W),brush:GetStockObject(4),menu:wnull(),name:class.as_ptr()};RegisterClassW(&wc);let mut hwnd=CreateWindowExW(0,class.as_ptr(),w("AirStudio").as_ptr(),0x00ca0000,220,140,780,650,null(),null(),ins,null());WINDOW=hwnd;if hwnd.is_null(){return}label("AIR CREATIVE SUITE",36,26,650,34);label("Open a native Rust app",36,65,650,30);for (id,name) in [(1,"AirClip   Video editing"),(7,"AirPDF   Open and resave a PDF"),(8,"Air Creative website and downloads")]{let row=(id-1) as i32;button(name,id,38,116+(row.min(2))*56,680);}ShowWindow(hwnd,5);UpdateWindow(hwnd);let mut msg:Msg=std::mem::zeroed();while GetMessageW(&mut msg,null(),0,0)>0{TranslateMessage(&msg);DispatchMessageW(&msg);}}}
