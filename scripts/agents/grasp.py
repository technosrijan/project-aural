#!/usr/bin/env python3
"""grasp.py <a.agent> <out.json> [guns]: closes both hands of a body on every gun: where each hand sits on it and how far each joint bends, so that palm and fingers touch the gun and none go into it.
Frame: a third-person gun's (grip at the origin, muzzle +z, the holder's left +x), in the body's own metres."""
import sys,os,json,numpy as np
from scipy.spatial import cKDTree
from scipy.optimize import least_squares
from scipy.ndimage import map_coordinates,label,uniform_filter
HERE=os.path.dirname(os.path.abspath(__file__));__file__=HERE+'/suitview.py';ARGS=sys.argv[:]
sys.argv=['x','-','-','bind','front'];exec(open(__file__).read().split("GUNS=np.load")[0])
FULL=np.load('/tmp/gunsfull.npz');rng=np.random.default_rng(1)
def sdf(P,I,lo,hi,h=.0035):
    T=P[I];c=T.mean(1);r=np.linalg.norm(T-c[:,None],axis=2).max(1)
    area=np.linalg.norm(np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]),axis=1)/2;near=((c>lo-.03)&(c<hi+.03)).all(1)
    k=np.maximum(1,(area/(.0014**2)).astype(int))*near;ix=np.repeat(np.arange(len(T)),k);u=rng.random((len(ix),2));u[u.sum(1)>1]=1-u[u.sum(1)>1]
    S=T[ix,0]+u[:,:1]*(T[ix,1]-T[ix,0])+u[:,1:]*(T[ix,2]-T[ix,0])
    n=np.ceil((hi-lo)/h).astype(int)+1;X=np.stack(np.meshgrid(*[lo[i]+np.arange(n[i])*h for i in range(3)],indexing='ij'),-1).reshape(-1,3)
    d,_=cKDTree(S).query(X);d=d.reshape(n);lab,_=label(d>h*.62);out=lab==lab.flat[d.argmax()];amb=d<=h*.62
    side=np.where(amb,uniform_filter(out.astype(float),3)>.33,out);return np.where(side,d,-d),lo,h
def look(g,X):
    D,lo,h=g;q=(X-lo)/h;cl=np.clip(q,0,np.array(D.shape)-1);return map_coordinates(D,cl.T,order=1)+np.linalg.norm(q-cl,axis=1)*h
# the front of each gun's trigger, where the finger rests: height and place along the gun (z), from the guns' own scripts
TRG=dict(quill=(-.047,-.125),rifle=(-.057,-.0087),pistol=(-.024,-.0335),needle=(-.024,-.0335),flicker=(-.024,-.032),warden=(-.023,-.033),smg=(-.057,-.0067),rattler=(-.059,-.0098),shotgun=(-.044,.0073),brawler=(-.056,-.005),verdict=(-.057,-.0067),saber=(-.056,-.0067),kestrel=(-.049,.0195),sniper=(-.049,.0195),anvil=(-.057,-.0067))
# long guns are held a little nearer than their grip point, so that the front arm keeps its bend
SLIDE=dict(sniper=.055,verdict=.05,kestrel=.04,anvil=.03,rifle=.02,shotgun=.02)
FN=('index','middle','ring','pinky');RAD=dict(index=.0118,middle=.0122,ring=.0115,pinky=.0102)
class Hand:
    def __init__(s,A,S,k):
        s.S=S;s.sd=1 if S=='l' else -1;s.k=k;s.b={}
        for f in (*FN,'thumb'):
            s.b[f]=[(A.T[A.ix[f'{f}_0{j}_{S}']],M([0]*3,A.Q[A.ix[f'{f}_0{j}_{S}']])[:3,:3]) for j in(1,2,3)]+[(A.T[A.ix[f'{f}_04_leaf_{S}']]*.75,np.eye(3))]
        kn=np.mean([s.b[f][0][0] for f in FN],0);s.pl=kn[1]
        # the palm: a slab from wrist to knuckles
        s.palm=np.array([[0,y*s.pl,z*k] for y in(.12,.35,.6,.88) for z in(-.026,-.008,.010,.028)])
    def fk(s,x):
        """joint centres of each finger in the hand's frame; x: spread, 3 bends per finger, then the thumb's five"""
        o={};sd=s.sd
        for n,f in enumerate(FN):
            sp,a,b,c=x[n*4:n*4+4];R=np.eye(3);p=np.zeros(3);pts=[]
            for j,(t,q) in enumerate(s.b[f]):
                p=p+R@t;pts.append(p)
                if j<3: R=R@q@(RZ(sd*sp) if j==0 else np.eye(3))@RX((a,b,c)[j])
            o[f]=np.array(pts)
        t=x[16:];R=np.eye(3);p=np.zeros(3);pts=[]
        for j,(tt,q) in enumerate(s.b['thumb']):
            p=p+R@tt;pts.append(p)
            if j<3: R=R@q@(RX(t[0])@RY(sd*t[1])@RZ(sd*t[2]) if j==0 else RX(t[2+j]))
        o['thumb']=np.array(pts);return o
