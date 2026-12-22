"""
The gun workshop: a small hard-surface modelling kit on top of Blender (pip install bpy).

A gun is drawn the way a side drawing is: u runs toward the muzzle, v runs up, x runs across
(positive = the gun's right side). Every part is a real solid: a profile with rounded corners,
lathed round stock, or a loft through cross-sections. Recesses, vents and ports are cut out with
booleans, long edges are planed off with facets, and only then is every remaining edge rounded, so
highlights run along edges the way they do on a machined part.

Each face knows its material slot (src/arsenal/palette.ts) and a shade. finish() returns plain
arrays per moving part (body, mag, action, lens): position, normal, slot, shade, edge (1 along the
crest of a rounded edge), occlusion, and a place in the decal sheet.

Blender space here is x across, y toward the muzzle, z up. The game's is (x, z, -y).
"""
import math
import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SLOT = dict(paintA=0, paintB=1, accent=2, metal=3, polymer=4, grip=5, glow=6, lens=7, steel=8, wood=9, dot=10,
            brass=11, shellRed=12, amber=18, void=19)

EPS = 1e-6
# the third-person version: small parts dropped, no rounding, few sides
LOW = False


def fillet(pts, seg=4):
    """Rounds a closed outline: points are (u, v) or (u, v, r)."""
    if LOW: seg = 1
    out = []
    n = len(pts)
    for i in range(n):
        p = pts[i]
        r = p[2] if len(p) > 2 else 0
        if LOW and r < 0.007: r = 0
        c = Vector(p[:2])
        if r <= 0:
            out.append((c.x, c.y))
            continue
        a, b = Vector(pts[i - 1][:2]) - c, Vector(pts[(i + 1) % n][:2]) - c
        la, lb = a.length, b.length
        a.normalize(); b.normalize()
        ang = a.angle(b, math.pi)
        if ang > math.pi - 0.02:
            out.append((c.x, c.y))
            continue
        t = min(r / math.tan(ang / 2), la * 0.49, lb * 0.49)
        r = t * math.tan(ang / 2)
        mid = c + (a + b).normalized() * (r / math.sin(ang / 2))
        p0, p1 = c + a * t - mid, c + b * t - mid
        a0 = math.atan2(p0.y, p0.x)
        d = math.atan2(p1.y, p1.x) - a0
        while d > math.pi: d -= 2 * math.pi
        while d < -math.pi: d += 2 * math.pi
        k = max(1, round(seg * abs(d) / (math.pi / 2)))
        for j in range(k + 1):
            w = a0 + d * j / k
            out.append((mid.x + r * math.cos(w), mid.y + r * math.sin(w)))
    clean = []
    for p in out:
        if not clean or math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 1e-5:
            clean.append(p)
    return clean


def rect(u0, u1, v0, v1, r=0.0):
    return [(u0, v0, r), (u1, v0, r), (u1, v1, r), (u0, v1, r)]


def slot(u0, u1, v0, v1, lean=0.0, r=None):
    """A slanted slot (vents, serrations): lean pushes the top forward."""
    r = min(u1 - u0, v1 - v0) * 0.3 if r is None else r
    return [(u0, v0, r), (u1, v0, r), (u1 + lean, v1, r), (u0 + lean, v1, r)]


def mirror_u(pts, at):
    return [(2 * at - p[0], *p[1:]) for p in reversed(pts)]


# ---------------------------------------------------------------- raw solids (bmesh)

