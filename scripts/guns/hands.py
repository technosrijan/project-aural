"""
The player's own hands: gloves closed on a grip, drawn for the poses the guns need, plus forearms.

A glove is a smooth blend of round cones (one per finger bone, a few for the palm) with hard parts
bolted on: knuckle guards, a strap, finger plates. Three poses cover every gun: gripR (right hand on a
pistol grip, finger on the trigger), underL (left hand cupping a handguard) and wrapL (left hand
closed over a pistol grip, a foregrip or a magazine). Space: the grip's own frame, as the gun's
points give it (game axes: x right, y up the grip, -z ahead), metres.
"""
import math
import numpy as np
import bpy, bmesh
from mathutils import Matrix, Vector
import kit
from kit import Gun, bm_lathe, bm_loft, bm_slab, rect

F = 0.0098   # a gloved finger's radius


def cone(p, a, b, ra, rb):
    ab = b - a; t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def field(bones):
    """bones: (chain, a, b, ra, rb, k). Fingers stay apart from each other, but melt into the palm."""
    chains = {}
    for c, a, b, ra, rb in bones: chains.setdefault(c, []).append((np.array(a, float), np.array(b, float), ra, rb))
    def f(p):
        palm = None
        for a, b, ra, rb in chains['palm']:
            d = cone(p, a, b, ra, rb); palm = d if palm is None else smin(palm, d, 0.014)
        out = palm
        for c, bs in chains.items():
            if c == 'palm': continue
            m = None
            for i, (a, b, ra, rb) in enumerate(bs):
                d = cone(p, a, b, ra, rb); m = d if m is None else smin(m, d, 0.0035)
            # near the knuckle the finger flows out of the palm, further out it only touches
            near = np.clip(1 - np.linalg.norm(p - bs[0][0], axis=-1) / 0.028, 0, 1)
            out = smin(out, m, 0.0015 + 0.010 * near)
        return out
    return f


def nets(f, lo, hi, h):
    """Naive surface nets: a clean quad mesh of f = 0."""
    n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    ax = [lo[i] + np.arange(n[i]) * h for i in range(3)]
    P = np.stack(np.meshgrid(*ax, indexing='ij'), -1)
    v = f(P)
    s = v < 0
    c = [s[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)]
    cnt = sum(x.astype(int) for x in c)
    mix = (cnt > 0) & (cnt < 8)
    acc = np.zeros(mix.shape + (3,)); w = np.zeros(mix.shape)
    cv = {(i, j, k): v[i:n[0] - 1 + i, j:n[1] - 1 + j, k:n[2] - 1 + k] for i in (0, 1) for j in (0, 1) for k in (0, 1)}
    for a in cv:
        for d in range(3):
            if a[d]: continue
            b = list(a); b[d] = 1; b = tuple(b)
            x = (cv[a] < 0) != (cv[b] < 0)
            t = np.where(x, cv[a] / np.where(cv[a] - cv[b] == 0, 1, cv[a] - cv[b]), 0)
            q = np.zeros(mix.shape + (3,)) + np.array(a, float); q[..., d] += t
            acc += q * x[..., None]; w += x
    idx = -np.ones(mix.shape, int); idx[mix] = np.arange(mix.sum())
    cell = np.stack(np.nonzero(mix), -1)
    verts = lo + (cell + (acc[mix] / w[mix][:, None])) * h
    quads = []
    for d in range(3):
        u, t = (d + 1) % 3, (d + 2) % 3
        sl = [slice(1, -1)] * 3; sl[d] = slice(0, -1)
        sl2 = list(sl); sl2[d] = slice(1, None)
        a, b = s[tuple(sl)], s[tuple(sl2)]
        e = np.stack(np.nonzero(a != b), -1); base = e.copy(); base[:, u] += 1; base[:, t] += 1
        inside = a[tuple(e.T)]
        def at(du, dt):
            q = base.copy(); q[:, u] += du; q[:, t] += dt; return idx[tuple(q.T)]
        Q = np.stack([at(-1, -1), at(0, -1), at(0, 0), at(-1, 0)], -1)
        Q[~inside] = Q[~inside][:, ::-1]
        quads.append(Q)
    return verts, np.concatenate(quads)


