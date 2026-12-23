#!/usr/bin/env python3
"""suitview.py <file.agent[,file.agent]> <out.jpg> <pose> <view,view> [height]: packed agents as they hold a gun in the game, under light like the game's.
pose: bind | clip:time | aim:<gun> | lobby:<agent n>:<seconds>:<gun>, a port of Agent.hold(). Needs clips.npz (base.py) and /tmp/guns.npz (gun meshes)"""
import sys,json,struct,gzip,os,re,numpy as np,moderngl
from PIL import Image
files,out,pose,views=sys.argv[1:5];H=int(sys.argv[5]) if len(sys.argv)>5 else 900
HERE=os.path.dirname(os.path.abspath(__file__));lin=lambda c:np.where(c<.04045,c/12.92,((c+.055)/1.055)**2.4)
nz=lambda v:np.asarray(v,float)/np.linalg.norm(v)
def M(t,q):
    x,y,z,w=q;m=np.eye(4);m[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];m[:3,3]=t;return m
def ax(a,t):
    a=nz(a);k=np.array([[0,-a[2],a[1]],[a[2],0,-a[0]],[-a[1],a[0],0]]);return np.eye(3)+np.sin(t)*k+(1-np.cos(t))*k@k
RX,RY,RZ=lambda t:ax([1,0,0],t),lambda t:ax([0,1,0],t),lambda t:ax([0,0,1],t)
def turn(y,z): y=nz(y);x=nz(np.cross(y,z));return np.stack([x,y,np.cross(x,y)],1)
def ft(f,t): f,t=nz(f),nz(t);v=np.cross(f,t);k=np.array([[0,-v[2],v[1]],[v[2],0,-v[0]],[-v[1],v[0],0]]);return np.eye(3)+k+k@k/(1+f@t)
CL=np.load(HERE+'/clips.npz');CK={k:CL[k] for k in CL.files if k.split('|')[0] in('Idle_Loop','Pistol_Aim_Neutral','Jog_Fwd_Loop','Sprint_Loop','Crouch_Idle_Loop','Walk_Loop')}
LOW=('root','pelvis','thigh','calf','foot','ball')
RIFLE=dict(x=-.075,y=-.06,z=.23,pitch=0,yaw=0,roll=0,twist=-.62,nod=.1,tilt=-.24,look=0,lean=.1);PISTOL=dict(x=-.055,y=-.045,z=.375,pitch=0,yaw=0,roll=0,twist=-.05,nod=.05,tilt=-.03,look=0,lean=.08)
REST=[dict(x=-.16,y=-.36,z=.2,pitch=-.5,yaw=.8,roll=.1,twist=-.14,nod=-.1),dict(x=-.13,y=-.32,z=.21,pitch=.7,yaw=.8,roll=.15,twist=-.1,nod=-.12,tilt=.06),dict(x=-.19,y=-.32,z=.26,pitch=.16,yaw=1.15,roll=.1,twist=-.12,nod=-.08),dict(x=-.15,y=-.35,z=.2,pitch=-.28,yaw=1.,roll=.1,twist=-.12,nod=-.08),dict(x=-.17,y=-.41,z=.2,pitch=.52,yaw=.78,roll=-.12,twist=-.30,nod=.02,tilt=.1,stock=(.045,-.215,.075)),dict(x=-.17,y=-.34,z=.22,pitch=-.52,yaw=.42,roll=.06,twist=-.40,nod=.06,look=.2,stock=(-.008,-.045,.140))]
NAMED=dict(riff=REST[4],tiffin=REST[5],
 drizzle=dict(x=-.17,y=-.36,z=.2,pitch=-.62,yaw=.50,roll=.08,twist=-.36,nod=.0,tilt=-.06,stock=(.0,-.055,.115)),
 nilnil=dict(x=-.17,y=-.36,z=.2,pitch=.10,yaw=.95,roll=.10,twist=-.18,nod=-.05,tilt=.0,stock=(-.03,-.235,.115)),
 hustle=dict(x=-.17,y=-.36,z=.2,pitch=.80,yaw=1.0,roll=-.10,twist=-.16,nod=-.08,tilt=-.10,stock=(-.02,-.300,.120)),
 floatie=dict(x=-.17,y=-.36,z=.2,pitch=.34,yaw=.86,roll=.0,twist=-.24,nod=-.02,tilt=.08,stock=(-.02,-.150,.130)),
 shutter=dict(x=-.17,y=-.36,z=.2,pitch=-.30,yaw=.46,roll=.05,twist=-.42,nod=.05,tilt=-.08,stock=(.01,-.030,.105)),
 b4=dict(x=-.17,y=-.36,z=.2,pitch=-.16,yaw=.92,roll=.12,twist=-.16,nod=.0,tilt=.0,stock=(-.05,-.180,.165)))
