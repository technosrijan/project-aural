#!/usr/bin/env python3
"""from_glb.py <model.glb> <agent> [--front front.png --back back.png] [--turn deg] [--height m] [--body male|female] [--top part] [--fix joints.json] [--tris 24000,11000,4500] [--tex 1024]

Turns a 3D model of a person standing with the arms out or down (no bones needed) into an agent. A plain white model is painted
from two pictures of it, straight from the front and straight from behind; one with its own picture keeps that.
It finds the joints, bends our skeleton to stand the way the model stands, cuts the triangles down to three sizes, draws a
fresh picture for them from the model's own, and gives every corner its bones. Look at model/<agent>-joints.png first:
if a joint is off, put its place in joints.json ({"hand_l":[x,y,z]}, metres, feet at 0) and run it again."""
import sys,json,struct,argparse,subprocess,os,gzip,numpy as np
from PIL import Image,ImageDraw
import glb
H_=os.path.dirname(os.path.abspath(__file__));cwd=os.getcwd();os.chdir(H_);os.makedirs('model',exist_ok=True);os.makedirs('out',exist_ok=True)
A=argparse.ArgumentParser();A.add_argument('model');A.add_argument('agent');A.add_argument('--turn',type=float,default=None);A.add_argument('--height',type=float,default=1.82);A.add_argument('--body',default='male');A.add_argument('--top',type=float,default=.975);A.add_argument('--fix');A.add_argument('--tris',default='24000,11000,4500');A.add_argument('--tex',type=int,default=1536);A.add_argument('--out',default='out');A.add_argument('--front');A.add_argument('--back');A.add_argument('--repaint',action='store_true',help='same shape as last time, only the paint is new');A.add_argument('--own-hands',action='store_true',help='keep the hands the model came with');a=A.parse_args()
for k_ in('model','front','back','fix','out'):
    v_=getattr(a,k_)
    if v_ and not (k_=='out' and v_=='out'): setattr(a,k_,os.path.join(cwd,v_))
P,U,I,M,pics=glb.read(a.model);print(len(I),'triangles,',len(pics),'materials, pictures',[p[0].shape[1::-1] for p in pics])
# ---- stand it up: feet at 0, the given height, facing +z
e=P.max(0)-P.min(0)
if e[2]>e[1]*1.25: P=P[:,[0,2,1]]*[1,1,-1];e=P.max(0)-P.min(0)
def ground(P): lo,hi=P.min(0),P.max(0);k=a.height/(hi[1]-lo[1]);return (P-[(lo[0]+hi[0])/2,lo[1],0])*k
P=ground(P)
def sample(P,I,n=240000,seed=1):
    q=np.random.default_rng(seed);A_,B,C=P[I[:,0]],P[I[:,1]],P[I[:,2]];w=np.linalg.norm(np.cross(B-A_,C-A_),axis=1);t=q.choice(len(I),n,p=w/w.sum());u,v=q.random((2,n));f=u+v>1;u[f]=1-u[f];v[f]=1-v[f];return A_[t]+(B-A_)[t]*u[:,None]+(C-A_)[t]*v[:,None]
def roty(P,d): c,s=np.cos(np.radians(d)),np.sin(np.radians(d));return np.stack([P[:,0]*c+P[:,2]*s,P[:,1],-P[:,0]*s+P[:,2]*c],1)
if a.turn is None:
    # arms reach out sideways and toes point forward
    S=sample(P,I,60000);c=S[:,[0,2]]-np.median(S[:,[0,2]],0);w,v=np.linalg.eigh(c.T@c);ax=v[:,1];t=np.degrees(np.arctan2(ax[1],ax[0]))
    t=0 if abs(((t+90)%180)-90)<12 else t;P=ground(roty(P,t));S=sample(P,I,60000);lo=S[S[:,1]<.035*a.height];an=S[(S[:,1]>.07*a.height)&(S[:,1]<.10*a.height)&(abs(S[:,0])<.2*a.height)]
    toe=(np.percentile(lo[:,2],98)+np.percentile(lo[:,2],2))/2-np.median(an[:,2])
    if toe<0: P=ground(roty(P,180));t+=180
    print('turned by',round(float(t),1))
