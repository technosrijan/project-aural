#!/usr/bin/env python3
"""proportions.py <in.agent> <out.agent>: a packed agent with a larger head, a shorter neck and lighter shoulders. Skin, joints and
bind poses go through the same smooth change of shape, so everything still bends where it should."""
import sys,json,struct,gzip,numpy as np
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((np.asarray(x,float)-a)/(b-a),0,1))
#        head  neck   in    sleeve
SPEC={'vesper':(1.11,.040,.018,.15),'kite':(1.07,.036,.010,.15),'bramble':(1.10,.022,.020,.08),'lumen':(1.09,.038,.004,.05)}
def warp(name,P,j):
    s,d,inn,puff=SPEC[name];P=np.array(P,float);x,y,z=P.T;ax=abs(x);yn,yh,zh=j['neck_01'][1],j['Head'][1],j['Head'][2];ya,za=j['upperarm_l'][1],j['upperarm_l'][2]
    # sleeves and shoulder pads: closer to the arm they are on
    k=1-puff*ss(.15,.21,ax)*ss(.50,.40,ax)*ss(.95,1.10,y);y=ya+(y-ya)*k;z=za+(z-za)*k
    x=x-np.sign(x)*inn*ss(.09,.21,ax)*ss(1.0,1.2,y)
    h=ss(yn-.035,yh+.03,y)*ss(.24,.16,ax);y=y-d*h
    b=ss(yh-.03,yh+.07,y+d*h)*ss(.30,.2,ax);q=1+(s-1)*b;c=yh-d;x=x*q;y=c+(y-c)*q;z=zh+(z-zh)*q
    return np.stack([x,y,z],1)
def touch(name,P,C,head):
    x,y,z=P.T;ax=abs(x)
    if name=='vesper': # the seat of the trousers ends where the legs part, with nothing hanging below
        m=(C[:,:3].max(1)<.36)&(ax<.115)&(y<.935)&(y>.84)&(z>-.13)&(z<.12);P[m,1]+=((.935-y)*.72*ss(.115,.05,ax))[m]
    if name=='lumen': # the back panel runs under the sash, not through it
        m=(C[:,1]<C[:,0]-.02)&(C[:,1]<C[:,2]-.03)&(C[:,:3].max(1)<.6)&(C[:,2]>C[:,0]-.02)&(z<-.03);P[m,2]-=(.013*ss(.975,.995,y)*ss(1.13,1.09,y))[m]
    if name=='kite': # the goggles' strap lies on the hair all the way round, not in it
        m=head&(C[:,0]>.30)&(C[:,0]<.52)&(C[:,2]>.17)&(C[:,0]-C[:,2]<.24)&(y>1.66)&(y<1.76)&(z<.085);q=1+.075*ss(.085,.05,z);P[m,0]*=q[m];P[m,2]=-.02+(z[m]+.02)*q[m]
    if name=='bramble': # the beard sits on the cheek
        m=head&(C[:,:3].max(1)<.22)&(y<1.70)&(y>1.48)&(z>-.06);P[m,0]*=(1-.09*ss(.045,.075,ax)*ss(1.70,1.66,y))[m]
CROTCH={'vesper':.865,'kite':.83,'bramble':.83,'lumen':.835}
def seat(name,P,J,W,names):
    # between the legs the trousers stay with the hips, so a wide stance never pulls them open
    J=J.copy();w=W/255.;pe,tl,tr=(names.index(k) for k in('pelvis','thigh_l','thigh_r'));leg=(J==tl)|(J==tr);only=np.where(leg|(J==pe),w,0).sum(1)>.93;c=CROTCH[name]
    k=np.where(only,ss(c-.035,c+.03,P[:,1])*ss(.125,.025,abs(P[:,0])),0);move=np.where(leg,w,0)*k[:,None];w=w-move;got=move.sum(1);at=np.where((J==pe).any(1),(J==pe).argmax(1),w.argmin(1));i=np.arange(len(P));sel=got>0
    lost=np.where(J[i,at]==pe,0,w[i,at]);J[i[sel],at[sel]]=pe;w[i[sel],at[sel]]=np.where(lost[sel]>0,0,w[i[sel],at[sel]])+got[sel]+lost[sel]
    q=np.floor(w/w.sum(1,keepdims=True)*255+1e-6).astype(int);q[i,q.argmax(1)]+=255-q.sum(1);return np.where(sel[:,None],J,J),np.where(sel[:,None],q,W)
