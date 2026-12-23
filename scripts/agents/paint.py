"""Paints a model that came without a picture: the concept picture straight on from the front (and one from behind), bent a
little so its outline sits on the model's outline, and the sides filled from the nearest paint."""
import numpy as np
from PIL import Image,ImageFilter
R=1400 # dots over the body's height for the views we compare
def raster(P,I,sx,x0,h,w):
    """nearest depth per dot, seen from +z (sx=1) or -z (sx=-1)"""
    X=(P[:,0]*sx-x0)*R;Y=h-P[:,1]*R;Z=P[:,2]*sx;D=np.full(h*w,-9.);A,B,C=(np.stack([X[I[:,k]],Y[I[:,k]],Z[I[:,k]]],1) for k in range(3))
    n=int(np.ceil(max(np.abs(B-A)[:,:2].max(1).mean(),np.abs(C-A)[:,:2].max(1).mean())*2.2))+1;L=np.maximum.reduce([np.abs(B-A)[:,:2].max(1),np.abs(C-A)[:,:2].max(1),np.abs(C-B)[:,:2].max(1)])
    for lo,hi in((0,4),(4,8),(8,16),(16,40),(40,1e9)):
        m=(L>=lo)&(L<hi)
        if not m.any(): continue
        k=int(min(hi,L[m].max())*1.5)+2;u,v=np.meshgrid(np.arange(k+1)/k,np.arange(k+1)/k);f=u+v<=1.0001;u=u[f];v=v[f]
        a,b,c=A[m],B[m],C[m]
        for s in range(0,len(a),20000):
            q=a[s:s+20000,None]+(b-a)[s:s+20000,None]*u[None,:,None]+(c-a)[s:s+20000,None]*v[None,:,None];q=q.reshape(-1,3);x=np.floor(q[:,0]).astype(int);y=np.floor(q[:,1]).astype(int);ok=(x>=0)&(x<w)&(y>=0)&(y<h);np.maximum.at(D,y[ok]*w+x[ok],q[ok,2])
    return D.reshape(h,w)
