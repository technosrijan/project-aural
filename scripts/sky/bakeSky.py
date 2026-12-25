#!/usr/bin/env python3
"""
Paints each map's sky, clouds and far scenery into one wide picture (src/world/sky/sky-<map>.webp):
all the way round across, and from 18 degrees under the horizon to straight up, with most of the
rows spent near the horizon (see skyV in src/render/sky.ts). Needs numpy and Pillow.

  python3 scripts/sky/bakeSky.py [map ...] [--preview out.jpg]
"""
import math, os, sys
import numpy as np
from PIL import Image, ImageFilter

W, H, SS = 4096, 768, 1
EL0, EL1, POW = -18.0, 90.0, 0.62
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')

def lin(h):
    c = np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255]) / 255.0
    return np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): return np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a + (b - a) * t

def noise(rng, x, y, n, px=0):
    """smooth value noise on an n x n lattice; px: repeat across x after this many cells"""
    L = rng.random((n, n)); xi = np.floor(x).astype(int); yi = np.floor(y).astype(int); fx = x - xi; fy = y - yi
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    wx = (lambda i: i % px) if px else (lambda i: i % n)
    a = L[yi % n, wx(xi)]; b = L[yi % n, wx(xi + 1)]; c = L[(yi + 1) % n, wx(xi)]; d = L[(yi + 1) % n, wx(xi + 1)]
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy
def fbm(seed, x, y, o, n=256, px=0, gain=0.5):
    s = np.zeros(np.broadcast(x, y).shape); a, t = 1.0, 0.0
    for k in range(o): s += a * noise(np.random.default_rng(seed + k), x * 2 ** k, y * 2 ** k, n, px * 2 ** k); t += a; a *= gain
    return s / t
def ridged(seed, x, y, o, gain=0.5):
    s = np.zeros(np.broadcast(x, y).shape); a, t, w = 1.0, 0.0, 1.0
    for k in range(o):
        r = 1 - np.abs(noise(np.random.default_rng(seed + k), x * 2 ** k + 17.3 * k, y * 2 ** k + 9.1 * k, 512) * 2 - 1); r = r * r * w
        s += a * r; t += a; a *= gain; w = np.clip(r * 1.6, 0, 1)
    return s / t

# every map: sky colours, sun, clouds, and what stands on the horizon
M = {
 'piazza': dict(sun=(0.6, 0.62, 0.42), zen=0x2f7fe0, mid=0x7fbdf2, hor=0xe2f0f6, glow=0xfff0cc, cloud=0xffffff, shade=0xa9c1e2, cover=0.62, big=1.0, seed=11, land='hills', near=0x6f9a5c, rock=0x8fa38a, haze=0xc9deef),
 'bazaar': dict(sun=(-0.72, 0.45, 0.22), zen=0x4a78c4, mid=0xa8bfdc, hor=0xffdcae, glow=0xffb866, cloud=0xfff0da, shade=0xb59ab0, cover=0.4, big=0.8, seed=23, land='desert', near=0xcf9a66, rock=0xc08458, haze=0xf4cfa6),
 'relay': dict(sun=(-0.78, 0.24, 0.34), zen=0x2a3580, mid=0x8a63ac, hor=0xffae86, glow=0xff9a62, cloud=0xffb59a, shade=0x7a5a96, cover=0.7, big=1.1, seed=37, land='city', near=0x3c3a68, rock=0x4a4678, haze=0xd08aa0),
 'kora': dict(sun=(0.62, 0.4, -0.55), zen=0x2f6cc0, mid=0x8fbbe6, hor=0xfde6cc, glow=0xffd596, cloud=0xfff4e4, shade=0x9fb0d6, cover=0.5, big=0.8, seed=41, land='peaks', near=0x5d6f86, rock=0x6d7d98, haze=0xd3dcec),
 'cayo': dict(sun=(0.28, 0.9, 0.32), zen=0x0f6fd0, mid=0x55b4ee, hor=0xd3f1f8, glow=0xfff6da, cloud=0xffffff, shade=0x9cc6e6, cover=0.7, big=1.15, seed=53, land='islands', near=0x3f8a55, rock=0x5f9a72, haze=0xbfe4f0),
 'hanabi': dict(sun=(0.42, 0.62, -0.36), zen=0x0b1444, mid=0x2c3480, hor=0xd8748a, glow=0xc8d4ff, cloud=0x8a78b8, shade=0x2c2c66, cover=0.5, big=0.9, seed=67, land='nighthills', near=0x141a3c, rock=0x1c2450, haze=0x5c4a80, night=1),
 'jantar': dict(sun=(0.7071, 0.6290, 0.3239), zen=0x2f74cc, mid=0x8dbde8, hor=0xfbe6cc, glow=0xffe2ae, cloud=0xfff6ea, shade=0xb7b6d2, cover=0.42, big=0.9, seed=83, land='hills', near=0x8c8a58, rock=0xa98a68, haze=0xefdcc6),
 'taj': dict(sun=(0.6409, 0.5000, 0.5824), zen=0x4f8ad6, mid=0xa9c6ee, hor=0xffdccb, glow=0xffd0a0, cloud=0xfff0ec, shade=0xc0b4d8, cover=0.34, big=0.8, seed=97, land='plain', near=0x55704c, rock=0xb98a74, haze=0xf6dcd6),
}

