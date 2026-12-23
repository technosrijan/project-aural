#!/usr/bin/env python3
"""view.py <file.agent> <out.jpg> <clip:time|bind> view[,view] [height]: a packed agent, posed by one of the pack's clips, under the game's own kind of light.
views: front q side back face faceq faces portrait hand torso feet (needs clips.npz, which base.py writes)"""
import sys,json,struct,gzip,numpy as np,moderngl
from PIL import Image
name,out,pose,views=sys.argv[1:5];H=int(sys.argv[5]) if len(sys.argv)>5 else 900
b=gzip.open(name).read();nh=struct.unpack('<I',b[:4])[0];head=json.loads(b[4:4+nh]);o=4+nh;nv,ni=head['lods'][0]['points'],head['lods'][0]['corners']
def take(t,n,k):
    global o
    a=np.frombuffer(b,t,n*k,o).reshape(n,k);o+=a.nbytes;return a
P=head['lo']+take('<u2',nv,4)[:,:3]/65535*head['size'];N=take('i1',nv,4)[:,:3]/127.;C=take('u1',nv,4)/255.;C=np.c_[np.where(C[:,:3]<.04045,C[:,:3]/12.92,((C[:,:3]+.055)/1.055)**2.4),C[:,3]];J=take('u1',nv,4).astype('i4');W=take('u1',nv,4)/255.;I=take('<u2',ni,1)
names=[x['n'] for x in head['bones']];par=[x['p'] for x in head['bones']];T=np.array([x['t'] for x in head['bones']]);Q=np.array([x['q'] for x in head['bones']]);root=np.array(head['root']).reshape(4,4).T;bind=np.linalg.inv(np.array(head['bind']).reshape(-1,4,4).transpose(0,2,1))
def M(t,q):
    x,y,z,w=q;m=np.eye(4);m[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];m[:3,3]=t;return m
def posed():
    q=Q.copy();t=T.copy()
    if pose!='bind':
        clip,tm=pose.split(':');tm=float(tm);z=np.load('clips.npz')
        for i,n in enumerate(names):
            if any(k in n for k in('tail_','braid','scarf','plume')): q[i]=Q[i]
            k=f'{clip}|{n}|rotation'
            if k+'|t' in z:
                tt=z[k+'|t'];v=z[k+'|v'];j=min(len(tt)-1,np.searchsorted(tt,tm));q[i]=v[j]/np.linalg.norm(v[j])
            if n=='pelvis' and f'{clip}|{n}|translation|t' in z:
                v=z[f'{clip}|{n}|translation|v'];tt=z[f'{clip}|{n}|translation|t'];t[i]=v[min(len(tt)-1,np.searchsorted(tt,tm))]*np.linalg.norm(T[i])/.9167
    G=[]
    for i in range(len(names)): G.append((G[par[i]] if par[i]>=0 else np.eye(4))@M(t[i],q[i]))
    return np.array([root@g for g in G])
G=posed();S=np.array([g@np.linalg.inv(x) for g,x in zip(G,bind)])
h=np.c_[P,np.ones(nv)];p=np.zeros((nv,3));n=np.zeros((nv,3))
for k in range(4):
    m=S[J[:,k]];p+=W[:,k:k+1]*np.einsum('nij,nj->ni',m,h)[:,:3];n+=W[:,k:k+1]*np.einsum('nij,nj->ni',m[:,:3,:3],N)
n/=np.linalg.norm(n,axis=1,keepdims=True)
c=moderngl.create_standalone_context(backend='egl',libgl='libGLESv2.so.2',libegl='libEGL.so.1',require=430)
pr=c.program(vertex_shader='''#version 300 es
in vec3 p;in vec3 n;in vec4 c;uniform mat4 V,Pj;out vec3 vn,vp;out vec4 vc;void main(){vec4 q=V*vec4(p,1.);vn=n;vp=q.xyz;vc=c;gl_Position=Pj*q;}''',fragment_shader='''#version 300 es
precision highp float;in vec3 vn,vp;in vec4 vc;uniform mat4 V;uniform vec3 sd,rimc;out vec4 o;
vec3 tm(vec3 c){float x=min(c.r,min(c.g,c.b)),f=x<0.08?x-6.25*x*x:0.04;c-=f;float p=max(c.r,max(c.g,c.b));if(p<0.76)return c;float d=.24,np=1.-d*d/(p+d-.76);c*=np/p;return mix(c,vec3(np),1.-1./(.15*(p-np)+1.));}
void main(){vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float d=dot(n,sd),lit=smoothstep(-.02,.16,d)*.82+clamp(d,0.,1.)*.18;vec3 amb=mix(vec3(.30,.29,.30),vec3(.46,.55,.72),n.y*.5+.5)+vec3(.10,.08,.05)*max(0.,n.z);
 vec3 a=vc.rgb;vec3 l=a*(lit*vec3(1.55,1.38,1.12)*.8+amb*.85);vec3 e=(V*vec4(n,0.)).xyz;l*=.9+.16*clamp(n.y,0.,1.);float rim=1.-clamp(dot(e,normalize(-vp)),0.,1.);l+=rimc*smoothstep(.52,.8,rim);
 l=mix(l,a*1.7,max(vc.a,0.));l=tm(l);o=vec4(mix(pow(l,vec3(.41666))*1.055-.055,l*12.92,vec3(lessThanEqual(l,vec3(.0031308)))),1.);}''')