def bm_slab(pts, w, x=0.0, seg=4):
    pts = fillet(pts, seg)
    bm = bmesh.new()
    lo = [bm.verts.new((x - w / 2, u, v)) for u, v in pts]
    hi = [bm.verts.new((x + w / 2, u, v)) for u, v in pts]
    bm.faces.new(lo)
    bm.faces.new(list(reversed(hi)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_lathe(prof, segs=24, closed=False):
    """prof: (t, r) along +y from the origin; closed: the outline is a loop (a hollow part)."""
    if LOW:
        segs = 8 if max(r for _, r in prof) > 0.012 else 6
        # a point of the outline stays only when dropping it would show
        k = 1
        while not closed and k < len(prof) - 1:
            (t0, r0), (t, r1), (t2, r2) = prof[k - 1], prof[k], prof[k + 1]
            flat = abs((r0 + (r2 - r0) * (t - t0) / (t2 - t0) if abs(t2 - t0) > 1e-6 else max(r0, r2)) - r1) < 0.0016
            if flat: prof = prof[:k] + prof[k + 1:]
            else: k += 1
    bm = bmesh.new()
    rings = []
    for t, r in prof:
        if r < 1e-6:
            rings.append([bm.verts.new((0, t, 0))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * (i + 0.5) / segs), t, r * math.sin(2 * math.pi * (i + 0.5) / segs))) for i in range(segs)])
    pairs = list(zip(rings, rings[1:]))
    if closed:
        pairs.append((rings[-1], rings[0]))
    for a, b in pairs:
        for i in range(segs):
            j = (i + 1) % segs
            if len(a) == 1 and len(b) == 1: continue
            if len(a) == 1: bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1: bm.faces.new((a[i], b[0], a[j]))
            else: bm.faces.new((a[i], b[i], b[j], a[j]))
    if not closed:
        if len(rings[0]) > 1: bm.faces.new(rings[0])
        if len(rings[-1]) > 1: bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def bm_gear(t0, t1, r, r_in, n):
    """A knurled knob along +y: n flat-topped teeth between radius r_in and r."""
    if LOW: return bm_lathe([(t0, r), (t1, r)], 18)
    pts = []
    for i in range(n):
        for k, q in ((0.0, r), (0.52, r), (0.64, r_in), (0.88, r_in)):
            w = 2 * math.pi * (i + k) / n
            pts.append((q * math.cos(w), q * math.sin(w)))
    bm = bmesh.new()
    lo = [bm.verts.new((x, t0, z)) for x, z in pts]; hi = [bm.verts.new((x, t1, z)) for x, z in pts]
    bm.faces.new(lo); bm.faces.new(list(reversed(hi)))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((lo[i], hi[i], hi[j], lo[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def aim(a, b):
    """The matrix that takes +y onto a -> b with the origin at a."""
    a, b = Vector(a), Vector(b)
    q = Vector((0, 1, 0)).rotation_difference((b - a).normalized())
    return Matrix.Translation(a) @ q.to_matrix().to_4x4()


def bm_loft(sections, n=20):
    """
    sections: dicts with at=(u, v), dir=(du, dv) the path's direction there, w across, h along the
    section's other axis, e the squareness (2 round, 4 boxy), x, and pinch.
    """
    if LOW: n = 8
    bm = bmesh.new()
    rings = []
    for s in sections:
        c = Vector((s.get('x', 0), s['at'][0], s['at'][1]))
        d = Vector((0, s['dir'][0], s['dir'][1])).normalized()
        side = Vector((1, 0, 0))
        up = side.cross(d)
        e = 2 / s.get('e', 2.6)
        ring = []
        for i in range(n):
            t = 2 * math.pi * (i + 0.5) / n
            ct, st = math.cos(t), math.sin(t)
            px = math.copysign(abs(ct) ** e, ct) * s['w'] / 2
            py = math.copysign(abs(st) ** e, st) * s['h'] / 2
            # pinch: narrower toward one edge (a teardrop section)
            px *= 1 - s.get('pinch', 0) * (py / s['h'] + 0.5)
            ring.append(bm.verts.new(c + side * px + up * py))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], b[i], b[j], a[j]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def spline(keys, steps):
    """Smooths a short list of loft sections into many (Catmull-Rom on every number)."""
    if LOW: steps = 1
    def vec(s): return [*s['at'], s['w'], s['h'], s.get('e', 2.6), s.get('pinch', 0), s.get('x', 0)]
    V = [np.array(vec(s), float) for s in keys]
    V = [2 * V[0] - V[1]] + V + [2 * V[-1] - V[-2]]
    out = []
    for i in range(1, len(V) - 2):
        for k in range(steps + (i == len(V) - 3)):
            t = k / steps
            p0, p1, p2, p3 = V[i - 1:i + 3]
            q = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
            dq = 0.5 * ((p2 - p0) + 2 * (2 * p0 - 5 * p1 + 4 * p2 - p3) * t + 3 * (3 * p1 - p0 - 3 * p2 + p3) * t * t)
            out.append(dict(at=(q[0], q[1]), dir=(dq[0], dq[1]), w=q[2], h=q[3], e=q[4], pinch=q[5], x=q[6]))
    return out


# ---------------------------------------------------------------- blender plumbing

def to_obj(bm, name='p'):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def evaluated(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    return bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)


def drop(ob):
    me = ob.data
    bpy.data.objects.remove(ob)
    if me.users == 0:
        bpy.data.meshes.remove(me)


def unhidden(g):
    """Drops the triangles nobody can ever see: those buried in another solid of the same part."""
    tri = g['pos'].reshape(-1, 3, 3)
    tree = BVHTree.FromPolygons([Vector(p) for p in g['pos']], [(i, i + 1, i + 2) for i in range(0, len(g['pos']), 3)])
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    k = np.arange(18); z = 1 - (k + 0.5) / 18; ph = k * 2.39996; r = np.sqrt(1 - z * z)
    hemi = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)
    keep = np.zeros(len(tri), bool)
    bary = np.array([[1, 1, 1], [8, 1, 1], [1, 8, 1], [1, 1, 8], [5, 5, 1], [1, 5, 5], [5, 1, 5]], float); bary /= bary.sum(1, keepdims=True)
    for i in range(len(tri)):
        n = Vector(fn[i])
        if n.length < 0.5: continue
        t = n.orthogonal().normalized(); bt = n.cross(t)
        for w in bary:
            o = Vector(w @ tri[i]) + n * 0.0002
            for h in hemi:
                d = t * h[0] + bt * h[1] + n * h[2]
                loc, hn, j, dist = tree.ray_cast(o, d)
                if loc is None or Vector(fn[j]).dot(d) < 0: keep[i] = True; break
            if keep[i]: break
    v = keep.repeat(3)
    return {k2: a[v] for k2, a in g.items()}


class Gun:
    def __init__(self, key):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        self.key = key
        self.parts = {}
        self.cur = 'body'
        self.points = {}
        self.meta = {}

    def to(self, bucket):
        self.cur = bucket
        return self

    def mark(self, name, pos, rx=0.0):
        """A frame for the game (game space), turned by rx about x."""
        self.points[name] = [round(v, 5) for v in (*pos, math.sin(rx / 2), 0, 0, math.cos(rx / 2))]

    # ---- finishing one solid: cuts, facets, rounding, and off to the bucket
    def solid(self, bm, m, shade=1.0, bevel=0.0012, seg=2, cuts=(), facets=(), mat=None, angle=28, mirror=False, smooth=None):
        """
        cuts: solids (bmesh) taken out. facets: planes ((x, u, v), (nx, nu, nv)) planed off, everything on
        the normal's side removed; a facet with x != 0 is applied on both sides. mirror: add the part's
        twin on the other side too. smooth: angle under which faces shade as one surface.
        """
        if LOW:
            bm.verts.ensure_lookup_table()
            co = [v.co for v in bm.verts]
            size = sorted(max(c[i] for c in co) - min(c[i] for c in co) for i in range(3))
            if size[1] < 0.010 or size[2] < 0.024 or (size[1] < 0.015 and size[2] < 0.034):
                bm.free()
                for c in cuts: c.free()
                return self
            bevel = 0
            small = [c for c in cuts if max(max(v.co.y for v in c.verts) - min(v.co.y for v in c.verts), max(v.co.z for v in c.verts) - min(v.co.z for v in c.verts)) < 0.034]
            cuts = [c for c in cuts if c not in small]
            for c in small: c.free()
        for p, nrm in facets:
            sides = [1, -1] if abs(nrm[0]) > EPS else [1]
            for s in sides:
                r = bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=(p[0] * s, p[1], p[2]), plane_no=(nrm[0] * s, nrm[1], nrm[2]), clear_outer=True, dist=1e-6)
                es = [e for e in r['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
                if es: bmesh.ops.edgeloop_fill(bm, edges=es)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        seg = min(seg, 2)   # hardened normals make two steps read as round
        ob = to_obj(bm)
        cutters = [to_obj(c, 'c') for c in cuts]
        for c in cutters:
            mod = ob.modifiers.new('cut', 'BOOLEAN')
            mod.object = c
            mod.operation = 'DIFFERENCE'
            mod.solver = 'EXACT'
        if cutters:
            me = evaluated(ob)
            old = ob.data
            ob.modifiers.clear()
            ob.data = me
            bpy.data.meshes.remove(old)
            for c in cutters: drop(c)
            b2 = bmesh.new(); b2.from_mesh(me)
            bmesh.ops.remove_doubles(b2, verts=b2.verts, dist=2e-5)
            bmesh.ops.dissolve_limit(b2, angle_limit=0.01, verts=b2.verts, edges=b2.edges)
            b2.to_mesh(me); b2.free()
        me = ob.data
        while len(me.materials) < 2: me.materials.append(None)
        me.polygons.foreach_set('material_index', [0] * len(me.polygons))
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
        if bevel > 0:
            mod = ob.modifiers.new('round', 'BEVEL')
            mod.width = bevel; mod.segments = seg; mod.limit_method = 'ANGLE'; mod.angle_limit = math.radians(angle)
            mod.use_clamp_overlap = True; mod.harden_normals = True; mod.material = 1; mod.miter_outer = 'MITER_ARC' if seg > 1 else 'MITER_SHARP'
            mod.profile = 0.5
        mod = ob.modifiers.new('tri', 'TRIANGULATE'); mod.ngon_method = 'BEAUTY'; mod.quad_method = 'BEAUTY'
        me = evaluated(ob)
        if bevel <= 0 or smooth:
            me.set_sharp_from_angle(angle=math.radians(smooth or angle))
        if mat is not None: me.transform(mat)
        drop(ob)
        self.take(me, m, shade)
        if mirror:
            me.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
            self.take(me, m, shade, flip=True)
        bpy.data.meshes.remove(me)
        return self

    def take(self, me, m, shade, flip=False, uv=None):
        me.calc_loop_triangles()
        nv = len(me.vertices); nl = len(me.loops); nt = len(me.loop_triangles)
        co = np.empty(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
        lv = np.empty(nl, int); me.loops.foreach_get('vertex_index', lv)
        cn = np.empty(nl * 3); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3)
        tl = np.empty(nt * 3, int); me.loop_triangles.foreach_get('loops', tl)
        tp = np.empty(nt, int); me.loop_triangles.foreach_get('polygon_index', tp)
        mi = np.empty(len(me.polygons), int); me.polygons.foreach_get('material_index', mi)
        # an edge's crest: vertices with only rounded-edge faces around them
        plain = np.zeros(nv, bool)
        loop_poly = np.empty(nl, int)
        for p in me.polygons: loop_poly[p.loop_start:p.loop_start + p.loop_total] = p.index
        plain[lv[mi[loop_poly] == 0]] = True
        if flip: tl = tl.reshape(-1, 3)[:, ::-1].reshape(-1)
        v = lv[tl]
        self.parts.setdefault(self.cur, []).append(dict(
            pos=co[v], nor=cn[tl], slot=np.full(len(v), SLOT[m]), shade=np.full(len(v), shade),
            edge=np.where(plain[v], 0.0, 1.0), uv=np.zeros((len(v), 2)) if uv is None else uv[tl]))

    # ---- shapes
    def slab(self, pts, w, m, shade=1.0, x=0.0, fs=4, **k):
        return self.solid(bm_slab(pts, w, x, fs), m, shade, **k)

    def plate(self, pts, half, t, m, shade=1.0, sides=(1, -1), fs=3, sink=0.0004, **k):
        """A thin plate lying on the side faces at x = ±half, standing t proud."""
        k.setdefault('bevel', min(0.0006, t * 0.45)); k.setdefault('seg', 1)
        for s in sides:
            self.slab(pts, t + sink, m, shade, x=s * (half + (t - sink) / 2), fs=fs, **k)
        return self

    def lathe(self, prof, m, shade=1.0, at=(0, 0, 0), to=None, segs=24, closed=False, **k):
        """prof (t, r) from `at` toward `to` (default: toward the muzzle); points are (x, u, v)."""
        mat = aim(at, to) if to is not None else Matrix.Translation(Vector(at))
        k.setdefault('bevel', 0.0008); k.setdefault('angle', 35)
        return self.solid(bm_lathe(prof, segs, closed), m, shade, mat=mat, **k)

    def rod(self, a, b, r, m, shade=1.0, segs=16, r1=None, **k):
        L = (Vector(b) - Vector(a)).length
        return self.lathe([(0, r), (L, r if r1 is None else r1)], m, shade, at=a, to=b, segs=segs, **k)

    def box(self, size, pos, m, shade=1.0, rot=(0, 0, 0), **k):
        """size and pos as (x, u, v)."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
        from mathutils import Euler
        k.setdefault('bevel', min(0.0012, min(size) * 0.25))
        return self.solid(bm, m, shade, mat=Matrix.Translation(Vector(pos)) @ Euler(rot).to_matrix().to_4x4(), **k)

    def loft(self, sections, m, shade=1.0, n=20, **k):
        k.setdefault('bevel', 0.0018); k.setdefault('angle', 50)
        return self.solid(bm_loft(sections, n), m, shade, **k)

    def flat(self, pts, x, m, shade=1.0, face=1, fs=4):
        """A flat face with no thickness at x, facing out: paint, stripes, glow lines."""
        q = fillet(pts, fs)
        bm = bmesh.new()
        f = bm.faces.new([bm.verts.new((x, u, v)) for u, v in q])
        if (f.normal.x if f.normal.length else 0) * face < 0 or not f.normal.length:
            f.normal_update()
            if f.normal.x * face < 0: f.normal_flip()
        return self.solid(bm, m, shade, bevel=0)

    def decal(self, name, x, u, v, h, m, shade=1.0):
        """
        A mark from the decal sheet on a side face at x (sign gives the side), h tall, its left end at u
        reading left to right for someone looking at that side. Marks go in their own part (decal), a
        hair off the skin.
        """
        from decals import SHEET
        u0, v0, u1, v1, asp = SHEET[name]
        x += math.copysign(0.00025, x)
        if LOW: return self
        w = h * asp
        s = 1 if x > 0 else -1
        bm = bmesh.new()
        # seen from the right side (+x), forward is to the right; from the left side it is to the left
        P = [(x, u, v), (x, u + s * w, v), (x, u + s * w, v + h), (x, u, v + h)]
        vs = [bm.verts.new(p) for p in P]
        f = bm.faces.new(vs)
        me = bpy.data.meshes.new('d')
        bm.normal_update(); bm.to_mesh(me); bm.free()
        for _ in range(2 - len(me.materials)): me.materials.append(None)
        uv = np.array([(u0, v1), (u1, v1), (u1, v0), (u0, v0)])
        nor = me.polygons[0].normal
        keep = nor.x * s > 0
        if not keep:
            me.flip_normals()
            order = [me.loops[i].vertex_index for i in range(4)]
            uv = uv[order]
        was, self.cur = self.cur, 'decal'
        self.take(me, m, shade, uv=uv)
        self.cur = was
        bpy.data.meshes.remove(me)
        return self

    # ---- stock details
    def rail(self, u0, u1, v, w=0.021, m='polymer', shade=1.0, x=0.0, pitch=0.0105, base=True):
        """A top rail: a dovetail base with crisp teeth. v is the top of the teeth."""
        hw = w / 2
        if base:
            self.slab([(u0, v - 0.0085), (u1, v - 0.0085), (u1 - 0.002, v - 0.003), (u0 + 0.002, v - 0.003)], w * 0.78, m, shade * 0.85, x=x, bevel=0.0008, seg=1)
        if LOW: return self.slab(rect(u0, u1, v - 0.006, v), w * 0.9, m, shade, x=x)
        n = int((u1 - u0 - 0.002) / pitch)
        off = ((u1 - u0) - (n * pitch - 0.0045)) / 2
        for i in range(n):
            a = u0 + off + i * pitch
            bm = bm_slab([(a, v - 0.0046), (a + 0.006, v - 0.0046), (a + 0.006, v), (a, v)], w, x)
            self.solid(bm, m, shade, bevel=0.0007, seg=1, facets=[((hw, 0, v - 0.0012), (1, 0, 1))] if x == 0 else [])
        return self

    def bolt(self, x, u, v, r, m='steel', shade=0.8, h=0.0012, hexa=True):
        """A socket head screw standing h proud of a side face at x."""
        s = 1 if x > 0 else -1
        cut = bm_lathe([(h * 0.35, r * 0.5), (h * 3, r * 0.5)], 6)
        self.solid(bm_lathe([(-0.0006, r), (h, r)], 10), m, shade, bevel=min(0.0004, h * 0.4), seg=1, angle=40,
                   cuts=[cut] if hexa else [], mat=aim((x, u, v), (x + s, u, v)))
        if hexa: self.solid(bm_lathe([(h * 0.3, r * 0.52), (h * 0.36, r * 0.52)], 6), 'polymer', 0.35, bevel=0, mat=aim((x, u, v), (x + s, u, v)))
        return self

    def ribs(self, u0, u1, n, v0, v1, half, t, m, shade=1.0, lean=0.0, duty=0.5, sides=(1, -1)):
        """Raised grip ribs on the side faces."""
        p = (u1 - u0) / n
        for i in range(n):
            a = u0 + i * p
            self.plate(slot(a, a + p * duty, v0, v1, lean, r=p * duty * 0.3), half, t, m, shade, sides=sides, fs=1, bevel=t * 0.45)
        return self

    # ---------------------------------------------------------------- finish: merge, occlusion, weld
    def finish(self, ao=True, rays=40, reach=0.09, apart=False):
        """apart: the parts are separate things that never share a place, so none shades another."""
        merged = {b: {k: np.concatenate([p[k] for p in ps]) for k in ps[0]} for b, ps in self.parts.items()}
        if ao:
            solid = [b for b in merged if b not in ('lens', 'decal')]
            def tree_of(bs):
                allp = np.concatenate([merged[b]['pos'] for b in bs])
                return BVHTree.FromPolygons([Vector(p) for p in allp], [(i, i + 1, i + 2) for i in range(0, len(allp), 3)])
            if not apart:
                for b in solid: merged[b] = unhidden(merged[b])
            whole = None if apart else tree_of(solid)
            z = np.sqrt(1 - (np.arange(rays) + 0.5) / rays); ph = np.arange(rays) * 2.39996
            r = np.sqrt(1 - z * z)
            hemi = np.stack([r * np.cos(ph), r * np.sin(ph), z], 1)
            for b in merged:
                g = merged[b]
                tree = tree_of([b]) if apart and b in solid else whole
                pos, nor = g['pos'], g['nor']
                # sample a little inside each triangle, so a corner under a neighbour doesn't go black
                cen = pos.reshape(-1, 3, 3).mean(1).repeat(3, 0)
                at = pos + (cen - pos) * 0.04
                key = np.round(np.concatenate([at * 4e3, nor * 8], 1)).astype(np.int64)
                _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
                inv = inv.reshape(-1)
                res = np.ones(len(first))
                if b not in ('lens', 'decal'):
                    for i, f in enumerate(first):
                        n = Vector(nor[f]).normalized()
                        t = n.orthogonal().normalized(); bt = n.cross(t)
                        o = Vector(at[f]) + n * 0.0007
                        s = 0.0
                        for h in hemi:
                            hit = tree.ray_cast(o, t * h[0] + bt * h[1] + n * h[2], reach)
                            if hit[0] is not None: s += 1 - (hit[3] / reach) ** 0.6
                        res[i] = 1 - s / rays
                g['ao'] = res[inv]
        out = {}
        for b, g in merged.items():
            # painted light: a little brighter toward the top of the gun, a little deeper below, as a painter would lay it in
            if b not in ('lens', 'decal'): g['shade'] = np.minimum(g['shade'] * (0.90 + 0.14 * np.clip((g['pos'][:, 2] + 0.09) / 0.14, 0, 1)), 1.99)
            pos = np.stack([g['pos'][:, 0], g['pos'][:, 2], -g['pos'][:, 1]], 1)
            nor = np.stack([g['nor'][:, 0], g['nor'][:, 2], -g['nor'][:, 1]], 1)
            nor /= np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9)
            aoq = np.round(np.clip(g.get('ao', np.ones(len(pos))), 0, 1) * 255)
            key = np.concatenate([np.round(pos * 4e4), np.round(nor * 60), g['slot'][:, None], np.round(g['shade'] * 126)[:, None], np.round(g['edge'])[:, None], np.round(aoq / 4)[:, None], np.round(g['uv'] * 4096)], 1).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            idx = inv.reshape(-1, 3)
            idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
            out[b] = dict(pos=pos[first].astype(np.float32), nor=nor[first].astype(np.float32), slot=g['slot'][first], shade=g['shade'][first],
                          edge=g['edge'][first], ao=aoq[first] / 255, uv=g['uv'][first].astype(np.float32), idx=idx.astype(np.uint32))
        return out
