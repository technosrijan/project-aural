"""
What only a reload shows (public/guns/reload.glb): python scripts/guns/reload.py

  hand          a left glove, half open, whose fingers the game bends (render/rigHand.ts; the right hand is its mirror)
  top_<gun>     the end of a magazine that sits inside the gun: feed lips and the first round
  well_<gun>    the dark mouth of the gun it goes into
  shell, cart, casing, loader, crane, star   a shotgun shell; a revolver's round, fired case, loader, crane and ejector star

Drawn like the guns (kit.py, hands.py) and in each gun's own space, so nothing here moves a gun's baked files.
Needs what bake.py needs.
"""
import math, sys, tempfile
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).parent))
import kit
from kit import Gun, bm_loft, Matrix, Vector
import hands
from hands import F, cone, field, glove, plate, finger

# ------------------------------------------------------------------ the hand

# game axes, the glove's own space: the palm faces +x, the fingers point ahead (-z), the index is on top (render/rigHand.ts keeps the same numbers)
KNUCKLE = [(-.037, .0165 - .020 * i, -.020) for i in range(4)]
LEN = [(.031, .034, .026), (.032, .036, .028), (.031, .035, .027), (.029, .031, .024)]
BEND = (12, 38, 62)
SPREAD = (7, 2, -3, -8)
THUMB = [(-.034, .018, .018), (-.0405, .036, -.003), (-.0370, .0520, -.0235), (-.0320, .0600, -.0410)]
HEEL = ((-.040, -.014, .026), (-.056, -.050, .058))


def chains():
    rows = []
    for i, n in enumerate(('index', 'middle', 'ring', 'pinky')):
        p = np.array(KNUCKLE[i]); pts = [p]; s = math.radians(SPREAD[i])
        for L, b in zip(LEN[i], BEND):
            b = math.radians(b); p = p + L * np.array((math.sin(b) * math.cos(s), math.sin(s), -math.cos(b) * math.cos(s))); pts.append(p)
        rows.append((n, pts))
    rows.append(('thumb', [np.array(p, float) for p in THUMB]))
    return rows


def pad(g, at, along, out, L, W, T, shade=1.95):
    """A lighter-drawn plate in the glove's own colour on the inside of the hand, so it reads as a machine's from the palm too (game axes)."""
    c = lambda p: Vector((p[0], -p[2], p[1]))
    a = c(along).normalized(); o = c(out); o = (o - a * o.dot(a)).normalized(); s = a.cross(o)
    M = Matrix(((s.x, a.x, o.x, 0), (s.y, a.y, o.y, 0), (s.z, a.z, o.z, 0), (0, 0, 0, 1))); M.translation = c(at)
    g.solid(bm_loft([dict(at=(-L / 2, 0), dir=(1, 0), w=W * .8, h=T * .6, e=3.2), dict(at=(-L * .2, T * .1), dir=(1, 0), w=W, h=T, e=3.2), dict(at=(L / 2, 0), dir=(1, 0), w=W * .8, h=T * .6, e=3.2)], 8), 'glove', shade, mat=M, bevel=0, angle=40)


def hand(g):
    """The glove, then every hard plate, each in a bucket that says which bone carries it: p<finger>_<bone>_<n>; finger 5 is the palm (bone 0) and its heel."""
    rows = chains()
    palm = [('palm', (-.037, .016, -.014), (-.036, -.042, -.012), .0128, .0120), ('palm', (-.038, .010, .008), (-.037, -.040, .010), .0145, .0140),
            ('palm', (-.034, .012, .022), (-.040, -.034, .032), .0135, .0160), ('palm', HEEL[0], HEEL[1], .0180, .0235)]
    g.to('glove')
    glove(g, palm + [b for n, pts in rows for b in finger(n, pts)], hands.painter([]), tris=2100)
    k = [0]
    def pl(f, b, *a, **kw):
        k[0] += 1; g.to(f'p{f}_{b}_{k[0]}'); plate(g, *a, **kw)
    pl(5, 0, (-.0520, -.013, -.004), (0, 1, 0.05), (-1, 0, -.1), .064, .030, .0060, 'glovePad', 1.0)
    pl(5, 1, (-.0640, -.026, .036), (-.3, -.6, .6), (-1, .1, -.35), .030, .022, .0050, 'cuff', 1.2)
    k[0] += 1; g.to(f'p5_0_{k[0]}'); pad(g, np.array((-.0252, -.0135, -.002)), (0, 1, 0.05), (1, 0, 0), .054, .024, .0030)
    for i, (n, pts) in enumerate(rows):
        for b in range(3):
            a, c = pts[b], pts[b + 1]; d = (c - a) / np.linalg.norm(c - a)
            back = np.cross(d, (0, 1, 0)) if i < 4 else np.array((-1, .3, -.1))   # the back of a finger, away from the palm
            if i < 4 and back[0] > 0: back = -back
            back = back - d * (back @ d); back /= np.linalg.norm(back)
            if i < 4: L, W, T = ((.022, .0135, .0036), (.021, .0132, .0034), (.0150, .0122, .0030))[b]
            else:
                if b == 0: continue
                L, W, T = ((0, 0, 0), (.020, .0135, .0036), (.0155, .0125, .0032))[b]
            mid = (a + c) / 2 + d * (.002 if b == 0 else 0) + back * (.0090 if b < 2 else .0082)
            pl(i, b, mid, d, back, L, W, T, 'glovePad', 1.1)
            # a darker pad on the inside of each bone, so the hand reads as a machine's from the palm too
            k[0] += 1; g.to(f'p{i}_{b}_{k[0]}'); pad(g, (a + c) / 2 - back * (.0088 if b < 2 else .0080), d, -back, L * .82, W * .82, .0026)
    return rows


