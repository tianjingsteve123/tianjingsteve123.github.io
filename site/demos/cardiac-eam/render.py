"""Render the English ARGO Pt1 homepage replay. Python 3.9+, Pillow, NumPy, ffmpeg/libx264, C++17.
Run: python3 render.py index.html
Uses a 2x supersampled CPU z-buffer on the genuine three-dimensional endocardial surface.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import re, json, sys, math, subprocess, ctypes as ct
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

DIR=Path(__file__).resolve().parent
SOURCE=Path(sys.argv[1]).read_text()
D=json.loads(re.search(r'<script\b[^>]*\bid=["\x27]data["\x27][^>]*>(.*?)</script>',SOURCE,re.S).group(1))
V=np.array(D['xyz'],dtype=np.float64)-[54,-69,130]
F=np.array(D['faces'],np.int32)
LAT=np.array(D['values'],float)[:,1]
assert V.shape==(4268,3) and F.shape==(8742,3) and np.isnan(LAT).sum()==617
fn=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]])
N=np.zeros_like(V)
for col in F.T: np.add.at(N,col,fn)
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-10)

RASTER=r'''
#include <algorithm>
#include <cmath>
using namespace std;
struct Point {float x,y,z,u,v,w,t;};
extern "C" void render(const Point *p, const int *faces, int n, float clock, int width,int height, unsigned char *out,float *zbuf){
  for (int idx=0;idx<3*n;idx+=3){
    Point a=p[faces[idx]],b=p[faces[idx+1]],c=p[faces[idx+2]];
    float dx=b.x-a.x,ex=c.x-a.x,dy=b.y-a.y,ey=c.y-a.y,dz=b.z-a.z,ez=c.z-a.z;
    float det=dx*ey-ex*dy;
    if(fabs(det)<1e-4f) continue;
    float area=fabs(det);
    float ia=area/sqrtf((ex-dx)*(ex-dx)+(ey-dy)*(ey-dy)),ib=area/sqrtf(ex*ex+ey*ey),ic=area/sqrtf(dx*dx+dy*dy);
    int x0=max(0,(int)ceilf(min({a.x,b.x,c.x}))),x1=min(width-1,(int)floorf(max({a.x,b.x,c.x})));
    int y0=max(0,(int)ceilf(min({a.y,b.y,c.y}))),y1=min(height-1,(int)floorf(max({a.y,b.y,c.y})));
    float nx0=(dy*ez-dz*ey)/det,ny0=(dz*ex-dx*ez)/det,n0=1/sqrtf(nx0*nx0+ny0*ny0+1);
    bool known=isfinite(a.t)&&isfinite(b.t)&&isfinite(c.t);
    for (int y=y0;y<=y1;y++)for(int x=x0;x<=x1;x++){
      float j=((x-a.x)*ey-(y-a.y)*ex)/det,k=((y-a.y)*dx-(x-a.x)*dy)/det,i=1-j-k;
      if(min({i,j,k})<-.00001f) continue;
      int q=y*width+x;
      float z=a.z+j*dz+k*ez;
      if(z<zbuf[q]) continue;
      zbuf[q]=z;
      float t=known?(i*a.t+j*b.t+k*c.t):(i>j&&i>k?a.t:j>k?b.t:c.t);
      float nx=.77f*(i*a.u+j*b.u+k*c.u)+.23f*nx0*n0;
      float ny=.77f*(i*a.v+j*b.v+k*c.v)+.23f*ny0*n0;
      float nz=.77f*(i*a.w+j*b.w+k*c.w)+.23f*n0;
      float norm=1/sqrtf(nx*nx+ny*ny+nz*nz+.00001f);
      nx*=norm;ny*=norm;nz*=norm;
      float facing=fabs(nz);
      float diffuse=max(0.f,-.39f*nx-.54f*ny+.75f*nz);
      float spec=max(0.f,-.2f*nx-.28f*ny+.938f*nz); spec*=spec;spec*=spec;spec*=spec;spec*=spec;spec*=spec;
      float edge=1-facing;edge*=edge;
      float light=.43f+.57f*diffuse+.08f*facing+.00026f*z;
      float line=max(0.f,1.f-min({i*ia,j*ib,k*ic})/1.45f);
      float glint=30*spec;
      float r,g,bl,dt=clock-t;
      if(!isfinite(t)){ r=124;g=136;bl=151;}
      else if(dt< -6){ r=46;g=93;bl=145;}
      else if(dt<=6){r=255;g=226;bl=116;light=.81f+.24f*light;glint+=max(0.f,1.f-fabs(dt)/5.f)*48;}
      else if(dt<21){float f=(dt-6)/15;r=255;g=167-65*f;bl=56-12*f;light=.69f+.33f*light;}
      else{r=18;g=190;bl=174;}
      float hi=glint+line*16;
      int o=q*4;
      out[o]=min(255.f,r*light+hi+edge*29);
      out[o+1]=min(255.f,g*light+hi+edge*73);
      out[o+2]=min(255.f,bl*light+hi+edge*86);
      out[o+3]=255;
    }
  }
}
'''
tmp=TemporaryDirectory()
lib=Path(tmp.name)/'surface.so'
subprocess.run(['c++','-std=c++17','-O3','-shared','-fPIC','-x','c++','-','-o',str(lib)],input=RASTER.encode(),check=True)
raster=ct.CDLL(str(lib)).render
raster.argtypes=[ct.c_void_p,ct.c_void_p,ct.c_int,ct.c_float,ct.c_int,ct.c_int,ct.c_void_p,ct.c_void_p]
raster.restype=None

def pose(theta,phi,roll=0):
 s,c=np.sin(theta),np.cos(theta)
 u,v=np.sin(phi),np.cos(phi)
 a,b=np.sin(roll),np.cos(roll)
 R=np.array([[b,-a,0],[a,b,0],[0,0,1]]) @ np.array([[c,-s,0],[u*s,u*c,-v],[v*s,v*c,u]])
 return V@R.T,N@R.T

def mesh(theta,phi,t,ss=2,roll=0,scale=None,ox=337,oy=300):
 P,L=pose(theta,phi,roll)
 if scale is None:
  scale=min(603/np.ptp(P[:,0]),540/np.ptp(P[:,1]))
  ox-=(P[:,0].min()+P[:,0].max())*.5*scale
  oy-=(P[:,1].min()+P[:,1].max())*.5*scale
 points=np.ascontiguousarray(np.column_stack(((P*scale+[ox,oy,0])*ss,L,LAT)),np.float32)
 z=np.full((600*ss,675*ss),-1e6,np.float32)
 rgba=np.zeros((600*ss,675*ss,4),np.uint8)
 raster(points.ctypes.data,F.ctypes.data,len(F),t,z.shape[1],z.shape[0],rgba.ctypes.data,z.ctypes.data)
 return Image.fromarray(rgba)

if '--poses' in sys.argv:
 out=Image.new('RGB',(6*240,4*215),(12,22,36));pen=ImageDraw.Draw(out)
 for i in range(24):
  theta=i%6*math.pi/3;phi=[-1,-.48,0,.5][i//6]
  im=mesh(theta,phi,-16,1).resize((232,206),Image.Resampling.LANCZOS)
  spot=(i%6*240,i//6*215)
  out.paste(im,spot,im)
  pen.text((spot[0]+3,spot[1]+2),str(i),fill='white')
 out.save(DIR/'poses.jpg',quality=91)
 sys.exit()

SS=2
FPS=30
NFRAMES=165
CAMERA_MID=81
POSTER_INDEX=87
def camera(j):
 phase=(j-CAMERA_MID)*math.tau/NFRAMES
 return (4.07-.51*math.sin(phase), .13+.10*math.sin(phase),-.03+.03*math.sin(phase+.6))
def bounds():
 poses=np.array([pose(*camera(j))[0] for j in range(NFRAMES)])
 low,high=poses.min(axis=(0,1)),poses.max(axis=(0,1))
 scale=min(544/(high[0]-low[0]),548/(high[1]-low[1]))
 return scale,302-(low[0]+high[0])*.5*scale,299-(low[1]+high[1])*.5*scale
scale,ox,oy=bounds()

def font(size,weight):
 macdir=Path('/System/Library/Fonts')
 if (macdir/'Avenir Next.ttc').exists():
  if weight=='mono':return ImageFont.truetype(str(macdir/'Menlo.ttc'),size*SS,index=0)
  return ImageFont.truetype(str(macdir/'Avenir Next.ttc'),size*SS,index={'b':2,'m':5}[weight])
 file={'b':'DejaVuSans-Bold.ttf','m':'DejaVuSans.ttf','mono':'DejaVuSansMono.ttf'}[weight]
 return ImageFont.truetype(file,size*SS)
def drawtext(draw,xy,text,size=28,color='#e1ebf3',weight='m',anchor='ls'):
 draw.text((xy[0]*SS,xy[1]*SS),text,font=font(size,weight),fill=color,anchor=anchor)
def bg():
 y,x=np.ogrid[:600*SS,:960*SS]
 field=np.exp(-((x/SS-322)**2/319**2+(y/SS-264)**2/322**2))
 a=np.asarray([7,15,25])+field[...,None]*[12,26,35]
 im=Image.fromarray(a.astype(np.uint8))
 g=ImageDraw.Draw(im)
 drawtext(g,(628,62),'Left ventricle',37,'#f1f7f9','b')
 for j,(text,clr) in enumerate([('Upcoming','#34679d'),('Now  ±6 ms','#ffe888'),('Just passed','#ff873a'),('Earlier','#1fc4b2'),('No data','#858e9b')]):
  y=185+40*j
  g.rounded_rectangle([(631*SS,(y-20)*SS),(657*SS,y*SS)],radius=2*SS,fill=clr)
  drawtext(g,(677,y),text,29,'#ebf4f8' if j!=4 else '#c9d4de','m')
 return im
base=bg()
def frame(j):
 theta,phi,roll=camera(j)
 t=-145+255*j/(NFRAMES-1)
 im=base.copy()
 g=ImageDraw.Draw(im)
 di=round(t)
 txt=('%+d'%di if di else '0').replace('-','−')
 drawtext(g,(775,119),txt,48,'#ffebac','mono','rs')
 drawtext(g,(798,119),'ms',35,'#d6e5ea','m')
 g.line([(630*SS,141*SS),(900*SS,141*SS)],fill='#344f63',width=SS*3)
 current=(630+270*j/(NFRAMES-1))*SS
 g.line([(630*SS,141*SS),(current,141*SS)],fill='#7ec4bf',width=SS*3)
 g.ellipse([(current-5*SS,136*SS),(current+5*SS,146*SS)],fill='#fff1bf')
 shape=mesh(theta,phi,t,SS,roll,scale,ox,oy)
 im.paste(shape,(0,0),shape)
 return im.resize((960,600),Image.Resampling.LANCZOS)
if '--proof' in sys.argv:
 sheets=Image.new('RGB',(1440,1200))
 for idx,j in enumerate([0,32,60,70,87,91,100,110,120,130,141,164]):
  still=frame(j)
  if j==POSTER_INDEX:still.save(DIR/'preview.png')
  sheets.paste(still.resize((480,300),Image.Resampling.LANCZOS),((idx%3)*480,(idx//3)*300))
 sheets.save(DIR/'proof.jpg',quality=92)
 sys.exit()

def encode():
 outputs=[]
 args=['ffmpeg','-y','-nostdin','-hide_banner','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-video_size','960x600','-r',str(FPS),'-i','-']
 for name,w,h in [('loop',960,600),('640',640,400)]:
  file=DIR/f'cardiac-eam-{name}.mp4'
  outputs.append(file)
  args+=['-map','0:v','-an','-c:v','libx264','-preset','medium','-crf','20','-threads','4','-profile:v','high','-pix_fmt','yuv420p',
         '-vf',f'scale={w}:{h}:flags=lanczos:out_color_matrix=bt709,setsar=1','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
         '-metadata','title=Left ventricular activation replay - ARGO Pt1','-movflags','+faststart',str(file)]
 with subprocess.Popen(args,stdin=subprocess.PIPE) as proc:
  for j in range(NFRAMES):
   im=frame(j)
   if j==POSTER_INDEX: im.save(DIR/'cardiac-eam-poster.jpg',quality=94,subsampling=0,optimize=True)
   proc.stdin.write(im.tobytes())
  proc.stdin.close()
  if proc.wait():raise RuntimeError('ffmpeg failed')
 for path in outputs:
  data=json.loads(subprocess.check_output(['ffprobe','-v','error','-of','json','-count_frames','-show_streams',str(path)]))['streams']
  assert len(data)==1 and data[0]['codec_name']=='h264' and int(data[0]['nb_read_frames'])==NFRAMES
  print(path.name,path.stat().st_size, data[0]['width'],data[0]['height'],data[0]['duration'])
 subprocess.run(['ffmpeg','-y','-v','error','-i',str(outputs[0]),'-vf',r"select='eq(n,0)+eq(n,33)+eq(n,46)+eq(n,64)+eq(n,77)+eq(n,87)+eq(n,95)+eq(n,105)+eq(n,113)+eq(n,126)+eq(n,138)+eq(n,164)',scale=480:300,tile=3x4",'-q:v','2','-frames:v','1',str(DIR/'contact.jpg')],check=True)
encode()
