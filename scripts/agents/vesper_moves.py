"""How Vesper moves: nothing wasted. He stands on one leg, listens to the room, and runs low and level."""
from anim import *
r=Rig('vesper');V=np.array
def stand(t,dur):
    p=r.rest();b=np.sin(2*np.pi*t/dur*3);s=np.sin(2*np.pi*t/dur)
    p.move((-.030+.006*s,-.018-.0025*b,-.004));p.spin('pelvis','z',.055);p.spin('pelvis','y',-.10)
    p.foot('r',(-.118,.086,-.110),-.32);p.foot('l',(.165,.086,.030),.42,knee=(.12,0,1))
    p.spin('spine_01','z',-.035);p.spin('spine_02','z',-.045);p.spin('spine_03','z',-.02);p.spin('spine_01','x',-.035);p.spin('spine_03','x',.03+.012*b)
    p.spin('clavicle_l','z',-.03-.012*b);p.spin('clavicle_r','z',.03+.012*b);return p,b,s
def lobby(t,dur=13.):
    p,b,s=stand(t,dur)
    ear=env(t,2.6,3.7,6.1,7.1);cuff=env(t,8.3,9.2,11.3,12.3);tug=env(t,9.7,9.95,10.1,10.5)
    # the head goes first, the hand follows
    look=env(t,2.2,3.0,6.3,7.2);down=env(t,8.0,8.8,10.7,11.7)
    for n,k in(('neck_01',.45),('Head',.55)):
        p.spin(n,'y',k*(-.10+.10*np.sin(2*np.pi*t/dur+1)+.42*look+.32*down));p.spin(n,'x',k*(.02+.09*look+.40*down));p.spin(n,'z',k*(.03-.20*look))
    p.spin('spine_03','y',.10*look+.12*cuff)
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro)
    # left: hangs loose, goes to the ear piece, or holds out its cuff
    hang=V([.300,.925,.020-.006*s]);atear=p.at('Head')+p.R('Head')@V([.186,-.012,.074]);out=carry((.135,1.215,.300))
    g=hang+(atear-hang)*ear+V([.10,0,.16])*np.sin(np.pi*ear)*.7;g=g+(out-g)*cuff+V([.05,0,.08])*np.sin(np.pi*cuff)
    f=V([.06,-1,.10]);th=V([-.10,.10,1.]);f=f*(1-ear)+V([-.62,.62,-.62])*ear;th=th*(1-ear)+V([-.2,.6,.75])*ear;f=f*(1-cuff)+V([-.86,-.10,.42])*cuff;th=th*(1-cuff)+V([.15,1,.30])*cuff
    p.hand('l',g,f,th,pole=V([.75,-.8,-.55])*(1-cuff)+V([1.,-.5,.0])*cuff)
    p.curl('l',.34+.10*s*0,thumb=.3)
    if ear>0: p.curl('l',.34+.35*ear,('ring','pinky'));p.curl('l',.34-.20*ear,('index','middle'))
    # right: thumb in the belt, comes across to set the other cuff
    belt=carry((-.190,1.075,.105));grip=out+V([-.105,.020,.055])+V([-.035,.004,.010])*tug
    g=belt+(grip-belt)*cuff+V([-.03,.02,.10])*np.sin(np.pi*cuff);f=V([.52,-.80,.16])*(1-cuff)+V([.90,-.12,-.42])*cuff;th=V([.62,.55,.45])*(1-cuff)+V([.25,.80,.45])*cuff
    p.hand('r',g,f,th,pole=V([-1.,-.35,-.60])*(1-cuff)+V([-1,-.55,-.05])*cuff);p.curl('r',.42+.20*cuff,thumb=.25);return p