else: P=ground(roty(P,a.turn))
H=a.height;S=sample(P,I);b=np.load(f'base-{a.body}.npz',allow_pickle=True);names=[str(n) for n in b['names']];ix={n:i for i,n in enumerate(names)};par=b['parent'].tolist();B0=np.linalg.inv(b['ibm'].astype(float));base=B0[:,:3,3]/b['P'][:,1].max()
P[:,2]-=np.median(S[(S[:,1]>.55*H)&(S[:,1]<.70*H)&(abs(S[:,0])<.09*H)][:,2])+.012*H;S=sample(P,I)
# ---- the joints
Jt={n:base[i]*H for i,n in enumerate(names)}
def slab(y,t=.006): return S[abs(S[:,1]-y*H)<t*H]
gap=[y for y in np.arange(.30,.56,.004) if (abs(slab(y)[:,0])<.008*H).sum()<3];crotch=.47
if gap:
    crotch=gap[0]
    for y in gap:
        if y-crotch<.0061: crotch=y
crotch=min(max(crotch,.42),.52);hipy=min(max(crotch+.045,.49),.55);k=hipy/base[ix['thigh_l']][1];print('legs part at',round(crotch,3),'hips at',round(hipy,3))
def legc(y,s):
    q=slab(y);q=q[(q[:,0]*s>.004*H)&(abs(q[:,0])<.17*H)];return np.array([np.median(q[:,0]),y*H,np.median(q[:,2])]) if len(q)>20 else None
def mid(q,ax): return (np.percentile(q[:,ax],4)+np.percentile(q[:,ax],96))/2
def legm(y,s):
    q=slab(y);q=q[(q[:,0]*s>.004*H)&(abs(q[:,0])<.17*H)];return np.array([mid(q,0),y*H,mid(q,2)])
for s,x in(('l',1),('r',-1)):
    an=legm(.075,x);kn=legm(.285*k/1.0 if k<1.05 else .30,x);an2=an.copy();an2[1]=.048*H;an2[2]-=.004*H
    hx=x*min(max(abs(kn[0])*.72,.050*H),.068*H);hip=np.array([hx,hipy*H,mid(slab(hipy+.02)[abs(slab(hipy+.02)[:,0])<.09*H],2)-.004*H])
    kn[2]-=.006*H;foot=S[(S[:,1]<.04*H)&(S[:,0]*x>0)];toe=np.percentile(foot[:,2],99);fx=mid(foot[foot[:,2]>toe-.03*H],0);ball=np.array([an2[0]+(fx-an2[0])*.7,.010*H,an2[2]+(toe-an2[2])*.62]);tip=np.array([fx,.010*H,toe-.01*H])
    for n,v in(('thigh_',hip),('calf_',kn),('foot_',an2),('ball_',ball),('ball_leaf_',tip)): Jt[n+s]=v
# torso: the pack's own proportions between the hips and the neck; the neck is where it is narrowest
W=[]
for y in np.arange(.80,.90,.004):
    q=slab(y);q=q[(abs(q[:,0])<.12*H)];W.append((np.percentile(abs(q[:,0]),97) if len(q)>30 else 9,y))
ny=min(W)[1]-.014;ny=min(max(ny,.820),.850);print('neck at',round(ny,3))
nq=slab(ny);nq=nq[abs(nq[:,0])<.07*H];nz=mid(nq,2)
hq=S[(S[:,1]>(ny+.05)*H)&(S[:,1]<(ny+.10)*H)];hz=mid(hq,2)
pel=base[ix['pelvis']];f=lambda y:(y-pel[1])/(base[ix['neck_01']][1]-pel[1]);py=hipy-.013;tz=mid(slab(.62)[abs(slab(.62)[:,0])<.10*H],2)
for n in('pelvis','spine_01','spine_02','spine_03','neck_01','Head'):
    q=base[ix[n]];y=py+f(q[1])*(ny-py);z={'pelvis':Jt['thigh_l'][2]-.004*H,'neck_01':nz-.010*H,'Head':(nz+hz)/2-.004*H}.get(n,tz+q[2]*H*.6-.004*H);Jt[n]=np.array([0,y*H,z])
