"""Writes scripts/guns/bake.json: a hash of everything the guns are drawn from (tests/unit/guns.test.ts checks it)."""
import json
import struct
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
SRC = ['kit.py', 'common.py', 'armory.py', 'hands.py', 'decals.py', 'bake.py']


def digest():
    h = 2166136261
    for f in SRC:
        for ch in (ROOT / 'scripts/guns' / f).read_text(): h = ((h ^ ord(ch)) * 16777619) & 0xffffffff
    return f'{h:08x}'


def about(f):
    b = f.read_bytes()
    j = json.loads(b[20:20 + struct.unpack('<I', b[12:16])[0]])
    parts = [j['nodes'][i]['name'] for i in j['scenes'][0]['nodes']]
    tris = sum(j['accessors'][p['indices']]['count'] // 3 for m in j['meshes'] for p in m['primitives'])
    return dict(parts=parts, tris=tris, bytes=len(b))


def write():
    import armory
    files = {k: about(ROOT / f'public/guns/{k}.glb') for k in armory.GUNS}
    (ROOT / 'scripts/guns/bake.json').write_text(json.dumps(dict(hash=digest(), files=files), indent=1) + '\n')