def glove(g, bones, paint, tris=2100, h=0.0017):
    """Meshes a glove, thins it, and adds it to the current part; normals come from the field itself, so it shades like clay."""
    f = field(bones)
    pts = np.array([p for b in bones for p in b[1:3]], float); r = 0.03
    v, q = nets(f, pts.min(0) - r, pts.max(0) + r, h)
    me = bpy.data.meshes.new('g'); me.from_pydata(v.tolist(), [], q.tolist()); me.update()
    ob = bpy.data.objects.new('g', me); bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE'); mod.ratio = min(1, tris / (len(q) * 2))
    m2 = kit.evaluated(ob); kit.drop(ob)
    m2.calc_loop_triangles()
    pos = np.array([x.co for x in m2.vertices]); tri = np.array([t.vertices for t in m2.loop_triangles])
    bpy.data.meshes.remove(m2)
    e = 0.0012
    nor = np.stack([f(pos + np.eye(3)[i] * e) - f(pos - np.eye(3)[i] * e) for i in range(3)], -1)
    nor /= np.linalg.norm(nor, axis=1, keepdims=True)
    # winding by the field's own outward direction
    fn = np.cross(pos[tri[:, 1]] - pos[tri[:, 0]], pos[tri[:, 2]] - pos[tri[:, 0]])
    bad = (fn * nor[tri].mean(1)).sum(1) < 0
    tri[bad] = tri[bad][:, ::-1]
    slot, shade = paint(pos, nor)
    k = tri.ravel()
    # one material a triangle: the slot of its first corner
    s0 = np.repeat(slot[tri[:, 0]], 3)
    # game axes to the kit's: x, -z, y
    B = lambda a: np.stack([a[:, 0], -a[:, 2], a[:, 1]], 1)
    g.parts.setdefault(g.cur, []).append(dict(pos=B(pos)[k], nor=B(nor)[k], slot=s0, shade=shade[k], edge=np.zeros(len(k)), uv=np.zeros((len(k), 2))))


def finger(name, pts, r=F, taper=0.86):
    out = []
    rs = [r * 1.06, r, r * 0.95, r * taper]
    for i in range(len(pts) - 1): out.append((name, pts[i], pts[i + 1], rs[i], rs[i + 1]))
    return out


def plate(g, at, along, out, L, W, T, m, shade=1.0, e=3.2, taper=0.8):
    """A hard shell sitting on a finger or the back of the hand: at its middle, long along `along`, facing `out` (game axes)."""
    c = lambda p: Vector((p[0], -p[2], p[1]))
    a = c(along).normalized(); o = c(out); o = (o - a * o.dot(a)).normalized(); s = a.cross(o)
    M = Matrix((( s.x, a.x, o.x, 0), (s.y, a.y, o.y, 0), (s.z, a.z, o.z, 0), (0, 0, 0, 1))); M.translation = c(at)
    bm = bm_loft([dict(at=(-L / 2, 0), dir=(1, 0), w=W * taper, h=T * 0.7, e=e), dict(at=(-L * 0.25, T * 0.1), dir=(1, 0), w=W, h=T, e=e), dict(at=(L * 0.3, T * 0.1), dir=(1, 0), w=W * 0.96, h=T, e=e), dict(at=(L / 2, -T * 0.05), dir=(1, 0), w=W * taper, h=T * 0.6, e=e)], 12)
    g.solid(bm, m, shade, mat=M, bevel=0.0007, seg=1, angle=40)


def painter(pads):
    """Glove cloth with darker grip pads: pads are (point, radius) spots of the second colour."""
    def p(pos, nor):
        slot = np.full(len(pos), kit.SLOT['glove']); shade = np.ones(len(pos))
        for c, r in pads:
            slot[np.linalg.norm(pos - np.array(c), axis=1) < r] = kit.SLOT['glovePad']
        return slot, shade
    return p


def fingers(rows):
    return [b for n, pts in rows for b in finger(n, pts)]