RIGHT=turn((.12,-.18,1),(0,1,.18));LEFT=turn((-.62,.1,.62),(.55,.62,.55));CUP=turn((-.35,-.12,1),(.25,1,.15))
HAND_R,HAND_L,CUP_L=np.array([-.034,.082,.012]),np.array([.042,.08,-.004]),np.array([.04,.078,.01]);TP=.72;SIZE=.84/TP;POCKET=np.array([.035,.028,.085]);UNDER=.016
GRASP=json.load(open(os.environ['GRASP'])) if os.environ.get('GRASP') else None
BODY={k:v['body'] for k,v in json.load(open(HERE+'/agents.json')).items()}
FACTS=json.load(open(HERE+'/../../src/arsenal/guns.gen.json'))
GR=dict(index=[.35,.75,.45],middle=[1.25,1.25,.7],ring=[1.3,1.25,.7],pinky=[1.3,1.2,.7],thumb=[[.15,.1,-.25],.45,.35]);WR=dict(index=[.75,.85,.5],middle=[.85,.9,.5],ring=[.9,.9,.55],pinky=[.95,.9,.55],thumb=[[0,0,.1],.2,.2]);CP=dict(index=[1,1,.6],middle=[1.05,1.05,.6],ring=[1.1,1.05,.6],pinky=[1.1,1,.6],thumb=[[.1,0,-.1],.1,.1]);SP=dict(index=.06,middle=0,ring=-.05,pinky=-.1)
class Ag:
    def __init__(s,f,lod=0):
        b=gzip.open(f).read();nh=struct.unpack('<I',b[:4])[0];h=json.loads(b[4:4+nh]);o=4+nh;s.h=h
        for i,l in enumerate(h['lods'][:lod+1]):
            n,k=l['points'],l['corners'];r=[]
            for t,w,m in(('<u2',4,n),('i1',4,n),('u1',4,n),('u1',4,n),('u1',4,n),('<u2',1,k)): a=np.frombuffer(b,t,m*w,o).reshape(m,w);o+=a.nbytes;r.append(a)
            o+=(k%2)*2
        P,N,C,J,W,I=r;s.P=h['lo']+P[:,:3]/65535*h['size'];s.N=N[:,:3]/127.;C=C/255.;s.C=np.c_[lin(C[:,:3]),C[:,3]];s.J=J.astype(int);s.W=W/255.;s.I=I[:,0].astype('u4')
        s.names=[x['n'] for x in h['bones']];s.ix={n:i for i,n in enumerate(s.names)};s.par=[x['p'] for x in h['bones']];s.T=np.array([x['t'] for x in h['bones']]);s.Q=np.array([x['q'] for x in h['bones']]);s.root=np.array(h['root']).reshape(4,4).T;s.ib=np.array(h['bind']).reshape(-1,4,4).transpose(0,2,1);s.s=1.73/h['top']
    def pose(s,legs,t,up=None,tu=0):
        L=[]
        for i,n in enumerate(s.names):
            c,tt=(legs,t) if up is None or n.split('_')[0] in LOW else (up,tu);q,T=s.Q[i],s.T[i];k=f'{c}|{n}|rotation'
            if k+'|t' in CK: j=min(len(CK[k+'|t'])-1,np.searchsorted(CK[k+'|t'],tt));q=nz(CK[k+'|v'][j])
            k=f'{c}|{n}|translation'
            if n=='pelvis' and k+'|t' in CK: T=CK[k+'|v'][min(len(CK[k+'|t'])-1,np.searchsorted(CK[k+'|t'],tt))]*np.linalg.norm(s.T[i])/.9167
            L.append(M(T,q))
        return L
    def fk(s,L):
        G=[]
        for i in range(len(L)): G.append((G[s.par[i]] if s.par[i]>=0 else s.root)@L[i])
        return G
    def setw(s,L,G,i,W):
        L[i]=L[i].copy();L[i][:3,:3]=G[s.par[i]][:3,:3].T@W;G[:]=s.fk(L)
    def arm(s,L,G,S,p,q,pole):
        u,l,h=[s.ix[f'{n}_{S}'] for n in('upperarm','lowerarm','hand')];A,B,C=[G[i][:3,3].copy() for i in(u,l,h)];a=np.linalg.norm(B-A);b=np.linalg.norm(C-B)
        d=p-A;D=min(np.linalg.norm(d),(a+b)*.995);d=nz(d);ca=np.clip((a*a+D*D-b*b)/(2*a*D),-1,1);sa=np.sqrt(1-ca*ca);pn=nz(np.asarray(pole)-d*np.dot(pole,d));E=A+d*a*ca+pn*a*sa;T=A+d*D
        q2=ft(B-A,E-A);fore=q2@(C-B);W1=q2@G[u][:3,:3];W2=ft(fore,T-E)@q2@G[l][:3,:3];s.setw(L,G,u,W1);s.setw(L,G,l,W2);s.setw(L,G,h,q)
    def shrug(s,L,G,S,p,k):
        c,u=s.ix['clavicle_'+S],s.ix['upperarm_'+S];A=G[c][:3,3];v=G[u][:3,3]-A;n=np.linalg.norm(v);to=nz(nz(p-A)*n*k+v*(1-k));s.setw(L,G,c,ft(v,to)@G[c][:3,:3])
    def hold(s,key,p,low,legs='Idle_Loop',t=.6,face=0):
        p={**dict(tilt=0,look=0,lean=0),**p,**(json.loads(os.environ['P']) if 'P' in os.environ else {})};fp=FACTS[key]['points'];g0=np.array(fp['gripR'][:3]);at_=lambda q:np.array([-(q[0]-g0[0]),q[1]-g0[1],-(q[2]-g0[2])])*TP;left=at_(fp['gripL']);pist=fp['gripL'][2]>0
        gv=GUNS[key+'|p'];zb=gv[:,2].min();bk=gv[gv[:,2]<zb+.026];butt=np.array([0,(bk[:,1].min()+bk[:,1].max())/2,zb])
        if low and pist: p=dict(p);p['yaw']*=.45;p['x']=p['x']*.6-.01;p['z']+=.06;p['roll']*=.6;p['pitch']=p['pitch']*.7-.12
        L=s.pose(legs,t,'Pistol_Aim_Neutral',0);HEAD=s.fk(L)[s.ix['Head']][:3,:3].copy();G=s.fk(L);st=RX(p['lean']/3)@RY(p['twist']/3);Q=np.eye(3);old={n:G[s.ix[n]][:3,:3].copy() for n in('spine_01','spine_02','spine_03')}
        for n in('spine_01','spine_02','spine_03'): Q=st@Q;s.setw(L,G,s.ix[n],Q@old[n])
        qn=RZ(p['tilt'])@RY(p['look']+face)@RX(p['nod'])@HEAD;h=s.ix['Head'];nk=s.ix['neck_01'];d=qn@G[h][:3,:3].T;w=np.arccos(np.clip((np.trace(d)-1)/2,-1,1))
        half=np.eye(3) if w<1e-6 else ax([d[2,1]-d[1,2],d[0,2]-d[2,0],d[1,0]-d[0,1]],w/2);s.setw(L,G,nk,half@G[nk][:3,:3]);s.setw(L,G,h,qn)
        N=G[nk][:3,3];qg=RY(p['yaw'])@RX(-p['pitch'])@RZ(p['roll']);at=N+np.array([p['x'],p['y'],p['z']])
        if not pist and not low: at=G[s.ix['upperarm_r']][:3,3]+POCKET-qg@(butt*SIZE)
        X=GRASP[key] if GRASP else None
        if low and not pist and 'stock' in p: at=G[s.ix['upperarm_r']][:3,3]+np.array(p['stock'])-qg@(butt*SIZE)
        qh=qg@(np.array(X['r']['R']) if X else RIGHT);hp=at+qg@np.array(X['r']['t']) if X else at-qh@HAND_R;s.shrug(L,G,'r',hp,.12 if pist else .1);s.arm(L,G,'r',hp,qh,(-.75,-1,-.3))
        lq=CUP if pist else LEFT;lh=CUP_L if pist else HAND_L;q=left*SIZE-lq@lh-np.array([0,0 if pist else UNDER,0]);hp=qg@q+at
        if X: lq=np.array(X['l']['R']);hp=at+qg@np.array(X['l']['t'])
        s.shrug(L,G,'l',hp,.14 if pist else .3);s.arm(L,G,'l',hp,qg@lq,(.5,-1,0))
        for S,g,sd in(('l',CP if pist else WR,1),('r',GR,-1)):
            for f in('index','middle','ring','pinky','thumb'):
                for k in(1,2,3):
                    i=s.ix.get(f'{f}_0{k}_{S}');sd2=1 if S=='l' else -1;m=np.eye(4);R0=M([0]*3,s.Q[i])[:3,:3]
                    if X:
                        x=X[S]['x']
                        if f=='thumb': R0=R0@(RX(x[16])@RY(sd2*x[17])@RZ(sd2*x[18]) if k==1 else RX(x[17+k]))
                        else: j=('index','middle','ring','pinky').index(f)*4;R0=R0@(RZ(sd2*x[j]) if k==1 else np.eye(3))@RX(x[j+k])
                    elif f=='thumb': a=g[f];R0=R0@(RX(a[0][0])@RY(sd*a[0][1])@RZ(sd*a[0][2]) if k==1 else RX(a[k-1]))
                    else: R0=R0@(RZ(sd*SP[f]) if k==1 else np.eye(3))@RX(g[f][k-1])
                    L[i]=L[i].copy();L[i][:3,:3]=R0
        G=s.fk(L);hm=G[s.ix['hand_r']];gm=np.eye(4);gm[:3,:3]=RIGHT.T*SIZE;gm[:3,3]=HAND_R
        if X: g2=np.eye(4);g2[:3,:3]=np.array(X['r']['R']).T*SIZE;g2[:3,3]=-np.array(X['r']['R']).T@np.array(X['r']['t']);gm=g2
        return G,hm@gm
    def skin(s,G):
        S=np.array([g@b for g,b in zip(G,s.ib)]);h=np.c_[s.P,np.ones(len(s.P))];p=np.zeros((len(h),3));n=np.zeros((len(h),3))
        for k in range(4): m=S[s.J[:,k]];p+=s.W[:,k:k+1]*np.einsum('nij,nj->ni',m,h)[:,:3];n+=s.W[:,k:k+1]*np.einsum('nij,nj->ni',m[:,:3,:3],s.N)
        return p,n/np.linalg.norm(n,axis=1,keepdims=True)
