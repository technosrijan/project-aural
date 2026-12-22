"""anim.py: a small animator. Poses the agent's own skeleton, bends limbs to where the hands and feet should be, layers movement
over the pack's clips, and writes clips that belong to one agent only."""
import json,numpy as np,os
H=os.path.dirname(os.path.abspath(__file__));_clips=np.load(H+'/clips.npz')
def qm(q):
    x,y,z,w=np.asarray(q,float)/np.linalg.norm(q);return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def mq(R):
    t=np.trace(R)
    if t>0: s=np.sqrt(t+1)*2;q=[(R[2,1]-R[1,2])/s,(R[0,2]-R[2,0])/s,(R[1,0]-R[0,1])/s,s/4]
    else:
        i=int(np.argmax(np.diag(R)));j,k=(i+1)%3,(i+2)%3;s=np.sqrt(max(1e-12,1+R[i,i]-R[j,j]-R[k,k]))*2;q=[0,0,0,0];q[i]=s/4;q[j]=(R[j,i]+R[i,j])/s;q[k]=(R[k,i]+R[i,k])/s;q[3]=(R[k,j]-R[j,k])/s
    return np.array(q)/np.linalg.norm(q)
def rot(ax,a):
    ax={'x':(1,0,0),'y':(0,1,0),'z':(0,0,1)}.get(ax,ax) if isinstance(ax,str) else ax;ax=np.asarray(ax,float);ax=ax/np.linalg.norm(ax);c,s=np.cos(a),np.sin(a);x,y,z=ax;K=np.array([[0,-z,y],[z,0,-x],[-y,x,0]]);return np.eye(3)+s*K+(1-c)*K@K
def between(a,b):
    a=a/np.linalg.norm(a);b=b/np.linalg.norm(b);c=np.cross(a,b);d=a@b
    if d<-.9999: return rot((1,0,0) if abs(a[0])<.9 else (0,1,0),np.pi)
    K=np.array([[0,-c[2],c[1]],[c[2],0,-c[0]],[-c[1],c[0],0]]);return np.eye(3)+K+K@K/(1+d)
def slerp(a,b,t):
    d=a@b
    if d<0: b=-b;d=-d
    if d>.9995: q=a+(b-a)*t;return q/np.linalg.norm(q)
    o=np.arccos(d);return (np.sin((1-t)*o)*a+np.sin(t*o)*b)/np.sin(o)
ease=lambda t:np.clip(t,0,1)**2*(3-2*np.clip(t,0,1))
def turn(y,z):
    """a hand's turn from where its fingers point (its y) and which way its thumb side faces (its z)"""
    y=np.asarray(y,float);y=y/np.linalg.norm(y);x=np.cross(y,z);x/=np.linalg.norm(x);return np.stack([x,y,np.cross(x,y)],1)
class Rig:
    def __init__(s,name):
        r=json.load(open(f'{H}/out/{name}.rig.json'));s.names=r['names'];s.ix={n:i for i,n in enumerate(s.names)};s.par=r['parent'];s.T=np.array(r['T']);s.Q=np.array(r['Q']);s.root=np.array(r['root']);s.pel=np.linalg.norm(s.T[s.ix['pelvis']]);s.name=name
    def rest(s): return Pose(s,s.Q.copy(),s.T[s.ix['pelvis']].copy())
    def clip(s,clip,t,loop=True):
        p=s.rest()
        for i,n in enumerate(s.names):
            k=f'{clip}|{n}|rotation'
            if k+'|t' in _clips: p.q[i]=s._at(k,t,loop)
        k=f'{clip}|pelvis|translation'
        if k+'|t' in _clips: p.p=s._at(k,t,loop,False)*s.pel/.9167
        return p
    def _at(s,k,t,loop,quat=True):
        T,v=_clips[k+'|t'],_clips[k+'|v']
        if len(T)<2: return v[0].astype(float)
        if loop: t=T[0]+(t-T[0])%(T[-1]-T[0])
        t=np.clip(t,T[0],T[-1]);j=min(len(T)-2,max(0,np.searchsorted(T,t)-1));u=(t-T[j])/(T[j+1]-T[j]);a,b=v[j].astype(float),v[j+1].astype(float)
        return slerp(a/np.linalg.norm(a),b/np.linalg.norm(b),u) if quat else a+(b-a)*u
    def dur(s,clip): return float(_clips[f'{clip}|pelvis|rotation|t'][-1])