def paint(name):
    C = M[name]; rng = np.random.default_rng(C['seed'])
    u = (np.arange(W) + 0.5) / W; az = u * 2 * np.pi                       # azimuth: atan2(x, z) style, see sky.ts
    v = (np.arange(H) + 0.5) / H                                            # 0 at the bottom row
    el = np.radians(EL0 + (EL1 - EL0) * np.where(v < V0, V0R(v), V1R(v)))
    AZ, EL = np.meshgrid(az, el); ce = np.cos(EL)
    D = np.stack([np.sin(AZ) * ce, np.sin(EL), np.cos(AZ) * ce], -1)
    S = np.array(C['sun'], float); S /= np.linalg.norm(S)
    zen, mid, hor, glow, haze = (lin(C[k]) for k in ('zen', 'mid', 'hor', 'glow', 'haze'))
    h = np.clip(D[..., 1], 0, 1)[..., None]
    col = np.where(h < 0.32, mix(hor, mid, sst(0, 0.32, h) ** 0.8), mix(mid, zen, sst(0.25, 0.95, h)))
    s = np.clip(D @ S, 0, 1)[..., None]
    night = C.get('night', 0)
    if not night:
        col = col + glow * (s ** 8 * 0.16 + s ** 60 * 0.35)
        col = mix(col, glow * 1.02, (s ** 3) * (1 - h) ** 4 * 0.45)
        col = mix(col, np.array([1.25, 1.2, 1.08]), sst(0.9990, 0.9996, s))
    else:
        col = col + glow * (s ** 60 * 0.10 + s ** 700 * 0.35)
        moon = sst(0.99935, 0.9995, s); crater = fbm(5, AZ * 60, EL * 60, 3)[..., None]
        col = mix(col, np.array([0.95, 0.96, 1.0]) * (0.75 + 0.45 * crater), moon)
        st = np.random.default_rng(99); n = 2600; a = st.random(n) * 2 * np.pi; e = np.arcsin(st.random(n) ** 0.8)
        X = (a / (2 * np.pi) * W).astype(int) % W; Y = np.clip((V_OF(np.degrees(e)) * H).astype(int), 0, H - 1)
        b = st.random(n) ** 5 * 0.9 + 0.12; t = sst(0.08, 0.4, np.sin(e))
        for dx, dy, k in ((0, 0, 1), (1, 0, .35), (0, 1, .35), (-1, 0, .35), (0, -1, .35)):
            np.add.at(col, (np.clip(Y + dy, 0, H - 1), (X + dx) % W), (np.stack([np.ones(n), np.ones(n) * .97, np.ones(n)], -1) * (b * t * k)[:, None]))
    # ---- thin high cloud: long brushed streaks
    q = D[..., 1] + 0.12; px, pz = D[..., 0] / q, D[..., 2] / q
    wx = fbm(C['seed'] + 300, px * 0.8 + 50, pz * 0.8 + 50, 3) * 1.6
    ci = fbm(C['seed'] + 310, px * 0.55 + wx + 60, pz * 2.2 + wx * 0.5 + 60, 5)
    ci = sst(0.52, 0.86, ci) * sst(0.05, 0.3, D[..., 1]) * (0.5 if not night else 0.3)
    col = mix(col, mix(lin(C['cloud']), glow, 0.25) * (0.98 if not night else 0.35), ci[..., None])
    # ---- heaped clouds: each a pile of soft balls with a flat foot, lit in the round by the sun
    A = np.zeros((H, W)); RGB = np.zeros((H, W, 3))
    lit, shade = lin(C['cloud']), lin(C['shade'])
    n = int(26 * C['cover'])
    clouds = []
    for i in range(n):
        band = rng.random(); e0 = 4 + 7 * band ** 1.3 + (14 * rng.random() if rng.random() < 0.35 else 0)
        size = (3.4 + 6.5 * rng.random() ** 1.5) * C['big'] * (0.7 + e0 / 16)
        clouds.append((e0, i / n * 360 + rng.random() * 360 / n * 1.6, size))
    for e0, a0, size in sorted(clouds):
        balls = []
        w = size * (1.6 + rng.random() * 1.3); m = int(16 + 20 * size / 8)
        for k in range(m):
            t = rng.random() * 2 - 1; prof = max(0.0, 1 - abs(t) ** 1.7); r = size * (0.17 + 0.23 * rng.random()) * (0.45 + 0.75 * prof)
            y = rng.random() ** 0.8 * prof * size * 0.85
            balls.append((t * w, y, (rng.random() - 0.5) * size * 0.6, r))
        x0, x1 = a0 - w - size, a0 + w + size; y1 = e0 + size * 1.9
        rows = np.where((np.degrees(el) > e0 - size * 0.25) & (np.degrees(el) < y1))[0]
        if not len(rows): continue
        r0, r1 = rows[0], rows[-1] + 1
        cols = np.arange(int(x0 / 360 * W), int(x1 / 360 * W)); ca = (cols + 0.5) / W * 360
        ye = np.degrees(el[r0:r1])[:, None]; k0 = math.cos(math.radians(e0 + size * .4))
        gx = (ca - a0)[None, :] * k0; gy = ye - e0
        # ragged billows: the ball field is bent by noise
        sc = 2.2 / size
        bx = gx + (fbm(C['seed'] + 41, gx * sc * 2 + 90 + a0, gy * sc * 2 + 90, 4) - 0.5) * size * 0.34
        by = gy + (fbm(C['seed'] + 51, gx * sc * 2 + 40 + a0, gy * sc * 2 + 70, 4) - 0.5) * size * 0.34
        Z = np.full(gx.shape[:1] + gx.shape[1:], -1e3) * np.ones_like(bx); NX = np.zeros_like(bx); NY = np.zeros_like(bx); NZ = np.zeros_like(bx); cov = np.zeros_like(bx)
        acc = np.full_like(bx, 1e-6)
        for cx, cy, cz, r in balls:
            d2 = ((bx - cx) ** 2 + (by - cy) ** 2) / (r * r); inn = d2 < 1
            z = np.sqrt(np.clip(1 - d2, 0, 1))
            wz = np.where(inn, np.exp(np.clip((z * r + cz) / size * 9, -30, 30)), 0)
            NX += wz * (bx - cx) / r; NY += wz * (by - cy) / r; NZ += wz * z; acc += wz
            cov = np.maximum(cov, sst(0.0, 0.32, 1 - np.sqrt(d2)))
        N = np.stack([NX, NY, NZ], -1) / acc[..., None]; N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-6
        # a level foot, fading into haze
        cov = cov * sst(-size * 0.02, size * 0.11, gy + (fbm(C['seed'] + 61, gx * sc * 1.5 + 30 + a0, gy * 0 + 3.3, 3) - 0.5) * size * 0.16)
        a = math.radians(a0); e = math.radians(e0 + size * .5)
        right = np.array([math.cos(a), 0, -math.sin(a)]); fwd = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]); up = np.cross(fwd, right) * 1.0
        if up[1] < 0: up = -up
        Ls = np.array([S @ right, S @ up, -(S @ fwd)])
        nl = np.clip(N @ Ls, -1, 1); top = np.clip(gy / (size * 1.0), 0, 1)
        k = sst(-0.25, 0.75, nl) * 0.72 + top * 0.32
        c = mix(shade * (0.9 if not night else 0.8), lit * 1.02, np.clip(k, 0, 1)[..., None])
        # the sun behind a cloud lights its rim
        back = max(0.0, S @ fwd); rim = (1 - sst(0.25, 0.9, cov)) * back ** 4
        c = c + glow * rim[..., None] * 0.6
        # further off, more of the horizon's haze
        c = mix(c, mix(hor, mid, 0.25), np.clip(0.55 - e0 * 0.035, 0.05, 0.55) + 0.3 * (1 - top[..., None]) * 0.6)
        ii = cols % W; al = cov[..., None] * (0.97 if not night else 0.85)
        col[np.ix_(np.arange(r0, r1), ii)] = mix(col[np.ix_(np.arange(r0, r1), ii)], c, al)
    land(name, C, col, az, el, S, haze, glow)
    # a last soft veil right on the horizon
    veil = np.exp(-((np.degrees(EL) - 0.0) / 2.2) ** 2)[..., None] * (0.12 if C['land'] in ('hills', 'islands') else 0.35)
    col = mix(col, haze, veil)
    # below the horizon: haze, so nothing under it ever shows an edge
    col = mix(col, haze * 0.97, sst(1.6, -1.2, np.degrees(EL))[..., None])
    return np.clip(col / 1.25, 0, 1)

