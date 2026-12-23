"""glb.py: reads and writes the plain parts of a .glb: triangles, texture coordinates and pictures"""
import json,struct,io,numpy as np
from PIL import Image
CT={5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4',5122:'<i2',5120:'i1'};CN={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def read(path):
    """one soup of triangles: points (n,3), corners' texture places, and for each triangle which picture; the pictures (colour, glow)"""
    d=open(path,'rb').read()
    if d[:4]!=b'glTF': raise SystemExit('not a .glb file')
    n=struct.unpack('<I',d[12:16])[0];J=json.loads(d[20:20+n]);B=d[20+n+8:]
    bad=[e for e in J.get('extensionsRequired',[]) if e in('KHR_draco_mesh_compression','EXT_meshopt_compression','KHR_texture_basisu')]
    if bad: raise SystemExit('export it again without compression: '+', '.join(bad))
    def acc(i):
        a=J['accessors'][i];v=J['bufferViews'][a['bufferView']];t=np.dtype(CT[a['componentType']]);k=CN[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);st=v.get('byteStride',0) or t.itemsize*k
        r=np.ndarray((a['count'],k),t,B,o,(st,t.itemsize)).copy()
        return r.astype(float)/np.iinfo(t).max if a.get('normalized') else r
    def image(ti):
        s=J['images'][J['textures'][ti]['source']];v=J['bufferViews'][s['bufferView']];o=v.get('byteOffset',0);return np.asarray(Image.open(io.BytesIO(B[o:o+v['byteLength']])).convert('RGB'))
    def mat(nd):
        if 'matrix' in nd: return np.array(nd['matrix'],float).reshape(4,4).T
        m=np.eye(4);x,y,z,w=nd.get('rotation',[0,0,0,1]);m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])*np.array(nd.get('scale',[1,1,1]));m[:3,3]=nd.get('translation',[0,0,0]);return m
    P,U,I,M=[],[],[],[];pics=[];off=0
    for m in J.get('materials',[{}]) or [{}]:
        q=m.get('pbrMetallicRoughness',{});f=np.array(q.get('baseColorFactor',[1,1,1,1])[:3]);im=image(q['baseColorTexture']['index']) if 'baseColorTexture' in q else np.full((4,4,3),255,'u1')
        srgb=lambda v:np.where(v<.0031308,v*12.92,1.055*np.maximum(v,1e-9)**(1/2.4)-.055)
        im=np.clip(im*srgb(f),0,255).astype('u1');ef=np.array(m.get('emissiveFactor',[0,0,0]));em=None
        if ef.max()>0: em=np.clip((image(m['emissiveTexture']['index']) if 'emissiveTexture' in m else np.full((4,4,3),255,'u1'))*srgb(ef),0,255).astype('u1')
        pics.append((im,em))
    def walk(i,W):
        nonlocal off
        nd=J['nodes'][i];W=W@mat(nd)
        if 'mesh' in nd:
            for pr in J['meshes'][nd['mesh']]['primitives']:
                if pr.get('mode',4)!=4: continue
                p=acc(pr['attributes']['POSITION']).astype(float);u=acc(pr['attributes']['TEXCOORD_0']).astype(float) if 'TEXCOORD_0' in pr['attributes'] else np.zeros((len(p),2));x=acc(pr['indices'])[:,0].astype(int) if 'indices' in pr else np.arange(len(p))
                if np.linalg.det(W[:3,:3])<0: x=x.reshape(-1,3)[:,::-1].reshape(-1)
                P.append(p@W[:3,:3].T+W[:3,3]);U.append(u);I.append(x+off);M.append(np.full(len(x)//3,pr.get('material',0)));off+=len(p)
        for c in nd.get('children',[]): walk(c,W)
    for r in J['scenes'][J.get('scene',0)]['nodes']: walk(r,np.eye(4))
    return np.concatenate(P),np.concatenate(U),np.concatenate(I).reshape(-1,3),np.concatenate(M),pics
def write(path,P,U,I,img):
    """one mesh with one picture (for trying the pipeline out)"""
    b=io.BytesIO();Image.fromarray(img).save(b,'PNG');parts=[P.astype('<f4').tobytes(),U.astype('<f4').tobytes(),I.astype('<u4').tobytes(),b.getvalue()];o=0;V=[];B=b''
    for p in parts: V.append({'buffer':0,'byteOffset':len(B),'byteLength':len(p)});B+=p+b'\0'*(-len(p)%4)
    J={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'TEXCOORD_0':1},'indices':2,'material':0}]}],'materials':[{'pbrMetallicRoughness':{'baseColorTexture':{'index':0}}}],'textures':[{'source':0}],'images':[{'bufferView':3,'mimeType':'image/png'}],
       'accessors':[{'bufferView':0,'componentType':5126,'count':len(P),'type':'VEC3','min':P.min(0).tolist(),'max':P.max(0).tolist()},{'bufferView':1,'componentType':5126,'count':len(U),'type':'VEC2'},{'bufferView':2,'componentType':5125,'count':I.size,'type':'SCALAR'}],'bufferViews':V,'buffers':[{'byteLength':len(B)}]}
    j=json.dumps(J).encode();j+=b' '*(-len(j)%4);open(path,'wb').write(b'glTF'+struct.pack('<II',2,12+8+len(j)+8+len(B))+struct.pack('<I',len(j))+b'JSON'+j+struct.pack('<I',len(B))+b'BIN\0'+B)
