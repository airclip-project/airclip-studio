package studio.airclip.mobile;

import android.content.Context;
import android.graphics.SurfaceTexture;
import android.media.*;
import android.net.Uri;
import android.opengl.*;
import android.os.*;
import android.view.Surface;
import java.io.IOException;
import java.nio.*;

final class VideoExport {
    interface Progress { void update(int n); }
    static final long TIMEOUT=10000;
    static void run(Context context,Uri input,Uri output,double start,double end,double speed,int height,int fps,Progress progress)throws Exception {
        MediaExtractor extractor=new MediaExtractor();
        MediaCodec decoder=null,encoder=null;
        MediaMuxer muxer=null;
        ParcelFileDescriptor fd=null;
        Renderer gl=null;
        MediaExtractor audio=null;
        try {
            extractor.setDataSource(context,input,null);
            int track=-1;
            MediaFormat source=null;
            for(int i=0;i<extractor.getTrackCount();i++){
                MediaFormat f=extractor.getTrackFormat(i);
                if(f.getString(MediaFormat.KEY_MIME).startsWith("video/")){track=i;source=f;break;}
            }
            if(track<0)throw new IOException("No video track found.");
            int sw=source.getInteger(MediaFormat.KEY_WIDTH),sh=source.getInteger(MediaFormat.KEY_HEIGHT);
            int rotation=source.containsKey(MediaFormat.KEY_ROTATION)?source.getInteger(MediaFormat.KEY_ROTATION):0;
            if(rotation==90||rotation==270){int t=sw;sw=sh;sh=t;}
            boolean portrait=sh>sw;
            int w=portrait?height:((height*16/9)/2*2);
            int h=portrait?((height*16/9)/2*2):height;
            if(Math.abs((double)sw/sh-1)<.03){w=height;h=height;}
            MediaFormat out=MediaFormat.createVideoFormat("video/avc",w,h);
            out.setInteger(MediaFormat.KEY_COLOR_FORMAT,MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            out.setInteger(MediaFormat.KEY_BIT_RATE,height==1080?18000000:9000000);
            out.setInteger(MediaFormat.KEY_FRAME_RATE,fps);out.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL,2);
            encoder=MediaCodec.createEncoderByType("video/avc");encoder.configure(out,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);
            Surface surface=encoder.createInputSurface();encoder.start();
            gl=new Renderer(surface,w,h,sw,sh);
            decoder=MediaCodec.createDecoderByType(source.getString(MediaFormat.KEY_MIME));
            decoder.configure(source,gl.inputSurface,null,0);decoder.start();
            fd=context.getContentResolver().openFileDescriptor(output,"rw");
            if(fd==null)throw new IOException("Cannot open output file.");
            muxer=new MediaMuxer(fd.getFileDescriptor(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            MediaFormat audioFormat=null;
            if(Math.abs(speed-1)<.001){
                audio=new MediaExtractor();audio.setDataSource(context,input,null);
                for(int i=0;i<audio.getTrackCount();i++){
                    MediaFormat f=audio.getTrackFormat(i);
                    if("audio/mp4a-latm".equals(f.getString(MediaFormat.KEY_MIME))){audioFormat=f;audio.selectTrack(i);break;}
                }
            }
            extractor.selectTrack(track);
            long first=Math.max(0,(long)(start*1000000)),last=Math.max(first+1,(long)(end*1000000));
            extractor.seekTo(first,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            boolean inputDone=false,outputDone=false,haveFrame=false;
            long previous=0,frame=0;int slot=0;
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            Drain drain=new Drain(encoder,muxer,audioFormat);
            while(!outputDone){
                if(!inputDone){
                    int i=decoder.dequeueInputBuffer(10000);
                    if(i>=0){
                        ByteBuffer b=decoder.getInputBuffer(i);int n=extractor.readSampleData(b,0);
                        if(n<0){decoder.queueInputBuffer(i,0,0,0,MediaCodec.BUFFER_FLAG_END_OF_STREAM);inputDone=true;}
                        else{decoder.queueInputBuffer(i,0,n,extractor.getSampleTime(),0);extractor.advance();}
                    }
                }
                int o=decoder.dequeueOutputBuffer(info,10000);
                if(o>=0){
                    boolean eos=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                    long pts=info.presentationTimeUs;
                    boolean render=info.size>0&&!eos;
                    decoder.releaseOutputBuffer(o,render);
                    if(render){
                        gl.awaitFrame();gl.capture(slot);
                        if(!haveFrame){previous=pts;haveFrame=true;}
                        long target=first+(long)(frame*1000000.0*speed/fps);
                        while(target<=pts&&target<last){
                            float alpha=pts==previous?1f:(float)Math.max(0,Math.min(1,(double)(target-previous)/(pts-previous)));
                            gl.draw(1-slot,slot,alpha,frame*1000000000L/fps);frame++;
                            drain.poll(false);
                            target=first+(long)(frame*1000000.0*speed/fps);
                        }
                        previous=pts;slot=1-slot;
                        progress.update((int)Math.min(99,Math.max(0,100.0*(pts-first)/(last-first))));
                        if(pts>=last)outputDone=true;
                    }
                    if(eos)outputDone=true;
                }
            }
            if(!haveFrame)throw new IOException("The video contains no decodable frames.");
            while(first+(long)(frame*1000000.0*speed/fps)<last){
                gl.draw(1-slot,1-slot,1,frame*1000000000L/fps);frame++;drain.poll(false);
            }
            if(frame==0)throw new IOException("The selected range is empty.");
            encoder.signalEndOfInputStream();drain.poll(true);
            if(audioFormat!=null&&audio!=null){
                audio.seekTo(first,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                ByteBuffer samples=ByteBuffer.allocateDirect(1024*1024);
                MediaCodec.BufferInfo ai=new MediaCodec.BufferInfo();
                while(true){
                    long t=audio.getSampleTime();if(t<0||t>=last)break;
                    if(t>=first){
                        samples.clear();int n=audio.readSampleData(samples,0);if(n<0)break;
                        ai.set(0,n,t-first,0);samples.position(0);samples.limit(n);muxer.writeSampleData(drain.audioTrack,samples,ai);
                    }
                    if(!audio.advance())break;
                }
            }
            muxer.stop();muxer.release();muxer=null;
            progress.update(100);
        } finally {
            if(decoder!=null){try{decoder.stop();}catch(Exception ignored){}decoder.release();}
            if(encoder!=null){try{encoder.stop();}catch(Exception ignored){}encoder.release();}
            if(gl!=null)gl.close();
            if(muxer!=null){try{muxer.stop();}catch(Exception ignored){}muxer.release();}
            if(fd!=null)fd.close();
            if(audio!=null)audio.release();
            extractor.release();
        }
    }
    static class Drain {
        MediaCodec codec;MediaMuxer mux;MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        boolean started,ended;int track,audioTrack=-1;MediaFormat audioFormat;
        Drain(MediaCodec c,MediaMuxer m,MediaFormat a){codec=c;mux=m;audioFormat=a;}
        void poll(boolean finish)throws Exception{
            long deadline=SystemClock.elapsedRealtime()+30000;
            while(!ended){
                int i=codec.dequeueOutputBuffer(info,finish?10000:0);
                if(i==MediaCodec.INFO_TRY_AGAIN_LATER){
                    if(!finish)return;
                    if(SystemClock.elapsedRealtime()>deadline)throw new IOException("Encoder timed out.");
                }else if(i==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                    if(started)throw new IOException("Encoder format changed.");
                    track=mux.addTrack(codec.getOutputFormat());
                    if(audioFormat!=null)audioTrack=mux.addTrack(audioFormat);
                    mux.start();started=true;
                }else if(i>=0){
                    ByteBuffer b=codec.getOutputBuffer(i);
                    if((info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)!=0)info.size=0;
                    if(info.size>0&&started){b.position(info.offset);b.limit(info.offset+info.size);mux.writeSampleData(track,b,info);}
                    ended=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                    codec.releaseOutputBuffer(i,false);
                }
            }
        }
    }
    static class Renderer {
        EGLDisplay display;EGLContext context;EGLSurface window;
        SurfaceTexture texture;Surface inputSurface;HandlerThread events;
        final Object frameLock=new Object();boolean available;
        int width,height,sourceWidth,sourceHeight,oes,programO,programMix;
        int[] textures=new int[2],fbos=new int[2];
        FloatBuffer vertices=buffer(-1,-1,1,-1,-1,1,1,1);
        FloatBuffer coords=buffer(0,0,1,0,0,1,1,1);
        float[] matrix=new float[16];
        static FloatBuffer buffer(float... v){
            FloatBuffer b=ByteBuffer.allocateDirect(v.length*4).order(ByteOrder.nativeOrder()).asFloatBuffer();b.put(v).position(0);return b;
        }
        static int shader(int type,String code){
            int s=GLES20.glCreateShader(type);GLES20.glShaderSource(s,code);GLES20.glCompileShader(s);
            int[] ok=new int[1];GLES20.glGetShaderiv(s,GLES20.GL_COMPILE_STATUS,ok,0);
            if(ok[0]==0)throw new IllegalStateException(GLES20.glGetShaderInfoLog(s));return s;
        }
        static int program(String frag){
            String vert="attribute vec2 aPos; attribute vec2 aUv; uniform mat4 uMatrix; varying vec2 uv; void main(){gl_Position=vec4(aPos,0.,1.);uv=(uMatrix*vec4(aUv,0.,1.)).xy;}";
            int p=GLES20.glCreateProgram();GLES20.glAttachShader(p,shader(GLES20.GL_VERTEX_SHADER,vert));
            GLES20.glAttachShader(p,shader(GLES20.GL_FRAGMENT_SHADER,frag));GLES20.glLinkProgram(p);
            int[] ok=new int[1];GLES20.glGetProgramiv(p,GLES20.GL_LINK_STATUS,ok,0);
            if(ok[0]==0)throw new IllegalStateException(GLES20.glGetProgramInfoLog(p));return p;
        }
        Renderer(Surface surface,int w,int h,int sw,int sh){
            width=w;height=h;sourceWidth=sw;sourceHeight=sh;
            display=EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY);
            int[] version=new int[2];if(!EGL14.eglInitialize(display,version,0,version,1))throw new IllegalStateException("EGL unavailable");
            int[] attrs={EGL14.EGL_RED_SIZE,8,EGL14.EGL_GREEN_SIZE,8,EGL14.EGL_BLUE_SIZE,8,EGL14.EGL_RENDERABLE_TYPE,EGL14.EGL_OPENGL_ES2_BIT,0x3142,1,EGL14.EGL_NONE};
            EGLConfig[] configs=new EGLConfig[1];int[] count=new int[1];
            if(!EGL14.eglChooseConfig(display,attrs,0,configs,0,1,count,0)||count[0]==0)throw new IllegalStateException("No video EGL config");
            context=EGL14.eglCreateContext(display,configs[0],EGL14.EGL_NO_CONTEXT,new int[]{EGL14.EGL_CONTEXT_CLIENT_VERSION,2,EGL14.EGL_NONE},0);
            window=EGL14.eglCreateWindowSurface(display,configs[0],surface,new int[]{EGL14.EGL_NONE},0);
            if(!EGL14.eglMakeCurrent(display,window,window,context))throw new IllegalStateException("Cannot initialize video surface");
            programO=program("#extension GL_OES_EGL_image_external : require\nprecision mediump float; varying vec2 uv; uniform samplerExternalOES tex; void main(){gl_FragColor=texture2D(tex,uv);}");
            programMix=program("precision mediump float; varying vec2 uv; uniform sampler2D a; uniform sampler2D b; uniform float alpha; void main(){gl_FragColor=mix(texture2D(a,uv),texture2D(b,uv),alpha);}");
            int[] id=new int[1];GLES20.glGenTextures(1,id,0);oes=id[0];GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,oes);
            params(GLES11Ext.GL_TEXTURE_EXTERNAL_OES);
            texture=new SurfaceTexture(oes);events=new HandlerThread("AirClip frames");events.start();
            texture.setOnFrameAvailableListener(t->{synchronized(frameLock){available=true;frameLock.notifyAll();}},new Handler(events.getLooper()));
            inputSurface=new Surface(texture);
            GLES20.glGenTextures(2,textures,0);GLES20.glGenFramebuffers(2,fbos,0);
            for(int i=0;i<2;i++){
                GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,textures[i]);params(GLES20.GL_TEXTURE_2D);
                GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D,0,GLES20.GL_RGBA,w,h,0,GLES20.GL_RGBA,GLES20.GL_UNSIGNED_BYTE,null);
                GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER,fbos[i]);
                GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER,GLES20.GL_COLOR_ATTACHMENT0,GLES20.GL_TEXTURE_2D,textures[i],0);
                if(GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER)!=GLES20.GL_FRAMEBUFFER_COMPLETE)throw new IllegalStateException("Video buffer unavailable");
            }
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER,0);
        }
        void params(int target){
            GLES20.glTexParameteri(target,GLES20.GL_TEXTURE_MIN_FILTER,GLES20.GL_LINEAR);
            GLES20.glTexParameteri(target,GLES20.GL_TEXTURE_MAG_FILTER,GLES20.GL_LINEAR);
            GLES20.glTexParameteri(target,GLES20.GL_TEXTURE_WRAP_S,GLES20.GL_CLAMP_TO_EDGE);
            GLES20.glTexParameteri(target,GLES20.GL_TEXTURE_WRAP_T,GLES20.GL_CLAMP_TO_EDGE);
        }
        void awaitFrame()throws Exception{
            synchronized(frameLock){
                long deadline=SystemClock.elapsedRealtime()+5000;
                while(!available){long left=deadline-SystemClock.elapsedRealtime();if(left<=0)throw new IOException("Decoder frame timed out.");frameLock.wait(left);}
                available=false;
            }
            texture.updateTexImage();texture.getTransformMatrix(matrix);
        }
        void attributes(int p,float[] transform){
            GLES20.glUseProgram(p);int a=GLES20.glGetAttribLocation(p,"aPos"),b=GLES20.glGetAttribLocation(p,"aUv");
            vertices.position(0);coords.position(0);GLES20.glVertexAttribPointer(a,2,GLES20.GL_FLOAT,false,0,vertices);
            GLES20.glVertexAttribPointer(b,2,GLES20.GL_FLOAT,false,0,coords);GLES20.glEnableVertexAttribArray(a);GLES20.glEnableVertexAttribArray(b);
            GLES20.glUniformMatrix4fv(GLES20.glGetUniformLocation(p,"uMatrix"),1,false,transform,0);
        }
        void capture(int slot){
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER,fbos[slot]);GLES20.glViewport(0,0,width,height);
            GLES20.glClearColor(0,0,0,1);GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT);
            double scale=Math.min((double)width/sourceWidth,(double)height/sourceHeight);
            int w=(int)(sourceWidth*scale),h=(int)(sourceHeight*scale);
            GLES20.glViewport((width-w)/2,(height-h)/2,w,h);
            attributes(programO,matrix);GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES,oes);
            GLES20.glUniform1i(GLES20.glGetUniformLocation(programO,"tex"),0);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP,0,4);GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER,0);
        }
        final float[] identity={1f,0f,0f,0f, 0f,1f,0f,0f, 0f,0f,1f,0f, 0f,0f,0f,1f};
        void draw(int a,int b,float alpha,long ns){
            GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER,0);GLES20.glViewport(0,0,width,height);
            attributes(programMix,identity);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0);GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,textures[a]);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE1);GLES20.glBindTexture(GLES20.GL_TEXTURE_2D,textures[b]);
            GLES20.glUniform1i(GLES20.glGetUniformLocation(programMix,"a"),0);
            GLES20.glUniform1i(GLES20.glGetUniformLocation(programMix,"b"),1);
            GLES20.glUniform1f(GLES20.glGetUniformLocation(programMix,"alpha"),alpha);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP,0,4);
            EGLExt.eglPresentationTimeANDROID(display,window,ns);
            if(!EGL14.eglSwapBuffers(display,window))throw new IllegalStateException("Video surface failed");
        }
        void close(){
            inputSurface.release();texture.release();events.quitSafely();
            EGL14.eglMakeCurrent(display,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_SURFACE,EGL14.EGL_NO_CONTEXT);
            EGL14.eglDestroySurface(display,window);EGL14.eglDestroyContext(display,context);EGL14.eglTerminate(display);
        }
    }
}