def run(src,dst):
    d=gzip.open(src).read();n=struct.unpack('<I',d[:4])[0];h=json.loads(d[4:4+n]);body=bytearray(d[4+n:]);name=h['name'];names=[b['n'] for b in h['bones']]
    B=np.array(h['bind']).reshape(-1,4,4).transpose(0,2,1);W=np.linalg.inv(B);j={a:W[i][:3,3].copy() for i,a in enumerate(names)};W2=W.copy();W2[:,:3,3]=warp(name,W[:,:3,3],j)
    # fingers and hands keep their size
    root=np.array(h['root']).reshape(4,4).T
    for i,b in enumerate(h['bones']):
        up=W2[b['p']] if b['p']>=0 else root;b['t']=[round(float(v),6) for v in (np.linalg.inv(up)@W2[i])[:3,3]]
    h['bind']=[np.linalg.inv(m).T.reshape(-1).round(6).tolist() for m in W2]
    L=[];o=0
    for l in h['lods']:
        k=l['points'];q=np.frombuffer(body,'<u2',k*4,o).reshape(k,4)[:,:3];P=h['lo']+q/65535*h['size'];N=np.frombuffer(body,'i1',k*4,o+k*8).reshape(k,4)[:,:3]/127.
        P2=warp(name,P,j);e=1e-4
        C=np.frombuffer(body,'u1',k*4,o+k*12).reshape(k,4)/255.;head=np.frombuffer(body,'u1',k*4,o+k*16).reshape(k,4)[:,0]==names.index('Head')
        # normals through the same change (inverse transpose, by differences)
        J=np.stack([(warp(name,P+np.eye(3)[a]*e,j)-P2)/e for a in range(3)],2);Jb,Wb=(np.frombuffer(bytes(body[o+k*a:o+k*(a+4)]),'u1').reshape(k,4) for a in(16,20));Jb,Wb=seat(name,P,Jb,Wb,names);body[o+k*16:o+k*20]=Jb.astype('u1').tobytes();body[o+k*20:o+k*24]=Wb.astype('u1').tobytes()
        N2=np.linalg.solve(J.transpose(0,2,1),N[:,:,None])[:,:,0];N2/=np.linalg.norm(N2,axis=1,keepdims=True)+1e-9;touch(name,P2,C,head);L.append((o,k,P2,N2));o+=k*24+l['corners']*2+(l['corners']%2)*2
    lo=min(a[2].min() for a in L);sz=max(a[2].max() for a in L)-lo
    for o,k,P,N in L:
        q=np.zeros((k,4),'<u2');q[:,:3]=np.round((P-lo)/sz*65535);body[o:o+k*8]=q.tobytes();m=np.zeros((k,4),'i1');m[:,:3]=np.round(N*127);body[o+k*8:o+k*12]=m.tobytes()
    t=warp(name,[[0,h['top'],0]],j)[0,1];print(name,'top',h['top'],'->',round(t,3));h['top']=round(float(t),4);h['lo']=float(lo);h['size']=float(sz)
    g=json.dumps(h,separators=(',',':')).encode();g+=b' '*(-len(g)%4);open(dst,'wb').write(gzip.compress(struct.pack('<I',len(g))+g+bytes(body),9,mtime=0))
if __name__=='__main__': run(*sys.argv[1:3])