def land(name, C, col, az, el, S, haze, glow):
    """the far country, drawn from a height map by walking out from the eye along every direction"""
    kind = C['land']; ed = np.degrees(el)
    if kind == 'city': return city(C, col, az, ed, haze)
    if kind == 'plain': return plain(C, col, ed, haze, glow)
    near, rock = lin(C['near']), lin(C['rock'])
    P = dict(hills=(1.2, 14, 0.95, 0), desert=(1.5, 16, 0.55, 0), peaks=(5.0, 34, 7.4, 1), islands=(1.6, 15, 0.75, 0), nighthills=(1.2, 12, 1.05, 0))[kind]
    d = np.geomspace(P[0], P[1], 700); X = np.sin(az)[:, None] * d; Z = np.cos(az)[:, None] * d
    f = 0.42 if kind == 'peaks' else 0.5
    rg = np.random.default_rng(C['seed']); PEAKS = []
    for i in range(26):
        t = (i + rg.random() * 0.8) / 26 * 2 * math.pi; r = 13 + 15 * rg.random(); H_ = (2.2 + 4.0 * rg.random() ** 1.6) * (0.55 + r / 42)
        PEAKS.append((math.sin(t) * r, math.cos(t) * r, H_, H_ * (1.25 + 0.45 * rg.random())))
    def hgt(X, Z):
        a, b = X * f + 100, Z * f + 100
        if kind == 'peaks':
            # broad pyramids with bent ridges, broken by finer rock the higher they stand
            wx = X + (fbm(C['seed'] + 3, X * 0.22 + 60, Z * 0.22 + 60, 5) - 0.5) * 7; wz = Z + (fbm(C['seed'] + 4, X * 0.22 + 20, Z * 0.22 + 90, 5) - 0.5) * 7
            g = np.zeros_like(X)
            for px, pz, H_, R_ in PEAKS:
                ex, ez = wx - px, wz - pz; r = np.hypot(ex, ez); t = np.arctan2(ez, ex)
                g = np.maximum(g, H_ * (1 - r / R_ * (1 + 0.16 * np.abs(np.sin(t * 2.5 + px)))))
            r2 = ridged(C['seed'] + 6, X * 0.55 + 50, Z * 0.55 + 50, 5, 0.42)
            return np.maximum(0, g) * (0.80 + 0.30 * r2) + 0.25 * r2
        m = fbm(C['seed'], a, b, 7, gain=0.47); r = ridged(C['seed'] + 5, a * 0.8, b * 0.8, 6)
        if kind == 'desert':
            t = mix(m, r, 0.25); mesa = sst(0.52, 0.56, t) * 0.35 + sst(0.62, 0.65, t) * 0.3
            return (t * 0.5 + mesa) * P[2] * sst(P[0], P[0] * 2, np.hypot(X, Z))
        if kind == 'islands':
            return np.maximum(0, mix(m, r, 0.4) - 0.47) * 3.2 * P[2] * sst(P[0], P[0] * 1.5, np.hypot(X, Z)) - 0.012
        if kind == 'hills':
            # rounded shoulders cut by gullies, so each hill has a lit side and a shaded one
            return np.maximum(0.02, mix(m, r, 0.35) - 0.2 + (ridged(C['seed'] + 9, X * 1.5 + 40, Z * 1.5 + 40, 4, 0.45) - 0.45) * 0.2) * P[2] * 1.5 * sst(P[0], P[0] * 2.2, np.hypot(X, Z))
        return np.maximum(0.02, mix(m, r, 0.35) - 0.2) * P[2] * 1.5 * sst(P[0], P[0] * 2.2, np.hypot(X, Z))
    h = hgt(X, Z); e = 0.012
    nx = (h - hgt(X + e, Z)) / e; nz = (h - hgt(X, Z + e)) / e; l = np.sqrt(nx * nx + nz * nz + 1)
    ndl = np.clip((nx * S[0] + S[1] + nz * S[2]) / l, 0, 1)
    ang = np.degrees(np.arctan2(h - 0.03, d)); cm = np.maximum.accumulate(ang, 1)
    steep = 1 - 1 / l
    n2 = fbm(C['seed'] + 70, X * 6 + 80, Z * 6 + 80, 4)
    lum = 0.42 + 0.75 * ndl
    sunc = mix(np.ones(3), glow, 0.55)
    def painted():
        """country painted in flat shapes with clean edges: meadow, darker woods in clumps, bare rock where it's steep"""
        grove = fbm(C['seed'] + 81, X * 7 + 70, Z * 7 + 70, 4, gain=0.62)
        field = fbm(C['seed'] + 91, X * 1.7 + 20, Z * 1.7 + 20, 2)
        g = mix(near * 1.12, near * np.array([1.38, 1.22, 0.92]), sst(0.5, 0.53, field)[..., None])
        g = mix(g, near * np.array([0.5, 0.64, 0.56]), sst(0.545, 0.565, grove)[..., None])
        return mix(g, rock * 1.05, sst(0.46, 0.54, steep + (grove - 0.5) * 0.35)[..., None])
    def light():
        """a lit side and a cool shaded side, with little between them"""
        k = sst(0.42, 0.72, ndl)[..., None]
        return mix(np.array([0.42, 0.52, 0.72]), sunc * 1.12, k)
    if kind == 'peaks':
        snow = sst(0.10, 0.34, h / P[2] * 1.5 + (n2 - 0.5) * 0.22 - steep * 0.16)
        base = mix(rock * 0.75, np.array([0.86, 0.90, 0.97]), snow[..., None])
        c = base * (np.array([0.42, 0.52, 0.78]) * 0.85 + sunc * (sst(0.12, 0.6, ndl) * 0.95)[..., None])
        hz = 1 - np.exp(-(d / 30) ** 1.3); low = np.exp(-h / 0.7) * 0.8
        c = mix(c, haze, np.clip(hz[None, :] * 0.8 + low, 0, 1)[..., None])
    elif kind == 'desert':
        c = mix(near, rock, sst(0.1, 0.5, steep)[..., None]) * (0.85 + 0.3 * n2)[..., None] * (lum[..., None] * sunc)
        c = mix(c, haze, (np.clip(1 - np.exp(-(d / 7) ** 1.2), 0, 0.93))[None, :, None])
    elif kind == 'islands':
        beach = sst(0.03, 0.0, h)[..., None]
        c = mix(painted(), np.array([0.86, 0.78, 0.6]), beach) * light()
        c = mix(c, haze, (np.clip(1 - np.exp(-(d / 12) ** 1.4), 0, 0.82))[None, :, None])
    elif kind == 'hills':
        c = painted() * light()
        c = mix(c, haze, (np.clip(1 - np.exp(-(d / 9.5) ** 1.5), 0, 0.84))[None, :, None])
    else:
        c = mix(near, rock, sst(0.2, 0.6, steep)[..., None]) * (0.75 + 0.5 * n2)[..., None] * ((lum if not C.get('night') else 0.5 + 0.5 * ndl)[..., None]) * (sunc if not C.get('night') else 1)
        c = mix(c, haze, (np.clip(1 - np.exp(-(d / (5.5 if not C.get('night') else 9)) ** 1.15), 0, 0.92))[None, :, None])
    rows = np.where((ed > -6) & (ed < cm.max() + 0.2))[0]
    for i in range(W):
        k = np.searchsorted(cm[i], ed[rows]); hit = (k < len(d)) & (h[i, np.minimum(k, len(d) - 1)] > (-0.005 if kind == 'islands' else -1))
        top = cm[i, -1]; al = np.clip((top - ed[rows]) / 0.05 + 0.5, 0, 1) * hit
        col[rows, i] = mix(col[rows, i], c[i, np.minimum(k, len(d) - 1)], al[:, None])