def solve(h,g,R0,p0,x0,want,fix=None,palm=None,wR=.35,wx=.10,wp=.4,bend=None,wpal=14,touch=None):
    """R0,p0: about where the hand goes; x0: about how it bends; want: {finger: [(joint index, point, weight)]}"""
    k=h.k;x0=np.asarray(x0,float);sgn=1 if h.S=='l' else -1
    lo=np.array(([-.25,-.1,-.1,-.05]*4)+[-.9,-.9,-.9,-.35,-.35]);hi=np.array(([.25,1.75,1.85,1.25]*4)+[.9,.9,.9,1.1,1.1])
    a0=1 if h.S=='r' else 0;wn=.45
    def res(v,full=False):
        R=R0@ax(v[:3],np.linalg.norm(v[:3])) if np.linalg.norm(v[:3])>1e-9 else R0;t=p0+v[3:6];x=v[6:];F=h.fk(x);r=[]
        pal=look(g,(R@h.palm.T).T+t)-.0190*k;r+=[80*np.minimum(0,pal)]
        inner=(R@(np.array([[sgn*.0195*k,y*h.pl,z] for y,z in palm or [(.55,.012),(.8,.0)]]).T)).T+t;dp=look(g,inner);r+=[wpal*dp]
        for f in F:
            P=(R@F[f].T).T+t;rad=(RAD[f] if f!='thumb' else .0125)*k
            q=np.concatenate([P[j]+(P[j+1]-P[j])*np.linspace(0 if j else .35,1,5)[:,None] for j in range(3)]);rr=np.linspace(1,.86,len(q))*rad
            d=look(g,q)-rr;r+=[(95 if not(f=='index' and h.S=='r') else 20)*np.minimum(0,d)]
            if touch is None or f in touch: seg=d[[7,12,14]] if f!='thumb' else d[[12,14]];r+=[9*np.maximum(0,seg)]
            for j,pt,w in want.get(f,[]): r+=[w*(P[j]-pt)]
        r+=[wR*v[:3],wp*10*v[3:6],wx*(x-x0),.2*np.minimum(0,x-lo)*10,.2*np.maximum(0,x-hi)*10,.5*(x[[3,7,11,15]]-.62*x[[2,6,10,14]]),wn*np.diff(x[1:16:4])[a0:],wn*np.diff(x[2:16:4])[a0:],.3*(x[1:16:4]-x[2:16:4])[a0:]*.5]
        if bend: r+=[1.6*np.maximum(0,bend[0]-x[1:16:4]),1.6*np.maximum(0,bend[1]-x[2:16:4])] # fingers that close, never lie flat along the gun
        r=np.concatenate(r);return r
    best=None
    for m,out in((1,0),(.55,.010),(.75,.018),(.35,.028),(.6,.030),(.8,.045)):
        a=x0.copy();a[1:16]*=m;a[[0,4,8,12]]=x0[[0,4,8,12]];w=least_squares(res,np.r_[np.zeros(3),-out*(R0[:,0]*sgn),a],method='trf',max_nfev=45)
        if best is None or w.cost<best.cost: best=w
    v=best.x
    R=R0@(ax(v[:3],np.linalg.norm(v[:3])) if np.linalg.norm(v[:3])>1e-9 else np.eye(3));F=h.fk(v[6:]);pen=0
    for f in F:
        P=(R@F[f].T).T+p0+v[3:6];q=np.concatenate([P[j]+(P[j+1]-P[j])*np.linspace(.35,1,6)[:,None] for j in range(3)]);e=-(look(g,q)-RAD.get(f,.0125)*k*.86).min()
        if not(f=='index' and h.S=='r'): pen=max(pen,e)
    return R,p0+v[3:6],v[6:],pen