class Pose:
    def __init__(s,rig,q,p): s.r=rig;s.q=q;s.p=np.asarray(p,float)
    def copy(s): return Pose(s.r,s.q.copy(),s.p.copy())
    def mix(s,o,t,only=None):
        """t of another pose blended in (only: a test on the bone's name)"""
        r=s.copy()
        for i,n in enumerate(s.r.names):
            if only is None or only(n): r.q[i]=slerp(s.q[i],o.q[i],t)
        if only is None or only('pelvis'): r.p=s.p+(o.p-s.p)*t
        return r
    def world(s):
        r=s.r;W=[]
        for i in range(len(r.names)):
            m=np.eye(4);m[:3,:3]=qm(s.q[i]);m[:3,3]=s.p if r.names[i]=='pelvis' else r.T[i];W.append((W[r.par[i]] if r.par[i]>=0 else r.root)@m)
        return np.array(W)
    def at(s,n): return s.world()[s.r.ix[n]][:3,3]
    def R(s,n): return s.world()[s.r.ix[n]][:3,:3]
    def set(s,n,R):
        """gives a bone this turn in the world"""
        i=s.r.ix[n];P=s.world()[s.r.par[i]][:3,:3];P=P/np.linalg.norm(P,axis=0);s.q[i]=mq(P.T@R)
    def spin(s,n,ax,a):
        """turns a bone about a world axis"""
        R=s.R(n);s.set(n,rot(ax,a)@(R/np.linalg.norm(R,axis=0)));return s
    def move(s,d):
        """shifts the hips, in metres"""
        P=s.r.root[:3,:3];i=s.r.ix['pelvis'];W=s.world()[s.r.par[i]][:3,:3];s.p=s.p+np.linalg.inv(W)@np.asarray(d,float);return s
    def limb(s,a,b,c,goal,pole,end=None,most=.998):
        """bends a-b-c so that c lands on goal, the joint toward pole; end: the turn c ends up with"""
        W=s.world();A,B,C=[W[s.r.ix[n]][:3,3] for n in(a,b,c)];u,l=np.linalg.norm(B-A),np.linalg.norm(C-B);d=np.asarray(goal,float)-A;D=min(np.linalg.norm(d),(u+l)*most);d=d/np.linalg.norm(d);ca=np.clip((u*u+D*D-l*l)/(2*u*D),-1,1);pn=np.asarray(pole,float);pn=pn-d*(pn@d);pn/=np.linalg.norm(pn)
        E=A+d*u*ca+pn*u*np.sqrt(1-ca*ca);G=A+d*D;keep=s.R(c)
        s.set(a,between(B-A,E-A)@s.R(a));W=s.world();B2,C2=W[s.r.ix[b]][:3,3],W[s.r.ix[c]][:3,3];s.set(b,between(C2-B2,G-B2)@s.R(b));s.set(c,keep if end is None else end);return s
    def hand(s,side,goal,fingers,thumb,pole=None,twist=.5):
        """puts a wrist somewhere: where the fingers point, which way the thumb faces"""
        x=1 if side=='l' else -1;E=turn(fingers,thumb)
        if side=='r' and False: E=E
        s.limb('upperarm_'+side,'lowerarm_'+side,'hand_'+side,goal,(x*.6,-1,-.4) if pole is None else pole,E)
        return s
    def foot(s,side,goal,yaw=0,pitch=0,knee=(0,0,1)):
        E=rot('y',yaw)@rot('x',pitch)@FOOT[s.r.name+side] if False else None
        R0=s.r.rest().R('foot_'+side);s.limb('thigh_'+side,'calf_'+side,'foot_'+side,goal,rot('y',yaw)@np.array(knee,float),rot('y',yaw)@rot('x',pitch)@R0);return s
    def curl(s,side,k,names=('index','middle','ring','pinky'),thumb=None):
        """closes the fingers: 0 straight, 1 a fist"""
        for n in names:
            for j,a in((1,1.15),(2,1.5),(3,1.0)):
                b=f'{n}_0{j}_{side}';i=s.r.ix[b];s.q[i]=mq(qm(s.r.Q[i])@rot(CURL,k*a))
        if thumb is not None:
            for j,a in((2,.7),(3,.8)): i=s.r.ix[f'thumb_0{j}_{side}'];s.q[i]=mq(qm(s.r.Q[i])@rot(CURL_T,thumb*a))
        return s
CURL='x';CURL_T='x'
def bake(rig,fn,dur,fps=20,loop=True):
    """samples fn(t) and packs it: per bone a list of turns, and the hips' place"""
    n=max(2,int(round(dur*fps))+1);P=[fn(min(dur,k*dur/(n-1)) if not(loop and k==n-1) else 0.) for k in range(n)];q=np.array([p.q for p in P]);
    for k in range(1,n): f=np.sum(q[k]*q[k-1],-1)<0;q[k][f]*=-1
    return {'dur':dur,'n':n,'q':q,'p':np.array([p.p for p in P]),'loop':loop}
def env(t,a,b,c,d):
    """0 until a, up to 1 at b, held to c, back to 0 at d"""
    return float(ease((t-a)/(b-a))*(1-ease((t-c)/(d-c))))
def save(name,clips):
    out={}
    for c,b in clips.items():
        ix={n:i for i,n in enumerate(b['names'])};T=np.linspace(0,b['dur'],b['n'])
        for n,i in ix.items():
            if n.startswith(('tail','braid','scarf','plume')): continue
            out[f'{c}|{n}|rotation|t']=T;out[f'{c}|{n}|rotation|v']=b['q'][:,i]
        if 'stride' in b: out[f'{c}|stride']=b['stride']
        out[f'{c}|pelvis|translation|t']=T;out[f'{c}|pelvis|translation|v']=b['p']
    np.savez(f'{H}/out/{name}.clips.npz',**out)