Jt['root']=np.zeros(3);HR={}
for s,x in(('l',1),('r',-1)):
    q=S*[x,1,1];sh=np.array([.110*H,(py+f(.804)*(ny-py))*H,Jt['spine_03'][2]-.02*H])
    far=q[(q[:,0]>.165*H)&(q[:,1]>.36*H)]
    d=np.median(far,0)-sh;d/=np.linalg.norm(d)
    for _ in range(4):
        v=q-sh;t=v@d;off=np.linalg.norm(v-t[:,None]*d,axis=1);on=(t>.12*H)&(off<.075*H);m=q[on];tt=t[on];tip=np.percentile(tt,99.7);c=[np.median(m[abs(tt-tip*g)<.02*H],0) for g in(.45,.6,.75)];g=np.mean(c,0)-sh;d=g/np.linalg.norm(g)
    L=tip/(.508-.117)/H;at=lambda l,r=.012:m[abs(tt-l)<r*H]
    def cen(l): w=at(l);u=np.array([mid(w,0),mid(w,1),mid(w,2)]);return u-d*((u-sh)@d-l)
    el=cen(.139*L*H);wr=cen(.273*L*H);hd=cen(.36*L*H)
    el=el+(np.array([0,0,-.004*H]));fd=hd-wr;fd/=np.linalg.norm(fd);T=wr+fd*(tip-.273*L*H)
    cl=np.array([.017*H,Jt['neck_01'][1]-.014*H,Jt['neck_01'][2]+.030*H]);flip=np.array([x,1,1])
    print(s,'arm',np.round(d,2),'reach',round(L,3),'shoulder',np.round(sh/H,3),'elbow',np.round(el/H,3),'wrist',np.round(wr/H,3))
    for n,v in(('clavicle_',cl),('upperarm_',sh),('lowerarm_',el),('hand_',wr)): Jt[n+s]=v*flip
    # the hand: which way the palm looks (its thinnest way), where the thumb is, and how the fingers curl
    i=ix['hand_'+s];Lh=tip-.273*L*H;hp=m[(m-wr)@fd>.02*Lh];al=(hp-wr)@fd/Lh;fg=hp[al>.55];o_=np.median(hp,0);z=hp-wr-((hp-wr)@fd)[:,None]*fd
    zf=fg-wr-((fg-wr)@fd)[:,None]*fd;kn_=hp[(al>.25)&(al<.95)];zk=kn_-wr-((kn_-wr)@fd)[:,None]*fd;ew,ev=np.linalg.eigh(np.cov((zk-zk.mean(0)).T));wide=ev[:,2];wide=wide-fd*(wide@fd);wide/=np.linalg.norm(wide)
    mf_=np.median(zf@wide);tr_=z[(al>.15)&(al<.62)]@wide-mf_
    if abs(np.percentile(tr_,1))>np.percentile(tr_,99): wide=-wide;tr_=-tr_;mf_=-mf_
    # base hand: arm along x, thumb towards +z
    e0=np.array([1.,0,0]);c_=np.cross(e0,fd);dd=e0@fd;K=np.array([[0,-c_[2],c_[1]],[c_[2],0,-c_[0]],[-c_[1],c_[0],0]]);R1=np.eye(3)+K+K@K/(1+dd);z1=R1@np.array([0,0,1.]);roll=np.arctan2(np.cross(z1,wide)@fd,z1@wide)
    def spin(ax,g): K=np.array([[0,-ax[2],ax[1]],[ax[2],0,-ax[0]],[-ax[1],ax[0],0]]);return np.eye(3)+np.sin(g)*K+(1-np.cos(g))*K@K
    Rm=spin(fd,roll)@R1;palm=np.cross(wide,fd);sc=np.linalg.norm(T-wr)/((.508-.39)*H);M_=np.diag([x,1,1.]);print('   hand rolled',round(float(np.degrees(roll))),'degrees, thumb reaches',round(float(np.percentile(tr_,99)/H*100),1))
    # the middle of the four fingers' thickness, along the hand
    gr=np.linspace(.25,1,16);cv=[]
    for g in gr:
        w=hp[abs(al-g)<.05];u=(w-wr)@wide;w=w[abs(u-mf_)<.022*H] if (abs(u-mf_)<.022*H).sum()>12 else w;cv.append(mid((w-wr)@palm[:,None],0) if len(w)>12 else cv[-1])
    for n in names:
        if n.endswith('_'+s) and n.startswith(('index','middle','ring','pinky','thumb')):
            v=Rm@(M_@(base[ix[n]]-base[i])*H)*sc
            if not n.startswith('thumb'): g=(v@fd)/Lh;v=v+palm*(np.interp(g,gr,cv)-v@palm*.6)
            Jt[n]=wr+v
    th=[n for n in names if n.startswith('thumb') and n.endswith('_'+s)];th0=Jt[th[0]].copy();mt=(al>.15)&(al<.75);far_=hp[mt][((hp[mt]-wr)@wide)>np.percentile((hp[mt]-wr)@wide,97)];tt_=far_[((far_-wr)@fd)>np.percentile((far_-wr)@fd,60)].mean(0)
    u0=Jt[th[-1]]-th0;u1=tt_-th0;ax=np.cross(u0,u1);an_=np.arctan2(np.linalg.norm(ax),u0@u1);Rt=spin(ax/(np.linalg.norm(ax)+1e-9),an_);kt=np.clip(np.linalg.norm(u1)/np.linalg.norm(u0),.6,1.25)
    for n in th: Jt[n]=th0+Rt@(Jt[n]-th0)*kt
    HR['hand_'+s]=M_@Rm@M_;HR['lowerarm_'+s]=spin(fd*[x,1,1],roll*x*.5)
    for n in names:
        if n.endswith('_'+s) and n.startswith(('index','middle','ring','pinky','thumb')): Jt[n]=Jt[n]*flip;HR[n]=HR['hand_'+s]
