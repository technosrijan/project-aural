#!/usr/bin/env python3
"""view3.py <agent> <out.jpg> <clip:time|bind> view[,view] [height] [level]: like view.py, for an agent that has a picture"""
import sys,re,numpy as np,pack_model
from PIL import Image
src=open('view.py').read();lv=sys.argv[6] if len(sys.argv)>6 else '0'
a=src.index("b=open(f'out/{name}.bin'");e=src.index("rig=json.load(")
src=src[:a]+f"import pack_model\nP,N,U,J,W,I=pack_model.rd(f'out/{{name}}.m{lv}');nv=len(P);J=J.astype('i4');C=np.c_[U,np.zeros((nv,2))].astype('f4');I=I.reshape(-1,1)\n"+src[e:]
src=src.replace("uniform vec3 sd,rimc;out vec4 o;","uniform vec3 sd,rimc;uniform sampler2D tx;out vec4 o;").replace("vec3 a=vc.rgb;","vec3 a=pow(texture(tx,vc.xy).rgb,vec3(2.2));")
src=src.replace("l=tm(l);","l=tm(l*1.35);")
src=src.replace("hd=G[names","t_=np.fromfile(f'out/{name}.rgba','u1');n_=int((len(t_)//4)**.5);T_=c.texture((n_,n_),4,t_.tobytes());T_.build_mipmaps();T_.filter=(moderngl.LINEAR_MIPMAP_LINEAR,moderngl.LINEAR);T_.anisotropy=4.;T_.use(0);hd=G[names",1)
exec(compile(src,'view3','exec'))