vb=c.buffer(np.hstack([p,n,C]).astype('f4').tobytes());ib=c.buffer(I.astype('u4').tobytes());va=c.vertex_array(pr,[(vb,'3f 3f 4f','p','n','c')],ib)
hd=G[names.index('Head')][:3,3];hand=G[names.index('hand_l')][:3,3];cen=np.array([0,.93,0])
VV={'sideb':(cen,5.2,2.0,0,24),'front':(cen,5.2,0,0,24),'q':(cen,5.2,.6,.02,24),'side':(cen,5.2,1.57,0,24),'back':(cen,5.2,3.14,0,24),'backq':(cen,5.2,2.5,.05,24),'low':(cen+[0,-.05,0],4.2,.35,-.12,28),
'bust':(hd+[0,-.12,0],2.0,.35,0,20),'busts':(hd+[0,-.12,0],2.0,1.4,0,20),'bustb':(hd+[0,-.12,0],2.0,2.6,.1,20),'face':(hd+[0,.09,.03],1.15,0,0,18),'faceq':(hd+[0,.09,.03],1.15,.65,0,18),'faces':(hd+[0,.09,.03],1.15,1.57,0,18),'faceh':(hd+[0,.09,.03],1.15,-.5,.25,18),'portrait':(hd+[0,.07,0],1.30,-.05,.02,21),'hand':(hand,1.0,.5,.2,22),'torso':(np.array([0,1.25,0]),2.2,.45,.05,20),'torsof':(np.array([0,1.25,0]),2.2,0,.05,20),'torsob':(np.array([0,1.2,0]),2.2,2.7,.1,22),'feet':(np.array([0,.22,0]),2.0,.6,.15,20)}
def persp(f,a):
    t=1/np.tan(np.radians(f)/2);m=np.zeros((4,4));m[0,0]=t/a;m[1,1]=t;m[2,2]=-1.002;m[2,3]=-.1002;m[3,2]=-1;return m
import os
RIM=tuple(float(x) for x in os.environ.get('RIM','.12,.114,.103').split(','));BG=os.environ.get('BG')
def backdrop(im,w,h):
    # a portrait's card: a glow of the agent's colour behind the shoulders, dark at the edges
    a=np.asarray(im).astype(float)/255;c0=np.array([int(BG[i:i+2],16)/255 for i in(0,2,4)]);y,x=np.mgrid[0:h,0:w];r=np.hypot((x-w*.5)/w,(y-h*.42)/h);g=np.clip(1-r*1.25,0,1)[...,None]**1.4
    ring=np.exp(-((r-.40)/.008)**2)[...,None]*.22+np.exp(-((r-.46)/.004)**2)[...,None]*.12;b=c0*(.16+.80*g)+c0*ring
    return Image.fromarray((np.clip(a[...,:3]*a[...,3:]+b*(1-a[...,3:]),0,1)*255).astype('u1'))
ims=[]
for v in views.split(','):
    at,dist,yaw,pit,f=VV[v];w=H if 'face' in v or 'bust' in v or 'port' in v or v in('hand','feet','torso','torsof','torsob') else int(H*.56);sz=(w*2,H*2)
    e=at+dist*np.array([np.sin(yaw)*np.cos(pit),np.sin(pit),np.cos(yaw)*np.cos(pit)]);z=(e-at)/np.linalg.norm(e-at);x=np.cross([0,1,0],z);x/=np.linalg.norm(x);y=np.cross(z,x);Vm=np.eye(4);Vm[:3,:3]=[x,y,z];Vm[:3,3]=-Vm[:3,:3]@e
    fb=c.framebuffer([c.texture(sz,4)],c.depth_renderbuffer(sz));fb.use();fb.clear(.40,.44,.50,0 if BG else 1);c.enable(moderngl.DEPTH_TEST);sd=np.array([np.sin(yaw-.75)*.75,.62,np.cos(yaw-.75)*.75]);sd/=np.linalg.norm(sd);pr['rimc'].value=RIM
    pr['V'].write(Vm.T.astype('f4').tobytes());pr['Pj'].write(persp(f,w/H).T.astype('f4').tobytes());pr['sd'].value=tuple(sd);va.render()
    im=Image.frombytes('RGBA',sz,fb.read(components=4)).transpose(Image.FLIP_TOP_BOTTOM).resize((w,H),Image.LANCZOS)
    ims.append(backdrop(im,w,H) if BG else im.convert('RGB'))
W2=sum(i.width for i in ims);im=Image.new('RGB',(W2,H));x=0
for i in ims: im.paste(i,(x,0));x+=i.width
im.save(out,quality=92)
