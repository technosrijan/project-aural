#!/usr/bin/env python3
"""grips.py <out.json>: the solved hands (grasp-female.json, grasp-male.json; see grasp.py) as the game reads them: per build, per gun, [right, left], each the hand's turn (x y z w), its wrist's place and 21 joint bends"""
import sys,json,os,numpy as np
H=os.path.dirname(os.path.abspath(__file__));out={}
def quat(R):
    R=np.array(R);w=np.sqrt(max(0,1+R[0,0]+R[1,1]+R[2,2]))/2;K=np.array([[R[0,0]-R[1,1]-R[2,2],0,0,0],[R[0,1]+R[1,0],R[1,1]-R[0,0]-R[2,2],0,0],[R[0,2]+R[2,0],R[1,2]+R[2,1],R[2,2]-R[0,0]-R[1,1],0],[R[2,1]-R[1,2],R[0,2]-R[2,0],R[1,0]-R[0,1],R[0,0]+R[1,1]+R[2,2]]])/3
    v,q=np.linalg.eigh(K);q=q[:,-1];return q if q[3]>=0 else -q
for name,f in(('slim','female'),('broad','male')):
    d=json.load(open(f'{H}/grasp-{f}.json'));out[name]={g:[[round(float(x),4) for x in [*quat(o[s]['R']),*o[s]['t'],*o[s]['x']]] for s in('r','l')] for g,o in d.items()}
json.dump(out,open(sys.argv[1],'w'),separators=(',',':'))