def grip_r(g):
    y = [0.0125, -0.0075, -0.027]
    rows = [('middle', [(.029, y[0] + .004, -.014), (.017, y[0], -.0345), (-.013, y[0] - .001, -.0355), (-.0268, y[0] - .002, -.017)]),
            ('ring', [(.029, y[1] + .003, -.012), (.017, y[1], -.0335), (-.013, y[1] - .001, -.0345), (-.0265, y[1] - .002, -.015)]),
            ('pinky', [(.028, y[2] + .004, -.008), (.016, y[2], -.0305), (-.012, y[2] - .001, -.0315), (-.0245, y[2] - .001, -.014)]),
            ('index', [(.027, .034, -.014), (.0245, .040, -.040), (.012, .040, -.0555), (-.001, .038, -.0575)]),
            ('thumb', [(.004, .024, .034), (-.0215, .034, .022), (-.0285, .040, .000), (-.028, .040, -.021)])]
    palm = [('palm', (.029, .034, -.008), (.028, -.022, -.004), .0130, .0125), ('palm', (.027, .026, .012), (.027, -.026, .014), .0135, .0135),
            ('palm', (.010, .026, .034), (.018, -.028, .034), .0130, .0145), ('palm', (.022, -.006, .034), (.032, -.040, .064), .0175, .0235)]
    glove(g, palm + fingers(rows), painter([]))
    # knuckle guard over the back of the hand (faces right), a plate on each finger
    plate(g, (.0445, .006, -.003), (0, 1, 0.05), (1, 0, -0.12), .066, .030, .0060, 'glovePad', 1.0)
    plate(g, (.0405, .010, .024), (0, 1, 0.1), (1, 0, 0.1), .034, .020, .0050, 'cuff', 1.2)
    for n, pts in rows[:4]:
        a, b = np.array(pts[0]), np.array(pts[1]); o = np.array((0.75, 0, -0.65)) if n != 'index' else np.array((1, .15, -.1))
        plate(g, (a + b) / 2 + o / np.linalg.norm(o) * .0088, b - a, o, .021, .0135, .0036, 'glovePad', 1.1)
        c = np.array(pts[2])
        if n != 'index': plate(g, (b + c) / 2 + np.array((0, 0, -.0088)), c - b, (0, 0, -1), .019, .0130, .0032, 'glovePad', 1.1)
    plate(g, np.array((-.0268, .038, .010)) + np.array((-.0088, .002, 0)), (-.3, .25, -1), (-1, .15, 0), .019, .0125, .0034, 'glovePad', 1.1)


def under_l(g):
    # fingers run across under the handguard and up its far side, leaning ahead; the thumb lies along the near side
    rows = []
    for i, n in enumerate(('index', 'middle', 'ring', 'pinky')):
        z = -.040 + i * .0200; lean = -.012 + i * .0015; s = (1, 1.04, 1, .9)[i]
        rows.append((n, [(-.016, -.0165, z + .004), (.020 * s, -.0140, z + lean * .6), (.0365, .0055, z + lean), (.0355, .0275 * s, z + lean * 1.1)]))
    rows.append(('thumb', [(-.034, -.012, .012), (-.0400, .006, -.014), (-.0375, .0175, -.038), (-.0365, .0205, -.058)]))
    palm = [('palm', (-.017, -.019, -.036), (-.017, -.019, .022), .0125, .0125), ('palm', (-.030, -.019, -.022), (-.032, -.019, .024), .0145, .0150),
            ('palm', (-.034, -.018, -.004), (-.050, -.026, .040), .0165, .0205), ('palm', (-.045, -.022, .026), (-.066, -.040, .066), .0190, .0235)]
    glove(g, palm + fingers(rows), painter([]))
    plate(g, (-.0245, -.0335, -.006), (0, 0, 1), (-.25, -1, 0), .062, .032, .0060, 'glovePad', 1.0)
    for n, pts in rows[:4]:
        a, b, c = (np.array(pts[k]) for k in (0, 1, 2))
        plate(g, (a + b) / 2 + np.array((0, -.0088, 0)), b - a, (0, -1, 0), .022, .0135, .0036, 'glovePad', 1.1)
        o = np.array((.85, -.5, 0)); plate(g, (b + c) / 2 + o / np.linalg.norm(o) * .0088, c - b, o, .018, .0130, .0034, 'glovePad', 1.1)
    t = [np.array(p) for p in rows[4][1]]
    plate(g, (t[1] + t[2]) / 2 + np.array((-.0088, .0028, 0)), t[2] - t[1], (-1, .3, 0), .021, .0130, .0036, 'glovePad', 1.1)
    plate(g, (t[0] + t[1]) / 2 + np.array((-.0098, .0020, 0)), t[1] - t[0], (-1, .25, 0), .020, .0140, .0036, 'cuff', 1.2)


