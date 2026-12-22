"""Reads slot looks and finishes out of the game's own tables (src/arsenal), so previews and shop pictures match the game."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NAMES = ['paintA', 'paintB', 'accent', 'metal', 'polymer', 'grip', 'glow', 'lens', 'steel', 'wood', 'dot', 'brass', 'shellRed', 'glove', 'glovePad', 'sleeve', 'cuff', 'sleeveGlow', 'amber', 'void']


def lin(h):
    def f(c):
        c /= 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return [f(h >> 16 & 255), f(h >> 8 & 255), f(h & 255)]


def defaults():
    t = {}
    for m in re.finditer(r'set\(SLOT\.(\w+), 0x([0-9a-f]{6}), ([\d.]+)(?:, ([\d.]+))?(?:, ([\d.]+))?\)', (ROOT / 'src/arsenal/palette.ts').read_text()):
        t[m[1]] = dict(color=int(m[2], 16), rough=float(m[3]), metal=float(m[4] or 0), glow=float(m[5] or 0))
    return t


def gun_block(key):
    s = (ROOT / 'src/arsenal/catalog.ts').read_text()
    i = s.index(f"key: '{key}'")
    j = s.find("\n    key: '", i + 5)
    return s[i:j if j > 0 else len(s)]


def looks(key, finish=0):
    t = defaults()
    b = gun_block(key)
    fs = re.findall(r"name: '[^']+', colors: \{([^}]*)\}", b)
    for f in ([fs[0]] if fs else []) + ([fs[finish]] if finish and finish < len(fs) else []):
        for k, v in re.findall(r'(\w+): 0x([0-9a-fA-F]{6})', f):
            t[k] = {**t[k], 'color': int(v, 16)}
    return [t.get(n, dict(color=0x050608, rough=1, metal=0, glow=0)) for n in NAMES]


def pose(key):
    b = gun_block(key)
    v = lambda n: [float(x) for x in re.search(n + r': \[([^\]]+)\]', b)[1].split(',')]
    z = float(re.search(r'adsZ: (-?[\d.]+)', b)[1])
    dy = re.search(r'adsDy: (-?[\d.]+)', b)
    return dict(hipP=v('hipP'), hipR=v('hipR'), adsZ=z, adsDy=float(dy[1]) if dy else 0)
