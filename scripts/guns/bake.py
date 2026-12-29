"""
Bakes the guns for the game: python scripts/guns/bake.py [key ...] (all of them when none is named), or: bake.py hands

  public/guns/<key>.glb       one named node per moving part, packed (gltfpack, meshopt compression)
  public/guns/<key>.webp      the shop's picture
  public/guns/third-person.glb  every gun's low version, for agents' hands and guns on the floor
  public/guns/decals.webp     the marks printed on them
  src/arsenal/guns.gen.json   sight height, muzzle, port, grips and so on, per gun

Needs: pip install bpy pillow numpy fonttools brotli; gltfpack on the PATH or in GLTFPACK.
"""
import json, os, struct, subprocess, sys, tempfile
from pathlib import Path
import numpy as np
HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import palette
ROOT = HERE.parents[1]
OUT = ROOT / 'public/guns'
PACK = os.environ.get('GLTFPACK', 'gltfpack')
FACTS = ROOT / 'src/arsenal/guns.gen.json'
TP_SCALE = 0.72
# the solid parts a gun can have: cover and belt on the machine gun, the revolver's rounds, a cocking handle
MOVING = ('body', 'mag', 'action', 'cover', 'belt', 'rounds', 'handle')


def glb(nodes, path):
    """nodes: name -> dict(pos, nor, color (n, 4) 0..1, uv or None, idx)."""
    buf = bytearray(); views = []; accs = []; meshes = []; ns = []
    def acc(a, ctype, kind, target, norm=False, mm=False):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target)); buf.extend(a.tobytes())
        d = dict(bufferView=len(views) - 1, componentType=ctype, count=len(a), type=kind)
        if norm: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        accs.append(d); return len(accs) - 1
    for name, g in nodes.items():
        at = dict(POSITION=acc(g['pos'].astype('<f4'), 5126, 'VEC3', 34962, mm=True), NORMAL=acc(g['nor'].astype('<f4'), 5126, 'VEC3', 34962),
                  COLOR_0=acc(np.round(np.clip(g['color'], 0, 1) * 65535).astype('<u2'), 5123, 'VEC4', 34962, True))
        if g.get('uv') is not None: at['TEXCOORD_0'] = acc(g['uv'].astype('<f4'), 5126, 'VEC2', 34962)
        meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=acc(g['idx'].astype('<u4').ravel(), 5125, 'SCALAR', 34963), material=0)]))
        ns.append(dict(name=name, mesh=len(meshes) - 1))
    while len(buf) % 4: buf.append(0)
    js = json.dumps(dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(ns))))], nodes=ns, meshes=meshes, materials=[dict(name='gun')],
                         accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])).encode()
    js += b' ' * (-len(js) % 4)
    Path(path).write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(buf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(buf), 0x004E4942) + buf)


def pack(src, dst, *opt):
    subprocess.run([PACK, '-i', str(src), '-o', str(dst), '-cc', '-kn', '-kv', *opt], check=True, stdout=subprocess.DEVNULL)


def first_person(key):
    import armory
    g = armory.GUNS[key]()
    parts = g.finish()
    nodes = {}
    for b in (*MOVING, 'decal', 'lens'):
        if b not in parts: continue
        p = parts[b]
        col = np.stack([p['slot'] / 255, np.clip(p['shade'] / 2, 0, 1), p['edge'], p['ao']], 1)
        nodes[b] = dict(pos=p['pos'], nor=p['nor'], color=col, uv=p['uv'] if b in ('decal', 'lens') else None, idx=p['idx'])
    with tempfile.TemporaryDirectory() as t:
        glb(nodes, f'{t}/a.glb'); pack(f'{t}/a.glb', OUT / f'{key}.glb', '-vp', '14', '-vn', '8', '-vc', '8', '-vtf')
    tris = {b: len(n['idx']) for b, n in nodes.items()}
    print(f"{key:9s} {(OUT / f'{key}.glb').stat().st_size / 1024:6.1f} KB  {sum(tris.values())} tris {tris}", flush=True)
    return g, parts


def player_hands():
    """public/guns/hands.glb: the gloves in each pose and the forearms, painted per agent by the game."""
    import hands
    P = hands.hands().finish(apart=True)
    nodes = {b: dict(pos=p['pos'], nor=p['nor'], uv=None, idx=p['idx'], color=np.stack([p['slot'] / 255, np.clip(p['shade'] / 2, 0, 1), p['edge'], p['ao']], 1)) for b, p in P.items()}
    with tempfile.TemporaryDirectory() as t:
        glb(nodes, f'{t}/a.glb'); pack(f'{t}/a.glb', OUT / 'hands.glb', '-vp', '14', '-vn', '8', '-vc', '8')
    print('hands', round((OUT / 'hands.glb').stat().st_size / 1024, 1), 'KB', {b: len(n['idx']) for b, n in nodes.items()}, 'tris')


