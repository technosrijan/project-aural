"""Parts several guns share: grips, triggers, muzzles, optics."""
import math
import bpy
import numpy as np
import kit
from kit import bm_gear, bm_lathe, bm_loft, bm_slab, rect, slot, spline, aim, fillet
from mathutils import Matrix, Vector


def edges(hw, top, bot, ct=0.006, cb=0.005):
    """Facets that plane the long top and bottom corners off a slab-sided part."""
    f = []
    if ct: f.append(((hw - ct, 0, top), (1, 0, 1)))
    if cb: f.append(((hw - cb, 0, bot), (1, 0, -1)))
    return f


def grip(g, u, v, h=0.092, w=0.031, d=0.046, rake=0.24, m='grip', m2=None, swell=1.0):
    """A pistol grip lofted down its own raked line: palm swell, finger relief, a flared foot, ribbed side panels."""
    dirn = (-math.sin(rake), -math.cos(rake))
    at = lambda t, off=0.0: (u + dirn[0] * h * t + off, v + dirn[1] * h * t)
    k = [dict(at=at(-0.08), w=w * 0.92, h=d * 1.12, e=3.2, pinch=0.12), dict(at=at(0.14, -0.001), w=w * 0.88, h=d * 0.95, e=2.7, pinch=0.2),
         dict(at=at(0.42, -0.003), w=w * 1.04 * swell, h=d * 0.99, e=2.5, pinch=0.24), dict(at=at(0.72, -0.001), w=w * 0.97, h=d * 0.93, e=2.6, pinch=0.2),
         dict(at=at(0.94, 0.0), w=w * 1.0, h=d * 1.02, e=2.9, pinch=0.14), dict(at=at(1.0, 0.0), w=w * 1.0, h=d * 1.03, e=3.0, pinch=0.12)]
    g.loft(spline(k, 4), m, n=24, bevel=0.0016, seg=2)
    # a foot plate and raised, slanted ribs where the palm and fingers sit
    a, b = at(1.0), at(1.07)
    g.loft([dict(at=a, dir=dirn, w=w * 1.05, h=d * 1.08, e=3.0, pinch=0.12), dict(at=b, dir=dirn, w=w * 0.98, h=d * 1.02, e=3.0, pinch=0.12)], m2 or 'polymer', n=24, bevel=0.0012)
    for i in range(7):
        t = 0.24 + i * 0.085
        c = at(t, -0.002)
        half = w * (0.49 + 0.02 * math.sin(math.pi * t)) * swell
        g.box((half * 2, d * 0.5, 0.0032), (0, c[0], c[1]), m, 1.45, rot=(rake * 0.4 - 0.25, 0, 0), bevel=0.0009, seg=1)


def trigger(g, u, v, w=0.0115, guard=0.058, drop=0.03, m='polymer', accent='accent', open_back=0.0):
    """A trigger guard as one bent strap, and a curved trigger. u: the guard's back edge, v: its top."""
    t = 0.0045
    out = [(u, v), (u + guard, v), (u + guard, v - 0.006, 0.004), (u + guard - 0.012, v - drop, 0.012), (u + 0.004, v - drop, 0.006), (u - 0.004, v - drop + 0.006, 0.003), (u - 0.004, v)]
    inn = [(u + 0.002, v + 0.004), (u + guard - t, v + 0.004), (u + guard - t, v - 0.006, 0.003), (u + guard - 0.012 - t * 0.6, v - drop + t, 0.009), (u + 0.004, v - drop + t, 0.004)]
    g.slab(out, w, m, bevel=0.0014, cuts=[bm_slab(inn, w * 2)])
    a = u + guard * 0.42
    g.slab([(a - 0.002, v + 0.002), (a + 0.007, v + 0.002), (a + 0.0058, v - 0.009, 0.01), (a + 0.0085, v - 0.021, 0.0025), (a + 0.0045, v - 0.0225, 0.002), (a + 0.0005, v - 0.01, 0.01)], 0.0066, accent, bevel=0.0012)