def hand_part(g, rows):
    """One mesh; its sheet coordinate says which bones carry a vertex: x the finger (5: the palm), y how far down its chain (0 the palm, 1, 2, 3 its bones, between two of them shared)."""
    P = {b: p for b, p in g.finish().items()}
    out = {}
    gl = P['glove']; v = gl['pos'].astype(float)
    best = np.full(len(v), 9.0); who = np.full(len(v), 5.0); at = np.zeros(len(v))
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    rs = [F * 1.06, F, F * .95, F * .86]
    for i, (n, pts) in enumerate(rows):
        L = [np.linalg.norm(pts[b + 1] - pts[b]) for b in range(3)]
        d = np.min([cone(v, pts[b], pts[b + 1], rs[b], rs[b + 1]) for b in range(3)], 0)
        t = [((v - pts[b]) @ (pts[b + 1] - pts[b])) / L[b] for b in range(3)]     # metres past each joint
        c = ss(-.004, .011, t[0]) if i < 4 else ss(.000, .016, t[0])
        c = c + ss(-.0065, .0065, t[1]) * (t[0] > L[0] * .5) + ss(-.0055, .0055, t[2]) * (t[1] > L[1] * .5)
        m = d < best; best[m] = d[m]; who[m] = i; at[m] = c[m]
    dp = np.min([cone(v, np.array(a), np.array(b), ra, rb) for _, a, b, ra, rb in [('p', (-.037, .016, -.014), (-.036, -.042, -.012), .0128, .0120), ('p', (-.038, .010, .008), (-.037, -.040, .010), .0145, .0140), ('p', (-.034, .012, .022), (-.040, -.034, .032), .0135, .0160), ('p', *HEEL, .0180, .0235)]], 0)
    pal = (at < 0.02) | ((dp < best - .002) & (at < 1.01) & (dp < .001))
    a, b = np.array(HEEL[0]), np.array(HEEL[1]); th = ((v - a) @ (b - a)) / np.linalg.norm(b - a)
    who[pal] = 5; at[pal] = ss(-.004, .024, th[pal])
    out['glove'] = {**gl, 'uv': np.stack([who, at], 1).astype('f4')}
    for k, p in P.items():
        if k == 'glove': continue
        f, b, _ = k[1:].split('_'); f = int(f); b = int(b)
        out[k] = {**p, 'uv': np.tile(np.array([f, b if f == 5 else b + 1], 'f4'), (len(p['pos']), 1))}
    n = 0; ix = []
    for p in out.values(): ix.append(p['idx'] + n); n += len(p['pos'])
    m = {a: np.concatenate([p[a] for p in out.values()]) for a in ('pos', 'nor', 'slot', 'shade', 'edge', 'ao', 'uv')}
    m['idx'] = np.concatenate(ix); return m


# ------------------------------------------------------------------ magazines and the mouths they go into

# gun: the magazine's line at its top (armory.py), its width and depth, how far under that line the gun's mouth is at its back and front (mm), then the round: radius, how many wide
MAGS = {
    'rifle': ((.080, -.050), (.083, -.090), .0270, .058, (-21.0, -22.8), .0046, 'accent'),
    'smg': ((.081, -.052), (.083, -.120), .0245, .040, (-17.0, -17.1), .0050, 'accent'),
    'rattler': ((.079, -.054), (.090, -.100), .0235, .041, (-12.0, -17.8), .0050, 'accent'),
    'brawler': ((.080, -.050), (.083, -.100), .0400, .080, (-13.3, -16.5), .0092, 'shell'),
    'verdict': ((.086, -.050), (.090, -.105), .0275, .070, (-19.3, -22.7), .0058, 'accent'),
    'saber': ((.080, -.030), (.083, -.076), .0280, .062, (-12.2, -15.9), .0054, 'accent'),
    'kestrel': ((.068, -.030), (.069, -.070), .0290, .068, (-9.2, -10.8), .0056, 'accent'),
    'sniper': ((.076, -.028), (.0775, -.086), .0340, .076, (-0.3, -2.5), .0066, 'accent'),
    'quill': ((-.065, -.045), (-.0565, -.1125), .0290, .060, (-7.6, -14.6), .0044, 'accent'),
}
PISTOLS = {'pistol': (.029, .045), 'needle': (.028, .045), 'flicker': (.030, .046)}


