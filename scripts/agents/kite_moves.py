"""How Kite moves: never quite still. Up on her toes, scanning the roofs, and running with a spring in it."""
from anim import *
r=Rig('kite');V=np.array
def lobby(t,dur=12.):
    p=r.rest();w=2*np.pi*t/dur;b=np.sin(w*4);s=np.sin(w)
    scan=env(t,1.6,2.5,5.2,6.0);tie=env(t,7.0,7.8,9.9,10.8);hop=abs(np.sin(np.pi*(t-11.)/.38))*env(t,10.95,11.0,11.70,11.76)
    toe=.5*(1-np.cos(w*2))*(1-scan)*(1-tie)
    p.move((.030-.012*s,-.022+.004*b+.040*hop-.010*scan,.018*scan));p.spin('pelvis','z',-.05);p.spin('pelvis','y',.16);p.spin('pelvis','x',.05*scan)
    p.foot('l',(.110,.071+.030*hop,-.095),.30,pitch=.10*hop);p.foot('r',(-.150,.071+.030*hop,.045),-.38,pitch=.10*hop,knee=(-.15,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'x',k*(-.03+.15*scan+.02*b));p.spin(n,'z',k*(.10-.05*s));p.spin(n,'y',k*(-.10+.20*tie))
    p.spin('clavicle_l','z',.02*b);p.spin('clavicle_r','z',-.02*b-.14*scan)
    sweep=np.sin((t-2.4)*2.0)*.42*scan
    for n,k in(('neck_01',.4),('Head',.6)): p.spin(n,'y',k*(-.10+.22*np.sin(w+.6)*(1-scan)+sweep+.10*tie));p.spin(n,'x',k*(-.05-.16*scan+.16*tie));p.spin(n,'z',k*(-.09+.05*s+.10*tie))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    # left fist on her hip, then up to tug the scarf
    hip=V([.205,1.030,-.030])+V([.02*0,.006*b,0]);knot=carry((.085,1.415,.165))+V([0,-.020*np.sin((t-7.8)*7)*env(t,7.8,8.1,9.6,9.9),0]);g=hip+(knot-hip)*tie+V([.09,0,.12])*np.sin(np.pi*tie)
    f=V([-.45,-.45,.75])*(1-tie)+V([-.80,.55,-.10])*tie;th=V([.25,-.85,-.35])*(1-tie)+V([.35,.55,-.75])*tie
    p.hand('l',g,f,th,pole=V([1.,-.10,-.75])*(1-tie)+V([.9,-.8,.1])*tie);p.curl('l',.75,thumb=.5)
    # right hand: on the other hip, then flat over her brow against the sun
    hipr=V([-.205,1.020,-.020]);brow=hp+hd@V([-.150,.150,.130]);g=hipr+(brow-hipr)*scan+V([-.10,0,.14])*np.sin(np.pi*scan);g2=carry((-.030,1.405,.175));g=g+(g2-g)*tie+V([-.06,0,.12])*np.sin(np.pi*tie)
    f=V([.45,-.45,.75])*(1-scan)+(hd@V([.95,.18,.12]))*scan;th=V([-.25,-.85,-.35])*(1-scan)+(hd@V([-.10,-.25,1.]) if False else V([.2,.25,-.95]))*scan;f=f*(1-tie)+V([.80,.50,-.15])*tie;th=th*(1-tie)+V([-.35,.55,-.75])*tie
    p.hand('r',g,f,th,pole=V([-1.,-.10,-.75])*(1-max(scan,tie))+V([-1.,-.45,.15])*scan+V([-.9,-.8,.1])*tie);p.curl('r',.75*(1-scan)+.10*scan,thumb=.5*(1-scan));return p
def spring(clip,lean,lift,swing,sway):
    d=r.dur(clip);n=24;ys=[r.clip(clip,k*d/n).at('pelvis')[1] for k in range(n)];mid=np.mean(ys)
    def f(t):
        p=r.clip(clip,t);fl,fr=p.at('foot_l'),p.at('foot_r');Rl,Rr=p.R('foot_l'),p.R('foot_r');y=p.at('pelvis')[1];w=2*np.pi*t/d
        p.move((sway*np.sin(w),(y-mid)*.55+lift,0));p.spin('pelvis','x',lean);p.spin('pelvis','z',sway*2.2*np.sin(w))
        for s,g,R in(('l',fl,Rl),('r',fr,Rr)): p.limb('thigh_'+s,'calf_'+s,'foot_'+s,g*V([.72,1.12 if g[1]>.13 else 1,swing]),(0,0,1),R/np.linalg.norm(R,axis=0))
        for n_ in('spine_01','spine_02','spine_03'): p.spin(n_,'x',-lean*.2)
        return p
    return f,d
def idle(t,dur=2.6):
    p=r.rest();b=np.sin(2*np.pi*t/dur);p.move((.010*np.sin(2*np.pi*t/dur),-.030+.008*b,-.01));p.spin('pelvis','y',-.10);p.foot('r',(-.135,.071,-.185),-.42,knee=(-.1,0,1));p.foot('l',(.120,.071,.080),.08);p.spin('spine_01','x',.02);p.spin('spine_03','x',.025*b);return p
def win(t,dur=4.2):
    """a hop with the fist up, and then two fingers by her cheek because she knew it all along"""
    w=2*np.pi*t/3;b=np.sin(w);dip=env(t,.15,.42,.50,.66);air=float(np.clip((t-.58)/.52,0,1));h=4*air*(1-air);land=env(t,1.06,1.14,1.18,1.55);up=env(t,.42,.78,1.55,2.15);vee=ease((t-1.75)/.65)
    p=r.rest();p.move((.030,-.022+.004*b-.105*dip+.200*h-.075*land,0));p.spin('pelvis','z',-.05-.05*vee);p.spin('pelvis','y',.16-.20*up);p.spin('pelvis','x',.12*dip)
    tuck=.17*h
    p.foot('l',(.110,.071+.200*h+tuck*1.1,-.095-.10*h),.30,pitch=.75*h);p.foot('r',(-.150,.071+.200*h+tuck*.35,.045),-.38,pitch=.60*h,knee=(-.15,0,1))
    for n,k in(('spine_01',.4),('spine_02',.35),('spine_03',.25)): p.spin(n,'x',k*(-.03+.34*dip-.22*up+.14*land+.02*b));p.spin(n,'z',k*(.10+.12*up+.07*vee));p.spin(n,'y',k*(-.10+.34*up))
    for n,k in(('neck_01',.4),('Head',.6)): p.spin(n,'x',k*(-.05+.12*dip-.26*up));p.spin(n,'z',k*(-.09-.24*vee));p.spin(n,'y',k*(-.10-.18*up+.10*vee))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    hip=V([.205,1.030,-.030])+p.at('pelvis')*V([0,1,0])-V([0,r.rest().at('pelvis')[1]-.022,0]);g=hip+V([.10,-.02,-.06])*dip
    p.hand('l',g,(-.45,-.45,.75),(.25,-.85,-.35),pole=(1.,-.10,-.75));p.curl('l',.75,thumb=.5)
    hipr=V([-.205,1.020,-.020])+V([0,p.at('pelvis')[1]-r.rest().at('pelvis')[1]+.022,0]);sh=p.at('upperarm_r');high=sh+V([-.075,.530,.055]);cheek=hp+hd@V([-.185,.040,.135])
    g=hipr+(high-hipr)*up+V([-.10,0,.16])*np.sin(np.pi*up);g=g+(cheek-g)*vee+V([-.06,0,.06])*np.sin(np.pi*vee)
    f=V([.45,-.45,.75])*(1-up)+V([.05,1.,.10])*up;th=V([-.25,-.85,-.35])*(1-up)+V([.70,.05,-.70])*up;f=f*(1-vee)+V([.10,1.,.12])*vee;th=th*(1-vee)+V([.95,-.1,-.20])*vee
    p.hand('r',g,f,th,pole=V([-1.,-.10,-.75])*(1-max(up,vee))+V([-1.,-.30,.10])*up+V([-.85,-1.,-.10])*vee);p.curl('r',.75+.22*up+.1*vee,thumb=.6);p.curl('r',(.75+.22*up)*(1-vee)+.02*vee,('index','middle'));return p
C={'lobby':bake(r,lobby,12.,14),'win':bake(r,win,4.2,20,False),'idle':bake(r,idle,2.6,8)}
for out,src,le,li,sw,sy in(('walk','Walk_Loop',-.01,.004,1.0,.014),('jog','Jog_Fwd_Loop',.02,.010,1.02,.010),('sprint','Sprint_Loop',.05,.008,1.05,.008)):
    f,d=spring(src,le,li,sw,sy);C[out]=bake(r,f,d,24);C[out]['stride']=sw*r.pel/.949
for c in C.values(): c['names']=r.names
save('kite',C)