def barrel(g, v, u0, steps, m='metal', segs=20):
    """steps: (length, radius) from u0 toward the muzzle."""
    p = [(0, steps[0][1])]
    t = 0
    for i, (L, r) in enumerate(steps):
        if i: p.append((t + abs(r - steps[i - 1][1]) * 0.6, r))
        t += L
        p.append((t, r))
    g.lathe(p, m, at=(0, u0, v), segs=segs, bevel=0.0006)
    return u0 + t


def brake(g, v, u, L=0.05, r=0.0145, m='polymer', shade=1.2, ports=3, segs=20, bore=0.0055, crown=True):
    """A muzzle device: a hollow sleeve with slanted side ports cut through and a crowned bore."""
    cuts = []
    for i in range(ports):
        a = L * 0.2 + i * (L * 0.62 / ports)      # cutters live in the sleeve's own space
        for s in (1, -1):
            cuts.append(bm_slab(slot(a, a + L * 0.34 / ports * 1.25, -r * 0.56, r * 0.56, 0.003, r=0.0012), r * 1.1, s * r * 1.0))
    prof = [(0, r * 0.82), (L * 0.06, r), (L * 0.94, r), (L, r * 0.86), (L, bore), (L * 0.1, bore), (L * 0.1, 0.0)]
    g.lathe(prof[:-1] + [(L * 0.1, 0)], m, shade, at=(0, u, v), segs=segs, cuts=cuts, bevel=0.0008)
    g.rod((0, u + L * 0.12, v), (0, u + L * 0.7, v), bore * 0.98, 'void', bevel=0)


def ring_sight(g, sy, u0, L, r_in, r_out, flare=1.25, m='polymer', shade=1.0, ribs=True, squareness=2.0, rim='grip', wide=None):
    """
    A hollow optic body from u0 (the eyepiece, toward the shooter) forward L. The inside flares, so
    from the eye the far rim sits just inside the near one and nothing narrows the view
    (wide: the inside's flare, when the wall is thinner at the far end).
    """
    wide = wide or flare
    if squareness <= 2.05:
        prof = [(0, r_in), (0.0, r_out), (L * 0.22, r_out), *([(L * 0.30, r_out * 0.93), (L * 0.52, r_out * 0.96)] if wide == flare else [(L * 0.30, r_out * 1.06), (L * 0.52, r_out * 1.15)]), (L * 0.68, r_out * flare * 0.97), (L * 0.98, r_out * flare), (L, r_out * flare * 0.985), (L, r_in * wide), (L * 0.05, r_in * 1.02)]
        g.lathe(prof, m, shade, at=(0, u0, sy), segs=40, closed=True, bevel=0.0011, angle=20)
        # rubber eyepiece ring, knurled
        g.lathe([(-0.0045, r_in * 1.02), (-0.0055, r_in * 1.12), (-0.0045, r_out * 1.01), (0.0075, r_out * 1.03), (0.0085, r_out * 0.98), (0.0085, r_in * 1.02)], rim, 1.0, at=(0, u0, sy), segs=40, closed=True, bevel=0.0008, angle=20)
        # the dark inside, so the wall reads as depth
        g.lathe([(0.001, r_in * 1.01), (L * 0.99, r_in * wide * 0.995), (L * 0.99, r_in * wide * 1.0), (0.001, r_in * 1.015)], 'void', at=(0, u0, sy), segs=40, closed=True, bevel=0)


def lens(g, sy, u, r, squash=1.0, sq=2.0, n=40):
    """The see-through glass, its own part: the game draws the reticle in it (render/sightGlass.ts). Its shade says round (1) or square-shouldered (0)."""
    import bmesh
    bm = bmesh.new()
    vs = []
    for i in range(n):
        t = 2 * math.pi * i / n
        c, s = math.cos(t), math.sin(t)
        vs.append(bm.verts.new((math.copysign(abs(c) ** (2 / sq), c) * r, u, sy + math.copysign(abs(s) ** (2 / sq), s) * r * squash)))
    f = bm.faces.new(vs); f.normal_update()
    if f.normal.y > 0: f.normal_flip()
    me = bpy.data.meshes.new('lens'); bm.normal_update(); bm.to_mesh(me); bm.free()
    for _ in range(2): me.materials.append(None)
    if kit.LOW: return
    # its place in the glass, 0..1 across, travels as the sheet coordinate
    uv = np.array([(me.vertices[l.vertex_index].co.x / r * 0.5 + 0.5, (me.vertices[l.vertex_index].co.z - sy) / (r * squash) * 0.5 + 0.5) for l in me.loops])
    was, g.cur = g.cur, 'lens'
    g.take(me, 'lens', 1.0 if sq < 2.5 else 0.0, uv=uv)
    g.cur = was


