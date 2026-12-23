#!/usr/bin/env python3
"""faces.py: the eight pictures for cards, the killfeed and the death screen, from the lobby's figures (out/<agent>.agent) -> public/agents/face-<n>.webp, numbered as in src/render/agentDefs.ts"""
import os,re,subprocess,sys,numpy as np
from PIL import Image
H=os.path.dirname(os.path.abspath(__file__));os.chdir(H);G='../../public/agents/'
D=re.findall(r"file: '(\w+)'.*?glow: 0x(\w{6})",open('../../src/render/agentDefs.ts').read());N=384
for n,(a,glow) in enumerate(D):
    g=np.array([int(glow[i:i+2],16) for i in(0,2,4)])/255;rim=','.join(f'{x:.2f}' for x in g*.42);im=[]
    for bg in('000000','ffffff'): subprocess.run([sys.executable,'suitview.py',f'out/{a}.agent','/tmp/face.png','Idle_Loop:0.6','face@card',str(N*2)],check=True,env=dict(os.environ,BG=bg,RIM=rim));im.append(np.array(Image.open('/tmp/face.png').convert('RGB'))/255.)
    al=np.clip(1-(im[1]-im[0]).mean(2,keepdims=True),0,1)
    y,x=np.mgrid[0:N*2,0:N*2]/(N*2.)-.5;r=np.hypot(x,y+.04);b=g[None,None]**1.3*(.62*np.exp(-(r/.42)**2)+.10)[...,None]
    for c,w in((.40,.006),(.455,.003)): b=b+g*(.16*np.exp(-((r-c)/w)**2))[...,None]
    o=im[0]+b*(1-al);Image.fromarray((np.clip(o,0,1)*255).astype('u1')).resize((N,N),Image.LANCZOS).save(f'{G}face-{n}.webp',quality=88,method=6)