def city(C, col, az, ed, haze):
    """layers of tower blocks with lit windows, paler the further off"""
    rng = np.random.default_rng(C['seed']); deg = np.degrees(az)
    for layer in range(5):
        far = 1 - layer / 4; tone = mix(lin(C['near']), haze, 0.25 + 0.6 * far)
        a = 0.0
        while a < 360:
            w = (1.4 + rng.random() * 3.2) * (1.35 - far * 0.6); hgt = (2.0 + rng.random() ** 2 * 9.5) * (0.65 + 0.5 * (1 - far)) * (0.6 + 0.8 * abs(math.sin(a * 0.035 + layer)))
            i0, i1 = int(a / 360 * W), min(W, int((a + w) / 360 * W)); rows = np.where((ed > -8) & (ed < hgt))[0]
            if i1 > i0 and len(rows):
                g = np.clip(ed[rows] / max(hgt, 1e-3), 0, 1)[:, None, None]
                block = np.broadcast_to(tone * (0.82 + 0.2 * rng.random()), (len(rows), i1 - i0, 3)) * (0.9 + 0.25 * g)
                block = mix(block, haze, (1 - g) * 0.25)
                # the side toward the low sun is warm
                side = max(1, int((i1 - i0) * 0.3)); block = np.array(block); block[:, -side:] = mix(block[:, -side:], lin(0xff9a78), 0.28 * (1 - 0.5 * far))
                # windows: rows and columns, some on
                fl = np.floor(ed[rows] / 0.34).astype(int); fr = (ed[rows] / 0.34) % 1; cl = np.floor((np.arange(i1 - i0)) / 5).astype(int); cr = np.arange(i1 - i0) % 5
                on = rng.random((fl.max() + 30, cl.max() + 2)) < 0.34
                lit = on[fl + 24][:, cl] * ((fr > 0.3) & (fr < 0.75))[:, None] * ((cr > 0) & (cr < 4))[None, :]
                wc = lin(0xffd9a0) if rng.random() < 0.75 else lin(0x9ff0ff)
                block = mix(block, wc * 1.1, (lit * (0.75 - 0.5 * far))[..., None])
                col[np.ix_(rows, np.arange(i0, i1))] = block
            a += w * (0.75 + rng.random() * 0.5)