def turret(g, a, b, r, m='polymer', cap='accent', n=16):
    """An adjustment turret with a knurled cap."""
    L = (Vector(b) - Vector(a)).length
    g.lathe([(0, r * 1.12), (L * 0.35, r * 1.12), (L * 0.42, r * 0.9), (L * 0.5, r)], m, at=a, to=b, segs=20, bevel=0.0005)
    g.solid(bm_gear(L * 0.5, L, r * 1.04, r * 0.93, n), cap, mat=aim(a, b), bevel=0.0005, seg=1, angle=40)


def window(g, sy, u0, L, w, h, t=0.0032, e=3.4, flare=1.10, m='polymer', shade=1.0, glass=0.6, hood=0.0, lean=0.0):
    """
    An open reflex window: a rounded-square frame, hollow, a little wider in front than behind so
    its front edge stays hidden behind the near one, with glass in it. hood runs the top forward.
    """
    d = (1, 0)
    sec = lambda u, k, tt: dict(at=(u, sy), dir=d, w=w * k + 2 * tt, h=h * k + 2 * tt, e=e)
    out = bm_loft([sec(u0, 1, t), sec(u0 + L * 0.25, 1 + (flare - 1) * 0.2, t * 1.12), sec(u0 + L, flare, t)], 44)
    inn = bm_loft([sec(u0 - 0.01, 1 - (flare - 1) * 0.01 / L, 0), sec(u0 + L + 0.02, flare + (flare - 1) * 0.02 / L, 0)], 44)
    g.solid(out, m, shade, cuts=[inn], bevel=0.0009, seg=2, angle=35)
    if hood:
        top = sy + h * flare / 2 + t * 0.4
        g.slab([(u0 + L * 0.35, top), (u0 + L + hood, top + 0.0002), (u0 + L + hood - 0.003, top + t * 0.8, .001), (u0 + L * 0.35 + 0.002, top + t * 1.1, .002)], w * 0.86, m, shade * 1.05, bevel=0.0008)
    k = 1 + (flare - 1) * glass
    lens(g, sy, u0 + L * glass, w * k / 2 * 1.003, squash=h / w, sq=e, n=44)


def foot(g, u0, u1, v0, v1, w, m='polymer', shade=1.0, bolts=True, lever=True):
    """The clamp a sight stands on: v0 the rail's top, v1 the underside of the sight."""
    d = v1 - v0
    g.slab([(u0 - 0.003, v0 - 0.006), (u1 + 0.003, v0 - 0.006), (u1 + 0.003, v0 + d * 0.25, .002), (u1 - 0.004, v1, .003), (u0 + 0.004, v1, .003), (u0 - 0.003, v0 + d * 0.25, .002)], w, m, shade, bevel=0.0012)
    if bolts:
        for s in (1, -1): g.bolt(s * w / 2, (u0 + u1) / 2, v0 + d * 0.3, min(0.0040, d * 0.42 + 0.001), h=0.0014)
    if lever: g.slab([(u0 + 0.002, v0 - 0.004, .001), (u1 - 0.004, v0 - 0.0045, .002), (u1 - 0.004, v0 - 0.0005, .002), (u0 + 0.002, v0 - 0.001, .001)], 0.0026, 'accent', x=-(w / 2 + 0.0012), bevel=0.0006)


def aperture(g, sy, u, v0, r_in=0.0125, r_out=0.0152, m='polymer', w=0.024, wings=True):
    """A ghost-ring rear sight on a block."""
    g.slab([(u - 0.016, v0), (u + 0.016, v0), (u + 0.010, sy - r_out * 0.75, .002), (u - 0.009, sy - r_out * 0.75, .002)], w, m, 1.1, bevel=0.0012)
    g.lathe([(-0.0035, r_in), (-0.0035, r_out), (0.0035, r_out), (0.0035, r_in)], m, 1.0, at=(0, u, sy), segs=36, closed=True, bevel=0.0009, angle=30)
    for s in (1, -1): g.bolt(s * w / 2, u, v0 + 0.006, 0.0034, h=0.0012)