if a.fix:
    for n,v in json.load(open(a.fix)).items(): Jt[n]=np.array(v,float)
# ---- the skeleton stands the way the model does: each bone turned just enough to point where it should
kid={'root':None,'pelvis':'spine_01','spine_01':'spine_02','spine_02':'spine_03','spine_03':'neck_01','neck_01':'Head','Head':None}
for s in 'lr': kid.update({'clavicle_'+s:'upperarm_'+s,'upperarm_'+s:'lowerarm_'+s,'lowerarm_'+s:'hand_'+s,'hand_'+s:'middle_01_'+s,'thigh_'+s:'calf_'+s,'calf_'+s:'foot_'+s,'foot_'+s:'ball_'+s,'ball_'+s:'ball_leaf_'+s})
for n in names:
    if n not in kid: q=[m for m in names if par[ix[m]]==ix[n]];kid[n]=q[0] if q else None
def between(u,v):
    u=u/np.linalg.norm(u);v=v/np.linalg.norm(v);c=np.cross(u,v);K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+u@v)
G=[];T=[]
for i,n in enumerate(names):
    R0=B0[i][:3,:3]
    if n in HR and not n.startswith('lowerarm'): B0R=HR[n]
    else: B0R=np.eye(3)
    if kid[n]: j=ix[kid[n]];R=between(B0R@(B0[j][:3,3]-B0[i][:3,3]),Jt[kid[n]]-Jt[n])@B0R@R0;R=HR[n]@R if n.startswith('lowerarm') else R
    elif par[i]>0: R=between(np.array([0,1,0.]),np.array([0,1,0.]))@(G[par[i]][:3,:3]@B0[par[i]][:3,:3].T)@R0 if n!='Head' else R0
    else: R=R0
    m=np.eye(4);m[:3,:3]=R;m[:3,3]=Jt[n];G.append(m);T.append((np.linalg.inv(G[par[i]])@np.r_[Jt[n],1])[:3] if par[i]>=0 else b['T'][i].astype(float))
