#!/usr/bin/env python3
"""ship.py <agent>...: out/<agent>.agent (suit.sh) into the game: public/agents/<agent>.agent (the match's figure and the one for across the map) and <agent>.full.agent (the lobby's, fetched for whoever stands there), and the hands (grips.py)"""
import sys,os,json,struct,gzip,subprocess
H=os.path.dirname(os.path.abspath(__file__));G=H+'/../../public/agents/'
def put(f,head,parts):
    h=json.dumps(head,separators=(',',':')).encode();h+=b' '*(-len(h)%4);d=struct.pack('<I',len(h))+h+b''.join(parts);open(f,'wb').write(gzip.compress(d,9,mtime=0));return os.path.getsize(f)//1024
for a in sys.argv[1:]:
    b=gzip.decompress(open(f'{H}/out/{a}.agent','rb').read());n=struct.unpack('<I',b[:4])[0];head=json.loads(b[4:4+n]);o=4+n;L=[]
    for l in head['lods']: s=l['points']*24+l['corners']*2+l['corners']%2*2;L.append(b[o:o+s]);o+=s
    assert o==len(b) and len(L)==3
    print(a,put(G+a+'.agent',{**head,'lods':head['lods'][1:]},L[1:]),'KB, lobby',put(G+a+'.full.agent',{'name':a,'lo':head['lo'],'size':head['size'],'lods':head['lods'][:1]},L[:1]),'KB, triangles',[l['corners']//3 for l in head['lods']])
subprocess.run([sys.executable,H+'/grips.py',H+'/../../src/render/grasps.gen.json'],check=True)