def plain(C, col, ed, haze, glow):
    """a river plain, dead flat: one line of trees behind another, paler the further off, with low roofs, a water tower and palms among them, and morning mist along the ground"""
    rng = np.random.default_rng(C['seed']); near, brick = lin(C['near']), lin(C['rock']); deg = (np.arange(W) + 0.5) / W * 360
    gone = lambda a: np.abs((deg - a + 180) % 360 - 180)                     # degrees round from a
    rows = np.where((ed > -8) & (ed < 4))[0]; e = ed[rows][:, None]
    # the fields between here and the trees: long flat strips, narrower the further off, fading into the mist
    d = np.clip(-e, 0, 8); strip = np.sin(24 / (d + 0.35) + 0.6 * np.sin(np.radians(deg * 5))[None]) * np.sin(np.radians(deg * 3) + 7 / (d + 0.5)); green = mix(near * 1.5, brick * 1.3, np.clip(0.3 + 0.3 * strip, 0, 1)[..., None])
    col[rows] = mix(col[rows], mix(green, haze, 0.5 + 0.35 * np.exp(-d / 1.6)[..., None]), ((e < 0.2) * 1.0)[..., None])
    LAYERS = 5
    for k in range(LAYERS):
        far = 1 - k / (LAYERS - 1); size = 0.3 + 0.5 * (1 - far); foot = 0.18 + 0.25 * (1 - far)
        top = np.full(W, foot); shade = np.zeros(W); a = 0.0; what = np.zeros(W)            # what: 0 trees, 1 masonry
        while a < 360:                                                       # crowns shoulder to shoulder, in clumps with gaps
            w = size * (0.5 + 0.7 * rng.random()); clump = 0.86 + 0.14 * math.sin(a * 0.11 + k * 2.1) * math.sin(a * 0.037 + k)
            h = foot + size * (0.55 + 0.6 * rng.random()) * clump; q = gone(a); b = foot + (h - foot) * np.sqrt(np.clip(1 - (q / w) ** 2, 0, 1)) * (0.9 + 0.1 * np.sin(q * 9 / size + a) * np.sin(q * 4.3 / size + 2 * a))
            m = b > top; top[m] = b[m]; shade[m] = rng.random(); a += w * (0.55 + 0.5 * rng.random())
        for i in range(9 if k < 4 else 5):                                   # flat roofs, now and then a water tower on its legs
            a, w, h = rng.random() * 360, size * (0.5 + 0.9 * rng.random()), foot + size * (0.6 + 0.6 * rng.random()); m = (gone(a) < w) & (top < h); top[m] = h; what[m] = 1; shade[m] = rng.random()
        c = mix(near[None] * (0.6 + 0.9 * shade[:, None]), brick[None] * (0.95 + 0.25 * shade[:, None]), what[:, None] * 0.8) * mix(np.ones(3), glow, 0.35)
        g = np.clip(e / np.maximum(top, 1e-3)[None], 0, 1); c = c[None] * (0.82 + 0.3 * g)[..., None]            # crowns catch the light, their feet stand in shade
        mist = np.clip(0.3 + 0.5 * far + 0.4 * (1 - g) ** 1.5, 0, 0.95); c = mix(c, haze, mist[..., None])
        al = np.clip((top[None] - e) / 0.05 + 0.5, 0, 1); col[rows] = mix(col[rows], c, al[..., None])
        if k in (2, 3):                                                      # palms and a tower standing over the trees
            for i in range(7):
                a = rng.random() * 360; h = foot + size * (1.5 + 0.5 * rng.random()); q = (deg - a + 180) % 360 - 180; trunk = np.clip((0.035 - np.abs(q)) / 0.03 + 0.5, 0, 1)[None] * (e < h)
                r = size * 0.36; fr = np.abs(np.sin(np.arctan2(e - h, q[None]) * 4.5)) ** 0.7; head = (np.hypot(q[None], (e - h + r * 0.15) * 1.3) < r * (0.35 + 0.65 * fr)); al = np.maximum(trunk, head) * 1.0
                col[rows] = mix(col[rows], mix(near * 0.8, haze, 0.4 + 0.42 * far), (al * np.clip((e - foot) / 0.1, 0, 1))[..., None])
            a = 40 + rng.random() * 280; q = np.abs((deg - a + 180) % 360 - 180)[None]; h = foot + size * 1.75; al = ((q < size * 0.3) & (e > h - size * 0.4) & (e < h)) | ((np.abs(q - size * 0.2) < 0.035) & (e < h) & (e > foot))
            col[rows] = mix(col[rows], mix(brick, haze, 0.45 + 0.4 * far), al[..., None] * 1.0)
    # the mist itself, thickest right on the ground and thinning into the sky
    band = np.exp(-np.clip(ed[rows], 0, None) / 1.1) * 0.34; col[rows] = mix(col[rows], haze, band[:, None, None])

