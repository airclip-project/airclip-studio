package studio.airclip.mobile;

import android.app.*;
import android.content.*;
import android.database.Cursor;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.*;
import java.io.*;

public class MainActivity extends Activity {
    static final int BG=0xff17191d, PANEL=0xff24272c, LINE=0xff383c43, FG=0xffe9edf2, MUTED=0xffa3a9b5, ACC=0xff44cfc4;
    static final int IMPORT=10, EXPORT=11;
    JSONArray projects;
    JSONObject project;
    LinearLayout root, content;
    VideoView video;
    boolean editing, exporting;
    int dp(float x){return Math.round(x*getResources().getDisplayMetrics().density);}
    boolean tablet(){return getResources().getConfiguration().screenWidthDp>=700;}
    GradientDrawable bg(int color,int radius){GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));return d;}
    TextView text(String s,int size,int color){TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(color);return v;}
    void pad(View v,int p){v.setPadding(dp(p),dp(p),dp(p),dp(p));}
    LinearLayout column(){LinearLayout v=new LinearLayout(this);v.setOrientation(LinearLayout.VERTICAL);return v;}
    LinearLayout row(){LinearLayout v=new LinearLayout(this);v.setGravity(Gravity.CENTER_VERTICAL);return v;}
    void add(LinearLayout l,View v){l.addView(v);}
    void gap(LinearLayout l,int n){l.addView(new View(this),new LinearLayout.LayoutParams(1,dp(n)));}
    void wide(LinearLayout l,View v){l.addView(v,new LinearLayout.LayoutParams(-1,-2));}
    void weight(LinearLayout l,View v){l.addView(v,new LinearLayout.LayoutParams(0,-2,1));}
    Button button(String label,boolean primary,Runnable action){
        Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextColor(primary?BG:FG);
        b.setBackgroundTintList(null);b.setBackground(bg(primary?ACC:LINE,12));b.setOnClickListener(v->action.run());return b;
    }
    void reset(boolean edit){
        editing=edit;video=null;root=column();root.setBackgroundColor(BG);setContentView(root);
        if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,insets)->{
            android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
            v.setPadding(bars.left,bars.top,bars.right,bars.bottom);return insets;
        });
        LinearLayout bar=row();pad(bar,14);bar.setBackgroundColor(PANEL);wide(root,bar);
        if(edit)add(bar,button("‹ Home",false,()->{if(!exporting)home();}));
        ImageView cloud=new ImageView(this);cloud.setImageResource(getResources().getIdentifier("airclip_icon","drawable",getPackageName()));cloud.setScaleType(ImageView.ScaleType.FIT_CENTER);
        bar.addView(cloud,new LinearLayout.LayoutParams(dp(36),dp(36)));
        TextView brand=text("  AirClip",23,FG);brand.setTypeface(Typeface.DEFAULT_BOLD);weight(bar,brand);
        add(bar,text("STUDIO",11,MUTED));
        ScrollView scroll=new ScrollView(this);scroll.setFillViewport(false);root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        content=column();pad(content,18);scroll.addView(content);
    }
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        getWindow().setStatusBarColor(BG);getWindow().setNavigationBarColor(BG);
        try{projects=new JSONArray(getPreferences(0).getString("projects","[]"));}catch(Exception e){projects=new JSONArray();}
        home();
    }
    void save(){getPreferences(0).edit().putString("projects",projects.toString()).apply();}
    String name(JSONObject p){return p.optString("name","Untitled project");}
    File cover(JSONObject p){return new File(getFilesDir(),"cover-"+p.optString("id")+".jpg");}
    void makeCover(JSONObject p,Uri uri){
        new Thread(()->{
            MediaMetadataRetriever r=new MediaMetadataRetriever();
            try{
                r.setDataSource(this,uri);
                Bitmap b=Build.VERSION.SDK_INT>=27?r.getScaledFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST_SYNC,480,270):r.getFrameAtTime(0,MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                if(b!=null){try(FileOutputStream out=new FileOutputStream(cover(p))){b.compress(Bitmap.CompressFormat.JPEG,82,out);}b.recycle();}
            }catch(Exception ignored){}finally{try{r.release();}catch(Exception ignored){}}
        }).start();
    }
    void set(JSONObject p,String key,Object value){try{p.put(key,value);}catch(JSONException ignored){}save();}
    void home(){
        if(video!=null)video.stopPlayback();
        project=null;reset(false);
        ImageView logo=new ImageView(this);logo.setImageResource(getResources().getIdentifier("airclip_logo","drawable",getPackageName()));logo.setScaleType(ImageView.ScaleType.FIT_CENTER);
        content.addView(logo,new LinearLayout.LayoutParams(dp(78),dp(78)));gap(content,12);
        TextView kicker=text("YOUR WORKSPACE",12,ACC);wide(content,kicker);gap(content,8);
        TextView title=text("Project home",34,FG);title.setTypeface(Typeface.DEFAULT_BOLD);wide(content,title);
        wide(content,text("Pick up an edit or start something new.",15,MUTED));gap(content,18);
        wide(content,button("＋ New project",true,()->{
            JSONObject p=new JSONObject();try{p.put("id",UUID.randomUUID().toString());p.put("name","Untitled project");p.put("speed",0.5);p.put("fps",60);p.put("height",1080);}catch(Exception ignored){}
            projects.put(p);save();project=p;editor();
        }));
        gap(content,22);wide(content,text("Recent projects",21,FG));gap(content,10);
        if(projects.length()==0)wide(content,text("Your projects will appear here.",15,MUTED));
        LinearLayout currentRow=null;
        for(int i=projects.length()-1,n=0;i>=0;i--,n++){
            JSONObject p=projects.optJSONObject(i);if(p==null)continue;
            if(!tablet()||n%2==0){currentRow=row();currentRow.setGravity(Gravity.TOP);wide(content,currentRow);}
            LinearLayout card=column();pad(card,16);card.setBackground(bg(PANEL,16));
            Bitmap thumb=BitmapFactory.decodeFile(cover(p).getAbsolutePath());
            if(thumb!=null){ImageView im=new ImageView(this);im.setImageBitmap(thumb);im.setScaleType(ImageView.ScaleType.CENTER_CROP);card.addView(im,new LinearLayout.LayoutParams(-1,dp(110)));}
            else{TextView mark=text("◆",26,ACC);wide(card,mark);}
            gap(card,8);
            wide(card,text(name(p),19,FG));wide(card,text(p.has("uri")?"Video project":"Empty project",13,MUTED));
            card.setOnClickListener(v->{project=p;editor();});
            card.setOnLongClickListener(v->{new AlertDialog.Builder(this).setTitle("Remove project?").setMessage("Remove this project from AirClip? The original video stays on your device.").setNegativeButton("Cancel",null).setPositiveButton("Remove",(d,w)->{for(int j=0;j<projects.length();j++)if(projects.optJSONObject(j)==p){projects.remove(j);break;}save();home();}).show();return true;});
            LinearLayout.LayoutParams cp=new LinearLayout.LayoutParams(0,-2,1);cp.setMargins(0,0,dp(8),dp(10));currentRow.addView(card,cp);
        }
    }
    void editor(){
        reset(true);
        EditText title=new EditText(this);title.setSingleLine(true);title.setTextColor(FG);title.setText(name(project));title.setSelectAllOnFocus(false);
        title.addTextChangedListener(new android.text.TextWatcher(){public void beforeTextChanged(CharSequence s,int a,int c,int f){}public void onTextChanged(CharSequence s,int a,int b,int c){set(project,"name",s.toString());}public void afterTextChanged(android.text.Editable e){}});
        wide(content,title);gap(content,10);
        LinearLayout panels=tablet()?row():column();if(tablet())panels.setGravity(Gravity.TOP);wide(content,panels);
        LinearLayout preview=column(), settings=column();pad(preview,10);pad(settings,12);preview.setBackground(bg(PANEL,16));settings.setBackground(bg(PANEL,16));
        if(tablet()){weight(panels,preview);panels.addView(settings,new LinearLayout.LayoutParams(dp(300),-2));}
        else{wide(panels,preview);}
        wide(preview,text("Preview",16,FG));gap(preview,8);
        String uri=project.optString("uri","");
        if(uri.isEmpty()){
            TextView empty=text("▶\nImport a video to begin",17,MUTED);empty.setGravity(Gravity.CENTER);empty.setBackground(bg(BG,10));
            preview.addView(empty,new LinearLayout.LayoutParams(-1,dp(190)));
        }else{
            video=new VideoView(this);video.setBackgroundColor(0xff000000);preview.addView(video,new LinearLayout.LayoutParams(-1,dp(tablet()?290:205)));
            VideoView view=video;JSONObject current=project;
            view.setOnPreparedListener(mp->{view.seekTo((int)(current.optDouble("start",0)*1000));});
            view.setVideoURI(Uri.parse(uri));
            video.setOnErrorListener((mp,a,b)->{toast("This video could not be previewed. Check file access.");return true;});
            wide(preview,button("▶ Play / pause",false,()->{if(video!=null){if(video.isPlaying())video.pause();else video.start();}}));
        }
        gap(preview,8);wide(preview,button(uri.isEmpty()?"Import media":"Replace video",true,this::pickVideo));
        if(!tablet()){gap(panels,12);wide(panels,settings);}
        wide(settings,text("Clip settings",19,FG));gap(settings,8);
        double duration=project.optDouble("duration",0);
        if(duration>0){
            wide(settings,text("Trim start",14,MUTED));
            SeekBar start=seek(settings,project.optDouble("start",0),duration);
            wide(settings,text("Trim end",14,MUTED));
            SeekBar end=seek(settings,project.optDouble("end",duration),duration);
            watchSeek(start,n->{double t=Math.min(n,project.optDouble("end",duration)-.05);set(project,"start",Math.max(0,t));if(video!=null)video.seekTo((int)(Math.max(0,t)*1000));},duration);
            watchSeek(end,n->{double t=Math.max(n,project.optDouble("start",0)+.05);set(project,"end",Math.min(duration,t));if(video!=null)video.seekTo((int)(Math.min(duration,t)*1000));},duration);
        }
        choose(settings,"Speed","speed",new String[]{"0.25×","0.5×","1×","2×"},new double[]{.25,.5,1,2});
        choose(settings,"Resolution","height",new String[]{"1080p","720p","1440p","2160p"},new double[]{1080,720,1440,2160});
        choose(settings,"Frame rate","fps",new String[]{"30 fps","60 fps","120 fps","240 fps"},new double[]{30,60,120,240});
        choose(settings,"Aspect ratio","aspect",new String[]{"16:9","9:16","1:1","4:3"},new double[]{0,1,2,3});
        Switch auto=new Switch(this);auto.setText("Auto-render after import");auto.setTextColor(FG);auto.setChecked(getPreferences(0).getBoolean("auto_render",true));auto.setOnCheckedChangeListener((v,on)->getPreferences(0).edit().putBoolean("auto_render",on).apply());wide(settings,auto);
        gap(settings,10);
        Button out=button("Export MP4",true,()->{if(!exporting&&project.has("uri"))exportFile();else toast("Import a video first.");});wide(settings,out);
        wide(settings,text("Blended frames for slow motion. AAC audio is kept at 1× when available.",12,MUTED));
    }
    SeekBar seek(LinearLayout l,double v,double max){SeekBar s=new SeekBar(this);s.setMax(1000);s.setProgress((int)(v/max*1000));wide(l,s);return s;}
    interface NumberAction{void change(double n);}
    void watchSeek(SeekBar s,NumberAction f,double max){s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
        public void onProgressChanged(SeekBar b,int p,boolean user){if(user)f.change(max*p/1000);}
        public void onStartTrackingTouch(SeekBar b){}public void onStopTrackingTouch(SeekBar b){}
    });}
    void choose(LinearLayout l,String label,String key,String[] labels,double[] values){
        gap(l,8);wide(l,text(label,14,MUTED));Spinner s=new Spinner(this);
        ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,labels);a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);s.setAdapter(a);
        double val=project.optDouble(key,values[0]);for(int i=0;i<values.length;i++)if(values[i]==val)s.setSelection(i);
        wide(l,s);JSONObject p=project;
        s.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){public void onNothingSelected(AdapterView<?> v){}public void onItemSelected(AdapterView<?> v,View w,int i,long id){set(p,key,values[i]);}});
    }
    void pickVideo(){Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.setType("video/*");i.addCategory(Intent.CATEGORY_OPENABLE);i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);startActivityForResult(i,IMPORT);}
    @Override protected void onActivityResult(int req,int result,Intent data){
        super.onActivityResult(req,result,data);if(result!=RESULT_OK||data==null||data.getData()==null||project==null)return;
        Uri uri=data.getData();
        if(req==IMPORT){
            try{
                getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
                MediaMetadataRetriever r=new MediaMetadataRetriever();r.setDataSource(this,uri);
                double dur=Double.parseDouble(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION))/1000;r.release();
                if(dur<=0)throw new IllegalArgumentException();
                set(project,"uri",uri.toString());set(project,"duration",dur);set(project,"start",0);set(project,"end",dur);makeCover(project,uri);editor();if(getPreferences(0).getBoolean("auto_render",true))exportFile();
            }catch(Exception e){toast("Could not read this video.");}
        }else if(req==EXPORT)runExport(uri);
    }
    void exportFile(){if(video!=null)video.pause();Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT);i.setType("video/mp4");i.addCategory(Intent.CATEGORY_OPENABLE);i.putExtra(Intent.EXTRA_TITLE,"AirClip-export.mp4");startActivityForResult(i,EXPORT);}
    void runExport(Uri output){
        exporting=true;JSONObject p=project;ProgressDialog d=new ProgressDialog(this);d.setTitle("Rendering video");d.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);d.setMax(100);d.setCancelable(false);d.show();
        new Thread(()->{
            String error=null;
            try{VideoExport.run(this,Uri.parse(p.getString("uri")),output,p.optDouble("start",0),p.optDouble("end"),p.optDouble("speed",.5),p.optInt("height",1080),p.optInt("fps",60),n->runOnUiThread(()->d.setProgress(n)));}
            catch(Exception e){error=e.getMessage()==null?"Device encoder failed":e.getMessage();}
            String message=error;runOnUiThread(()->{exporting=false;d.dismiss();toast(message==null?"Export saved":"Export failed: "+message);});
        }).start();
    }
    void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
    @Override public void onBackPressed(){if(exporting)return;if(editing)home();else super.onBackPressed();}
    @Override public void onConfigurationChanged(android.content.res.Configuration c){
        super.onConfigurationChanged(c);
        if(!exporting){if(editing&&project!=null){if(video!=null)video.stopPlayback();editor();}else home();}
    }
}
