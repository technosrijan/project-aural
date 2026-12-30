"""Lab only: every gun's parts and the hands as plain arrays."""
import sys, numpy as np
from pathlib import Path
R = Path(__file__).resolve().parents[1]; sys.path.insert(0, str(R / 'scripts/guns'))
out = Path(sys.argv[2]); out.mkdir(parents=True, exist_ok=True)
def save(name, parts):
    d = {}
    for b, p in parts.items():
        if b == 'decal': continue
        d[b + '.pos'] = p['pos'].astype('f4'); d[b + '.nor'] = np.round(p['nor'] * 127).astype('i1'); d[b + '.idx'] = p['idx'].astype('u4')
        d[b + '.sl'] = p['slot'].astype('u1'); d[b + '.sh'] = p['shade'].astype('f2'); d[b + '.ao'] = p['ao'].astype('f2'); d[b + '.uv'] = p['uv'].astype('f4')
    np.savez_compressed(out / (name + '.npz'), **d); print(name, {b: len(p['idx']) for b, p in parts.items()}, flush=True)
k = sys.argv[1]
if k == 'hands':
    import hands; save('hands', hands.hands().finish(apart=True))
else:
    import armory; save(k, armory.GUNS[k]().finish(rays=16))