# rows: a share for below the horizon, the rest rising with a power so the low sky gets the detail
V0 = 0.14
def V0R(v): return v / V0 * (-EL0) / (EL1 - EL0)
def V1R(v): return ((-EL0) + 90 * np.clip((v - V0) / (1 - V0), 0, 1) ** (1 / POW)) / (EL1 - EL0)
def V_OF(e): return np.where(e < 0, (e - EL0) / (-EL0) * V0, V0 + (1 - V0) * (np.clip(e, 0, 90) / 90) ** POW)

if __name__ == '__main__':
    args = sys.argv[1:]; prev = None
    if '--preview' in args: i = args.index('--preview'); prev = args[i + 1]; args = args[:i] + args[i + 2:]
    ims = []
    for m in args or list(M):
        c = (srgb(paint(m)) * 255 + np.random.default_rng(1).random((H, W, 1)) - 0.5).clip(0, 255).astype(np.uint8)[::-1]
        im = Image.fromarray(c); out = os.path.join(ROOT, 'src/world/sky'); os.makedirs(out, exist_ok=True)
        im.save(os.path.join(out, f'sky-{m}.webp'), quality=86, method=6); print(m, os.path.getsize(os.path.join(out, f'sky-{m}.webp')) // 1024, 'KB', flush=True)
        ims.append(im.resize((1920, 360)))
    if prev:
        S = Image.new('RGB', (1920, 360 * len(ims)))
        for i, im in enumerate(ims): S.paste(im, (0, 360 * i))
        S.save(prev, quality=88)