def blur(a,r):
    k=np.exp(-.5*(np.arange(-int(3*r),int(3*r)+1)/r)**2);k/=k.sum()
    for ax in(0,1):
        n=a.shape[ax]+len(k)-1;f=np.fft.rfft(a,n,axis=ax);g=np.fft.rfft(k,n);sh=[1]*a.ndim;sh[ax]=len(g);a=np.take(np.fft.irfft(f*g.reshape(sh),n,axis=ax),range(len(k)//2,len(k)//2+a.shape[ax]),axis=ax)
    return a
def shrink(m,r): return np.asarray(Image.fromarray((m*255).astype('u1')).filter(ImageFilter.MinFilter(2*r+1)))>128
def flood(m):
    """the figure alone: what hangs together with its middle (a maker's mark in a corner doesn't)"""
    from PIL import ImageDraw
    k=4;g=Image.fromarray((m*255).astype('u1'));t=g.resize((g.width//k,g.height//k),Image.BOX).point(lambda v:255 if v>40 else 0);a=np.asarray(t);y=a.shape[0]*2//5;x=np.nonzero(a[y])[0];x=int(x[len(x)//2]);ImageDraw.floodfill(t,(x,y),128)
    f=m&(np.asarray(t.point(lambda v:255 if v==128 else 0).filter(ImageFilter.MaxFilter(3)).resize(g.size,Image.NEAREST))>0)
    # a pale spot inside the figure is part of it
    o=Image.fromarray(np.where(f,255,0).astype('u1'));b=Image.new('L',(o.width+2,o.height+2),0);b.paste(o,(1,1));ImageDraw.floodfill(b,(0,0),128);return np.asarray(b)[1:-1,1:-1]!=128
def edges(m):
    e=m&~shrink(m,1);y,x=np.nonzero(e);s=blur(m.astype(float),3);gy,gx=np.gradient(s);n=np.stack([gx[y,x],gy[y,x]],1);return np.stack([x,y],1).astype(float),n/(np.linalg.norm(n,axis=1,keepdims=True)+1e-9)
def fit(pic,D,name):
    """the picture brought to the model's view: scaled by its bounds, then bent so that outline meets outline"""
    im=Image.open(pic).convert('RGB');a=np.asarray(im).astype(float);bg=np.median(np.concatenate([a[:40].reshape(-1,3),a[:,:30].reshape(-1,3),a[:,-30:].reshape(-1,3)]),0)
    m=np.abs(a-bg).sum(2)>54;sm=Image.fromarray((m*255).astype('u1')).resize((im.width//2,im.height//2),Image.BOX);big=flood(np.asarray(sm)>100);
    # holes in the figure (between arm and body stays open: it touches the border by colour, not by place)
    m=np.asarray(Image.fromarray((big*255).astype('u1')).resize(im.size,Image.BILINEAR))>110
    m&=np.asarray(Image.fromarray(a.astype('u1')).filter(ImageFilter.BoxBlur(3))).astype(float).__sub__(bg).__abs__().sum(2)>12
    M=D>-8;h,w=M.shape;ys=np.nonzero(m.sum(1)>3)[0];xs=np.nonzero(m.sum(0)>3)[0];Y=np.nonzero(M.sum(1)>3)[0];X=np.nonzero(M.sum(0)>3)[0]
    kx=(xs[-1]-xs[0])/(X[-1]-X[0]);ky=(ys[-1]-ys[0])/(Y[-1]-Y[0]);print(' ',name,'picture: across/up scale',round(kx/ky,3))
    gy,gx=np.mgrid[0:h,0:w].astype(float);mx=xs[0]+(gx-X[0])*kx;my=ys[0]+(gy-Y[0])*ky
    from numpy import clip
    def look(b,x,y):
        x=clip(x,0,b.shape[1]-1.001);y=clip(y,0,b.shape[0]-1.001);i=x.astype(int);j=y.astype(int);u=(x-i);v=(y-j)
        if b.ndim==3: u=u[...,None];v=v[...,None]
        return (b[j,i]*(1-u)+b[j,i+1]*u)*(1-v)+(b[j+1,i]*(1-u)+b[j+1,i+1]*u)*v
    mf=m.astype(float)
    for it,(rad,sg) in enumerate(((34,46),(26,34),(18,24),(12,16),(9,11))):
        pm=look(mf,mx,my)>.5;ea,na=edges(M);eb,nb=edges(pm);st=slice(None,None,3);ea=ea[st];na=na[st];best=np.full(len(ea),1e9);bi=np.zeros(len(ea),int)
        for s in range(0,len(ea),1500):
            d=np.linalg.norm(ea[s:s+1500,None]-eb[None],axis=2);d=d+(1-na[s:s+1500]@nb.T)*rad*.8;bi[s:s+1500]=d.argmin(1);best[s:s+1500]=d.min(1)
        ok=best<rad;v=eb[bi]-ea;W=np.zeros((h,w));Vx=np.zeros((h,w));Vy=np.zeros((h,w));e=ea[ok].astype(int);np.add.at(W,(e[:,1],e[:,0]),1);np.add.at(Vx,(e[:,1],e[:,0]),v[ok,0]);np.add.at(Vy,(e[:,1],e[:,0]),v[ok,1])
        w_=blur(W,sg)+2e-5;dx=blur(Vx,sg)/w_;dy=blur(Vy,sg)/w_;mx,my=look(mx,gx+dx,gy+dy),look(my,gx+dx,gy+dy);print('   outline off by',round(float(np.median(best)),1),'dots, worst tenth',round(float(np.percentile(best,90)),1))
    c=look(a,mx,my);pm=look(mf,mx,my)>.5;return c,pm
def fill(P,I,col,known):
    """paint for the corners nothing reached: spread along the surface from what is known, then evened out"""
    e=np.concatenate([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]]);e=np.concatenate([e,e[:,::-1]]);n=len(P);c=np.where(known[:,None],col,0.);have=known.copy();order=known.astype(float)
    for r in range(900):
        s=have[e[:,1]]&~have[e[:,0]]
        if not s.any(): break
        W=np.bincount(e[s,0],minlength=n);t=np.stack([np.bincount(e[s,0],c[e[s,1],k],minlength=n) for k in range(3)],1);new=W>0;c[new]=t[new]/W[new,None];have|=new
    d=np.bincount(e[:,0],minlength=n)+1e-9
    for r in range(60):
        t=np.stack([np.bincount(e[:,0],c[e[:,1],k],minlength=n) for k in range(3)],1)/d[:,None];c=np.where(known[:,None],c,c*.3+t*.7)
    return c
def around(P,N,I,seed,s,X0,h):
    """the picture carried on round the side it can't show: from the last place it does, mirrored back into itself, so folds and seams go on"""
    e=np.concatenate([I[:,[0,1]],I[:,[1,2]],I[:,[2,0]]]);e=np.unique(np.concatenate([e,e[:,::-1]]),axis=0);e=e[~seed[e[:,1]]];d=np.where(seed,0.,9.);x=(P[:,0]*s-X0)*R-.5;y=h-P[:,1]*R-.5
    E=P[e[:,1]]-P[e[:,0]];L=np.linalg.norm(E,axis=1);flat=np.hypot(E[:,0],E[:,2])*R;inw=-np.sign(N[:,0]*s);inw[inw==0]=1;o=np.arange(len(P));turn=N[:,2]*s>-.45;x0_,y0_=x.copy(),y.copy()
    for r in range(220):
        # never over an edge: a collar's lining doesn't become its outside
        c=np.where(turn[e[:,1]]&((N[e[:,1]]*N[o[e[:,0]]]).sum(1)>-.15),d[e[:,0]]+L,9.);b=d.copy();np.minimum.at(b,e[:,1],c);m=(c<=b[e[:,1]]+1e-12)&(c<d[e[:,1]]-1e-9)&(c<.12)
        if not m.any(): break
        i,j=e[m,1],e[m,0];d[i]=c[m];x[i]=x[j]+inw[i]*flat[m];o[i]=o[j]
    # evened out, so that a mirrored line runs clean
    got=(d<8)&~seed;ok=(d[e[:,0]]<8)&got[e[:,1]];a,b=e[ok,0],e[ok,1];n=np.bincount(b,minlength=len(P))+1e-9;x-=x0_
    for r in range(60): x=np.where(got,np.bincount(b,x[a],minlength=len(P))/n,x)
    return x+x0_,y,d
def paint(agent,tex,P,I,H,front,back=None,head=None,whole=None,hands=None):
    P=P/H;whole=(whole[0]/H,whole[1]) if whole else (P,I);h=int(R*1.02);x0=P[:,0].min()-.02;w=int((P[:,0].max()+.02-x0)*R)
    # corners in one place are one
    key=np.round(P*20000).astype(np.int64);_,u,inv=np.unique(key,axis=0,return_index=True,return_inverse=True);inv=inv.reshape(-1);Pw=P[u];Iw=inv[I];Iw=Iw[(Iw[:,0]!=Iw[:,1])&(Iw[:,1]!=Iw[:,2])&(Iw[:,0]!=Iw[:,2])]
    fn=np.cross(Pw[Iw[:,1]]-Pw[Iw[:,0]],Pw[Iw[:,2]]-Pw[Iw[:,0]]);Nw=np.zeros_like(Pw)
    for k in range(3): np.add.at(Nw,Iw[:,k],fn)
    Nw/=np.linalg.norm(Nw,axis=1,keepdims=True)+1e-12
    views=[];neck=head[1]-.075 if head is not None else 9;brow=neck+.105
    for pic,s in((front,1),(back,-1)):
        if not pic: continue
        X0=x0 if s>0 else -P[:,0].max()-.02;D=raster(Pw,Iw,s,X0,h,w);c,m=fit(pic,raster(*whole,s,X0,h,w) if hands else D,'front' if s>0 else 'back')
        # the drawn ink line round the figure and the backdrop stay off the model
        inside=shrink(m,6);views.append((s,X0,D,c,inside));Image.fromarray(np.where((D>-8)[...,None],np.where(m[...,None],c,[255,0,255]),np.where(m[...,None],[0,255,0],c*.5)).astype('u1')).save(f'model/{agent}-fit{"" if s>0 else "-back"}.png')
    kd=np.zeros(len(Pw),int)
    if hands: kd[inv[hands[0]:]]=hands[1]
    def seen(p,n,kn=None):
        col=np.zeros((len(p),3));wt=np.zeros(len(p))
        for s,X0,D,c,ins in views:
            x=(p[:,0]*s-X0)*R-.5;y=h-p[:,1]*R-.5;i=x.astype(int).clip(0,w-2);j=y.astype(int).clip(0,h-2);u_=(x-i).clip(0,1)[:,None];v_=(y-j).clip(0,1)[:,None]
            q=(c[j,i]*(1-u_)+c[j,i+1]*u_)*(1-v_)+(c[j+1,i]*(1-u_)+c[j+1,i+1]*u_)*v_
            # shut out what lies behind something nearer (its edge a little wide, so an arm never prints on the chest)
            vis=(D[j,i]-p[:,2]*s)<.006;ok=vis&ins[j,i];g_=n[:,2]*s;f=np.where((p[:,1]>neck)&(p[:,1]<brow),np.clip((g_-.04)/.24,0,1),np.clip((g_-.22)/.2,0,1))*ok
            # a bright line isn't pulled out into a patch round the side
            f=f*np.where(q[:,1]-q[:,0]>np.where(p[:,1]<.56,44,np.where(p[:,1]<.80,62,999)),np.clip((n[:,2]*s-.34)/.16,0,1),1)
            # the face is drawn, not carved: brows and sockets never cut a hole in it
            if s>0 and head is not None:
                g=(p-head+[0,.004,0])/[.040,.024,1];r=(g[:,0]**2+g[:,1]**2);fc=(r<1)&(p[:,2]>head[2]-.012)&((D[j,i]-p[:,2])<.022)&ins[j,i];f=np.where(fc,np.maximum(f,np.clip((n[:,2]+.35)/.3,0,1)),f)
            col+=q*f[:,None];wt+=f
        if kn is not None: wt=wt*(kn<.02)
        return col/(wt[:,None]+1e-9),wt.clip(0,1)
    vc,vw=seen(Pw,Nw)
    if hands:
        lum=vc.sum(1)/3;sk=np.percentile(vc[(vw>.8)&(abs(Pw[:,0])<.03)&(abs(Pw[:,1]-head[1]+.03)<.012)&(Nw[:,2]>.6)],72,axis=0);gm=(kd==1)&(vw>.8)&(lum<95);gl=np.median(vc[gm],0) if gm.sum()>20 else np.array([38,40,48.]);print('  skin',sk.round(),'glove',gl.round())
        sh=(.80+.20*np.clip(Nw[:,1]+.4,0,1))[:,None];keep_=(kd==1)&(vw>.6);vc[kd==2]=(sk*sh)[kd==2];m=(kd==1)&~keep_;vc[m]=(gl*sh)[m];vw[kd>0]=1
    base=fill(Pw,Iw,vc,(vw>.6)&((kd>0)|(vc[:,1]-vc[:,0]<np.where(Pw[:,1]<.56,44,np.where(Pw[:,1]<.80,62,999))))&((kd>0)|(vc.sum(1)>55)))
    pl=np.fromfile(f'out/{agent}.place','<f4').reshape(-1,3);on=np.nonzero(pl[:,0]>0)[0];q=inv[I[pl[on,0].astype(int)-1]];ww=np.stack([1-pl[on,1]-pl[on,2],pl[on,1],pl[on,2]],1)
    mix=lambda a:sum(a[q[:,k]]*ww[:,k:k+1] for k in range(3))
    p=mix(Pw);n=mix(Nw);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-9;c,wt=seen(p,n,mix((kd>1).astype(float)[:,None])[:,0]);b=mix(base)
    # the sides
    num=np.zeros((len(p),3));den=np.zeros(len(p));near=np.full(len(p),9.)
    for sg,X0,D,pc,ins in views:
        i=((Pw[:,0]*sg-X0)*R-.5).astype(int).clip(0,w-1);j=(h-Pw[:,1]*R-.5).astype(int).clip(0,h-1);seed=(Nw[:,2]*sg>.40)&((D[j,i]-Pw[:,2]*sg)<.006)&ins[j,i]&(kd==0);x,y,d=around(Pw,Nw,Iw,seed,sg,X0,h)
        x,y,d=(mix(a[:,None])[:,0] for a in(x,y,np.minimum(d,9.)));i=x.astype(int).clip(0,w-2);j=y.astype(int).clip(0,h-2);u_=(x-i).clip(0,1)[:,None];v_=(y-j).clip(0,1)[:,None]
        col=(pc[j,i]*(1-u_)+pc[j,i+1]*u_)*(1-v_)+(pc[j+1,i]*(1-u_)+pc[j+1,i+1]*u_)*v_;f=ins[j,i]*np.clip((.10-d)/.04,0,1)*np.exp(-np.minimum(d,1)/.006);num+=col*f[:,None];den+=f
        near=np.where(ins[j,i],np.minimum(near,d),near)
    skip=((p[:,1]>neck)&(p[:,1]<brow))|(mix((kd>0).astype(float)[:,None])[:,0]>.02);k=(np.clip((.10-near)/.04,0,1)*(den>1e-20)*~skip)[:,None];b=b*(1-k)+num/(den[:,None]+1e-30)*k
    s=wt*wt*(3-2*wt);out=np.fromfile(f'out/{agent}.rgba','u1').reshape(-1,4).copy();out[:]=0;q=b*(1-s[:,None])+c*s[:,None];q=255*(q.clip(0,255)/255)**.90;out[on,:3]=q;off=np.ones(len(out),bool);off[on]=False;out[off,:3]=q.mean(0);out.tofile(f'out/{agent}.rgba')
    print('  painted from the pictures:',round(float((wt>.5).mean()*100)),'% of the skin')
