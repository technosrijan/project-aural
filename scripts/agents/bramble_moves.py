"""How Bramble moves: planted. Everything starts in the hips and arrives late, and the ground knows about it."""
from anim import *
r=Rig('bramble');V=np.array
FX=r.rest().at('foot_l')[0]
def lobby(t,dur=14.):
    p=r.rest();w=2*np.pi*t/dur;b=np.sin(w*3);s=np.sin(w)
    fist=env(t,2.0,2.9,5.6,6.6);hit=sum(max(0,1-abs(t-h)/.11) for h in(3.35,4.35));beard=env(t,8.2,9.2,11.4,12.6)
    p.move((.012*s,-.030-.004*b-.010*hit,-.005));p.spin('pelvis','y',.05*s);p.spin('pelvis','x',.02)
    p.foot('l',(FX+.085,.086,.030),.42,knee=(.25,0,1));p.foot('r',(-FX-.085,.086,-.020),-.46,knee=(-.25,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'x',k*(-.04+.020*b+.06*fist+.05*hit));p.spin(n,'y',k*(-.03*s+.10*beard))
    roll=env(t,6.6,7.0,7.3,7.9);p.spin('clavicle_l','z',.05+.025*b+.16*roll);p.spin('clavicle_r','z',-.05-.025*b-.16*env(t,6.8,7.2,7.5,8.1))
    for n,k in(('neck_01',.45),('Head',.55)): p.spin(n,'y',k*(.10*np.sin(w+.8)-.10*beard));p.spin(n,'x',k*(.03+.13*fist+.02*beard));p.spin(n,'z',k*(.03*s+.24*roll-.07*beard))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    # arms hang wide of the plates; the right fist goes into the left palm; then a hand to the beard
    L0=V([.415,.985,.060+.008*b]);palm=carry((.115,1.215,.330));g=L0+(palm-L0)*fist+V([.05,0,.10])*np.sin(np.pi*fist)+V([0,-.012,0])*hit
    f=V([-.10,-1,.16])*(1-fist)+V([-.75,.05,.45])*fist;th=V([-.45,.15,1.])*(1-fist)+V([.10,1.,.20])*fist
    prop=carry((-.030,1.165,.270));g=g+(prop-g)*beard;f=f*(1-beard)+V([-.95,.02,.10])*beard;th=th*(1-beard)+V([.1,.9,.45])*beard
    p.hand('l',g,f,th,pole=V([1.,-.5,-.7])*(1-max(fist,beard))+V([1.,-.45,-.1])*max(fist,beard));p.curl('l',.55*(1-fist)+.25*fist+.2*beard,thumb=.3)
    R0=V([-.415,.985,.055-.008*b]);back=1-hit;knock=palm+V([-.150-.115*back*env(t,2.9,3.1,4.6,4.9),.030,.020]);g=R0+(knock-R0)*fist+V([-.05,0,.10])*np.sin(np.pi*fist)
    chin=hp+hd@V([-.062,-.128,.180]);g=g+(chin-g)*beard+V([-.05,-.02,.10])*np.sin(np.pi*beard)+V([0,-.022*(1-np.cos((t-9.2)*3.4))*.5,.0])*beard
    f=V([.10,-1,.16])*(1-fist)+V([.98,.02,.12])*fist;th=V([.45,.15,1.])*(1-fist)+V([-.05,1.,.25])*fist;f=f*(1-beard)+V([.62,.74,-.28])*beard;th=th*(1-beard)+V([.30,-.45,-.85])*beard
    p.hand('r',g,f,th,pole=V([-1.,-.5,-.7])*(1-max(fist,beard))+V([-1.,-.55,-.05])*max(fist,beard));p.curl('r',.55*(1-fist)+.98*fist-.15*beard,thumb=.4+.4*fist);return p
def heavy(clip,lean,drop,swing,sway,wide):
    d=r.dur(clip);n=24;ys=[r.clip(clip,k*d/n).at('pelvis')[1] for k in range(n)];mid=np.mean(ys)
    def f(t):
        p=r.clip(clip,t);fl,fr=p.at('foot_l'),p.at('foot_r');Rl,Rr=p.R('foot_l'),p.R('foot_r');w=2*np.pi*t/d
        # his weight goes over whichever foot is down
        down=(fr[1]-fl[1])/.25;p.move((sway*np.clip(down,-1,1),(p.at('pelvis')[1]-mid)*.15-drop,0));p.spin('pelvis','x',lean);p.spin('pelvis','z',-.06*np.clip(down,-1,1))
        for s,g,R in(('l',fl,Rl),('r',fr,Rr)):
            g=g*V([1,.92 if g[1]>.13 else 1,swing]);g[0]+=wide*(1 if s=='l' else -1);p.limb('thigh_'+s,'calf_'+s,'foot_'+s,g,(.25 if s=='l' else -.25,0,1),R/np.linalg.norm(R,axis=0))
        for n_ in('spine_01','spine_02','spine_03'): p.spin(n_,'z',.02*np.clip(down,-1,1))
        return p
    return f,d
def idle(t,dur=4.6):
    p=r.rest();b=np.sin(2*np.pi*t/dur);p.move((0,-.050-.005*b,-.01));p.spin('pelvis','y',-.12);p.foot('r',(-FX-.075,.086,-.185),-.50,knee=(-.2,0,1));p.foot('l',(FX+.060,.086,.090),.18,knee=(.12,0,1));p.spin('spine_01','x',.05);p.spin('spine_03','x',.02*b);return p
def win(t,dur=4.2):
    """twice on the chest plate, and then the fist goes up and stays there"""
    p=r.rest();w=2*np.pi*t/3.6;b=np.sin(w);on=ease((t-.15)/.45);hit=sum(max(0,1-abs(t-h)/.12) for h in(.80,1.22));up=ease((t-1.55)/.55);set_=env(t,1.45,1.62,1.70,2.1)
    p.move((0,-.034-.004*b-.022*hit-.030*set_+.016*up,-.005));p.spin('pelvis','x',.02);p.spin('pelvis','y',-.10*on*(1-up)+.12*up)
    p.foot('l',(FX+.100,.086,.040),.42,knee=(.25,0,1));p.foot('r',(-FX-.100,.086,-.040),-.46,knee=(-.25,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'x',k*(-.04+.020*b+.09*hit+.12*set_-.13*up));p.spin(n,'y',k*(.16*on*(1-up)+.10*up));p.spin(n,'z',k*.08*up)
    p.spin('clavicle_r','z',-.05-.22*up);p.spin('clavicle_l','z',.05+.02*b)
    for n,k in(('neck_01',.45),('Head',.55)): p.spin(n,'x',k*(.03+.10*on*(1-up)+.10*hit-.16*up));p.spin(n,'y',k*(-.08*up));p.spin(n,'z',k*(-.05*up))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    p.hand('l',V([.420,.975,.050+.008*b]),(-.10,-1,.16),(-.45,.15,1.),pole=(1.,-.5,-.7));p.curl('l',.55+.43*on,thumb=.3+.5*on)
    R0=V([-.415,.985,.055]);back=1-min(1,hit*1.15);chest=carry((.010,1.315,.255))+V([-.055,-.010,.125])*back;g=R0+(chest-R0)*on+V([-.05,0,.10])*np.sin(np.pi*on)
    sh=p.at('upperarm_r');high=sh+V([-.105,.545+.006*b,.080]);g=g+(high-g)*up+V([-.16,0,.14])*np.sin(np.pi*up)
    f=V([.10,-1,.16])*(1-on)+V([.96,.24,-.10])*on;th=V([.45,.15,1.])*(1-on)+V([-.20,1.,.10])*on;f=f*(1-up)+V([.03,1.,.06])*up;th=th*(1-up)+V([.75,.0,-.65])*up
    p.hand('r',g,f,th,pole=V([-1.,-.5,-.7])*(1-on)+V([-1.,-.35,-.05])*on);p.curl('r',.55*(1-on)+.98*on,thumb=.4+.4*on);return p
C={'lobby':bake(r,lobby,14.,14),'win':bake(r,win,4.2,20,False),'idle':bake(r,idle,4.6,8)}
for out,src,le,dr,sw,sy,wi in(('walk','Walk_Loop',.03,.020,.96,.022,.030),('jog','Jog_Fwd_Loop',.07,.030,.95,.020,.034),('sprint','Sprint_Loop',.11,.028,.98,.016,.030)):
    f,d=heavy(src,le,dr,sw,sy,wi);C[out]=bake(r,f,d,24);C[out]['stride']=sw*r.pel/.949
for c in C.values(): c['names']=r.names
save('bramble',C)
