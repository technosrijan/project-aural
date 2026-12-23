"""addfar.py <in.agent> <out.agent> [triangles]: gives a sculpted agent a third, sparse size for across the map"""
import sys,gzip,struct,json,subprocess,numpy as np,os
from collections import deque
def order(I,nv):
    # triangles that share corners drawn together, then corners in the order they are first used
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
H=os.path.dirname(os.path.abspath(__file__));d=gzip.decompress(open(sys.argv[1],'rb').read());n=struct.unpack('<I',d[:4])[0];head=json.loads(d[4:4+n]);blob=d[4+n:];assert len(head['lods'])==2
head.pop('clips',None);a,b=head['lods'];o=a['points']*24+a['corners']*2+(a['corners']%2)*2;N=b['points'];r=lambda t,k,at:np.frombuffer(blob,t,N*k,o+at*N).reshape(N,k)
q=r('<u2',4,0);col=r('u1',4,12);J=r('u1',4,16);W=r('u1',4,20);I=np.frombuffer(blob,'<u2',b['corners'],o+24*N);P=(head['lo']+q[:,:3]/65535*head['size']).astype('<f4')
open(H+'/out/far.in','wb').write(struct.pack('<II',N,len(I))+P.tobytes()+I.astype('<u4').tobytes());subprocess.check_call([H+'/out/far.exe',H+'/out/far.in',H+'/out/far.out',sys.argv[3] if len(sys.argv)>3 else '3600'])
f=open(H+'/out/far.out','rb').read();k,m=struct.unpack('<II',f[:8]);x=8;p=np.frombuffer(f,'<f4',k*3,x).reshape(k,3);x+=12*k;nn=np.frombuffer(f,'<f4',k*3,x).reshape(k,3);x+=12*k;s=np.frombuffer(f,'<i4',k,x);x+=4*k;i=np.frombuffer(f,'<u4',m,x)
i,pm=order(i,k);p,nn,s=p[pm],nn[pm],s[pm];k=len(p);Q=np.zeros((k,4),'<u2');Q[:,:3]=np.round((p-head['lo'])/head['size']*65535).clip(0,65535);B=np.zeros((k,4),'i1');B[:,:3]=np.round(nn*127)
# each corner's colour is what the skin around it shows on average, not what one corner happened to be
rng=np.random.default_rng(1);T=I.reshape(-1,3);A,E,F=(P[T[:,i]] for i in range(3));g=np.cross(E-A,F-A);ar=np.linalg.norm(g,axis=1);g/=ar[:,None]+1e-12;pick=rng.choice(len(T),120000,p=ar/ar.sum());u=rng.random((120000,2));f=u.sum(1)>1;u[f]=1-u[f];uv=np.c_[1-u.sum(1),u]
at=np.einsum('ij,ijk->ik',uv,P[T[pick]]);lin=np.einsum('ij,ijk->ik',uv,np.c_[(col[:,:3]/255.)**2.2,col[:,3]/255.][T[pick]])
X=np.c_[p,nn*.03].astype('f4');Y=np.c_[at,g[pick]*.03].astype('f4');near=np.concatenate([((X*X).sum(1)-2*y@X.T).argmin(1) for y in np.array_split(Y,60)]);S=np.zeros((k,4));w=np.bincount(near,minlength=k);[np.add.at(S[:,c],near,lin[:,c]) for c in range(4)];c2=col[s].copy();ok=w>0;S=S[ok]/w[ok,None];c2[ok]=np.round(np.c_[S[:,:3]**(1/2.2),S[:,3]]*255)
blob+=Q.tobytes()+B.tobytes()+c2.tobytes()+J[s].tobytes()+W[s].tobytes()+i.astype('<u2').tobytes()+(b'\0\0' if m%2 else b'');head['lods'].append({'points':k,'corners':m})
h=json.dumps(head,separators=(',',':')).encode();h+=b' '*(-len(h)%4);open(sys.argv[2],'wb').write(gzip.compress(struct.pack('<I',len(h))+h+blob,9,mtime=0));print(os.path.getsize(sys.argv[2])//1024,'KB')
