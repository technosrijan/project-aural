#!/usr/bin/env python3
"""
Paints the four textures a landmark map has to itself and writes them as one picture:
src/world/own/own-<id>.webp, 2 by 2 layers of 512 px, in the order src/world/ownTextures.ts lists their layers.
They take the place of four base layers that map never shows, so they cost no graphics memory, and they
are only fetched with the map. Everything is painted here in code: shapes are drawn at four times the size,
given a painted light from the top left, then brushed over.
    python3 scripts/ownTextures.py jantar [raw folder for the lab renderer]
"""
import sys, os, math
import numpy as np
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFilter

S, K = 512, 4
N = S * K


def rgb(h): return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], np.float32) / 255


def noise(f, seed, octs=4):
    """soft tiling noise around 0, about -1 to 1"""
    r = np.random.default_rng(seed); out = np.zeros((N, N), np.float32); a = 1.0
    for o in range(octs):
        n = f << o
        g = r.random((n, n), np.float32); g = np.pad(g, 2, mode='wrap')
        im = Image.fromarray(g).resize((int((n + 4) * N / n), int((n + 4) * N / n)), Image.BICUBIC); q = int(2 * N / n)
        out += (np.asarray(im)[q:q + N, q:q + N] - 0.5) * a; a *= 0.5
    return out / 0.9


def blur(a, r):
    """a wide, wrapping blur of a height field"""
    fx = np.fft.rfftfreq(N)[None, :]; fy = np.fft.fftfreq(N)[:, None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (math.pi * r) ** 2 * (fx * fx + fy * fy)), s=(N, N)).astype(np.float32)


class Mask:
    """how much a shape covers each pixel, kept only where it is"""
    def __init__(self, m, at): self.m, self.at = m, at
    def __mul__(self, o): return Mask(self.m * (o[self.at] if isinstance(o, np.ndarray) else o), self.at)


ALL = (slice(0, N), slice(0, N))