def frame(a, b):
    """Along a magazine: a point s ahead and h up from its top, in the side drawing."""
    d = np.array(a) - np.array(b); d /= np.linalg.norm(d); f = np.array((d[1], -d[0]))
    if f[0] < 0: f = -f
    return lambda s, h: tuple(np.array(a) + f * s + d * h)


def lips(g, P, w, d, rr, tip, h0=.017, m='metal'):
    """Feed lips over a first round lying on its follower."""
    for s in (1, -1):
        g.slab([(*P(-d * .46, h0 - .004), .001), (*P(d * .14, h0 - .004), .001), (*P(d * .10, h0 + .0050), .002), (*P(-d * .46, h0 + .0058), .001)], .0022, m, 1.1, x=s * (w * .43 - .0011), bevel=.0006)
    for s, k in ((0, 0), ) if tip == 'shell' else ((-1, 0), (1, 1)):
        x = s * rr * .62; h = h0 + .0010 + (0 if k else rr * -.9) + (rr * .3 if tip == 'shell' else 0)
        a, b, c = P(-d * .42, h), P(d * (.36 if tip == 'shell' else .16), h), P(d * .43, h)
        if tip == 'shell':
            e = P(-d * .20, h)
            g.rod((x, *a), (x, *e), rr, 'brass', segs=16, bevel=.0006); g.rod((x, *e), (x, *b), rr * .96, 'shellRed', segs=16, bevel=.0010)
        else:
            g.rod((x, *a), (x, *b), rr, 'brass', segs=14, bevel=.0005); g.rod((x, *b), (x, *c), rr * .82, tip, .95, segs=14, r1=rr * .22, bevel=0)


def tops(g):
    for k, (a, b, w, d, mouth, rr, tip) in MAGS.items():
        P = frame(a, b)
        g.to(f'top_{k}')
        m = 'metal' if k == 'saber' else 'polymer'
        g.slab([(*P(-d * .465, -.004), 0), (*P(d * .465, -.004), 0), (*P(d * .465, .0125), .002), (*P(d * .20, .0125), .003), (*P(d * .14, .0160), .002), (*P(-d * .465, .0165), .001)], w * .88, m, 1.15, bevel=.0010)
        lips(g, P, w * .88 / .86, d, rr, tip, m='metal' if m == 'metal' else 'polymer')
        g.to(f'well_{k}')
        e = .0006
        g.slab([P(-d * .47, mouth[0] / 1000 - e), P(d * .47, mouth[1] / 1000 - e), P(d * .47, mouth[1] / 1000 + .002), P(-d * .47, mouth[0] / 1000 + .002)], w * .95, 'void', bevel=0)
    # the pump gun's loading port, under its receiver
    g.to('well_shotgun')
    g.slab([(.012, -.0333), (.092, -.0345), (.092, -.0300), (.012, -.0300)], .0205, 'void', bevel=0)
    for s in (1, -1): g.slab([(.008, -.0330), (.096, -.0342), (.092, -.0362, .002), (.014, -.0352, .002)], .0026, 'steel', .7, x=s * .0118, bevel=.0006)
    rake, h = .25, .088
    dv = lambda t: (-.022 - math.sin(rake) * h * t, -.010 - math.cos(rake) * h * t)
    for k, (gw, gd) in PISTOLS.items():
        P = frame(dv(.05), dv(1.0)); w, d = gw * .70, gd * .70
        g.to(f'top_{k}'); lips(g, P, w * 1.12, d, .0046, 'accent', h0=.001)
        g.to(f'well_{k}')
        g.loft([dict(at=dv(1.02), dir=(-math.sin(rake), -math.cos(rake)), w=w * 1.04, h=d * 1.04, e=4), dict(at=dv(1.0745), dir=(-math.sin(rake), -math.cos(rake)), w=w * 1.04, h=d * 1.04, e=4)], 'void', n=16, bevel=0)