G=np.array(G)
# what stands above the first bone, and the skeleton at rest (the pack's own turns, this body's lengths)
Q=b['Q'].astype(float)
def Mq(t,q): x,y,z,w=q;m=np.eye(4);m[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];m[:3,3]=t;return m
W0=Mq(b['T'][0].astype(float),Q[0]);root=B0[0]@np.linalg.inv(W0)
json.dump({'names':names,'parent':par,'T':np.array(T).tolist(),'Q':Q.tolist(),'root':root.tolist(),'pelvis':float(Jt['pelvis'][1])},open(f'out/{a.agent}.rig.json','w'));np.save(f'out/{a.agent}.bind.npy',G)
# ---- the guide body in the same stance and size, to learn from which bones move what
h=np.c_[b['P'],np.ones(len(b['P']))];Bn=G.copy();V=np.zeros((len(h),3));Nn=np.zeros_like(V);inv0=b['ibm'].astype(float)
def girth(n): return np.linalg.norm(Jt[kid[n]]-Jt[n])/np.linalg.norm(B0[ix[kid[n]]][:3,3]-B0[ix[n]][:3,3]) if kid[n] else H/b['P'][:,1].max()
Sk=[]
for i,n in enumerate(names):
    u=np.array([0,1,0.]) if not kid[n] else B0[i][:3,:3].T@(B0[ix[kid[n]]][:3,3]-B0[i][:3,3]);u=u/np.linalg.norm(u);g=H/b['P'][:,1].max();st=np.eye(4);st[:3,:3]=g*np.eye(3)+(girth(n)-g)*np.outer(u,u);Sk.append(G[i]@st@inv0[i])
Sk=np.array(Sk)
for j in range(4): m=Sk[b['J'][:,j]];V+=b['W'][:,j:j+1]*np.einsum('nij,nj->ni',m,h)[:,:3];Nn+=b['W'][:,j:j+1]*np.einsum('nij,nj->ni',m[:,:3,:3],b['N'])
with open(f'out/{a.agent}.fit','wb') as o:
    o.write(struct.pack('<III',len(names),len(V),len(b['I'])))
    for n,w in zip(names,G): o.write(n.encode().ljust(24,b'\0'));o.write(w[:3,3].astype('<f4').tobytes());o.write(w[:3,:3].astype('<f4').tobytes())
    for x,t in((V,'<f4'),(Nn,'<f4'),(b['J'],'<i4'),(b['W'],'<f4'),(b['I'],'<u4')): o.write(np.asarray(x).astype(t).tobytes())
# ---- a picture of what was found
sz=760;im=Image.new('RGB',(sz*2,sz),(24,28,36));dr=ImageDraw.Draw(im);px=np.asarray(im).copy();pr=lambda v,q:(int(sz*(q+.5)+v[0 if q==0 else 2]/H*sz*.9),int(sz*.96-v[1]/H*sz*.9))
for q in(0,1):
    o=np.argsort(S[:,2 if q==0 else 0]);X=S[o];xs=(sz*(q+.5)+X[:,0 if q==0 else 2]/H*sz*.9).astype(int).clip(0,sz*2-1);ys=(sz*.96-X[:,1]/H*sz*.9).astype(int).clip(0,sz-1);dep=X[:,2 if q==0 else 0];g=(70+110*(dep-dep.min())/(np.ptp(dep)+1e-9)).astype('u1');px[ys,xs]=np.stack([g,g,g],1)
