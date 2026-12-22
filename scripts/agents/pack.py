#!/usr/bin/env python3
"""pack.py <agent> <out file> <full.bin> <match.bin>: skeleton and two levels of detail in one small file (read by src/render/sculpted.ts)"""
import sys,json,struct,gzip,numpy as np
name,out,*bins=sys.argv[1:];rig=json.load(open(f'out/{name}.rig.json'));bind=np.load(f'out/{name}.bind.npy');spec=json.load(open('agents.json'))[name]
def rd(f):
    b=open(f,'rb').read();nv,ni=struct.unpack('<II',b[:8]);o=8;r=[]
    for t,k,n in(('<f4',3,nv),('<f4',3,nv),('<f4',4,nv),('<i4',8,nv),('<u4',1,ni)): a=np.frombuffer(b,t,n*k,o).reshape(n,k);o+=a.nbytes;r.append(a)
    P,N,C,X,I=r;return P,N,C,X[:,:4],X[:,4:].copy().view('<f4'),I[:,0]
def srgb(v): v=np.clip(v,0,1);return np.where(v<.0031308,v*12.92,1.055*v**(1/2.4)-.055)
def order(I,nv):
    # triangles that share corners drawn together, then corners in the order they are first used
    T=I.reshape(-1,3);use=[[] for _ in range(nv)]
    for t,x in enumerate(T):
        for v in x: use[v].append(t)
    done=np.zeros(len(T),bool);o=[];from collections import deque
    for s in range(len(T)):
        if done[s]: continue
        q=deque([s]);done[s]=True
        while q:
            t=q.popleft();o.append(t)
            for v in T[t]:
                for u in use[v]:
                    if not done[u]: done[u]=True;q.append(u)
    I=T[o].reshape(-1);first={};
    for v in I: first.setdefault(int(v),len(first))
    perm=np.array(list(first.keys()));return np.array([first[int(v)] for v in I]),perm
L=[rd(f) for f in bins];lo=min(l[0].min() for l in L);sc=max(l[0].max() for l in L)-lo;blob=b'';lods=[]
for P,N,C,J,W,I in L:
    I,p=order(I,len(P));P,N,C,J,W=P[p],N[p],C[p],J[p],W[p];n=len(P)
    q=np.zeros((n,4),'<u2');q[:,:3]=np.round((P-lo)/sc*65535);nn=np.zeros((n,4),'i1');nn[:,:3]=np.round(N*127)
    c=np.zeros((n,4),'u1');c[:,:3]=np.round(srgb(C[:,:3])*255);c[:,3]=np.round(np.clip(C[:,3],0,1)*255)
    w=np.floor(W/W.sum(1,keepdims=True)*255).astype(int);w[np.arange(n),w.argmax(1)]+=255-w.sum(1)
    used=len(I);lods.append({'points':n,'corners':used});assert n<65536
    blob+=q.tobytes()+nn.tobytes()+c.tobytes()+J.astype('u1').tobytes()+w.astype('u1').tobytes()+I.astype('<u2').tobytes()
    if used%2: blob+=b'\0\0'
# ---- its own movement: turns as 16-bit numbers, still bones once
clips=[];pc=json.load(open('../../src/render/agentClips.json')) if __import__('os').path.exists('../../src/render/agentClips.json') else {}
import os,re
if os.path.exists(f'out/{name}.clips.npz'):
    z=np.load(f'out/{name}.clips.npz');ix={n:i for i,n in enumerate(rig['names'])};low=re.compile('^(root|pelvis|thigh_|calf_|foot_|ball_)');made=sorted({k.split('|')[0] for k in z.files})
    STAND={'idle':'Idle_Loop','walk':'Walk_Loop','jog':'Jog_Fwd_Loop','sprint':'Sprint_Loop'}
    for c in made:
        tr=[];d=0
        for n,i in ix.items():
            k=f'{c}|{n}|rotation'
            if k+'|v' not in z.files or (c in STAND and not low.match(n)): continue
            v=z[k+'|v'];d=max(d,float(z[k+'|t'][-1]));v=v if np.abs(v-v[0]).max()>.0015 else v[:1];tr.append([i,len(v),len(blob)]);blob+=np.round(v*32767).astype('<i2').tobytes()
        v=z[f'{c}|pelvis|translation|v'].astype('<f4');o=len(blob);blob+=v.tobytes();e={'name':STAND.get(c,c),'dur':round(d,4),'turns':tr,'hips':[len(v),o]}
        if e['name'] in pc: e['pace']=round(pc[e['name']]*float(z[f'{c}|stride'] if f'{c}|stride' in z.files else 1),3)
        clips.append(e)
head={'name':name,'clips':clips,'bones':[{'n':a,'p':p,'t':[round(x,6) for x in t],'q':[round(x,6) for x in q]} for a,p,t,q in zip(rig['names'],rig['parent'],rig['T'],rig['Q'])],'root':np.array(rig['root']).T.reshape(-1).round(6).tolist(),
 'bind':[np.linalg.inv(m).T.reshape(-1).round(6).tolist() for m in bind],'top':spec['top'],'lo':float(lo),'size':float(sc),'lods':lods}
h=json.dumps(head,separators=(',',':')).encode();h+=b' '*(-len(h)%4)
d=struct.pack('<I',len(h))+h+blob;open(out,'wb').write(gzip.compress(d,9,mtime=0));import os;print(out,len(d),'->',os.path.getsize(out),lods)
