#!/usr/bin/env python3
"""base.py: reads the CC0 skeleton, the body used only to learn how skin follows bones, and the clips. Writes base-<body>.npz and clips.npz"""
import zipfile,json,numpy as np,sys
import os;R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../assets-src/')
Z=zipfile.ZipFile(R+'universal-base-characters/Universal Base Characters[Standard].zip')
def rd(J,B,i):
    a=J['accessors'][i];v=J['bufferViews'][a['bufferView']];t={5126:'f4',5121:'u1',5123:'u2',5125:'u4'}[a['componentType']];k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}[a['type']]
    o=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride',0);sz=np.dtype(t).itemsize*k
    if st and st!=sz: return np.stack([np.frombuffer(B,t,k,o+q*st) for q in range(a['count'])])
    return np.frombuffer(B,t,a['count']*k,o).reshape(-1,k)
for sex in('Male','Female'):
    p=f'Universal Base Characters[Standard]/Base Characters/Godot - UE/Superhero_{sex}_FullBody'
    J=json.loads(Z.read(p+'.gltf'));B=Z.read(p+'.bin')
    N=J['nodes'];par={c:i for i,n in enumerate(N) for c in n.get('children',[])}
    sk=J['skins'][0];jn=sk['joints'];names=[N[i]['name'] for i in jn]
    ibm=rd(J,B,sk['inverseBindMatrices']).reshape(-1,4,4).transpose(0,2,1)
    best=max(((rd(J,B,q['attributes']['POSITION']).shape[0],q) for m in J['meshes'] for q in m['primitives']),key=lambda z:z[0])[1]
    A=best['attributes'];P=rd(J,B,A['POSITION']);W=rd(J,B,A['WEIGHTS_0']).astype('f4');Jt=rd(J,B,A['JOINTS_0']);Nn=rd(J,B,A['NORMAL']);I=rd(J,B,best['indices']).reshape(-1,3)
    if W.max()>1.5: W=W/255. if W.max()<256 else W/65535.
    par_i=[jn.index(par[i]) if par.get(i) in jn else -1 for i in jn]
    T=np.array([N[i].get('translation',[0,0,0]) for i in jn]);Q=np.array([N[i].get('rotation',[0,0,0,1]) for i in jn])
    np.savez(f'base-{sex.lower()}.npz',names=names,parent=par_i,T=T,Q=Q,ibm=ibm,P=P,N=Nn,W=W,J=Jt,I=I)
    bind=np.linalg.inv(ibm)[:,:3,3];print(sex,len(names),P.shape,I.shape,P.min(0),P.max(0))
    if sex=='Male':
        for n,b in zip(names,bind):
            if not n.startswith(('index','middle','ring','pinky')): print(f'  {n:14s}',np.round(b,3))
Z=zipfile.ZipFile(R+'universal-animation-library/Universal Animation Library[Standard].zip')
b=Z.read('Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb');n=int.from_bytes(b[12:16],'little');J=json.loads(b[20:20+n]);B=b[20+n+8:]
out={};print(len(J['animations']),[a['name'] for a in J['animations']])
for a in J['animations']:
    for c in a['channels']:
        nm=J['nodes'][c['target']['node']].get('name');s=a['samplers'][c['sampler']];k=f"{a['name']}|{nm}|{c['target']['path']}"
        out[k+'|t']=rd(J,B,s['input'])[:,0];out[k+'|v']=rd(J,B,s['output'])
np.savez('clips.npz',**out)