def picture(key, parts):
    import preview
    from PIL import Image
    with tempfile.TemporaryDirectory() as t:
        f = f'{t}/s.png'
        preview.shot(parts, key, 'shop', f, size=(1200, 428), spp=40)
        im = Image.open(f).resize((600, 214), Image.LANCZOS)
        im.save(OUT / f'{key}.webp', 'WEBP', quality=86, alpha_quality=90, method=6)


def low(key):
    """The third-person version: the same drawing without the small parts and the rounded edges, painted per vertex."""
    import armory, kit
    kit.LOW = True
    try: g = armory.GUNS[key](); parts = g.finish(rays=16)
    finally: kit.LOW = False
    tab = palette.looks(key); lin = np.array([palette.lin(s['color']) for s in tab]); glow = np.array([s['glow'] for s in tab])
    P, N, C, I = [], [], [], []; n = 0
    for b in MOVING:
        if b not in parts: continue
        p = parts[b]
        c = lin[p['slot']] * (p['shade'] * (0.45 + 0.55 * p['ao']))[:, None]
        P.append(p['pos']); N.append(p['nor']); C.append(np.concatenate([np.clip(c, 0, 1), glow[p['slot']][:, None]], 1)); I.append(p['idx'] + n); n += len(p['pos'])
    grip = np.array(g.points['gripR'][:3])
    pos = (np.concatenate(P) - grip) * TP_SCALE; nor = np.concatenate(N)
    flip = np.array([-1, 1, -1])      # muzzle toward +z, grip at the origin: how agents hold it
    return dict(pos=pos * flip, nor=nor * flip, color=np.concatenate(C), uv=None, idx=np.concatenate(I))


def one(key):
    g, parts = first_person(key)
    picture(key, parts)
    m = {k: v for k, v in g.meta.items()}
    m['points'] = g.points
    lo = low(key)
    np.savez(Path(tempfile.gettempdir()) / f'aural-low-{key}.npz', **{k: v for k, v in lo.items() if v is not None})
    (Path(tempfile.gettempdir()) / f'aural-facts-{key}.json').write_text(json.dumps(m))


if __name__ == '__main__':
    import armory
    if sys.argv[1:] == ['hands']:
        player_hands(); from stamp import write; write(); sys.exit()
    if len(sys.argv) > 2 and sys.argv[1] == '--one':
        one(sys.argv[2]); sys.exit()
    keys = sys.argv[1:] or list(armory.GUNS)
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(3) as ex:
        for k, r in zip(keys, ex.map(lambda k: subprocess.run([sys.executable, '-W', 'ignore', __file__, '--one', k], capture_output=True, text=True), keys)):
            print('\n'.join(l for l in r.stdout.splitlines() if 'tris' in l) or r.stdout[-600:] + r.stderr[-1500:], flush=True)
    facts = json.loads(FACTS.read_text()) if FACTS.exists() else {}
    tmp = Path(tempfile.gettempdir())
    for k in armory.GUNS:
        f = tmp / f'aural-facts-{k}.json'
        if f.exists(): facts[k] = json.loads(f.read_text())
    FACTS.write_text('{\n' + ',\n'.join(f'  "{k}": {json.dumps(v)}' for k, v in facts.items()) + '\n}\n')
    nodes = {}
    for k in armory.GUNS:
        f = tmp / f'aural-low-{k}.npz'
        if f.exists(): z = np.load(f); nodes[k] = {**{a: z[a] for a in z.files}, 'uv': None}
    if nodes:
        with tempfile.TemporaryDirectory() as t:
            glb(nodes, f'{t}/a.glb'); pack(f'{t}/a.glb', OUT / 'third-person.glb', '-vp', '12', '-vn', '8', '-vc', '8')
        print('third-person', round((OUT / 'third-person.glb').stat().st_size / 1024, 1), 'KB', {k: len(v['idx']) for k, v in nodes.items()})
    subprocess.run([sys.executable, str(HERE / 'decals.py')], check=True)
    if not sys.argv[1:]: player_hands()
    # a fingerprint of the drawings, so a test can tell when the files are older than them
    sys.path.insert(0, str(HERE)); from stamp import write; write()