def post(g, sy, u, v0, m='polymer', glow='glow', w=0.0030, ears=0.0095, h_ear=0.004):
    """A front post with a lit tip whose top edge is the sight line, between two protective ears."""
    g.slab([(u - 0.012, v0), (u + 0.012, v0), (u + 0.006, v0 + (sy - v0) * 0.42, .003), (u - 0.007, v0 + (sy - v0) * 0.42, .003)], 0.017, m, 1.1, bevel=0.0011)
    g.slab([(u - 0.0022, v0 + 0.002), (u + 0.0022, v0 + 0.002), (u + 0.0016, sy), (u - 0.0016, sy)], w, m, 0.8, bevel=0.0003, seg=1)
    g.lathe([(-0.0002, w * 0.44), (0.001, w * 0.44)], glow, at=(0, u - 0.0028, sy - w * 0.5), segs=14, bevel=0)
    for s in (1, -1):
        g.slab([(u - 0.006, v0 + 0.004), (u + 0.006, v0 + 0.004), (u + 0.004, sy + h_ear, .0025), (u - 0.003, sy + h_ear, .0025)], 0.0022, m, 1.1, x=s * ears, bevel=0.0007)


def mag(g, line, w, d, m='polymer', shade=1.15, base='accent', ribs=4, window=None, foot_h=0.011, rounds='brass'):
    """
    A box magazine along a line of (u, v) points (a curve gives it its sweep), d deep front to back.
    window: (t0, t1) fractions of the length where a slot shows the rounds.
    """
    n = len(line)
    P = [Vector(p) for p in line]
    def frame(i):
        a, b = P[max(0, i - 1)], P[min(n - 1, i + 1)]
        t = (b - a).normalized(); return t, Vector((-t.y, t.x))
    def across(k): return [tuple(P[i] + frame(i)[1] * k) for i in range(n)]
    f = across(d / 2); r = across(-d / 2)
    if f[0][0] < r[0][0]: f, r = r, f
    out = [*r, *reversed(f)]
    cuts = []
    def at(t):
        x = t * (n - 1); i = min(n - 2, int(x)); return P[i].lerp(P[i + 1], x - i), frame(min(n - 1, round(x)))
    if window:
        A = [tuple(at(window[0] + (window[1] - window[0]) * k / 4)[0] + at(window[0] + (window[1] - window[0]) * k / 4)[1][1] * d * 0.17) for k in range(5)]
        B = [tuple(at(window[0] + (window[1] - window[0]) * k / 4)[0] - at(window[0] + (window[1] - window[0]) * k / 4)[1][1] * d * 0.17) for k in range(5)]
        for s in (1, -1): cuts.append(bm_slab([*A, *reversed(B)], w * 0.34, s * w / 2))
    g.slab(out, w, m, shade, bevel=0.0018, cuts=cuts, angle=25)
    if window and not kit.LOW:
        L = (P[-1] - P[0]).length * (window[1] - window[0]); k = max(3, int(L / 0.0105))
        for i in range(k):
            c, (t, nrm) = at(window[0] + (window[1] - window[0]) * (i + 0.5) / k)
            for s in (1, -1): g.rod((s * w * 0.345, *(c - nrm * d * 0.155)), (s * w * 0.345, *(c + nrm * d * 0.155)), 0.0040, rounds, segs=9, bevel=0)
    for i in range(ribs):
        c, (t, nrm) = at((window[1] if window else 0.35) + 0.05 + i * (0.93 - (window[1] if window else 0.35)) / max(1, ribs) * 0.8)
        g.box((w + 0.0016, d * 0.72, 0.0032), (0, c.x, c.y), m, shade * 1.25, rot=(math.atan2(nrm.y, nrm.x) if nrm.x > 0 else math.atan2(-nrm.y, -nrm.x), 0, 0), bevel=0.0008, seg=1)
    t, nrm = frame(n - 1)
    if nrm.x < 0: nrm = -nrm
    e = P[-1]
    g.slab([(*(e - nrm * (d / 2 + 0.002) - t * 0.003), .002), (*(e + nrm * (d / 2 + 0.003) - t * 0.003), .002), (*(e + nrm * (d / 2 + 0.004) + t * foot_h * 0.8), .004), (*(e - nrm * (d / 2 + 0.002) + t * foot_h), .004)], w + 0.005, base, bevel=0.0016)