def loose(g):
    """Things a hand carries, each lying along the barrel's line with its back end at the origin."""
    g.to('shell')
    g.lathe([(0, .0040), (0, .0088), (.0016, .0098), (.0030, .0098), (.0036, .0090), (.0150, .0090)], 'brass', at=(0, 0, 0), to=(0, .1, 0), segs=20, bevel=.0005)
    g.lathe([(.0145, .0087), (.0500, .0087), (.0530, .0070), (.0520, .0045), (.0520, .0001)], 'shellRed', at=(0, 0, 0), to=(0, .1, 0), segs=20, bevel=.0006)
    g.lathe([(-.0003, .0030), (.0003, .0001)], 'steel', .7, at=(0, 0, 0), to=(0, .1, 0), segs=12, bevel=0)
    for name in ('cart', 'casing'):
        g.to(name)
        g.lathe([(0, .0001), (0, .0052), (.0011, .0056), (.0020, .0050), (.0028, .0047), (.0290, .0047), *([(.0292, .0036), (.0200, .0034)] if name == 'casing' else [])], 'brass', at=(0, 0, 0), to=(0, .1, 0), segs=16, bevel=.0004)
        if name == 'cart': g.lathe([(.0285, .0045), (.0345, .0041), (.0385, .0026), (.0395, .0001)], 'accent', .9, at=(0, 0, 0), to=(0, .1, 0), segs=14, bevel=0)
    g.to('loader')
    g.lathe([(-.0030, .0060), (-.0030, .0185), (.0040, .0190), (.0060, .0175), (.0060, .0001)], 'polymer', 1.3, at=(0, 0, 0), to=(0, .1, 0), segs=28, bevel=.0010)
    g.lathe([(-.0205, .0001), (-.0205, .0078), (-.0180, .0098), (-.0110, .0098), (-.0085, .0080), (-.0030, .0078)], 'accent', at=(0, 0, 0), to=(0, .1, 0), segs=22, bevel=.0010)
    for i in range(10):
        a = 2 * math.pi * i / 10; g.box((.0022, .0066, .0022), (math.cos(a) * .0097, -.0145, math.sin(a) * .0097), 'accent', .8, bevel=.0005, seg=1)
    # the revolver's crane: its pin in the frame, the arm out to the cylinder's axis, the ejector rod ahead of it (the gun's own space, shut)
    X, PV = .0295, (-.0085, .0090)
    g.to('crane')
    g.rod((PV[0], .046, PV[1]), (PV[0], .0790, PV[1]), .0046, 'steel', .85, segs=16, bevel=.0006)
    g.solid(kit.bm_slab([(.0572, -.0050), (.0612, -.0050), (.0612, .0285), (.0572, .0285)], .0090), 'steel', .8, mat=__import__('mathutils').Matrix.Translation((PV[0], 0, PV[1])) @ __import__('mathutils').Matrix.Rotation(math.atan2(-PV[0], X - PV[1]), 4, 'Y'), bevel=.0010)
    g.rod((0, .0540, X), (0, .0640, X), .0068, 'steel', .85, segs=18, bevel=.0007)
    g.to('star')
    g.rod((0, .0600, X), (0, .1060, X), .0030, 'steel', 1.05, segs=14, bevel=.0004); g.rod((0, .1040, X), (0, .1120, X), .0050, 'accent', 1.0, segs=16, bevel=.0008)
    g.rod((0, .0046, X), (0, .0066, X), .0080, 'steel', 1.1, segs=18, bevel=.0004)
    g.rod((0, .0066, X), (0, .0560, X), .0028, 'steel', .9, segs=10, bevel=0)


def parts():
    kit.SLOT.update(glove=13, glovePad=14, sleeve=15, cuff=16, sleeveGlow=17)
    g = Gun('reload'); rows = hand(g); out = {'hand': hand_part(g, rows)}
    g = Gun('reload'); tops(g); loose(g); out.update(g.finish(apart=True)); return out


if __name__ == '__main__':
    import bake
    P = parts()
    if len(sys.argv) > 1: np.savez_compressed(sys.argv[1], **{f'{b}.{a}': v for b, p in P.items() for a, v in p.items()})
    nodes = {b: dict(pos=p['pos'], nor=p['nor'], uv=p['uv'] if b == 'hand' else None, idx=p['idx'], color=np.stack([p['slot'] / 255, np.clip(p['shade'] / 2, 0, 1), p['edge'], p['ao']], 1)) for b, p in P.items()}
    with tempfile.TemporaryDirectory() as t:
        bake.glb(nodes, f'{t}/a.glb'); bake.pack(f'{t}/a.glb', bake.OUT / 'reload.glb', '-vp', '14', '-vn', '8', '-vc', '8', '-vtf')
    print('reload', round((bake.OUT / 'reload.glb').stat().st_size / 1024, 1), 'KB', {b: len(n['idx']) for b, n in nodes.items()}, 'tris')
