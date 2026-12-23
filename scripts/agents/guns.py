#!/usr/bin/env python3
"""guns.py: every gun in full detail, in the frame a third-person gun has (grip at the origin, muzzle +z), for grasp.py and suitview.py -> /tmp/gunsfull.npz"""
import os,json,mopt,numpy as np
R=os.path.dirname(os.path.abspath(__file__))+'/../../';F=json.load(open(R+'src/arsenal/guns.gen.json'));o={}
for k in F:
    g=mopt.load(R+f'public/guns/{k}.glb');P=[];C=[];I=[];n=0;gr=np.array(F[k]['points']['gripR'][:3])
    for nm,(p,c,i,nd) in g.items():
        if nm in('decal','lens'): continue
        q=(p-gr)*[-1,1,-1]*.72;P.append(q);C.append(np.c_[np.array([[.13,.14,.17]])*(.55+.8*np.clip(c[:,1:2],0,1)),np.zeros(len(c))]);I.append(np.asarray(i).reshape(-1,3)+n);n+=len(q)
    P=np.concatenate(P);C=np.concatenate(C);I=np.concatenate(I).astype(int);o[k+'|p']=P;o[k+'|c']=C;o[k+'|i']=I;print(k,P.min(0).round(2),P.max(0).round(2),C[:,:3].min(0).round(2),C[:,:3].max(0).round(2))
np.savez('/tmp/gunsfull.npz',**o)