def pad(g, u, v0, v1, w=0.046, t=0.018, m='grip'):
    """A ribbed rubber butt pad ending at u (its rear face), hollowed a little for the shoulder."""
    g.slab([(u, v0 + 0.004, .006), (u + t, v0, .002), (u + t, v1, .002), (u + 0.003, v1 - 0.002, .006), (u + 0.006, (v0 + v1) / 2, .06)], w, m, bevel=0.0024, facets=edges(w / 2, v1, v0, 0.007, 0.007))
    n = max(4, int((v1 - v0) / 0.0135))
    for i in range(n):
        v = v0 + 0.011 + i * (v1 - v0 - 0.02) / (n - 1)
        g.box((w * 0.8, 0.004, 0.0045), (0, u + 0.0025 + 0.0055 * math.sin(math.pi * i / (n - 1)), v), m, 1.5, bevel=0.0013, seg=1)


def port(g, x, u0, u1, v0, v1, bolt=True):
    """What shows in an ejection port: the bolt, in the action part. Cut the hole in the receiver yourself."""
    was = g.cur; g.to('action')
    s = 1 if x > 0 else -1
    g.slab(rect(u0 - 0.002, u1 + 0.002, v0 - 0.001, v1 + 0.001, .002), 0.0022, 'steel', x=x - s * 0.0036, bevel=0.0005)
    g.slab(rect(u0 + (u1 - u0) * 0.30, u0 + (u1 - u0) * 0.38, v0 - 0.001, v1 + 0.001, 0), 0.0028, 'steel', 0.6, x=x - s * 0.0034, bevel=0.0004)
    g.slab(rect(u0 + (u1 - u0) * 0.62, u0 + (u1 - u0) * 0.92, v0 + (v1 - v0) * 0.3, v0 + (v1 - v0) * 0.62, .001), 0.0028, 'steel', 0.75, x=x - s * 0.0034, bevel=0.0004)
    g.to(was)


def selector(g, hw, u, v, m='metal'):
    for s in (1, -1):
        g.rod((s * (hw - 0.001), u, v), (s * (hw + 0.0024), u, v), 0.0054, m, 1.1, bevel=0.0006)
        g.slab([(u - 0.013, v - 0.0021, .001), (u + 0.003, v - 0.0033, .002), (u + 0.003, v + 0.0033, .002), (u - 0.013, v + 0.0013, .001)], 0.0030, 'accent', x=s * (hw + 0.0034), bevel=0.0008)