if __name__=='__main__':
    A=Ag(ARGS[1]);k={'female':.90,'male':.99}[json.load(open(HERE+'/agents.json'))[os.path.basename(ARGS[1])[:-6]]['body']];out={}
    for key in (ARGS[3].split(',') if len(ARGS)>3 else FACTS):
        fp=FACTS[key]['points'];g0=np.array(fp['gripR'][:3]);pist=fp['gripL'][2]>0;P=FULL[key+'|p']*SIZE;I=FULL[key+'|i']
        toA=lambda q:np.array([-(q[0]-g0[0]),q[1]-g0[1],-(q[2]-g0[2])])*TP*SIZE
        def grip(pt,q): # a point of the first-person hands' own grip frame, on this gun
            x,y,z,w=q[3:7];return toA(np.array(q[:3])+M([0]*3,[x,y,z,w])[:3,:3]@np.array(pt))
        gr=sdf(P,I,np.array([-.09,-.11,-.09]),np.array([.09,.08,.13]))
        gR=lambda p:grip(p,fp['gripR'])
        H=Hand(A,'r',k);R0=turn((.10,-.16,1),(0,1,.20));half=next((w for w in np.arange(.006,.032,.001) if look(gr,np.array([[-w,0,0]]))[0]>0),.0105);p0=-R0@np.array([-.0195*k-half,H.pl*1.0,.007])
        x0=[.03,.35,.7,.4]+[0,1.2,1.25,.7]+[-.03,1.25,1.25,.7]+[-.08,1.3,1.2,.7]+[.15,.1,-.25,.45,.35]
        ty,tz=TRG[key];tr=toA((0,ty,tz))+np.array([0,0,.0112*k]);want=dict(index=[(3,tr+np.array([.004,0,0]),16),(2,tr+np.array([-.022,.002,-.008]),8)],thumb=[(3,gR((-.030,.036,-.014)),3)],middle=[(0,gR((.032,.013,-.010)),2)])
        R,t,x,e=solve(H,gr,R0,p0,x0,want,palm=[(.45,.004),(.75,-.004)],touch=('middle','ring','pinky'),wR=2.5,wp=2.5)
        out[key]={'r':dict(R=R,t=t,x=x)}
        L=toA(fp['gripL'])-np.array([0,0,SLIDE.get(key,0)]);HL=Hand(A,'l',k)
        if pist:
            # the left hand closes over the right one: the right hand's fingers count as part of the gun
            F=H.fk(x);S=np.concatenate([np.concatenate([a+(b-a)*np.linspace(0,1,8)[:,None] for a,b in zip(c[:-1],c[1:])]) for f,c in F.items()]+[H.palm]);S=(R@S.T).T+t
            D,lo,h=gr;n=D.shape;X=np.stack(np.meshgrid(*[lo[i]+np.arange(n[i])*h for i in range(3)],indexing='ij'),-1).reshape(-1,3);dd,_=cKDTree(S).query(X);g2=(np.minimum(D,(dd-float(os.environ.get('SOFT','.0125'))*k).reshape(n)),lo,h)
            R0=turn((-.40,-.25,1),(.30,1,.30));p0=L-R0@np.array([.046,.086,.004]);x0=[.03,.9,.95,.55]+[0,.95,1,.55]+[-.03,1,1,.55]+[-.08,1,.95,.55]+[.1,0,-.1,.1,.1]
            want=dict(thumb=[(3,gR((-.034,.028,-.030)),3)]);kw=dict(wR=1.2,wp=.7)
            if os.environ.get('SEED'): # start from (and stay near) how the slimmer hands sit
                sd=json.load(open(os.environ['SEED']))[key]['l'];R0=np.array(sd['R']);x0=sd['x'];hs=lambda q:R0@np.array([.0195*q,HL.pl*.6,.008]);p0=np.array(sd['t'])+hs(.90)-hs(k);kw=dict(wR=2.5,wp=2.5,wx=.35);want=dict()
            R,t,x,e2=solve(HL,g2,R0,p0,x0,want,palm=eval(os.environ.get('PALM','[(.45,.010),(.75,.006)]')),bend=(.7,.7),wpal=40,**kw)
        elif FACTS[key].get('hold')=='wrap':
            # a fist round a grip that stands under the barrel
            gl=sdf(P,I,L+[-.10,-.10,-.10],L+[.10,.10,.12]);R0=turn((-.22,-.02,1),(.10,1,.10));p0=L-R0@np.array([.0195*k+.013,HL.pl*1.0,.004])
            x0=[.03,1.1,1.1,.68]+[0,1.15,1.15,.7]+[-.03,1.2,1.15,.7]+[-.08,1.25,1.1,.7]+[.15,.1,-.25,.45,.35]
            R,t,x,e2=solve(HL,gl,R0,p0,x0,{},palm=[(.45,.004),(.75,-.004)],wR=2.0,wp=1.5,bend=(.8,.8))
        else:
            gl=sdf(P,I,L+[-.10,-.08,-.12],L+[.10,.11,.12])
            # how wide the handguard is and how low it goes: the knuckles come to its far edge, the fingers go up its far side
            at_=lambda d:look(gl,(L+np.array(d))[None])[0]
            solid=lambda d:min(at_([d[0],d[1],z]) for z in(-.02,-.01,0,.01,.02))<0
            wide=max([w for w in np.arange(.008,.045,.001) if any(solid([-w,y,0]) for y in(-.008,0,.008,.016))] or [.022]);low=max([w for w in np.arange(0,.05,.001) if solid([0,-w,0])] or [.01])
            R0=turn(eval(os.environ.get('LY','(-.90,.16,.40)')),eval(os.environ.get('LZ','(.40,.22,.90)')));p0=L+np.array([0,-low,0])-R0@np.array([.0195*k,HL.pl-wide+.006,.004])
            x0=[.05,.85,.95,.55]+[0,.9,1,.6]+[-.04,.95,1,.6]+[-.09,.95,.95,.55]+[0,0,.1,.2,.2]
            R,t,x,e2=solve(HL,gl,R0,p0,x0,{},palm=[(.45,.012),(.7,.004),(.7,-.012)],wR=1.4,wp=.8,bend=(.7,.7),wpal=24)
        out[key]['l']=dict(R=R,t=t,x=x);print(key,'into the gun by mm: right %.1f left %.1f'%(e*1000,e2*1000),'R bends',np.round(out[key]['r']['x'][1::4][:4],2),'L',np.round(x[:16].reshape(4,4)[:,1:],2).tolist(),flush=True)
    json.dump(out,open(ARGS[2],'w'),default=lambda a:a.tolist())