GUNS=np.load(os.environ.get('GUNS','/tmp/guns.npz'))
c=moderngl.create_standalone_context(backend='egl',libgl='libGLESv2.so.2',libegl='libEGL.so.1',require=430)
pr=c.program(vertex_shader='''#version 300 es
in vec3 p;in vec3 n;in vec4 c;uniform mat4 V,Pj;out vec3 vn,vp;out vec4 vc;void main(){vec4 q=V*vec4(p,1.);vn=n;vp=q.xyz;vc=c;gl_Position=Pj*q;}''',fragment_shader='''#version 300 es
precision highp float;in vec3 vn,vp;in vec4 vc;uniform mat4 V;uniform vec3 sd,rimc;uniform float line;out vec4 o;
vec3 tm(vec3 c){float x=min(c.r,min(c.g,c.b)),f=x<0.08?x-6.25*x*x:0.04;c-=f;float p=max(c.r,max(c.g,c.b));if(p<0.76)return c;float d=.24,np=1.-d*d/(p+d-.76);c*=np/p;return mix(c,vec3(np),1.-1./(.15*(p-np)+1.));}
void main(){vec3 n=normalize(vn);if(!gl_FrontFacing)n=-n;float d=dot(n,sd),lit=smoothstep(-.02,.16,d)*.82+clamp(d,0.,1.)*.18;vec3 amb=mix(vec3(.30,.29,.30),vec3(.46,.55,.72),n.y*.5+.5)+vec3(.10,.08,.05)*max(0.,n.z);
 vec3 a=vc.rgb;vec3 l=a*(lit*vec3(1.55,1.38,1.12)*.8+amb*.85);vec3 e=(V*vec4(n,0.)).xyz;l*=.9+.16*clamp(n.y,0.,1.);float rim=1.-clamp(dot(e,normalize(-vp)),0.,1.);
 if(line>.5){float ed=smoothstep(.52,.8,rim);float t=1.-rim;ed*=1.-smoothstep(4.,8.,t/max(fwidth(t),1e-4));l+=rimc*ed*.85;}else l+=rimc*smoothstep(.6,.92,rim)*(.2+.8*smoothstep(-.1,.75,dot(e,vec3(-.62,.72,-.31))))*smoothstep(-.45,.15,e.y);
 l=mix(l,a*1.7,max(vc.a,0.));l=tm(l);o=vec4(mix(pow(l,vec3(.41666))*1.055-.055,l*12.92,vec3(lessThanEqual(l,vec3(.0031308)))),1.);}''')