def scope(g, sy, u0, u1, r=0.0148, r_eye=0.0200, r_obj=0.0235, m='polymer', shade=1.15, m2='paintA', rings=(0.3, 0.68), v0=0.045, ring_m='polymer'):
    """A telescopic sight, u0 (eyepiece) to u1 (objective): bells, a power ring with a throw lever, three turrets, two ring mounts, coated lenses."""
    L = u1 - u0
    g.lathe([(0.009, r_eye * 0.80), (0, r_eye * 0.86), (0, r_eye), (L * 0.13, r_eye * 1.02), (L * 0.20, r), (L * 0.70, r), (L * 0.80, r_obj * 0.98), (L * 0.985, r_obj), (L, r_obj * 0.97), (L, r_obj * 0.88), (L - 0.012, r_obj * 0.82)], m, shade, at=(0, u0, sy), segs=36, bevel=0.0010, angle=18)
    # rubber eye cup, power ring, objective ring
    g.lathe([(0.009, r_eye * 0.80), (-0.006, r_eye * 0.86), (-0.007, r_eye * 1.0), (0.010, r_eye * 1.07), (0.012, r_eye * 0.98)], 'grip', at=(0, u0, sy), segs=36, bevel=0.0010, angle=25)
    g.solid(bm_gear(L * 0.215, L * 0.255, r * 1.22, r * 1.14, 22), m2, mat=Matrix.Translation((0, u0, sy)), bevel=0.0005, seg=1, angle=40)
    g.box((0.0075, L * 0.035, 0.012), (-r * 1.35, u0 + L * 0.235, sy + r * 0.55), m2, 1.0, rot=(0, -0.9, 0), bevel=0.0015)
    g.lathe([(0, r_obj * 1.045), (L * 0.05, r_obj * 1.045)], m2, at=(0, u0 + L * 0.905, sy), segs=36, bevel=0.0009)
    # lenses: dark, coated, domed glass set back inside each end, lighter toward the lower rim like a real coating
    for u, rr, s in ((u0 + 0.0065, r_eye * 0.83, 1), (u1 - 0.0075, r_obj * 0.85, -1)):
        g.lathe([(-s * 0.0034 * (1 - (q / 6) ** 2), rr * q / 6) for q in (0.8, 2.6, 4.4, 6)], 'lens', at=(0, u, sy), segs=28, bevel=0, angle=80)
    c = u0 + L * 0.47
    g.lathe([(-L * 0.055, r * 1.0), (-L * 0.05, r * 1.16), (L * 0.05, r * 1.16), (L * 0.055, r * 1.0)], m, shade, at=(0, c, sy), segs=36, bevel=0.0010)
    turret(g, (0, c, sy + r * 1.0), (0, c, sy + r * 1.0 + 0.0175), 0.0098, m, m2)
    turret(g, (r * 1.0, c, sy), (r * 1.0 + 0.0150, c, sy), 0.0092, m, m2)
    turret(g, (-r * 1.0, c, sy), (-r * 1.0 - 0.0110, c, sy), 0.0092, m, m)
    for t in rings:
        u = u0 + L * t
        g.lathe([(-0.008, r * 0.99), (-0.008, r * 1.24), (0.008, r * 1.24), (0.008, r * 0.99)], ring_m, 0.9, at=(0, u, sy), segs=32, closed=True, bevel=0.0010, angle=30)
        g.slab([(u - 0.012, v0 - 0.004), (u + 0.012, v0 - 0.004), (u + 0.008, sy - r * 1.05, .002), (u - 0.008, sy - r * 1.05, .002)], 0.020, ring_m, 0.9, bevel=0.0012)
        for s in (1, -1):
            g.box((0.008, 0.016, 0.0065), (s * r * 1.24, u, sy), ring_m, 0.9, bevel=0.0011)
            g.bolt(s * 0.010, u, v0 + 0.002, 0.0036, h=0.0014)


def thumbstock(g, pts, hole, w, m, cham=(0.010, 0.007), top=0.04, bot=-0.09, bevel=0.0024):
    """A one-piece stock with a window through it."""
    g.slab(pts, w, m, bevel=bevel, seg=3, facets=edges(w / 2, top, bot, *cham), cuts=[bm_slab(h, 0.1) for h in hole])


def bipod(g, u, v, L=0.17, m='metal', x=0.016):
    """Folded bipod legs under the fore-end, feet toward the shooter."""
    g.slab([(u - 0.012, v), (u + 0.016, v), (u + 0.012, v - 0.016, .004), (u - 0.008, v - 0.016, .004)], 0.036, 'polymer', 1.1, bevel=0.0014)
    for s in (1, -1):
        g.rod((s * x, u, v - 0.011), (s * x, u - L * 0.62, v - 0.013), 0.0052, m, segs=12, bevel=0.0008)
        g.rod((s * x, u - L * 0.55, v - 0.013), (s * x, u - L, v - 0.0135), 0.0038, m, 1.2, segs=10, bevel=0.0006)
        g.rod((s * x, u - L * 0.60, v - 0.013), (s * x, u - L * 0.54, v - 0.013), 0.0064, 'accent', segs=14, bevel=0.0008)
        g.box((0.010, 0.020, 0.009), (s * x, u - L, v - 0.0135), 'grip', bevel=0.002)