def low(clip,lean,drop,swing=1.,sway=1.):
    """a pack cycle made his: hips low and level, weight ahead of the feet"""
    d=r.dur(clip);n=24;ys=[r.clip(clip,k*d/n).at('pelvis')[1] for k in range(n)];mid=np.mean(ys)
    def f(t):
        p=r.clip(clip,t);fl,fr=p.at('foot_l'),p.at('foot_r');Rl,Rr=p.R('foot_l'),p.R('foot_r');y=p.at('pelvis')[1]
        p.move((0,-(y-mid)*.45-drop,0));p.spin('pelvis','x',lean)
        for s,g,R in(('l',fl,Rl),('r',fr,Rr)): p.limb('thigh_'+s,'calf_'+s,'foot_'+s,g*V([.80,1,swing]),(0,0,1),R/np.linalg.norm(R,axis=0))
        for n_ in('spine_01','spine_02','spine_03'): p.spin(n_,'x',lean*.25)
        for n_ in('neck_01','Head'): p.spin(n_,'x',-lean*.8)
        return p
    return f,d
def idle(t,dur=4.):
    p=r.rest();b=np.sin(2*np.pi*t/dur);p.move((0,-.045-.004*b,-.01));p.spin('pelvis','y',-.16);p.foot('r',(-.150,.086,-.215),-.55,knee=(-.1,0,1));p.foot('l',(.140,.086,.090),.05);p.spin('spine_01','x',.05);p.spin('spine_03','x',.015*b);return p
def win(t,dur=4.2):
    """two fingers off the brow, thrown away; then the thumb is back in the belt and the chin is up"""
    p,b,s=stand(t,dur);up=env(t,.25,.75,1.25,1.95);go=ease((t-1.02)/.22);end=ease((t-1.7)/.9)
    p.move((-.012*end,-.010*up*(1-go),.012*go*up));p.spin('spine_02','x',.05*up*(1-go)-.045*end);p.spin('spine_03','y',.16*up*(1-go)-.10*go*up-.07*end)
    for n,k in(('neck_01',.45),('Head',.55)): p.spin(n,'y',k*(-.06+.10*up+.12*end));p.spin(n,'x',k*(.02+.24*up*(1-go)-.16*go*up-.10*end));p.spin(n,'z',k*(.02+.12*up*(1-go)-.07*end))
    sp=p.R('spine_03');sp=sp/np.linalg.norm(sp,axis=0);o=p.at('spine_03');rest=r.rest();ro=rest.at('spine_03');carry=lambda v:o+sp@np.linalg.inv(rest.R('spine_03'))@(V(v)-ro);hd=p.R('Head');hp=p.at('Head')
    belt=carry((-.190,1.075,.105));brow=hp+hd@V([-.142,.135,.145]);off=hp+hd@V([-.330,.215,.330])
    q=brow+(off-brow)*go;g=belt+(q-belt)*up+V([-.10,0,.12])*np.sin(np.pi*up)
    f=V([.52,-.80,.16])*(1-up)+(V([.60,.78,-.10])*(1-go)+V([-.25,.85,.50])*go)*up;th=V([.62,.55,.45])*(1-up)+(V([-.45,.40,-.80])*(1-go)+V([.55,.40,-.72])*go)*up
    p.hand('r',g,f,th,pole=V([-1.,-.35,-.60])*(1-up)+V([-1.,-.65,-.05])*up);p.curl('r',.42+.45*up,('ring','pinky'));p.curl('r',.42*(1-up)+.04*up,('index','middle'),thumb=.25+.4*up)
    p.hand('l',V([.300,.925,.020-.006*s]),(.06,-1,.10),(-.10,.10,1.),pole=(.75,-.8,-.55));p.curl('l',.34+.30*end,thumb=.3);return p
C={'lobby':bake(r,lobby,13.,12),'win':bake(r,win,4.2,20,False),'idle':bake(r,idle,4.,8)}
for out,src,le,dr,sw in(('walk','Walk_Loop',.05,.030,1.02),('jog','Jog_Fwd_Loop',.10,.045,1.06),('sprint','Sprint_Loop',.16,.040,1.05)):
    f,d=low(src,le,dr,sw);C[out]=bake(r,f,d,24);C[out]['stride']=sw*r.pel/.949
for c in C.values(): c['names']=r.names
save('vesper',C)
