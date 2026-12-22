"""How Lumen moves: unhurried and upright, as if carrying a full cup. Her hands do the talking."""
from anim import *
r=Rig('lumen');V=np.array
def lobby(t,dur=14.):
    p=r.rest();w=2*np.pi*t/dur;b=np.sin(w*3);s=np.sin(w)
    lamp=env(t,1.8,3.2,6.6,7.9);lift=env(t,4.2,5.2,5.8,6.7);bow=env(t,9.4,10.4,11.2,12.4)
    p.move((.022+.006*s,-.014-.002*b-.006*bow,0));p.spin('pelvis','z',-.045);p.spin('pelvis','y',.12)
    p.foot('l',(.090,.071,-.060),.22);p.foot('r',(-.110,.071,.070),-.30,knee=(-.10,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'z',k*.085);p.spin(n,'x',k*(-.05+.012*b+.10*bow-.04*lift));p.spin(n,'y',k*(-.12+.10*lamp))
    for n,k in(('neck_01',.4),('Head',.6)): p.spin(n,'y',k*(-.02+.16*np.sin(w+2)*(1-lamp)*(1-bow)-.16*lamp));p.spin(n,'x',k*(-.02+.20*lamp*(1-lift)-.16*lift+.30*bow));p.spin(n,'z',k*(-.05-.06*lamp+.03*s))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro)
    # hands folded before her; the right opens, palm up, and raises a light; then hand to heart
    fl=carry((.050,1.075,.190));fr=carry((-.052,1.095,.205));low=V([.245,.930,.050])
    g=fl+(low-fl)*max(lamp,bow)+V([.05,0,.05])*np.sin(np.pi*max(lamp,bow))
    k=max(lamp,bow);f=V([-.86,-.30,.22])*(1-k)+V([.10,-1,.16])*k;th=V([.18,.75,.60])*(1-k)+V([-.35,.1,1.])*k
    p.hand('l',g,f,th,pole=V([1.,-.35,-.55]));p.curl('l',.22+.10*k,thumb=.2)
    out=carry((-.175,1.215+.012*np.sin(t*1.7),.330))+V([-.03,.150,.02])*lift;heart=carry((-.050,1.300,.165))
    g=fr+(out-fr)*lamp+V([-.05,-.04,.05])*np.sin(np.pi*lamp);g=g+(heart-g)*bow+V([-.04,0,.08])*np.sin(np.pi*bow)
    f=V([.86,-.30,.22])*(1-lamp)+V([.25,.18,.95])*lamp;th=V([-.18,.75,.60])*(1-lamp)+V([-1.,.05,.25])*lamp;f=f*(1-bow)+V([.92,.30,-.05])*bow;th=th*(1-bow)+V([-.30,.92,.10])*bow
    p.hand('r',g,f,th,pole=V([-1.,-.45,-.45]));p.curl('r',.22*(1-lamp)+.16*lamp-.10*bow*0,thumb=.15);return p
def glide(clip,lean,lift,swing):
    d=r.dur(clip);n=24;ys=[r.clip(clip,k*d/n).at('pelvis')[1] for k in range(n)];mid=np.mean(ys)
    def f(t):
        p=r.clip(clip,t);fl,fr=p.at('foot_l'),p.at('foot_r');Rl,Rr=p.R('foot_l'),p.R('foot_r')
        p.move((0,-(p.at('pelvis')[1]-mid)*.60+lift,0));p.spin('pelvis','x',lean)
        for s,g,R in(('l',fl,Rl),('r',fr,Rr)): p.limb('thigh_'+s,'calf_'+s,'foot_'+s,g*V([.55,.94 if g[1]>.13 else 1,swing]),(0,0,1),R/np.linalg.norm(R,axis=0))
        for n_ in('spine_01','spine_02','spine_03'): p.spin(n_,'x',-lean*.3-.015)
        return p
    return f,d
def idle(t,dur=5.):
    p=r.rest();b=np.sin(2*np.pi*t/dur);p.move((0,-.022-.003*b,-.01));p.spin('pelvis','y',-.12);p.foot('r',(-.105,.071,-.170),-.50,knee=(-.1,0,1));p.foot('l',(.095,.071,.085),.04);p.spin('spine_01','x',.01);p.spin('spine_03','x',.012*b);return p
def win(t,dur=4.2):
    """the light is raised, looked at, and then given away: an open hand and the smallest bow"""
    w=2*np.pi*t/4;b=np.sin(w);lift=env(t,.20,1.15,1.70,2.60);bow=env(t,2.05,2.60,2.95,3.7);end=ease((t-2.0)/.9)
    p=r.rest();p.move((.022,-.014-.002*b+.010*lift-.008*bow,0));p.spin('pelvis','z',-.045);p.spin('pelvis','y',.12+.08*lift)
    p.foot('l',(.090,.071,-.060),.22);p.foot('r',(-.110,.071,.070),-.30,knee=(-.10,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'z',k*(.085+.06*lift));p.spin(n,'x',k*(-.05+.012*b-.10*lift+.14*bow));p.spin(n,'y',k*(-.12-.10*lift))
    for n,k in(('neck_01',.4),('Head',.6)): p.spin(n,'y',k*(-.02-.30*lift));p.spin(n,'x',k*(-.02-.28*lift+.26*bow));p.spin(n,'z',k*(-.05+.05*lift-.05*end))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    fl=carry((.050,1.075,.190));heart=carry((.055,1.290,.170));fr=carry((-.052,1.095,.205));sh=p.at('upperarm_r')
    g=fl+(heart-fl)*end;p.hand('l',g,V([-.86,-.30,.22])*(1-end)+V([-.92,.30,-.05])*end,V([.18,.75,.60])*(1-end)+V([.30,.92,.10])*end,pole=(1.,-.45,-.45));p.curl('l',.22,thumb=.2)
    high=sh+V([-.215,.385+.006*b,.215]);give=carry((-.330,1.120+.004*b,.300));g=fr+(high-fr)*lift+V([-.12,-.05,.14])*np.sin(np.pi*lift);g=g+(give-g)*end*(1-lift)
    f=V([.86,-.30,.22]);f=f*(1-lift)*(1-end)+V([-.25,.45,.85])*lift+V([-.35,-.02,.93])*end*(1-lift);th=V([-.18,.75,.60])*(1-lift)*(1-end)+V([-1.,.10,-.35])*lift+V([-.95,.10,-.35])*end*(1-lift)
    p.hand('r',g,f,th,pole=(-1.,-.55,-.35));p.curl('r',.20-.06*lift,thumb=.12);return p
C={'lobby':bake(r,lobby,14.,14),'win':bake(r,win,4.2,20,False),'idle':bake(r,idle,5.,8)}
for out,src,le,li,sw in(('walk','Walk_Loop',.0,.0,1.0),('jog','Jog_Fwd_Loop',.03,-.012,1.04),('sprint','Sprint_Loop',.07,-.010,1.05)):
    f,d=glide(src,le,li,sw);C[out]=bake(r,f,d,24);C[out]['stride']=sw*r.pel/.949
for c in C.values(): c['names']=r.names
save('lumen',C)
