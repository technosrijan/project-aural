#!/usr/bin/env python3
"""fit.py <agent>: the shared skeleton stretched to an agent's own proportions (agents.json), its joints, and a guide body to take skin weights from"""
import json,sys,numpy as np,struct
name=sys.argv[1];spec=json.load(open('agents.json'))[name];b=np.load(f"base-{spec['body']}.npz",allow_pickle=True)
names=[str(n) for n in b['names']];par=b['parent'];T=b['T'].astype(float).copy();Q=b['Q'].astype(float)
def M(t,q):
    x,y,z,w=q;m=np.eye(4);m[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]];m[:3,3]=t;return m
def fk(T):
    W=[None]*len(T)
    for i in range(len(T)): W[i]=(W[par[i]] if par[i]>=0 else np.eye(4))@M(T[i],Q[i])
    return np.array(W)
W0=fk(T);inv0=b['ibm'].astype(float);root=np.linalg.inv(inv0[0])@np.linalg.inv(W0[0])
W0=np.array([root@w for w in W0]);err=abs(W0-np.linalg.inv(inv0)).max();print('bind check',err)
T1=T.copy()
for k,s in spec.get('stretch',{}).items():
    for i,n in enumerate(names):
        if n==k or n in(k+'_l',k+'_r'): T1[i]=T[i]*s
hand=spec.get('hand')  # [palm, fingers]: hands of a size to suit a pistol grip
if hand:
    for i,n in enumerate(names):
        if n.split('_')[0] in('index','middle','ring','pinky','thumb'): T1[i]=T1[i]*(hand[0] if '_01_' in n else hand[1])
def world(T): return np.array([root@w for w in fk(T)])
W1=world(T1);f=names.index('foot_l');dy=W0[f][1,3]-W1[f][1,3]
# the hips rise or sink so that the soles stay on the ground
p=names.index('pelvis');Pm=(W1[par[p]])[:3,:3];T1[p]+=np.linalg.inv(Pm)@np.array([0,dy,0]);W1=world(T1)
P=b['P'];Wt=b['W'];J=b['J'];h=np.c_[P,np.ones(len(P))];V=np.zeros((len(P),3))
for k in range(4):
    m=W1[J[:,k]]@inv0[J[:,k]];V+=Wt[:,k:k+1]*np.einsum('nij,nj->ni',m,h)[:,:3]
# the agent's own loose parts (coat tails, a scarf, a braid): bones that hang from the body's, level with the world at rest
nb=len(names);Wl=list(W1);T2=T1.tolist();Q2=Q.tolist();par=par.tolist()
for n,x in spec.get('loose',{}).items():
    k=names.index(x['from']);iv=np.linalg.inv(Wl[k]);m=np.eye(4);m[:3,3]=x['at'];L=iv@m;R=L[:3,:3];w=np.sqrt(max(0,1+R[0,0]+R[1,1]+R[2,2]))/2
    if w>.1: q=[(R[2,1]-R[1,2])/(4*w),(R[0,2]-R[2,0])/(4*w),(R[1,0]-R[0,1])/(4*w),w]
    else:
        e,v=np.linalg.eigh(np.array([[R[0,0]-R[1,1]-R[2,2],0,0,0],[R[1,0]+R[0,1],R[1,1]-R[0,0]-R[2,2],0,0],[R[2,0]+R[0,2],R[2,1]+R[1,2],R[2,2]-R[0,0]-R[1,1],0],[R[2,1]-R[1,2],R[0,2]-R[2,0],R[1,0]-R[0,1],R[0,0]+R[1,1]+R[2,2]]])/3);q=v[:,3].tolist()
    names.append(n);par.append(k);T2.append(L[:3,3].tolist());Q2.append(q);Wl.append(m)
W1=np.array(Wl);par=np.array(par)
json.dump({'names':names,'parent':par.tolist(),'T':T2,'Q':Q2,'root':root.tolist(),'pelvis':float(W1[p][1,3])},open(f'out/{name}.rig.json','w'))
with open(f'out/{name}.fit','wb') as o:
    o.write(struct.pack('<III',len(names),len(V),len(b['I'])))
    for n,w in zip(names,W1): o.write(n.encode().ljust(24,b'\0'));o.write(w[:3,3].astype('<f4').tobytes());o.write(w[:3,:3].astype('<f4').tobytes())
    o.write(V.astype('<f4').tobytes());o.write(b['N'].astype('<f4').tobytes());o.write(J.astype('<i4').tobytes());o.write(Wt.astype('<f4').tobytes());o.write(b['I'].astype('<u4').tobytes())
np.save(f'out/{name}.bind.npy',W1);print(name,'top',V[:,1].max(),{n:np.round(W1[names.index(n)][:3,3],3).tolist() for n in('pelvis','spine_03','neck_01','Head','upperarm_l','hand_l','thigh_l','calf_l','foot_l')})