class Paint:
    """colour and height; pieces are laid on top of each other as cut shapes"""
    def __init__(self, col): self.c = np.ones((N, N, 3), np.float32) * rgb(col); self.h = np.zeros((N, N), np.float32)

    def mask(self, fn, soft=1.5):
        im = Image.new('L', (N, N), 0); fn(ImageDraw.Draw(im)); q = im.getbbox() or (0, 0, 1, 1); e = int(soft * 3) + 1
        x0, y0, x1, y1 = max(0, q[0] - e), max(0, q[1] - e), min(N, q[2] + e), min(N, q[3] + e)
        return Mask(np.asarray(im.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(soft)), np.float32) / 255, (slice(y0, y1), slice(x0, x1)))

    def lay(self, m, col=None, h=0.0, flat=False):
        """col over the shape m; h raises (+) or sinks (-) it, or with flat sets how high it stands"""
        if isinstance(m, np.ndarray): m = Mask(m, ALL)
        q, k = m.at, m.m
        if col is not None: self.c[q] += (rgb(col) - self.c[q]) * k[..., None]
        if flat: self.h[q] += (h - self.h[q]) * k
        else: self.h[q] += h * k

    def done(self, relief=1.0, wash=0.06, grain=0.05, seed=3):
        h = blur(self.h, 3.5); dx = np.roll(h, -4, 1) - np.roll(h, 4, 1); dy = np.roll(h, -4, 0) - np.roll(h, 4, 0)
        lit = (dx + dy) * relief            # rising towards the bottom right: that slope faces the light
        ao = np.clip(blur(self.h, 26) - self.h, 0, 1) * 0.55 * relief
        s = np.clip(1 + np.clip(lit, -0.34, 0.24), 0.6, 1.3) * (1 - ao)
        s *= 1 + noise(3, seed) * wash + noise(24, seed + 1, 3) * grain
        c = np.clip(self.c * s[..., None], 0, 1)
        t = noise(5, seed + 2) * 0.03; c[..., 0] *= 1 + t; c[..., 2] *= 1 - t
        im = Image.fromarray((np.clip(c, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((S, S), Image.LANCZOS)
        return im.filter(ImageFilter.UnsharpMask(0.8, 60, 0))


P = lambda x, y: (x * N, (1 - y) * N)          # u, v (v up)


def cusped(cx, y0, spring, w, top, lobes=7, dip=0.11):
    """outline of a cusped (multifoil) arch opening: straight sides to the spring, scalloped head with a pointed crown"""
    out = [(cx - w / 2, y0), (cx - w / 2, spring)]
    H, R = top - spring, w / 2; pts = []
    base = lambda t: (cx - R * math.cos(math.pi * t), spring + H * (math.sin(math.pi * t) ** 0.8) * (0.86 + 0.14 * (1 - abs(2 * t - 1)) ** 2))
    for k in range(lobes):
        a, b = base(k / lobes), base((k + 1) / lobes); m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        d = math.hypot(b[0] - a[0], b[1] - a[1]) / 2; ux, uy = (b[0] - a[0]) / (2 * d), (b[1] - a[1]) / (2 * d)
        bulge = 1.0 if k != lobes // 2 else 1.25
        for i in range(13):
            q = math.pi * (1 - i / 12); pts.append((m[0] + ux * d * math.cos(q) - uy * d * math.sin(q) * bulge * 0.8, m[1] + uy * d * math.cos(q) + ux * d * math.sin(q) * bulge * 0.8))
    out += pts + [(cx + w / 2, spring), (cx + w / 2, y0)]
    return out


def poly(p): return lambda d: d.polygon([P(*q) for q in p], fill=255)
def line(p, w): return lambda d: (d.line([P(*q) for q in p], fill=255, width=int(w * N), joint='curve'), [d.ellipse((P(*q)[0] - w * N / 2, P(*q)[1] - w * N / 2, P(*q)[0] + w * N / 2, P(*q)[1] + w * N / 2), fill=255) for q in p])
def rect(x0, y0, x1, y1): return lambda d: d.rectangle((*P(x0, y1), *P(x1, y0)), fill=255)
def disc(x, y, r, ry=None): return lambda d: d.ellipse((*P(x - r, y + (ry or r)), *P(x + r, y - (ry or r))), fill=255)
def many(*f): return lambda d: [g(d) for g in f]
def leaf(x, y, ang, l, w):
    c, s = math.cos(ang), math.sin(ang); pts = []
    for sg in (1, -1):
        for i in range(17):
            t = i / 16 if sg > 0 else 1 - i / 16; q = w * math.sin(math.pi * t ** 0.8) * sg; pts.append((x + c * l * t - s * q, y + s * l * t + c * q))
    return poly(pts)


def grow(p, cx, cy, k): return [(cx + (x - cx) * k, cy + (y - cy) * k) for x, y in p]


# ------------------------------------------------------------------ Jaipur

ROSE, ROSE2, DEEP, LIME = 0xe08a72, 0xeaa088, 0xb9583f, 0xfff4e6


def jharokha():
    """one face of a window bay: two rows of small lattice panes under a cusped head, white borders on rose lime"""
    p = Paint(ROSE)
    p.lay(p.mask(rect(0.0, 0.0, 1, 0.16)), ROSE2, 0.25); p.lay(p.mask(rect(0, 0.145, 1, 0.175)), LIME, 0.35)
    for k in range(4):                                             # a row of sunk panels along the foot, a flower in each
        x = 0.125 + k * 0.25; p.lay(p.mask(rect(x - 0.1, 0.025, x + 0.1, 0.125)), DEEP, -0.25)
        p.lay(p.mask(many(*[leaf(x, 0.075, a * math.pi / 3, 0.04, 0.012) for a in range(6)])), LIME, 0.12)
    p.lay(p.mask(rect(0.0, 0.93, 1, 1.0)), ROSE2, 0.3); p.lay(p.mask(rect(0, 0.92, 1, 0.94)), LIME, 0.35)
    for x in (0.045, 0.955):                                       # half columns at the corners
        p.lay(p.mask(rect(x - 0.045, 0.175, x + 0.045, 0.92)), ROSE2, 0.45); p.lay(p.mask(rect(x - 0.012, 0.2, x + 0.012, 0.9)), LIME, 0.12)
        for y in (0.2, 0.62, 0.89): p.lay(p.mask(rect(x - 0.055, y - 0.014, x + 0.055, y + 0.014)), LIME, 0.2)
    a = cusped(0.5, 0.2, 0.66, 0.74, 0.875)
    p.lay(p.mask(poly(grow(a, 0.5, 0.52, 1.10))), LIME, 0.3); p.lay(p.mask(poly(grow(a, 0.5, 0.52, 1.05))), DEEP, -0.1)
    m = p.mask(poly(a)); p.lay(m, 0x5a2c26, -0.9)
    # stone lattice across the opening: small hexagons, with two little shutters of coloured glass left open
    step = 0.052; lat = np.zeros((N, N), np.float32); yy, xx = np.mgrid[0:N, 0:N].astype(np.float32); u, v = xx / N, 1 - yy / N
    for a3 in (0, math.pi / 3, 2 * math.pi / 3):
        q = ((u - 0.5) * math.cos(a3) + (v - 0.2) * math.sin(a3)) / step; lat = np.maximum(lat, np.clip((0.21 - np.abs(q - np.round(q))) * 26, 0, 1))
    p.lay(m * lat, 0xe9b49e, 0.62)
    for x0, x1, g in ((0.245, 0.465, 0x2f7f78), (0.535, 0.755, 0xd9942e)):
        for y0, y1 in ((0.235, 0.42), (0.475, 0.66)):
            g2 = g if y0 < 0.4 else (0xc7422f if g == 0x2f7f78 else 0x2c5f9e)
            p.lay(p.mask(rect(x0 - 0.02, y0 - 0.02, x1 + 0.02, y1 + 0.02)), LIME, 0.75, True); p.lay(p.mask(rect(x0, y0, x1, y1)), g2, -0.5)
            p.lay(p.mask(rect(x0, y0, x1, y0 + (y1 - y0) * 0.34)) * 0.35, 0x301a1a); xm = (x0 + x1) / 2
            p.lay(p.mask(many(rect(xm - 0.006, y0, xm + 0.006, y1), rect(x0, (y0 + y1) / 2 - 0.006, x1, (y0 + y1) / 2 + 0.006))), 0x6b3a24, 0.4)
    return p.done(0.9)


def dial():
    """the marble scale of the great sundial: hours, quarter hours and minutes cut in and filled with dark lime. u runs along the scale"""
    p = Paint(0xf3ecdf)
    vein = np.abs(noise(3, 41, 5) + 0.25 * noise(9, 42)); p.lay(np.clip(1 - vein * 16, 0, 1) * 0.28, 0xb9b4b0)
    vein = np.abs(noise(2, 47, 5) - 0.12); p.lay(np.clip(1 - vein * 20, 0, 1) * 0.2, 0xc9b9a0)
    ink = 0x3a3436
    for y, w in ((0.035, 0.012), (0.965, 0.012), (0.34, 0.006), (0.66, 0.006)): p.lay(p.mask(rect(-0.1, y - w / 2, 1.1, y + w / 2)), ink, -0.4)
    for k in range(61):
        x = k / 60; q = k % 15 == 0; f = k % 5 == 0; w = 0.0085 if q else 0.0055 if f else 0.0032; reach = 0.305 if q else 0.2 if f else 0.11
        for y0, y1 in ((0.035, 0.035 + reach), (0.965 - reach, 0.965)): p.lay(p.mask(rect(x - w / 2, y0, x + w / 2, y1), 1.0), ink, -0.4)
        if q: p.lay(p.mask(rect(x - 0.0035, 0.34, x + 0.0035, 0.66), 1.0), ink, -0.4)
    for k in range(4):                                             # small eight-petalled roses of dark stone between the quarters
        x = (k + 0.5) / 4; p.lay(p.mask(many(*[leaf(x, 0.5, a * math.pi / 4, 0.062, 0.013) for a in range(8)])), 0xa2543c if k % 2 else 0x2f6f6b, -0.2)
        p.lay(p.mask(disc(x, 0.5, 0.014)), 0xd8a24a, 0.1)
    for x in (0, 0.5, 1): p.lay(p.mask(rect(x - 0.0022, 0, x + 0.0022, 1), 1.0), 0x9a8f86, -0.5)
    return p.done(0.55, 0.03, 0.02, 11)


def flowers():
    """a wall panel in white on rose lime, as the bazaar fronts are painted: a vase of flowers under a cusped arch"""
    p = Paint(ROSE); W = LIME
    for q, w in ((0.03, 0.022), (0.065, 0.007)):
        p.lay(p.mask(many(rect(q, q, 1 - q, q + w), rect(q, 1 - q - w, 1 - q, 1 - q), rect(q, q, q + w, 1 - q), rect(1 - q - w, q, 1 - q, 1 - q))), W, 0.12)
    a = cusped(0.5, 0.1, 0.62, 0.72, 0.87); o = grow(a, 0.5, 0.48, 1.05)
    p.lay(p.mask(poly(o)), W, 0.15); p.lay(p.mask(poly(a)), DEEP, -0.3); p.lay(p.mask(poly(grow(a, 0.5, 0.48, 0.965))), 0xcf7059, 0.0)
    for sg in (-1, 1):                                             # corner sprays outside the arch
        x, y = 0.5 + sg * 0.365, 0.86; p.lay(p.mask(many(*[leaf(x, y, math.pi / 2 - sg * math.pi / 2 + sg * (t * math.pi / 2.0) * -1, 0.06, 0.013) for t in (0, 0.5, 1)], disc(x, y, 0.014))), W, 0.1)
    stem = [(0.5, 0.3), (0.5, 0.74)]; p.lay(p.mask(line(stem, 0.011)), W, 0.1)
    bloom = lambda x, y, r, n=8: many(*[leaf(x, y, a * 2 * math.pi / n + 0.2, r, r * 0.27) for a in range(n)])
    for y0, dx, dy, r in ((0.34, 0.24, 0.14, 0.062), (0.44, 0.19, 0.17, 0.056), (0.56, 0.12, 0.14, 0.046)):
        for sg in (-1, 1):
            c = [(0.5 + sg * dx * (1 - (1 - t) ** 2), y0 + dy * t ** 1.4 + 0.02 * math.sin(t * 6)) for t in [i / 14 for i in range(15)]]
            p.lay(p.mask(line(c, 0.0085)), W, 0.1); x, y = c[-1]; p.lay(p.mask(bloom(x, y, r)), W, 0.18); p.lay(p.mask(disc(x, y, r * 0.24)), 0xd58a2e, 0.15)
            for t in (5, 9): q = c[t]; p.lay(p.mask(many(leaf(*q, math.pi / 2 + sg * 0.5, 0.05, 0.011), leaf(*q, -0.2 if sg > 0 else math.pi + 0.2, 0.05, 0.011))), W, 0.1)
    p.lay(p.mask(bloom(0.5, 0.75, 0.075, 10)), W, 0.2); p.lay(p.mask(disc(0.5, 0.75, 0.019)), 0xd58a2e, 0.15)
    vase = [(0.43, 0.135), (0.57, 0.135), (0.545, 0.165), (0.6, 0.215), (0.6, 0.255), (0.545, 0.3), (0.565, 0.325), (0.435, 0.325), (0.455, 0.3), (0.4, 0.255), (0.4, 0.215), (0.455, 0.165)]
    p.lay(p.mask(poly(vase), 2), W, 0.25); p.lay(p.mask(many(*[disc(0.43 + k * 0.035, 0.235, 0.0095) for k in range(5)])), 0x2f7f78, -0.05)
    return p.done(0.8, 0.07, 0.05, 21)


def RIB(p, f):
    q = p.mask(poly(f(0.48)), 1.0); a = np.ones((N, N), np.float32); a[q.at] -= q.m; return a


def peacock():
    """the peacock gate of the city palace: rows of fanned tail feathers in raised, painted plaster"""
    p = Paint(0x1f6f6a); cols, rows = 4, 6
    for r in range(rows + 2, -2, -1):
        for c in range(-1, cols + 1):
            x, y = (c + (0.5 if r % 2 else 0.0)) / cols, r / rows - 0.02; w = 0.5 / cols * 1.02; h = 1.18 / rows
            f = lambda k: [(x - w * k, y + h * (1 - k) * 0.5)] + [(x + w * k * math.cos(math.pi - math.pi * i / 24), y + h * 0.28 * k + h * 0.62 * k * math.sin(math.pi * i / 24) + h * (1 - k) * 0.34) for i in range(25)] + [(x + w * k, y + h * (1 - k) * 0.5)]
            for k, col, up in ((1.0, 0xd9a23c, 0.3), (0.91, 0x174f6b, 0.05), (0.78, 0x2f9d7f, 0.2), (0.60, 0x9fc24a, 0.12), (0.46, 0xb9742c, 0.1), (0.33, 0x1d7fae, 0.15), (0.19, 0x14204e, 0.1)):
                p.lay(p.mask(poly(f(k)), 1.5), col, 0.42 + up + (1 - k) * 0.35, True)
            ribs = [line([(x, y + h * 0.2), (x + w * 0.88 * math.cos(q), y + h * 0.3 + h * 0.52 * math.sin(q))], 0.0032) for q in [math.pi * i / 10 for i in range(1, 10)]]
            p.lay(p.mask(many(*ribs), 1.0) * RIB(p, f), 0xe6c86a, 0.05)
    return p.done(0.6, 0.05, 0.05, 31)


def call(fn): return fn()


MAPS = {'jantar': [(19, flowers), (20, jharokha), (22, peacock), (23, dial)]}

if __name__ == '__main__':
    name = sys.argv[1]; root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    with Pool(4) as pool: ims = list(zip([l for l, _ in MAPS[name]], pool.starmap(call, [(fn,) for _, fn in MAPS[name]])))
    sheet = Image.new('RGB', (S * 2, S * 2))
    for k, (_, im) in enumerate(ims): sheet.paste(im.transpose(Image.FLIP_TOP_BOTTOM), ((k % 2) * S, (k // 2) * S))
    f = os.path.join(root, 'src/world/own', f'own-{name}.webp')
    sheet.save(f, quality=86, method=6); print(f, os.path.getsize(f) // 1024, 'KB')
    if len(sys.argv) > 2:
        up = Image.new('RGB', (S * 2, S * 2))
        for k, (_, im) in enumerate(ims): up.paste(im, ((k % 2) * S, (k // 2) * S))
        up.save(os.path.join(sys.argv[2], f'own-{name}.png'))