def persp(f,a):
    t=1/np.tan(np.radians(f)/2);m=np.zeros((4,4));m[0,0]=t/a;m[1,1]=t;m[2,2]=-1.002;m[2,3]=-.1002;m[3,2]=-1;return m
VW={'front':(0,0,1),'q':(.6,.02,1),'q2':(-.6,.02,1),'side':(1.57,0,1),'side2':(-1.57,0,1),'back':(3.14,.03,1),'backq':(2.5,.08,1),'low':(.35,-.16,1),'high':(.4,.35,1),'far':(.3,.02,1),'top':(.2,.9,1),'under':(.3,-.7,1),'l45':(-.8,.25,1),'r45':(.8,.25,1),'topb':(2.9,.8,1),'face':(-.34,.04,1)}
LOD=int(os.environ.get('LOD','0'));RIM=os.environ.get('RIM','.30,.29,.26');LINE=float(os.environ.get('LINE','0'));BG=[int(os.environ.get('BG','9aa3b0')[i:i+2],16)/255 for i in(0,2,4)];FACE=float(os.environ.get('FACE','0'))
rows=[]
for fi in files.split(','):
    A=Ag(fi,LOD);gm=None;pp=pose.split(':');foc=lambda n:G[A.ix[n]][:3,3]*A.s
    if pp[0]=='bind': G=[np.linalg.inv(b) for b in A.ib]
    elif pp[0]=='aim':
        nm=os.path.basename(fi).split('.')[0];GRASP=json.load(open(f'/tmp/grasp_{BODY.get(nm,"male")}.json'));G,gm=A.hold(pp[1],PISTOL if FACTS[pp[1]]['points']['gripL'][2]>0 else RIFLE,0,*( [pp[2],float(pp[3])] if len(pp)>3 else []))
    elif pp[0]=='rest':
        nm=os.path.basename(fi).split('.')[0];GRASP=json.load(open(f'/tmp/grasp_{BODY[nm]}.json'));G,gm=A.hold(pp[1],NAMED[nm],1,'Idle_Loop',.5,0)
    elif pp[0]=='lobby': G,gm=A.hold(pp[3] if len(pp)>3 else 'rifle',REST[int(pp[1])],1,'Idle_Loop',float(pp[2]),FACE)
    else: G=A.fk(A.pose(pp[0],float(pp[1])))
    p,n=A.skin(G);bufs=[(np.hstack([p*A.s,n,A.C]),A.I)]
    if gm is not None:
        k=pp[1] if pp[0] in('aim','rest') else (pp[3] if len(pp)>3 else 'rifle');gp=(np.c_[GUNS[k+'|p'],np.ones(len(GUNS[k+'|p']))]@gm.T)[:,:3]*A.s;t=gp[GUNS[k+'|i']].reshape(-1,3,3);gn=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);gn/=np.linalg.norm(gn,axis=1,keepdims=True)+1e-12;bufs.append((np.hstack([t.reshape(-1,3),np.repeat(gn,3,0),GUNS[k+'|c'][GUNS[k+'|i'].reshape(-1)]]),np.arange(len(gn)*3)))
    va=[c.vertex_array(pr,[(c.buffer(v.astype('f4').tobytes()),'3f 3f 4f','p','n','c')],c.buffer(np.asarray(i).astype('u4').tobytes())) for v,i in bufs]
    ims=[]
    for v in views.split(','):
        v,_,part=v.partition('@');yaw,pit,_=VW[v];hd=foc('Head')
        at,hh={'':(np.array([0,.92,0]),1.02),'head':(hd+[0,.06,0],.24),'bust':(hd+[0,-.12,0],.42),'card':(hd+[0,.015,0],.285),'torso':(np.array([0,1.15,0]),.52),'legs':(np.array([0,.45,0]),.52),'hand':(foc('hand_r')+[0,0,.05],.28),'hr':((foc('hand_r')+foc('middle_02_r'))/2,.115),'hl':((foc('hand_l')+foc('middle_02_l'))/2,.115),'chest':(hd+[0,-.22,0],.36),'hold':(foc('hand_r')*.6+foc('hand_l')*.4+[0,.03,0],.3)}[part]
        f=24;dist=hh/np.tan(np.radians(f)/2);w=int(H*(.62 if part=='' else 1));sz=(w*2,H*2);e=at+dist*np.array([np.sin(yaw)*np.cos(pit),np.sin(pit),np.cos(yaw)*np.cos(pit)]);z=nz(e-at);x=nz(np.cross([0,1,0],z));y=np.cross(z,x);Vm=np.eye(4);Vm[:3,:3]=[x,y,z];Vm[:3,3]=-Vm[:3,:3]@e
        fb=c.framebuffer([c.texture(sz,4)],c.depth_renderbuffer(sz));fb.use();fb.clear(*BG,1);c.enable(moderngl.DEPTH_TEST);sd=nz([np.sin(yaw+.75)*.75,.62,np.cos(yaw+.75)*.75]) if os.environ.get('SUN')=='r' else nz([np.sin(yaw-.75)*.75,.62,np.cos(yaw-.75)*.75]);pr['rimc'].value=tuple(float(x) for x in RIM.split(','));pr['line'].value=LINE
        pr['V'].write(Vm.T.astype('f4').tobytes());pr['Pj'].write(persp(f,w/H).T.astype('f4').tobytes());pr['sd'].value=tuple(sd)
        for a in va: a.render()
        ims.append(Image.frombytes('RGBA',sz,fb.read(components=4)).transpose(Image.FLIP_TOP_BOTTOM).resize((w,H),Image.LANCZOS).convert('RGB'))
    rows.append(ims)
im=Image.new('RGB',(max(sum(i.width for i in r) for r in rows),H*len(rows)));
for j,r in enumerate(rows):
    x=0
    for i in r: im.paste(i,(x,j*H));x+=i.width
im.save(out,**({} if out.endswith("png") else {"quality":92}))