def wrap_l(g):
    y = [.0135, -.0065, -.0265, -.0455]
    rows = [(n, [(-.037, y[i] + .003, -.020), (-.021, y[i], -.0465), (.016, y[i] - .001, -.0495), (.0375, y[i] - .001, -.030)]) for i, n in enumerate(('index', 'middle', 'ring', 'pinky'))]
    rows.append(('thumb', [(-.034, .018, .018), (-.0385, .033, -.006), (-.0345, .040, -.031), (-.0320, .041, -.051)]))
    palm = [('palm', (-.037, .016, -.014), (-.036, -.042, -.012), .0128, .0120), ('palm', (-.038, .010, .008), (-.037, -.040, .010), .0145, .0140),
            ('palm', (-.034, .012, .022), (-.040, -.034, .032), .0135, .0160), ('palm', (-.040, -.014, .026), (-.054, -.046, .058), .0180, .0235)]
    glove(g, palm + fingers(rows), painter([]))
    plate(g, (-.0520, -.013, -.004), (0, 1, 0.05), (-1, 0, -.1), .064, .030, .0060, 'glovePad', 1.0)
    for n, pts in rows[:4]:
        a, b, c = (np.array(pts[k]) for k in (0, 1, 2))
        o = np.array((-.8, 0, -.55)); plate(g, (a + b) / 2 + o / np.linalg.norm(o) * .0088, b - a, o, .022, .0135, .0036, 'glovePad', 1.1)
        plate(g, (b + c) / 2 + np.array((0, 0, -.0090)), c - b, (0, 0, -1), .023, .0130, .0034, 'glovePad', 1.1)
    t = [np.array(p) for p in rows[4][1]]
    plate(g, (t[1] + t[2]) / 2 + np.array((-.0088, .0028, 0)), t[2] - t[1], (-1, .3, 0), .020, .0130, .0036, 'glovePad', 1.1)


def arm(g, s):
    """A forearm along +y from the wrist (origin) back to the elbow: cuff, strap, a lit band, a folded sleeve."""
    L = lambda prof, m, sh=1.0, **k: g.lathe(prof, m, sh, segs=20, **k)
    sq = Matrix.Diagonal((1.0, 1, 0.86, 1))
    def put(prof, m, sh=1.0, **k):
        g.solid(bm_lathe(prof, 20), m, sh, mat=sq, bevel=k.get('bevel', 0.0012), angle=35)
    # a lip stands clear of the glove all the way round, so the glove goes in under a clean edge
    put([(-0.0075, 0.0215), (-0.0085, 0.0276), (-0.0050, 0.0290), (0.030, 0.0290), (0.034, 0.0272)], 'cuff', 1.25, bevel=0.0010)
    put([(0.010, 0.0302), (0.026, 0.0306)], 'glovePad', 1.0)
    put([(0.0340, 0.0282), (0.0385, 0.0284)], 'sleeveGlow', bevel=0.0004)
    # the sleeve: soft folds, wider toward the elbow
    p = []
    for i in range(18):
        t = i / 17
        p.append((0.038 + t * 0.42, 0.0300 + 0.0150 * t + 0.0015 * math.sin(t * 38 + math.sin(t * 9) * 1.6) * (1 - 0.5 * t)))
    g.solid(bm_lathe([(0.038, 0.026)] + p, 18), 'sleeve', 1.0, mat=sq, bevel=0, smooth=60)
    # a hard guard along the top and outside
    out = -1 if s < 0 else 1
    for a in (0.052, 0.112):
        w = 0.036 + (a - 0.05) * 0.06
        g.solid(bm_loft([dict(at=(a, 0.0245 + a * 0.045), dir=(1, 0), w=w * 0.8, h=0.006, e=3), dict(at=(a + 0.012, 0.0275 + a * 0.045), dir=(1, 0), w=w, h=0.008, e=3), dict(at=(a + 0.044, 0.0280 + a * 0.05), dir=(1, 0), w=w * 1.02, h=0.008, e=3), dict(at=(a + 0.054, 0.0255 + a * 0.05), dir=(1, 0), w=w * 0.84, h=0.006, e=3)], 20), 'glovePad', 1.0, mat=Matrix.Rotation(-out * 0.35, 4, 'Y'), bevel=0.0012)
    g.solid(bm_slab(rect(0.066, 0.092, 0.0322, 0.0350, 0.001), 0.0060), 'sleeveGlow', mat=Matrix.Rotation(-out * 0.35, 4, 'Y'), bevel=0.0005, seg=1)


def hands():
    g = Gun('hands')
    kit.SLOT.update(glove=13, glovePad=14, sleeve=15, cuff=16, sleeveGlow=17)
    g.to('gripR'); grip_r(g)
    g.to('underL'); under_l(g)
    g.to('wrapL'); wrap_l(g)
    g.to('armR'); arm(g, 1)
    g.to('armL'); arm(g, -1)
    return g
