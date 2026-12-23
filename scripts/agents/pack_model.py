"""Packs what remake made (three sizes, one picture) into the agent file that src/render/sculpted.ts reads."""
import json,struct,gzip,io,os,numpy as np
from collections import deque
from PIL import Image
def rd(f):
    b=open(f,'rb').read();nv,ni=struct.unpack('<II',b[:8]);o=8;r=[]
    for t,k,n in(('<f4',3,nv),('<f4',3,nv),('<f4',2,nv),('<i4',8,nv),('<u4',1,ni)): a=np.frombuffer(b,t,n*k,o).reshape(n,k);o+=a.nbytes;r.append(a)
    P,N,U,X,I=r;return P,N,U,X[:,:4],X[:,4:].copy().view('<f4'),I[:,0]
def order(I,nv):
    T=I.reshape(-1,3);use=[[] for _ in range(nv)]
    for t,x in enumerate(T):
        for v in x: use[v].append(t)
    done=np.zeros(len(T),bool);o=[]
    for s in range(len(T)):
        if done[s]: continue
        q=deque([s]);done[s]=True
        while q:
            t=q.popleft();o.append(t)
            for v in T[t]:
                for u in use[v]:
                    if not done[u]: done[u]=True;q.append(u)
    I=T[o].reshape(-1);first={}
    for v in I: first.setdefault(int(v),len(first))
    return np.array([first[int(v)] for v in I]),np.array(list(first.keys()))
def pack(name,levels,tex,top,where):
    rig=json.load(open(f'out/{name}.rig.json'));bind=np.load(f'out/{name}.bind.npy');L=[rd(f'out/{name}.m{k}') for k in range(levels)]
    img=np.frombuffer(open(f'out/{name}.rgba','rb').read(),'u1').reshape(tex,tex,4);lo=min(l[0].min() for l in L);sc=max(l[0].max() for l in L)-lo;blob=b'';lods=[]
    for P,N,U,J,W,I in L:
        I,p=order(I,len(P));P,N,U,J,W=P[p],N[p],U[p],J[p],W[p];n=len(P);assert n<65536
        q=np.zeros((n,4),'<u2');q[:,:3]=np.round((P-lo)/sc*65535);nn=np.zeros((n,4),'i1');nn[:,:3]=np.round(N*127)
        # paint comes from the picture, so the corners are white and only carry the glow
        c=np.full((n,4),255,'u1');x=(U*tex).astype(int).clip(0,tex-1);c[:,3]=img[x[:,1],x[:,0],3]
        w=np.floor(W/W.sum(1,keepdims=True)*255).astype(int);w[np.arange(n),w.argmax(1)]+=255-w.sum(1)
        lods.append({'points':n,'corners':len(I)});blob+=q.tobytes()+nn.tobytes()+c.tobytes()+J.astype('u1').tobytes()+w.astype('u1').tobytes()+np.round(U.clip(0,1)*65535).astype('<u2').tobytes()+I.astype('<u2').tobytes()
        if len(I)%2: blob+=b'\0\0'
    s=io.BytesIO();Image.fromarray(img[:,:,:3]).save(s,'WEBP',quality=88,method=6);s=s.getvalue();at=len(blob);blob+=s
    head={'name':name,'clips':[],'bones':[{'n':a,'p':p,'t':[round(x,6) for x in t],'q':[round(x,6) for x in q]} for a,p,t,q in zip(rig['names'],rig['parent'],rig['T'],rig['Q'])],'root':np.array(rig['root']).T.reshape(-1).round(6).tolist(),'bind':[np.linalg.inv(m).T.reshape(-1).round(6).tolist() for m in bind],'top':round(top,4),'lo':float(lo),'size':float(sc),'lods':lods,'picture':[at,len(s)]}
    h=json.dumps(head,separators=(',',':')).encode();h+=b' '*(-len(h)%4);d=struct.pack('<I',len(h))+h+blob;f=f'{where}/{name}.agent';open(f,'wb').write(gzip.compress(d,9,mtime=0));print(f,os.path.getsize(f)//1024,'KB, picture',len(s)//1024,'KB',lods)
