"""reads the project's own packed gun meshes (EXT_meshopt_compression)"""
import json,struct,numpy as np
def vdec(d,n,st):
    assert d[0]==0xa0,hex(d[0]);o=1;last=np.frombuffer(d[-st:],'u1').copy();bs=min((8192//st)&~15,256);out=[]
    for s in range(0,n,bs):
        m=min(bs,n-s);al=(m+15)&~15;blk=np.zeros((m,st),'u1')
        for k in range(st):
            hs=(al//16+3)//4;h=d[o:o+hs];o+=hs;v=[]
            for g in range(al//16):
                b=(h[g//4]>>((g%4)*2))&3
                if b==0: v+=[0]*16
                elif b==3: v+=list(d[o:o+16]);o+=16
                else:
                    bits=2*b;per=8//bits;nb=16//per;x=[(c>>(8-bits*(i+1)))&((1<<bits)-1) for c in d[o:o+nb] for i in range(per)];o+=nb
                    for i in range(16):
                        if x[i]==(1<<bits)-1: x[i]=d[o];o+=1
                    v+=x
            v=np.array(v[:m],int);v=(v>>1)^-(v&1);c=(np.cumsum(v)+int(last[k]))&255;blk[:,k]=c
        last=blk[-1].copy();out.append(blk)
    return np.concatenate(out)
def idec(d,n):
    assert d[0]>>4==0xe;fm=13 if d[0]&15>=1 else 15;t=n//3;code=d[1:1+t];o=1+t;tab=d[-16:];E=[(0,0)]*16;V=[0]*16;nx=la=0;R=[]
    def ri():
        nonlocal o
        r=s=0
        while True:
            b=d[o];o+=1;r|=(b&127)<<s;s+=7
            if b<128: break
        return (r>>1)^-(r&1)
    E=[];V=[];ge=lambda i:E[-1-i];gv=lambda i:V[-i]
    for ct in code:
        if ct<0xf0:
            a,b=E[-1-(ct>>4)];f=ct&15
            if f<fm:
                if f==0: c=nx;nx+=1;V.append(c)
                else: c=V[-1-f]
            else: la=la+(f-(f^3)) if f!=15 else la+ri();c=la;V.append(c)
            E+=[(c,b),(a,c)]
        else:
            if ct<0xfe:
                x=tab[ct&15];fb,fc=x>>4,x&15;a=nx;nx+=1;vo=list(V[-16:])
                if fb==0: b=nx;nx+=1
                else: b=vo[-fb]
                if fc==0: c=nx;nx+=1
                else: c=vo[-fc]
                V.append(a)
                if fb==0: V.append(b)
                if fc==0: V.append(c)
            else:
                x=d[o];o+=1;fa=0 if ct==0xfe else 15;fb,fc=x>>4,x&15;vo=list(V[-16:])
                if x==0: nx=0
                a=b=c=0
                if fa==0: a=nx;nx+=1
                if fb==0: b=nx;nx+=1
                elif fb<15: b=vo[-fb]
                if fc==0: c=nx;nx+=1
                elif fc<15: c=vo[-fc]
                if fa==15: la+=ri();a=la
                if fb==15: la+=ri();b=la
                if fc==15: la+=ri();c=la
                V.append(a)
                if fb in(0,15): V.append(b)
                if fc in(0,15): V.append(c)
            E+=[(b,a),(c,b),(a,c)]
        R+=[a,b,c];del E[:-16];del V[:-16]
    return np.array(R)
def load(f):
    b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];J=json.loads(b[20:20+n]);B=b[28+n:]
    def acc(i):
        a=J['accessors'][i];v=J['bufferViews'][a['bufferView']];x=v.get('extensions',{});x=x.get('EXT_meshopt_compression') or x.get('KHR_meshopt_compression');k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']];ty={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
        d=B[x.get('byteOffset',0):x.get('byteOffset',0)+x['byteLength']]
        if x['mode']=='ATTRIBUTES':
            r=vdec(d,x['count'],x['byteStride'])[a.get('byteOffset',0)//x['byteStride']:];sz=np.dtype(ty).itemsize*k;r=r[:a['count'],a.get('byteOffset',0)%x['byteStride']:][:,:sz];r=np.frombuffer(r.tobytes(),ty).reshape(-1,k).astype(float)
        else: o=a.get('byteOffset',0)//x['byteStride'];return idec(d,x['count'])[o:o+a['count']]
        return np.maximum(r/{'i1':127,'u1':255,'<i2':32767,'<u2':65535}[ty],-1) if a.get('normalized') else r
    out={}
    pn={c:n.get('name') for n in J['nodes'] for c in n.get('children',[])}
    for ni,nd in enumerate(J['nodes']):
        if 'mesh' not in nd: continue
        p=J['meshes'][nd['mesh']]['primitives'][0];at=p['attributes'];P=acc(at['POSITION'])
        if 'KHR_mesh_quantization' in J.get('extensionsUsed',[]) or 1: P=P*np.array(nd.get('scale',[1,1,1]))+np.array(nd.get('translation',[0,0,0]))
        out[nd.get('name') or pn.get(ni)]=(P,acc(at['COLOR_0'])[:,:3] if 'COLOR_0' in at else None,acc(p['indices']),nd)
    return out
if __name__=='__main__':
    for k,v in load('/home/claude/project-aural/public/guns/third-person.glb').items(): print(k,v[0].shape,v[0].min(0).round(3),v[0].max(0).round(3),v[2].max(),v[1].mean(0).round(2),v[3].get('rotation'))