im=Image.fromarray(px);dr=ImageDraw.Draw(im)
for q in(0,1):
    for v in V[::7]: x,y=pr(v,q);dr.point((x,y),(60,140,255))
    for i,n in enumerate(names):
        if par[i]>0: dr.line([pr(Jt[names[par[i]]],q),pr(Jt[n],q)],(255,190,40),1)
        x,y=pr(Jt[n],q);dr.ellipse([x-2,y-2,x+2,y+2],(255,70,60))
im.save(f'model/{a.agent}-joints.png')
# ---- hands: a generated model's fingers are melted together, so it gets our body's hands, in the same place and size, coloured as its own
P0,I0=P,I;hands=None
if not a.own_hands:
    drop=np.zeros(len(P),bool);dm=b['J'][np.arange(len(b['J'])),b['W'].argmax(1)];keepv=np.zeros(len(V),bool);kind=np.zeros(len(V),int)
    for s,x in(('l',1),('r',-1)):
        wr=Jt['hand_'+s];mid_=Jt['middle_03_'+s];fd=mid_-wr;L_=np.linalg.norm(fd);fd/=L_;v=P-wr;t=v@fd;r=np.linalg.norm(v-t[:,None]*fd,axis=1);drop|=(t>.16*L_)&(r<.085*H)&(t<2.2*L_)&(P[:,0]*x>abs(wr[0])*.72)
        for i,n in enumerate(names):
            if not n.endswith('_'+s): continue
            m=dm==i
            if n.startswith('hand') or n.startswith(('index','middle','ring','pinky','thumb')): keepv|=m;kind[m]=1
            if n.startswith(('index_02','middle_02','ring_02','pinky_02','thumb_03','index_03','middle_03','ring_03','pinky_03')) or ('leaf' in n and not n.startswith('ball')): kind[m]=2
    ih=b['I'].reshape(-1,3);ih=ih[keepv[ih].all(1)];vi=np.unique(ih);to=np.full(len(V),-1);to[vi]=np.arange(len(vi));nh=Nn[vi]/np.linalg.norm(Nn[vi],axis=1,keepdims=True)
    I=I[~drop[I].all(1)];M=np.zeros(len(I)+len(ih),'u4');hands=(len(P),kind[vi]);P=np.r_[P,V[vi]+nh*.0016];U=np.r_[U,np.zeros((len(vi),2))];I=np.r_[I,to[ih]+hands[0]];print('hands from our own body:',len(ih),'triangles')
# ---- on to the triangles
with open('model/in.bin','wb') as o:
    has=any(p[1] is not None for p in pics);o.write(struct.pack('<IIII',len(P),len(I),len(pics),a.tex));o.write(P.astype('<f4').tobytes());o.write(U.astype('<f4').tobytes());o.write(I.astype('<u4').tobytes());o.write(M.astype('<u4').tobytes())
    for c,g in pics:
        o.write(struct.pack('<II',c.shape[1],c.shape[0]));g=np.zeros(c.shape[:2],'u1') if g is None else np.asarray(Image.fromarray(g).resize((c.shape[1],c.shape[0]))).max(2);o.write(np.dstack([c,g]).tobytes())
exe='out/remake.exe';src='remake.cpp'
if not os.path.exists(exe) or os.path.getmtime(exe)<max(os.path.getmtime(f) for f in(src,'core.hpp','body.hpp')): subprocess.check_call(['g++','-O3','-march=native','-ffast-math','-std=c++17','-pthread',src,'-o',exe])
tr=a.tris.split(',')
if not a.repaint: subprocess.check_call([exe,'model/in.bin',f'out/{a.agent}.fit',f'out/{a.agent}',str(H)]+tr)
# ---- pack it: like pack.py, with a place in the picture for every corner
if a.front:
    import paint;paint.paint(a.agent,a.tex,P,I,H,a.front,a.back,Jt['Head']/H+[0,.036,0],(P0,I0),hands)
import pack_model;pack_model.pack(a.agent,len(tr),a.tex,a.top*H,a.out)
