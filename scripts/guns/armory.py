"""Every gun, one function each. Units are metres; see kit.py for the axes."""
import math
from kit import Gun, bm_lathe, bm_loft, bm_slab, rect, slot, spline
from common import aperture, barrel, bipod, brake, edges, foot, grip, lens, mag, pad, port, post, ring_sight, scope, selector, trigger, turret, window


def quill():
    """
    Quill: a bullpup burst rifle. White shells over a dark core, with real gaps between them,
    an ice-blue cell line, and a stubby prism sight close to the eye.
    """
    g = Gun('quill')
    SY, HW = 0.100, 0.0265
    # ---- the dark core everything bolts to
    g.slab([(-0.345, -0.060, .01), (-0.13, -0.052), (-0.10, -0.034), (0.20, -0.030, .01), (0.315, -0.012, .008), (0.315, 0.022, .006), (0.24, 0.030), (-0.30, 0.036), (-0.345, 0.026, .008)],
           0.043, 'polymer', bevel=0.0018, facets=edges(0.0215, 0.036, -0.05, 0.006, 0))
    # ---- stock shell: swept, with a window through to the core
    stock = [(-0.352, -0.076, .010), (-0.235, -0.070, .014), (-0.150, -0.060, .010), (-0.128, -0.038, .008), (-0.112, -0.004, .006), (-0.128, 0.020, .006), (-0.150, 0.040, .010), (-0.300, 0.046, .02), (-0.352, 0.036, .010)]
    win = [(-0.318, -0.040, .006), (-0.205, -0.036, .008), (-0.172, -0.010, .006), (-0.188, 0.008, .005), (-0.300, 0.012, .008), (-0.318, -0.002, .006)]
    g.slab(stock, 2 * HW, 'paintA', bevel=0.0022, seg=3, facets=edges(HW, 0.046, -0.07, 0.009, 0.007), cuts=[bm_slab(win, 0.012, s * HW) for s in (1, -1)])
    # inside the window: angled cooling fins and a glow behind them
    for s in (1, -1):
        g.flat([(-0.300, -0.030), (-0.200, -0.026), (-0.180, -0.008), (-0.196, 0.003), (-0.296, 0.006)], s * 0.0217, 'glow', 1.0, face=s)
    for i in range(6):
        a = -0.305 + i * 0.0205
        g.slab(slot(a, a + 0.013, -0.041, 0.012, 0.012, r=0.001), 0.0468, 'polymer', 1.25, bevel=0.0008, seg=1)
    # butt pad: rubber, ribbed, a little hollowed for the shoulder
    g.slab([(-0.372, -0.074, .006), (-0.350, -0.078, .002), (-0.350, 0.038, .002), (-0.366, 0.036, .006), (-0.362, -0.02, .05)], 0.050, 'grip', bevel=0.0025, facets=edges(0.025, 0.037, -0.076, 0.007, 0.007))
    for i in range(8):
        v = -0.064 + i * 0.0125
        g.box((0.040, 0.004, 0.0045), (0, -0.369 + 0.0045 * math.sin(math.pi * i / 7), v), 'grip', 1.5, bevel=0.0014, seg=1)
    # cheek rest, soft grey
    g.slab([(-0.300, 0.040, .004), (-0.165, 0.040, .004), (-0.176, 0.052, .008), (-0.288, 0.054, .010)], 0.038, 'paintB', 1.15, bevel=0.0025, seg=3, facets=[((0.012, 0, 0.054), (1, 0, 1.5))])
    # ---- the receiver bridge between the shells: dark, with the port and controls
    g.slab([(-0.140, -0.030), (-0.118, -0.056, .004), (-0.022, -0.056, .006), (-0.010, -0.034, .008), (0.085, -0.032), (0.105, 0.0), (0.085, 0.030), (-0.135, 0.034)], 0.0475, 'paintB', bevel=0.0014, facets=edges(0.02375, 0.034, -0.056, 0.006, 0.005),
           cuts=[bm_slab(rect(-0.118, -0.060, -0.004, 0.016, .004), 0.010, 0.0245), bm_slab(rect(-0.028, 0.060, 0.004, 0.0125, .003), 0.0035, 0.0245), bm_slab(rect(-0.028, 0.060, 0.004, 0.0125, .003), 0.0035, -0.0245)])
    for s in (1, -1):
        g.flat(rect(-0.024, 0.056, 0.006, 0.0105, .0015), s * 0.0222, 'glow', face=s)
        g.bolt(s * 0.02375, -0.098, -0.020, 0.0042)
        g.bolt(s * 0.02375, 0.070, -0.020, 0.0042)
        # selector
        g.rod((s * 0.0225, 0.036, -0.016), (s * 0.0262, 0.036, -0.016), 0.0056, 'metal', 1.1, bevel=0.0006)
        g.slab([(0.022, -0.0185, .001), (0.038, -0.0195, .002), (0.038, -0.0125, .002), (0.022, -0.0145, .001)], 0.0032, 'accent', x=s * 0.0275, bevel=0.0008)
    # ---- fore shell: three slanted vents cut right through, nose drawn in
    fore = [(0.098, -0.040, .010), (0.225, -0.040, .02), (0.318, -0.020, .012), (0.334, -0.002, .008), (0.334, 0.018, .008), (0.300, 0.034, .014), (0.110, 0.040, .008), (0.098, 0.030, .006), (0.116, 0.000, .008)]
    vents = [slot(a, a + 0.017, -0.018, 0.018, 0.018, r=0.004) for a in (0.150, 0.186, 0.222)]
    nose = [((HW, 0.262, 0), (1, 0.24, 0))]
    g.slab(fore, 2 * HW, 'paintA', bevel=0.0022, seg=3, facets=edges(HW, 0.040, -0.040, 0.010, 0.009) + nose, cuts=[bm_slab(v, 0.014, s * HW) for v in vents for s in (1, -1)])
    for s in (1, -1):
        for v in vents:
            c = [((p[0] - 0.0), p[1]) for p in v]
        g.flat(rect(0.146, 0.262, -0.0025, 0.0025, 0), s * 0.0218, 'glow', face=s)
        g.bolt(s * (HW - 0.0002), 0.127, 0.021, 0.0036, h=0.0009)
        g.bolt(s * (HW - 0.0002), 0.127, -0.026, 0.0036, h=0.0009)
    # ribbed underside where the support hand sits
    for i in range(9):
        u = 0.146 + i * 0.0125
        g.box((0.030, 0.006, 0.006), (0, u, -0.0405 + max(0, (u - 0.225)) * 0.21), 'grip', 1.2, bevel=0.0014, seg=1)
    # ---- top spine: a flat bridge the sight sits on, short rail ahead
    g.slab([(-0.155, 0.032), (0.300, 0.030), (0.292, 0.041, .006), (0.130, 0.047, .02), (-0.140, 0.049, .008)], 0.030, 'paintA', 0.97, bevel=0.0016, facets=edges(0.015, 0.049, 0, 0.005, 0))
    g.rail(0.022, 0.112, 0.0535, 0.0205, 'polymer', 1.3)
    # ---- barrel and muzzle
    u = barrel(g, 0.008, 0.320, [(0.018, 0.0150), (0.050, 0.0105), (0.006, 0.0125)])
    brake(g, 0.008, u, 0.054, 0.0150, 'paintB', 1.1)
    # ---- grip, guard, trigger
    grip(g, 0.077, -0.034, h=0.088, w=0.032, d=0.044, rake=0.2)
    trigger(g, 0.094, -0.034, guard=0.056, drop=0.029, m='paintB')
    # ---- the sight: a short prism close to the eye, on a cast mount
    U0 = -0.100
    g.slab([(-0.108, 0.046), (-0.030, 0.046), (-0.036, 0.055, .006), (-0.058, 0.064, .008), (-0.064, SY - 0.0275, .002), (-0.094, SY - 0.0217, .002), (-0.100, 0.060, .006), (-0.108, 0.054, .004)], 0.024, 'polymer', 1.2, bevel=0.0014)
    ring_sight(g, SY, U0, 0.033, 0.0207, 0.0229, 1.36, 'paintB', 1.0, wide=1.42)
    turret(g, (0.0262, U0 + 0.017, SY), (0.0370, U0 + 0.017, SY), 0.0066, 'polymer', 'accent')
    turret(g, (0, U0 + 0.017, SY + 0.0262), (0, U0 + 0.017, SY + 0.0350), 0.0066, 'polymer', 'accent')
    g.slab([(U0 + 0.020, SY + 0.0290), (U0 + 0.038, SY + 0.0300), (U0 + 0.043, SY + 0.0330, .001), (U0 + 0.023, SY + 0.0328, .002)], 0.022, 'paintA', bevel=0.0009, facets=[((0.007, 0, SY + 0.0330), (1, 0, 2.2))])
    for s in (1, -1):
        g.bolt(s * 0.012, -0.090, 0.0535, 0.0036, h=0.0018)
        g.bolt(s * 0.012, -0.056, 0.0535, 0.0036, h=0.0018)
    lens(g, SY, U0 + 0.003, 0.0209)
    # ---- marks
    g.decal('QUILL', -HW, -0.176, 0.018, 0.0125, 'polymer', 1.0); g.decal('QUILL', HW, -0.236, 0.018, 0.0125, 'polymer', 1.0)
    for s in (1, -1):
        w = s * 0.02375
        g.decal('AURAL ARMS WORKS', w, -0.050 if s > 0 else 0.052, -0.0060, 0.0042, 'steel', 1.0)
        g.decal('CAL 5.7 / 27 RD', w, -0.050 if s > 0 else 0.052, -0.0125, 0.0042, 'steel', 0.8)
        g.decal('BURST', w, 0.044 if s > 0 else 0.062, -0.0245, 0.0032, 'glow')
        g.decal('hazard', s * HW, 0.118 if s > 0 else 0.146, -0.0335 if False else 0.0275, 0.0040, 'polymer', 1.2)
        g.decal('mark', s * HW, 0.262 if s > 0 else 0.278, 0.006, 0.0110, 'polymer', 1.1)
    # ---- magazine behind the grip: clear window on the rounds
    g.to('mag')
    g.mark('magWell', (0, -0.05, 0.04))
    body = [(-0.096, -0.045), (-0.034, -0.045), (-0.027, -0.110, .05), (-0.012, -0.165, .004), (-0.070, -0.178, .004), (-0.086, -0.115, .05)]
    wins = [bm_slab([(-0.079, -0.078, .003), (-0.062, -0.076, .003), (-0.043, -0.150, .003), (-0.058, -0.154, .003), (-0.072, -0.115, .04)], 0.006, s * 0.0145) for s in (1, -1)]
    g.slab(body, 0.029, 'paintB', bevel=0.0018, cuts=wins, facets=[((0.0095, -0.03, 0), (1, 1, 0.2))])
    for i in range(6):
        t = i / 5
        for s in (1, -1):
            g.rod((s * 0.0108, -0.076 + 0.018 * t + 0.004 * t * t, -0.084 - 0.063 * t), (s * 0.0108, -0.061 + 0.016 * t, -0.081 - 0.063 * t), 0.0042, 'brass', segs=9, bevel=0)
    g.slab([(-0.076, -0.170, .003), (-0.008, -0.156, .004), (-0.004, -0.170, .004), (-0.076, -0.186, .005)], 0.034, 'paintA', bevel=0.0018)
    # ---- bolt behind the port
    g.to('action')
    g.slab(rect(-0.116, -0.062, -0.002, 0.014, .002), 0.0020, 'steel', x=0.0218, bevel=0.0006)
    g.slab(rect(-0.098, -0.092, -0.002, 0.014, 0), 0.0026, 'steel', 0.6, x=0.0219, bevel=0.0004)
    g.to('body')
    g.mark('gripR', (0, -0.080, -0.070), -0.2)
    g.mark('gripL', (0, -0.040, -0.205))
    g.meta = dict(sightY=SY, muzzle=[0, 0.008, -0.452], port=[0.03, 0.006, 0.089], action=0, pivot=[0, 0, 0], grab=[0.01, -0.1, 0.255])
    return g



def tempest():
    """Tempest: the all-round assault rifle. Slate receiver, sand furniture with a long swept handguard, teal line."""
    g = Gun('rifle')
    SY, HW = 0.083, 0.0245
    # upper receiver: planed top corners, an ejection port, a machined channel with the teal line in it
    g.slab([(-0.128, -0.018), (0.168, -0.018), (0.176, 0.010, .01), (0.168, 0.036, .006), (-0.112, 0.038, .006), (-0.130, 0.026, .006)], 2 * HW, 'paintA', bevel=0.0018, facets=edges(HW, 0.038, 0, 0.009, 0),
           cuts=[bm_slab(rect(0.010, 0.078, 0.004, 0.024, .003), 0.010, HW), *[bm_slab(slot(-0.098, -0.010, 0.0095, 0.0150, 0, .0025), 0.0050, s * HW) for s in (1, -1)], bm_slab(slot(0.010, 0.140, 0.0095, 0.0150, 0, .0025), 0.0050, -HW)])
    g.flat(rect(-0.094, -0.014, 0.0110, 0.0135, .001), HW - 0.0021, 'glow'); g.flat(rect(-0.094, -0.014, 0.0110, 0.0135, .001), -HW + 0.0021, 'glow', face=-1)
    g.flat(rect(0.014, 0.136, 0.0110, 0.0135, .001), -HW + 0.0021, 'glow', face=-1)
    # shell deflector and forward assist on the right
    g.slab([(-0.006, 0.000, .004), (0.008, 0.004, .002), (0.008, 0.024, .002), (-0.004, 0.026, .005)], 0.010, 'paintA', x=HW + 0.0005, bevel=0.0016, facets=[((HW + 0.0035, -0.004, 0), (1, -1.1, 0))])
    g.rod((HW - 0.002, -0.052, 0.024), (HW + 0.009, -0.062, 0.026), 0.0062, 'polymer', 1.2, bevel=0.0012)
    # charging handle
    g.slab([(-0.146, 0.029, .002), (-0.112, 0.029), (-0.112, 0.038), (-0.146, 0.038, .002)], 0.034, 'polymer', 1.2, bevel=0.0016, facets=[((0.012, -0.146, 0), (1, -0.8, 0))])
    # lower: magazine well with a flared lip, pivot pins, selector
    g.slab([(-0.128, -0.016), (-0.128, -0.036, .006), (-0.092, -0.046, .006), (0.020, -0.046, .004), (0.030, -0.074, .003), (0.126, -0.070, .004), (0.132, -0.044, .006), (0.162, -0.034, .004), (0.162, -0.016)], 0.0455, 'paintB', 0.62, bevel=0.0018, facets=edges(0.02275, 0, -0.07, 0, 0.004),
           cuts=[bm_slab([(0.048, -0.062, .003), (0.112, -0.060, .003), (0.116, -0.030, .003), (0.052, -0.030, .003)], 0.0030, s * 0.02275) for s in (1, -1)])
    for s in (1, -1):
        for u, v in ((0.146, -0.026), (-0.112, -0.026)): g.bolt(s * 0.02275, u, v, 0.0040, h=0.0010)
    selector(g, 0.02275, -0.066, -0.030)
    g.slab([(0.026, -0.024, .001), (0.040, -0.024, .003), (0.040, -0.034, .003), (0.026, -0.034, .001)], 0.004, 'accent', x=0.0245, bevel=0.0010)
    # handguard: one long sand shell, waisted, with slanted vents through to the barrel
    hg = [(0.170, -0.040, .008), (0.330, -0.040, .03), (0.432, -0.026, .012), (0.446, -0.010, .006), (0.446, 0.014, .008), (0.424, 0.033, .010), (0.170, 0.037, .006), (0.182, 0.000, .012)]
    vents = [slot(a, a + 0.026, -0.010, 0.010, 0.012, r=0.0045) for a in (0.212, 0.254, 0.296, 0.338)]
    g.slab(hg, 0.052, 'paintB', bevel=0.0022, seg=3, facets=edges(0.026, 0.037, -0.040, 0.010, 0.010) + [((0.026, 0.372, 0), (1, 0.13, 0))], cuts=[bm_slab(v, 0.016, s * 0.026) for v in vents for s in (1, -1)])
    g.rod((0, 0.170, 0.008), (0, 0.440, 0.008), 0.0150, 'polymer', 0.8, segs=14, bevel=0)
    for s in (1, -1):
        g.plate([(0.388, -0.019, .001), (0.398, -0.019, .001), (0.414, 0.000, .001), (0.398, 0.019, .001), (0.388, 0.019, .001), (0.404, 0.000, .001)], 0.0222, 0.0012, 'glow', sides=(s,), bevel=0)
        g.bolt(s * 0.0257, 0.196, 0.018, 0.0034, h=0.0008); g.bolt(s * 0.0257, 0.196, -0.020, 0.0034, h=0.0008)
    # grip panel under the handguard
    for i in range(10): g.box((0.030, 0.0065, 0.006), (0, 0.226 + i * 0.0125, -0.0405 + max(0, i - 7) * 0.0012), 'grip', 1.2, bevel=0.0014, seg=1)
    # rail along the top: receiver to nose
    g.rail(-0.004, 0.166, 0.0475, 0.0215, 'polymer', 1.2)
    g.slab([(-0.104, 0.036), (-0.008, 0.036), (-0.010, 0.0435, .003), (-0.096, 0.0425, .004)], 0.022, 'paintA', 0.9, bevel=0.0018, facets=edges(0.011, 0.0435, 0, 0.004, 0))
    g.rail(0.176, 0.400, 0.0475, 0.0215, 'polymer', 1.2)
    # barrel, gas block, brake
    u = barrel(g, 0.008, 0.430, [(0.026, 0.0140), (0.070, 0.0098), (0.014, 0.0130), (0.030, 0.0098), (0.006, 0.0118)])
    brake(g, 0.008, u, 0.060, 0.0145, 'accent', 0.9)
    # folded front sight, a small shape on the nose
    g.slab([(0.400, 0.036), (0.432, 0.034), (0.424, 0.050, .003), (0.404, 0.052, .003)], 0.014, 'polymer', 1.2, bevel=0.0012)
    # sight: an open reflex window
    foot(g, 0.012, 0.050, 0.0475, SY - 0.0205, 0.028, 'polymer', 1.1)
    window(g, SY, 0.012, 0.030, 0.036, 0.029, t=0.0030, e=4.2, flare=1.16, m='polymer', shade=1.15, hood=0.010)
    g.rod((0.021, 0.030, SY - 0.004), (0.0262, 0.030, SY - 0.004), 0.0060, 'accent', segs=18, bevel=0.0008)
    # grip, trigger, stock
    grip(g, -0.030, -0.042, h=0.096, rake=0.34)
    trigger(g, -0.024, -0.044, guard=0.060, drop=0.031)
    g.rod((0, -0.126, 0.010), (0, -0.262, 0.010), 0.0135, 'polymer', 1.1, bevel=0.001)
    for i in range(4): g.lathe([(0, 0.0140), (0.0035, 0.0140)], 'polymer', 1.5, at=(0, -0.150 - i * 0.012, 0.010), segs=20)
    st = [(-0.212, 0.034, .008), (-0.212, -0.014, .008), (-0.262, -0.030, .02), (-0.330, -0.076, .014), (-0.402, -0.080, .004), (-0.402, 0.040, .004), (-0.300, 0.044, .02)]
    hole = [(-0.292, -0.026, .008), (-0.334, -0.055, .008), (-0.384, -0.058, .006), (-0.384, -0.010, .006), (-0.306, -0.006, .008)]
    g.slab(st, 0.042, 'paintB', bevel=0.0024, seg=3, facets=edges(0.021, 0.043, -0.08, 0.010, 0.006), cuts=[bm_slab(hole, 0.08)])
    g.slab([(-0.250, 0.036, .003), (-0.382, 0.036, .003), (-0.374, 0.050, .006), (-0.262, 0.049, .006)], 0.032, 'paintA', bevel=0.0022, facets=[((0.010, 0, 0.050), (1, 0, 1.5))])
    for s in (1, -1): g.bolt(s * 0.021, -0.240, 0.012, 0.0050, m='accent', shade=1, h=0.0014)
    pad(g, -0.422, -0.080, 0.042, 0.044)
    # marks
    g.decal('TEMPEST', -0.026, 0.300, 0.0175, 0.0088, 'polymer', 0.9) if False else None
    for s in (1, -1):
        g.decal('AURAL ARMS WORKS', s * HW, -0.098 if s > 0 else -0.010, 0.0005, 0.0040, 'paintB', 0.9)
        g.decal('mark', s * 0.02075, 0.074 if s > 0 else 0.090, -0.054, 0.0145, 'paintB', 1.15)
        g.decal('AUTO', s * 0.02275, -0.056 if s > 0 else -0.044, -0.0375, 0.0030, 'glow')
        g.decal('TEMPEST', s * 0.021, -0.300 if s > 0 else -0.238, 0.0175, 0.0095, 'polymer', 0.9)
    g.to('mag')
    g.mark('magWell', (0, -0.074, -0.08))
    mag(g, [(0.080, -0.050), (0.083, -0.090), (0.091, -0.130), (0.104, -0.168), (0.120, -0.200)], 0.0270, 0.058, 'polymer', 1.25, 'paintB', ribs=3, window=(0.24, 0.62))
    port(g, HW, 0.010, 0.078, 0.004, 0.024)
    g.to('body')
    g.mark('gripR', (0, -0.090, 0.054), -0.34); g.mark('gripL', (0, -0.046, -0.31))
    g.meta = dict(sightY=SY, muzzle=[0, 0.008, -(u + 0.066)], port=[0.03, 0.016, -0.044], action=0, pivot=[0, 0, 0], grab=[0.01, -0.15, 0.2])
    return g


# ---------------------------------------------------------------- sidearms

def _frame(g, hw, nose, m='paintB', rail=True, glow=True, guard=0.058, rake=0.25, gw=0.029, gd=0.045, gh=0.088, base='accent'):
    """A pistol's frame: dust cover with a notched rail, guard and trigger, beavertail, grip, magazine."""
    cuts = [bm_slab(rect(nose - 0.022 - i * 0.012, nose - 0.017 - i * 0.012, -0.020, -0.0085, 0), 0.08) for i in range(2)] if rail else []
    g.slab([(-0.050, -0.004, .004), (-0.030, -0.016, .004), (nose - 0.004, -0.013, .002), (nose, -0.008, .003), (nose, 0.013), (-0.040, 0.013), (-0.058, 0.006, .004)], 2 * hw, m, bevel=0.0016, facets=edges(hw, 0, -0.013, 0, 0.005), cuts=cuts)
    grip(g, -0.022, -0.010, h=gh, w=gw, d=gd, rake=rake, m='grip')
    trigger(g, 0.002, -0.011, w=0.0125, guard=guard, drop=0.034, m=m)
    for s in (1, -1):
        g.bolt(s * hw, 0.004, -0.002, 0.0024, h=0.0006, hexa=False)
        if glow: g.flat(slot(0.040, nose - 0.030, -0.0045, -0.0020, 0, .001), s * (hw + 0.0002), 'glow', face=s)
    # slide stop and safety on the left, magazine catch both sides
    g.slab([(-0.014, 0.0055, .001), (0.024, 0.0045, .002), (0.026, 0.0085, .001), (-0.014, 0.0115, .002)], 0.0030, 'metal', 1.1, x=-(hw + 0.0010), bevel=0.0007)
    for s in (1, -1): g.rod((s * (hw - 0.002), -0.006, -0.018), (s * (hw + 0.0020), -0.006, -0.018), 0.0040, 'metal', 1.0, bevel=0.0006)
    # magazine in the grip: only its base shows
    g.to('mag'); g.mark('magWell', (0, -0.002, 0.02))
    dv = lambda t: (-0.022 - math.sin(rake) * gh * t, -0.010 - math.cos(rake) * gh * t)
    a, b = dv(0.05), dv(1.06)
    g.loft([dict(at=a, dir=(-math.sin(rake), -math.cos(rake)), w=gw * 0.70, h=gd * 0.70, e=4), dict(at=b, dir=(-math.sin(rake), -math.cos(rake)), w=gw * 0.70, h=gd * 0.70, e=4)], 'metal', n=16, bevel=0.001)
    c, d = dv(1.075), dv(1.17)
    g.loft([dict(at=c, dir=(-math.sin(rake), -math.cos(rake)), w=gw * 1.08, h=gd * 1.12, e=3.4, pinch=0.1), dict(at=d, dir=(-math.sin(rake), -math.cos(rake)), w=gw * 1.0, h=gd * 1.04, e=3.4, pinch=0.1)], base, n=24, bevel=0.0016)
    g.to('body')


def _irons(g, sy, rear, front, top, hw=0.0105, notch=0.0062, dot='glow', fdot='glow'):
    """Three-dot sights on a slide: a notched rear blade, a front post; sy is the line across their tops."""
    g.slab([(rear - 0.006, top - 0.001), (rear + 0.006, top - 0.001), (rear + 0.0045, sy + 0.0006, .001), (rear - 0.004, sy + 0.0006, .001)], 2 * hw, 'polymer', 0.9, bevel=0.0007, cuts=[bm_slab(rect(rear - 0.02, rear + 0.02, sy - 0.0060, sy + 0.01, 0), notch)])
    g.slab([(front - 0.006, top - 0.001), (front + 0.005, top - 0.001), (front + 0.0030, sy + 0.0002, .001), (front - 0.0035, sy + 0.0002, .001)], 0.0040, 'polymer', 0.9, bevel=0.0005)
    for s in (1, -1): g.lathe([(0, 0.0014), (0.0004, 0.0014)], dot, at=(s * (notch / 2 + (hw - notch / 2) / 2), rear - 0.0043, sy - 0.0024), to=(s * (notch / 2 + (hw - notch / 2) / 2), rear - 0.01, sy - 0.0024), segs=12, bevel=0)
    g.lathe([(0, 0.0013), (0.0004, 0.0013)], fdot, at=(0, front - 0.0037, sy - 0.0018), to=(0, front - 0.01, sy - 0.0018), segs=12, bevel=0)


def ember():
    """Ember: the free sidearm. Sand frame, dark slide opened up over a gold barrel, an ember line along the frame."""
    g = Gun('pistol')
    SY, HW, N = 0.0575, 0.0135, 0.152
    _frame(g, HW, N - 0.004)
    # barrel and guide rod at the nose
    g.rod((0, 0.010, 0.030), (0, N + 0.012, 0.030), 0.0070, 'accent', 1.05, segs=20, bevel=0.0010, cuts=[bm_lathe([(N - 0.02, 0.0044), (N + 0.05, 0.0044)], 14)])
    g.rod((0, 0.10, 0.0185), (0, N + 0.001, 0.0185), 0.0040, 'steel', 0.8, segs=12)
    g.to('action')
    wins = [bm_slab(slot(a, a + 0.013, 0.027, 0.0395, 0.006, .0020), 0.0085, s * 0.0145) for a in (0.082, 0.102, 0.122) for s in (1, -1)]
    ser = [bm_slab(slot(-0.034 + i * 0.0062, -0.0305 + i * 0.0062, 0.019, 0.041, 0.005, .0004), 0.0032, s * 0.0145) for i in range(6) for s in (1, -1)]
    g.slab([(-0.044, 0.0140), (N, 0.0140), (N + 0.002, 0.028, .004), (N - 0.010, 0.0465, .004), (-0.030, 0.0480, .006), (-0.044, 0.040, .006)], 0.029, 'paintA', bevel=0.0015, facets=edges(0.0145, 0.048, 0, 0.0065, 0) + [((0.0145, N - 0.012, 0), (1, 0.5, 0))],
           cuts=[*wins, *ser, bm_slab(rect(0.018, 0.058, 0.030, 0.060, .003), 0.020, 0.0085), bm_lathe([(N - 0.03, 0.0074), (N + 0.03, 0.0074)], 20) if False else bm_slab(rect(N - 0.004, N + 0.01, 0.0225, 0.0375, .006), 0.0152)])
    g.slab(rect(0.014, 0.062, 0.022, 0.0435, .003), 0.0225, 'steel', 0.9, bevel=0.0012)
    _irons(g, SY, -0.026, N - 0.014, 0.0475)
    for s in (1, -1): g.decal('EMBER', s * 0.0145, 0.012 if s > 0 else 0.040, 0.0190, 0.0056, 'paintB', 1.0)
    g.to('body')
    g.mark('gripR', (0, -0.050, 0.034), -0.25); g.mark('gripL', (-0.004, -0.060, 0.020), -0.25)
    g.meta = dict(sightY=SY, muzzle=[0, 0.030, -(N + 0.022)], port=[0.016, 0.042, -0.035], action=1, pivot=[0, 0, 0], grab=[0, -0.07, 0.02])
    return g


def needle():
    """Needle: a suppressed target pistol. A slim graphite slide and a long, square-shouldered can with a cyan throat."""
    g = Gun('needle')
    SY, HW, N = 0.0610, 0.0125, 0.140
    _frame(g, HW, N - 0.002, gw=0.028, base='polymer')
    # the can: an octagon-planed sleeve with a waist, vents near the front, a lit ring
    C = 0.030
    g.rod((0, 0.01, C), (0, 0.168, C), 0.0064, 'steel', 0.9, segs=16)
    can = bm_slab([(0.158, C - 0.0165, .002), (0.334, C - 0.0165, .003), (0.334, C + 0.0165, .003), (0.158, C + 0.0165, .002)], 0.033)
    k = 0.0165
    vents = [bm_slab(slot(a, a + 0.012, C - 0.0075, C + 0.0075, 0.007, .0015), 0.006, s * k) for a in (0.264, 0.282, 0.300) for s in (1, -1)]
    g.solid(can, 'paintA', bevel=0.0013, facets=[((k - 0.0098, 0, C + k), (1, 0, 1)), ((k - 0.0098, 0, C - k), (1, 0, -1))], cuts=[*vents, bm_lathe([(0, 0.0060), (0.05, 0.0060)], 18) if False else bm_slab(rect(0.206, 0.214, C - 0.03, C + 0.03, 0), 0.0032, k), bm_slab(rect(0.206, 0.214, C - 0.03, C + 0.03, 0), 0.0032, -k)])
    g.lathe([(0, 0.0090), (0, 0.0128), (0.0045, 0.0118), (0.0045, 0.0062), (0.001, 0.0058)], 'accent', at=(0, 0.334, C), segs=24, closed=True, bevel=0.0006)
    g.lathe([(0, 0.0066), (0, 0.0080), (0.0016, 0.0080), (0.0016, 0.0066)], 'glow', at=(0, 0.3372, C), segs=20, closed=True, bevel=0)
    g.rod((0, 0.330, C), (0, 0.3345, C), 0.0090, 'void', bevel=0)
    for s in (1, -1): g.flat(rect(0.222, 0.254, C - 0.0012, C + 0.0012, .0008), s * (k + 0.0002), 'glow', face=s)
    g.to('action')
    ser = [bm_slab(slot(-0.036 + i * 0.0058, -0.0332 + i * 0.0058, 0.019, 0.040, 0.005, .0003), 0.0030, s * 0.0135) for i in range(7) for s in (1, -1)]
    fl = [bm_slab([(0.066, 0.024, .002), (0.118, 0.024, .002), (0.126, 0.036, .002), (0.074, 0.036, .002)], 0.0030, s * 0.0135) for s in (1, -1)]
    g.slab([(-0.044, 0.0140), (N, 0.0140), (N + 0.004, 0.026, .003), (N - 0.004, 0.0445, .004), (-0.030, 0.0455, .006), (-0.044, 0.038, .006)], 0.027, 'paintA', bevel=0.0014, facets=edges(0.0135, 0.0455, 0, 0.006, 0) + [((0.0135, N - 0.014, 0), (1, 0.45, 0))],
           cuts=[*ser, *fl, bm_slab(rect(0.012, 0.050, 0.030, 0.060, .003), 0.020, 0.0085)])
    g.slab(rect(0.008, 0.054, 0.022, 0.0415, .003), 0.0210, 'steel', 0.9, bevel=0.0012)
    _irons(g, SY, -0.026, N - 0.018, 0.0450, hw=0.0100)
    for s in (1, -1): g.decal('NEEDLE', s * 0.0135, 0.006 if s > 0 else 0.040, 0.0185, 0.0052, 'steel', 1.1)
    g.to('body')
    g.mark('gripR', (0, -0.050, 0.034), -0.25); g.mark('gripL', (-0.004, -0.060, 0.020), -0.25)
    g.meta = dict(sightY=SY, muzzle=[0, C, -0.346], port=[0.015, 0.04, -0.03], action=1, pivot=[0, 0, 0], grab=[0, -0.07, 0.02])
    return g


def flicker():
    """Flicker: a full-auto machine pistol. A blocky slide with a stepped compensator, volt-yellow frame, a long magazine and a stub foregrip."""
    g = Gun('flicker')
    SY, HW, N = 0.0620, 0.0145, 0.128
    _frame(g, HW, N, rail=False, gw=0.030, gd=0.046, base='paintB', guard=0.054)
    # compensator block fixed to the frame, three ports breathing upward
    ports = [bm_slab(slot(a, a + 0.0075, 0.036, 0.07, 0.003, .001), 0.0165) for a in (0.139, 0.152)]
    side = [bm_slab(slot(0.138, 0.158, 0.022, 0.036, 0.004, .003), 0.006, s * 0.0155) for s in (1, -1)]
    g.slab([(N + 0.004, -0.012, .003), (0.166, -0.006, .005), (0.170, 0.030, .005), (0.158, 0.0485, .005), (N + 0.004, 0.0500, .002)], 0.031, 'paintB', bevel=0.0018, facets=edges(0.0155, 0.049, -0.012, 0.007, 0.005), cuts=[*ports, *side])
    g.lathe([(0, 0.0052), (0, 0.0090), (0.004, 0.0080), (0.004, 0.0052)], 'accent', at=(0, 0.168, 0.032), segs=22, closed=True, bevel=0.0006)
    g.rod((0, 0.162, 0.032), (0, 0.1695, 0.032), 0.0056, 'void', bevel=0)
    # stub foregrip, raked forward
    g.loft(spline([dict(at=(0.104, -0.008), w=0.024, h=0.030, e=3.4), dict(at=(0.109, -0.030), w=0.021, h=0.024, e=2.8), dict(at=(0.115, -0.056), w=0.023, h=0.026, e=2.8)], 3), 'grip', n=20, bevel=0.002)
    for i in range(3): g.box((0.0245, 0.016, 0.003), (0, 0.1075 + i * 0.0025, -0.024 - i * 0.010), 'grip', 1.45, bevel=0.0009, seg=1)
    # auto selector on the left, big and yellow-tipped
    g.rod((-0.0140, -0.030, 0.0235), (-0.0190, -0.030, 0.0235), 0.0050, 'metal', bevel=0.0006)
    g.to('mag')
    dv = lambda t: (-0.022 - 0.2474 * t, -0.010 - 0.9689 * t)
    g.loft([dict(at=dv(0.10), dir=(-0.2474, -0.9689), w=0.0245, h=0.036, e=4), dict(at=dv(0.166), dir=(-0.2474, -0.9689), w=0.0245, h=0.036, e=4)], 'polymer', 1.2, n=20, bevel=0.0012)
    for i in range(3): g.box((0.0262, 0.024, 0.003), (0, *dv(0.122 + i * 0.012)), 'polymer', 1.5, rot=(-0.25, 0, 0), bevel=0.0008, seg=1)
    g.loft([dict(at=dv(0.163), dir=(-0.2474, -0.9689), w=0.029, h=0.043, e=3.6), dict(at=dv(0.176), dir=(-0.2474, -0.9689), w=0.027, h=0.041, e=3.6)], 'paintB', n=24, bevel=0.0016)
    g.to('action')
    ser = [bm_slab(slot(-0.038 + i * 0.0072, -0.0335 + i * 0.0072, 0.019, 0.044, 0.006, .0005), 0.0036, s * 0.0155) for i in range(5) for s in (1, -1)]
    pan = [bm_slab([(0.060, 0.021, .002), (0.118, 0.021, .002), (0.118, 0.034, .002), (0.070, 0.034, .002)], 0.0032, s * 0.0155) for s in (1, -1)]
    g.slab([(-0.046, 0.0145), (N, 0.0145), (N, 0.0510, .002), (-0.034, 0.0520, .006), (-0.046, 0.044, .006)], 0.031, 'paintA', bevel=0.0016, facets=edges(0.0155, 0.052, 0, 0.0065, 0),
           cuts=[*ser, *pan, bm_slab(rect(0.012, 0.050, 0.034, 0.066, .003), 0.022, 0.0095)])
    for s in (1, -1): g.flat([(0.066, 0.0245), (0.114, 0.0245), (0.114, 0.0305), (0.0705, 0.0305)], s * 0.0142, 'glow', face=s)
    g.slab(rect(0.008, 0.054, 0.024, 0.0465, .003), 0.0240, 'steel', 0.9, bevel=0.0012)
    _irons(g, SY, -0.028, N - 0.010, 0.0515)
    for s in (1, -1): g.decal('FLICKER', s * 0.0155, 0.004 if s > 0 else 0.046, 0.0190, 0.0056, 'paintB', 1.0)
    g.to('body')
    for s in (1, -1): g.decal('hazard', s * 0.0145, 0.058 if s > 0 else 0.092, 0.0030, 0.0046, 'polymer', 0.9)
    g.mark('gripR', (0, -0.050, 0.034), -0.25); g.mark('gripL', (-0.004, -0.060, 0.020), -0.25)
    g.meta = dict(sightY=SY, muzzle=[0, 0.032, -0.178], port=[0.016, 0.044, -0.030], action=1, pivot=[0, 0, 0], grab=[0, -0.09, 0.03])
    return g


def warden():
    """Harrow: a heavy revolver. A ribbed barrel over a full lug, a deep-fluted cylinder, a walnut grip that fills the hand."""
    g = Gun('warden')
    SY, C = 0.0660, 0.036          # bore line
    # frame with a window for the cylinder
    win = bm_slab([(0.004, 0.0105, .003), (0.058, 0.0105, .003), (0.058, 0.0560, .003), (0.004, 0.0560, .003)], 0.08)
    g.slab([(-0.046, -0.006, .006), (-0.024, -0.014, .004), (0.074, -0.010, .004), (0.082, 0.006, .004), (0.082, 0.0555, .003), (-0.014, 0.0590, .004), (-0.034, 0.044, .012), (-0.052, 0.018, .010)], 0.0225, 'paintA', bevel=0.0018, cuts=[win], facets=edges(0.01125, 0.059, 0, 0.0035, 0))
    # barrel shroud: flat-sided, full lug, planed, three vents under the rib
    vents = [bm_slab(slot(a, a + 0.024, 0.0505, 0.0555, 0.004, .0022), 0.05) for a in (0.094, 0.128, 0.162)]
    g.slab([(0.080, 0.006, .004), (0.196, 0.010, .010), (0.210, 0.022, .006), (0.212, 0.0600, .003), (0.080, 0.0600)], 0.0235, 'paintA', bevel=0.0018, facets=edges(0.01175, 0.060, 0.008, 0.0035, 0.0065), cuts=[*vents, *[bm_slab([(0.100, 0.018, .002), (0.186, 0.021, .002), (0.192, 0.028, .002), (0.100, 0.028, .002)], 0.0028, s * 0.01175) for s in (1, -1)]])
    for s in (1, -1): g.flat([(0.103, 0.0205), (0.184, 0.0232), (0.187, 0.0255), (0.103, 0.0255)], s * 0.0106, 'glow', face=s)
    g.lathe([(0, 0.0058), (0, 0.0096), (0.0045, 0.0086), (0.0045, 0.0058)], 'accent', at=(0, 0.2110, C), segs=24, closed=True, bevel=0.0006)
    g.rod((0, 0.200, C), (0, 0.2125, C), 0.0062, 'void', bevel=0)
    g.rod((0, 0.058, C), (0, 0.082, C), 0.0085, 'steel', 0.8)
    # serrated top strap
    for i in range(9): g.box((0.0095, 0.0022, 0.0012), (0, 0.092 + i * 0.0125, 0.0603), 'polymer', 0.7, bevel=0.0004, seg=1)
    # hammer, recoil shield, thumb latch, screws
    g.slab([(-0.030, 0.034, .002), (-0.014, 0.036), (-0.013, 0.056, .002), (-0.026, 0.062, .003), (-0.046, 0.064, .003), (-0.042, 0.056, .004), (-0.031, 0.050, .006)], 0.0085, 'steel', 0.9, bevel=0.0012)
    g.lathe([(0, 0.0225), (0.006, 0.0235), (0.010, 0.0235)], 'paintA', at=(0, -0.0065, C - 0.003), segs=28, bevel=0.001) if False else None
    g.slab([(-0.020, 0.012, .002), (-0.002, 0.012, .002), (-0.002, 0.021, .003), (-0.016, 0.022, .003)], 0.004, 'accent', x=-0.0125, bevel=0.001)
    for u, v in ((-0.024, 0.004), (0.066, 0.000)):
        for s in (1, -1): g.bolt(s * 0.01125, u, v, 0.0030, m='accent', shade=1, h=0.0008)
    trigger(g, 0.002, -0.010, w=0.0115, guard=0.056, drop=0.034, m='paintA')
    # walnut grip: a bird's head sweep with an inset medallion
    ks = [dict(at=(-0.030, 0.002), w=0.024, h=0.046, e=3.0, pinch=0.1), dict(at=(-0.042, -0.024), w=0.029, h=0.042, e=2.5, pinch=0.2), dict(at=(-0.052, -0.054), w=0.034, h=0.043, e=2.4, pinch=0.22), dict(at=(-0.064, -0.084), w=0.034, h=0.046, e=2.5, pinch=0.18), dict(at=(-0.074, -0.108), w=0.031, h=0.048, e=2.8, pinch=0.12)]
    g.loft(spline(ks, 5), 'wood', n=26, bevel=0.0022)
    for i in range(6): g.box((0.0345, 0.018, 0.0022), (0, -0.048 - i * 0.0040, -0.046 - i * 0.0085), 'wood', 0.62, rot=(0.12, 0, 0), bevel=0.0007, seg=1)
    for s in (1, -1): g.rod((s * 0.0120, -0.040, -0.022), (s * 0.0152, -0.040, -0.022), 0.0058, 'accent', segs=20, bevel=0.0008)
    g.loft([dict(at=(-0.0745, -0.109), dir=(-0.35, -1), w=0.0325, h=0.050, e=2.8, pinch=0.12), dict(at=(-0.0765, -0.115), dir=(-0.35, -1), w=0.030, h=0.047, e=2.8, pinch=0.12)], 'accent', n=26, bevel=0.0014)
    # sights
    g.slab([(-0.018, 0.0575), (0.000, 0.0575), (-0.002, SY + 0.0006, .001), (-0.014, SY + 0.0006, .001)], 0.019, 'polymer', 0.9, bevel=0.0007, cuts=[bm_slab(rect(-0.03, 0.01, SY - 0.0055, SY + 0.01, 0), 0.0058)])
    for s in (1, -1): g.lathe([(0, 0.0013), (0.0004, 0.0013)], 'glow', at=(s * 0.0062, -0.0148, SY - 0.0022), to=(s * 0.0062, -0.02, SY - 0.0022), segs=12, bevel=0)
    g.slab([(0.176, 0.0590), (0.206, 0.0590), (0.203, SY + 0.0002, .002), (0.196, SY + 0.0002, .001)], 0.0040, 'polymer', 0.9, bevel=0.0005)
    g.lathe([(0, 0.0014), (0.0004, 0.0014)], 'amber', at=(0, 0.1935, SY - 0.0018), to=(0, 0.18, SY - 0.0018), segs=12, bevel=0)
    for s in (1, -1): g.decal('HARROW', s * 0.01175, 0.104 if s > 0 else 0.152, 0.0345, 0.0078, 'accent', 1.1)
    # cylinder: seven deep flutes, chambers with brass showing behind
    g.to('action')
    X = C - 0.0065 - 0.0
    fl = []
    for i in range(7):
        a = 2 * math.pi * (i + 0.5) / 7
        c = bm_lathe([(0.018, 0.0001), (0.024, 0.0052), (0.06, 0.0060)], 12)
        from mathutils import Matrix
        c.transform(Matrix.Translation((math.cos(a) * 0.0232, 0, math.sin(a) * 0.0232)))
        fl.append(c)
    g.lathe([(0, 0.0195), (0.0015, 0.0205), (0.047, 0.0205), (0.050, 0.0185)], 'steel', 0.75, at=(0, 0.0065, X), segs=36, cuts=fl, bevel=0.0009, angle=32)
    for r, m, u0, u1 in ((0.0050, 'void', 0.0062, 0.0070), (0.0056, 'brass', 0.0045, 0.0068)):
        # the empty chambers, and the seven rounds in front of them (their own part: a reload throws them out)
        if m == 'brass': g.to('rounds')
        for i in range(7):
            a = 2 * math.pi * i / 7
            x, z = math.cos(a) * 0.0128, math.sin(a) * 0.0128
            g.rod((x, u0, X + z), (x, u1, X + z), r, m, segs=14, bevel=0.0005 if m == 'brass' else 0)
    g.to('body')
    g.mark('gripR', (0, -0.052, 0.040), -0.25); g.mark('gripL', (-0.004, -0.062, 0.026), -0.25)
    g.meta = dict(sightY=SY, muzzle=[0, C, -0.224], port=[0, 0, 0], action=4, pivot=[0, round(X, 4), 0], grab=[0, -0.04, 0])
    return g


# ---------------------------------------------------------------- close range

def hornet():
    """Hornet: the all-round SMG. A rounded moss shell drawn down to a short nose, a vertical foregrip, a tube red dot, a wire-thin folding stock."""
    g = Gun('smg')
    SY, HW = 0.0830, 0.0245
    shell = [(-0.112, -0.022, .004), (0.150, -0.024, .010), (0.236, -0.018, .010), (0.262, 0.000, .008), (0.258, 0.020, .008), (0.226, 0.036, .016), (-0.080, 0.040, .012), (-0.114, 0.026, .010)]
    side = [(0.128, -0.006, .003), (0.206, -0.006, .003), (0.218, 0.008, .003), (0.140, 0.008, .003)]
    g.slab(shell, 2 * HW, 'paintA', bevel=0.0024, seg=3, facets=edges(HW, 0.040, -0.024, 0.011, 0.007) + [((HW, 0.196, 0), (1, 0.20, 0))],
           cuts=[bm_slab(rect(0.012, 0.070, 0.006, 0.024, .003), 0.010, HW), *[bm_slab(side, 0.008, s * HW) for s in (1, -1)], bm_slab(rect(-0.040, 0.110, 0.0235, 0.0285, .002), 0.008, -HW), *[bm_slab(slot(a, a + 0.0075, -0.012, 0.012, 0.008, .002), 0.012, s * 0.0235) for a in (0.224, 0.236) for s in (1, -1)]])
    for s in (1, -1): g.flat([(0.136, -0.003), (0.203, -0.003), (0.210, 0.005), (0.143, 0.005)], s * (HW - 0.0036), 'glow', face=s)
    g.to('handle'); g.slab(rect(0.026, 0.040, 0.0215, 0.0305, .003), 0.013, 'accent', x=-0.028, bevel=0.0018); g.to('body')          # cocking tab, its own part
    # lower: dark, with a deep magazine well
    g.slab([(-0.104, -0.018), (-0.104, -0.044, .006), (0.036, -0.047, .004), (0.044, -0.070, .003), (0.120, -0.068, .004), (0.126, -0.046, .006), (0.186, -0.034, .008), (0.186, -0.018)], 0.0430, 'paintB', 1.05, bevel=0.0018, facets=edges(0.0215, 0, -0.068, 0, 0.005))
    for s in (1, -1):
        g.ribs(0.056, 0.110, 5, -0.062, -0.034, 0.0215, 0.0010, 'paintB', 1.35, lean=0.006, sides=(s,))
        g.bolt(s * 0.0215, -0.088, -0.030, 0.0038); g.bolt(s * 0.0215, 0.160, -0.029, 0.0034)
    selector(g, 0.0215, -0.046, -0.032)
    u = barrel(g, 0.008, 0.250, [(0.020, 0.0135), (0.044, 0.0092), (0.006, 0.0112)])
    brake(g, 0.008, u, 0.046, 0.0135, 'polymer', 1.15, ports=2)
    # vertical foregrip on a short rail
    g.rail(0.176, 0.246, -0.0195, 0.020, 'polymer', 1.1, base=False) if False else None
    g.loft(spline([dict(at=(0.216, -0.020), w=0.030, h=0.040, e=3.6), dict(at=(0.219, -0.040), w=0.027, h=0.031, e=2.7), dict(at=(0.223, -0.074), w=0.029, h=0.033, e=2.5), dict(at=(0.226, -0.100), w=0.030, h=0.036, e=2.9)], 4), 'grip', n=24, bevel=0.0024)
    for i in range(5): g.box((0.0305, 0.018, 0.003), (0, 0.2195 + i * 0.0012, -0.046 - i * 0.0105), 'grip', 1.45, bevel=0.0009, seg=1)
    # rail and tube sight
    g.rail(-0.012, 0.176, 0.0475, 0.0205, 'polymer', 1.2)
    g.slab([(-0.092, 0.037), (-0.016, 0.037), (-0.018, 0.0440, .003), (-0.084, 0.0430, .004)], 0.021, 'paintB', 1.1, bevel=0.0016, facets=edges(0.0105, 0.044, 0, 0.004, 0))
    foot(g, 0.002, 0.034, 0.0475, SY - 0.0208, 0.022, 'polymer', 1.1)
    ring_sight(g, SY, 0.000, 0.037, 0.0176, 0.0197, 1.27, 'polymer', 1.2, wide=1.33)
    turret(g, (0, 0.018, SY + 0.0222), (0, 0.018, SY + 0.0295), 0.0062, 'polymer', 'accent'); turret(g, (0.0222, 0.018, SY), (0.0305, 0.018, SY), 0.0062, 'polymer', 'accent')
    lens(g, SY, 0.003, 0.0179)
    grip(g, -0.032, -0.042, h=0.094, rake=0.30, w=0.030)
    trigger(g, -0.026, -0.044, guard=0.060, drop=0.031)
    # folding stock: hinge, two struts, a slim shoulder plate
    g.slab([(-0.136, -0.018, .004), (-0.108, -0.018), (-0.108, 0.026), (-0.130, 0.026, .006)], 0.038, 'polymer', 1.1, bevel=0.0018)
    g.rod((0.018, -0.126, 0.004), (0.0225, -0.126, 0.004), 0.0070, 'accent', segs=20, bevel=0.0009)
    for v0, v1 in ((0.018, 0.012), (-0.010, -0.030)): g.rod((0, -0.130, v0), (0, -0.316, v1), 0.0064, 'metal', 1.0, segs=14, bevel=0)
    g.slab([(-0.236, 0.002, .004), (-0.300, -0.016, .004), (-0.300, 0.004, .004), (-0.246, 0.012, .004)], 0.010, 'polymer', 1.1, bevel=0.0014)
    pad(g, -0.334, -0.064, 0.028, 0.036, t=0.022)
    for s in (1, -1):
        g.decal('HORNET', s * HW, -0.092 if s > 0 else -0.032, 0.0010, 0.0105, 'paintB', 1.0)
        g.decal('arrows', s * HW, 0.088 if s > 0 else 0.108, -0.0125, 0.0070, 'accent', 1.2)
    g.to('mag'); g.mark('magWell', (0, -0.05, -0.08))
    mag(g, [(0.081, -0.052), (0.083, -0.120), (0.086, -0.182)], 0.0245, 0.040, 'polymer', 1.25, 'paintA', ribs=2, window=(0.26, 0.72))
    port(g, HW, 0.012, 0.070, 0.006, 0.024)
    g.to('body')
    g.mark('gripR', (0, -0.092, 0.052), -0.30); g.mark('gripL', (0.006, -0.058, -0.206), -0.06)
    g.meta = dict(sightY=SY, muzzle=[0, 0.008, -(u + 0.052)], port=[0.03, 0.016, -0.041], action=0, pivot=[0, 0, 0], grab=[0.004, -0.09, 0.128], hold='wrap')
    return g


def rattler():
    """Rattler: the fastest gun in the game. Hard-planed viper-green shell, a raked magazine, a snub compensator, pink venom line."""
    g = Gun('rattler')
    SY, HW = 0.0770, 0.0230
    shell = [(-0.104, -0.024, .004), (0.020, -0.026, .003), (0.066, -0.040, .003), (0.196, -0.040, .008), (0.236, -0.014, .004), (0.236, 0.016, .004), (0.206, 0.034, .004), (-0.070, 0.038, .004), (-0.104, 0.020, .004)]
    gill = [bm_slab([(a, -0.020, .0015), (a + 0.010, -0.020, .0015), (a + 0.026, 0.012, .0015), (a + 0.016, 0.012, .0015)], 0.009, s * HW) for a in (0.118, 0.140, 0.162) for s in (1, -1)]
    g.slab(shell, 2 * HW, 'paintA', bevel=0.0018, facets=edges(HW, 0.038, -0.040, 0.013, 0.008) + [((HW, 0.170, 0), (1, 0.26, 0))], cuts=[*gill, bm_slab([(0.002, 0.004, .002), (0.056, 0.004, .002), (0.064, 0.021, .002), (0.002, 0.021, .002)], 0.010, HW),
           *[bm_slab([(-0.080, -0.012, .002), (0.040, -0.012, .002), (0.050, -0.006, .002), (-0.074, -0.006, .002)], 0.005, s * HW) for s in (1, -1)]])
    for s in (1, -1): g.flat([(-0.076, -0.0105), (0.041, -0.0105), (0.046, -0.0075), (-0.073, -0.0075)], s * (HW - 0.0020), 'glow', face=s)
    g.slab([(-0.060, 0.012, .002), (-0.036, 0.012, .002), (-0.030, 0.022, .002), (-0.060, 0.022, .002)], 0.012, 'accent', x=-0.0262, bevel=0.0016)
    g.slab([(-0.096, -0.020), (-0.096, -0.046, .005), (0.024, -0.048, .003), (0.040, -0.072, .003), (0.112, -0.066, .003), (0.120, -0.036, .003), (0.060, -0.030)], 0.0400, 'paintB', 1.05, bevel=0.0018, facets=edges(0.0200, 0, -0.07, 0, 0.005))
    for s in (1, -1): g.bolt(s * 0.020, -0.082, -0.034, 0.0036); g.bolt(s * 0.020, 0.030, -0.036, 0.0036)
    selector(g, 0.0200, -0.040, -0.035)
    # compensator: a wedge with ports on top
    g.rod((0, 0.228, 0.006), (0, 0.262, 0.006), 0.0120, 'metal', 0.9, segs=18)
    g.slab([(0.250, -0.012, .003), (0.292, -0.006, .003), (0.296, 0.012, .003), (0.286, 0.022, .003), (0.250, 0.022, .003)], 0.030, 'polymer', 1.15, bevel=0.0014, facets=edges(0.015, 0.022, -0.012, 0.005, 0.005), cuts=[bm_slab(rect(a, a + 0.0070, 0.008, 0.04, .001), 0.018) for a in (0.260, 0.274)])
    g.lathe([(0, 0.0052), (0, 0.0088), (0.004, 0.0078), (0.004, 0.0052)], 'accent', at=(0, 0.2940, 0.006), segs=22, closed=True, bevel=0.0005)
    g.rod((0, 0.290, 0.006), (0, 0.2958, 0.006), 0.0056, 'void', bevel=0)
    for i in range(6): g.box((0.026, 0.007, 0.006), (0, 0.128 + i * 0.013, -0.0405), 'grip', 1.2, bevel=0.0014, seg=1)
    # sight: a low, angular reflex window
    g.rail(-0.010, 0.120, 0.0455, 0.0200, 'polymer', 1.2)
    g.slab([(-0.080, 0.034), (-0.014, 0.036), (-0.014, 0.0425, .002), (-0.066, 0.0415, .003)], 0.020, 'paintB', 1.1, bevel=0.0015, facets=edges(0.010, 0.0425, 0, 0.004, 0))
    foot(g, 0.004, 0.036, 0.0455, SY - 0.0165, 0.025, 'polymer', 1.1)
    window(g, SY, 0.006, 0.024, 0.033, 0.0245, t=0.0026, e=7.0, flare=1.14, m='polymer', shade=1.15)
    g.slab([(-0.006, SY - 0.0165, .002), (0.008, SY - 0.0165), (0.008, SY - 0.0120), (-0.004, SY - 0.0135, .002)], 0.026, 'polymer', 1.1, bevel=0.0010)
    grip(g, -0.028, -0.044, h=0.092, rake=0.30, w=0.030)
    trigger(g, -0.022, -0.046, guard=0.058, drop=0.030)
    # stock: one bent arm and a folding plate
    g.slab([(-0.100, -0.016), (-0.100, 0.020), (-0.128, 0.020, .004), (-0.262, 0.004, .010), (-0.300, 0.006, .003), (-0.300, -0.010, .003), (-0.250, -0.014, .010), (-0.132, -0.002, .010), (-0.118, -0.016, .004)], 0.018, 'polymer', 1.1, bevel=0.0020)
    g.rod((0.007, -0.112, 0.003), (0.0125, -0.112, 0.003), 0.0070, 'accent', segs=20, bevel=0.0008)
    pad(g, -0.322, -0.056, 0.026, 0.036, t=0.024)
    for s in (1, -1): g.decal('RATTLER', s * HW, 0.054 if s > 0 else 0.112, -0.0300, 0.0095, 'paintB', 1.1)
    g.to('mag'); g.mark('magWell', (0, -0.07, -0.088))
    mag(g, [(0.079, -0.054), (0.090, -0.100), (0.108, -0.150), (0.128, -0.194)], 0.0235, 0.041, 'polymer', 1.25, 'paintA', ribs=2, window=(0.26, 0.74))
    port(g, HW, 0.002, 0.060, 0.004, 0.021)
    g.to('body')
    g.mark('gripR', (0, -0.092, 0.050), -0.30); g.mark('gripL', (0, -0.044, -0.172))
    g.meta = dict(sightY=SY, muzzle=[0, 0.006, -0.302], port=[0.026, 0.013, -0.031], action=0, pivot=[0, 0, 0], grab=[0.004, -0.076, 0.078])
    return g


def bulwark():
    """Bulwark: the pump shotgun. A slab receiver with oxblood cheeks, a heat shield over twin tubes, walnut you want to hold, four spare shells."""
    g = Gun('shotgun')
    SY, HW = 0.0600, 0.0225
    cheek = [(-0.098, -0.020, .003), (0.076, -0.020, .003), (0.090, -0.006, .003), (0.090, 0.018, .003), (-0.074, 0.018, .003), (-0.098, 0.000, .003)]
    g.slab([(-0.132, -0.030, .006), (0.112, -0.034, .004), (0.118, -0.004, .004), (0.112, 0.028, .004), (0.096, 0.038, .006), (-0.104, 0.038, .012), (-0.134, 0.022, .008)], 2 * HW, 'paintA', bevel=0.0022, seg=3, facets=edges(HW, 0.038, -0.034, 0.009, 0.006),
           cuts=[*[bm_slab(cheek, 0.0044, s * HW) for s in (1, -1)], bm_slab(rect(-0.014, 0.062, 0.000, 0.0225, .003), 0.012, HW)])
    for s in (1, -1):
        g.slab([(-0.0955, -0.0178, .002), (0.075, -0.0178, .002), (0.0878, -0.005, .002), (0.0878, 0.0158, .002), (-0.073, 0.0158, .002), (-0.0955, -0.001, .002)], 0.0030, 'paintB', x=s * (HW - 0.0010), bevel=0.0009, cuts=[bm_slab(rect(-0.0165, 0.0645, -0.0025, 0.03, .003), 0.02, 0.0215)] if s > 0 else [])
        g.bolt(s * HW, -0.114, -0.016, 0.0042); g.bolt(s * HW, 0.100, -0.020, 0.0042)
    # magazine tube, barrel, heat shield
    g.rod((0, 0.10, -0.0205), (0, 0.520, -0.0205), 0.0122, 'metal', 0.9, segs=22, bevel=0.0012)
    g.lathe([(0, 0.0135), (0.022, 0.0135), (0.028, 0.0100)], 'accent', at=(0, 0.518, -0.0205), segs=24, bevel=0.0012)
    g.rod((0, 0.10, 0.012), (0, 0.640, 0.012), 0.0122, 'metal', 0.75, segs=22, bevel=0.0008)
    sh = [bm_slab(slot(a, a + 0.018, 0.0105, 0.0205, 0.006, .0035), 0.05) for a in [0.150 + i * 0.030 for i in range(9)]]
    g.slab([(0.114, 0.006), (0.430, 0.006), (0.430, 0.026, .004), (0.424, 0.0320, .003), (0.114, 0.0320)], 0.0340, 'polymer', 1.15, bevel=0.0014, facets=edges(0.017, 0.032, 0, 0.008, 0), cuts=sh)
    brake(g, 0.012, 0.632, 0.052, 0.0165, 'polymer', 1.1, ports=3, bore=0.0092)
    g.slab([(0.486, -0.036, .003), (0.508, -0.036, .003), (0.508, 0.018, .003), (0.486, 0.018, .003)], 0.031, 'polymer', 1.1, bevel=0.0014, facets=edges(0.0155, 0.018, -0.036, 0.006, 0.006))
    # rib and bead
    g.slab([(0.100, 0.031), (0.424, 0.031), (0.424, 0.0365, .001), (0.100, 0.0400, .001)], 0.0120, 'polymer', 0.9, bevel=0.0008)
    aperture(g, SY, -0.060, 0.036, 0.0118, 0.0146, 'polymer', 0.022)
    post(g, SY - 0.0005, 0.612, 0.022, 'polymer', 'glow', w=0.0042, ears=0.0085)
    trigger(g, -0.040, -0.031, guard=0.060, drop=0.031)
    # walnut: pistol-gripped stock with a cheek line and a recoil pad
    ks = [dict(at=(-0.118, 0.004), w=0.040, h=0.056, e=3.4), dict(at=(-0.170, -0.004), w=0.038, h=0.052, e=2.8, pinch=0.05), dict(at=(-0.260, -0.020), w=0.040, h=0.080, e=2.9, pinch=0.12), dict(at=(-0.380, -0.028), w=0.042, h=0.108, e=3.0, pinch=0.10), dict(at=(-0.424, -0.030), w=0.042, h=0.114, e=3.0, pinch=0.10)]
    g.loft(spline(ks, 5), 'wood', n=28, bevel=0.0020)
    gk = [dict(at=(-0.066, -0.018), w=0.032, h=0.052, e=3.0, pinch=0.1), dict(at=(-0.080, -0.050), w=0.031, h=0.044, e=2.6, pinch=0.2), dict(at=(-0.096, -0.084), w=0.034, h=0.045, e=2.5, pinch=0.2), dict(at=(-0.112, -0.116), w=0.033, h=0.048, e=2.8, pinch=0.14)]
    g.loft(spline(gk, 4), 'wood', 0.96, n=26, bevel=0.0024)
    for i in range(6): g.box((0.0352, 0.020, 0.0024), (0, -0.0800 - i * 0.0042, -0.052 - i * 0.0092), 'wood', 0.6, rot=(0.15, 0, 0), bevel=0.0008, seg=1)
    pad(g, -0.446, -0.088, 0.024, 0.046, t=0.022)
    # side saddle: four shells on the left
    g.slab([(-0.070, -0.026, .003), (0.056, -0.026, .003), (0.056, 0.004, .003), (-0.070, 0.004, .003)], 0.0050, 'polymer', 1.0, x=-(HW + 0.0022), bevel=0.0012)
    for i in range(4):
        u = -0.052 + i * 0.030
        g.rod((-(HW + 0.0108), u, -0.034), (-(HW + 0.0108), u, 0.020), 0.0088, 'shellRed', segs=16, bevel=0.0012)
        g.lathe([(0, 0.0090), (0.012, 0.0090), (0.0128, 0.0096), (0.0150, 0.0096)], 'brass', at=(-(HW + 0.0108), u, 0.012), to=(-(HW + 0.0108), u, 0.03), segs=16, bevel=0.0005)
        g.slab([(u - 0.0105, -0.016, .001), (u + 0.0105, -0.016, .001), (u + 0.0105, -0.007, .001), (u - 0.0105, -0.007, .001)], 0.0205, 'polymer', 1.25, x=-(HW + 0.0105), bevel=0.0012)
    g.decal('BULWARK', HW + 0.0006, -0.082, -0.0145, 0.0095, 'polymer', 0.8)
    g.decal('12 GAUGE', HW + 0.0006, 0.030, -0.0140, 0.0042, 'polymer', 0.8)
    # pump: ribbed walnut on twin rails; the hand rides it
    g.to('action')
    rib = [bm_slab(slot(a, a + 0.006, -0.06, 0.03, 0.0, .001), 0.0060, s * 0.0270) for a in [0.212 + i * 0.0185 for i in range(8)] for s in (1, -1)]
    g.slab([(0.190, -0.034, .008), (0.216, -0.048, .012), (0.348, -0.048, .012), (0.372, -0.036, .010), (0.372, -0.010, .008), (0.190, -0.010, .008)], 0.050, 'wood', bevel=0.0024, seg=3, facets=edges(0.025, -0.010, -0.048, 0.005, 0.013), cuts=rib)
    for s in (1, -1): g.box((0.0030, 0.190, 0.0070), (s * 0.0190, 0.130, -0.012), 'steel', 0.8, bevel=0.0008)
    g.to('body')
    g.mark('gripR', (0, -0.074, 0.088), -0.42); g.mark('gripL', (0, -0.048, -0.282))
    g.meta = dict(sightY=SY, muzzle=[0, 0.012, -0.690], port=[0.03, 0.012, -0.024], action=2, pivot=[0, 0, 0])
    return g


def brawler():
    """Brawler: a semi-auto box-fed shotgun. Thick shoulders, riot-blue armour, a short vented shroud, a drum-wide magazine."""
    g = Gun('brawler')
    SY, HW = 0.0760, 0.0270
    g.slab([(-0.132, -0.026, .004), (0.150, -0.030, .003), (0.160, 0.006, .006), (0.150, 0.034, .006), (-0.100, 0.042, .010), (-0.134, 0.024, .008)], 2 * HW, 'paintA', bevel=0.0022, seg=3, facets=edges(HW, 0.042, -0.03, 0.011, 0.006),
           cuts=[bm_slab(rect(-0.004, 0.072, 0.002, 0.026, .003), 0.012, HW), *[bm_slab([(-0.112, -0.012, .003), (-0.034, -0.012, .003), (-0.024, 0.016, .003), (-0.100, 0.016, .003)], 0.004, s * HW) for s in (1, -1)]])
    # armour plates
    for s in (1, -1):
        g.slab([(-0.109, -0.0095, .002), (-0.036, -0.0095, .002), (-0.0275, 0.0135, .002), (-0.098, 0.0135, .002)], 0.0040, 'paintB', x=s * (HW - 0.0006), bevel=0.0012)
        g.bolt(s * (HW + 0.0014), -0.096, 0.002, 0.0036); g.bolt(s * (HW + 0.0014), -0.040, 0.002, 0.0036)
        g.bolt(s * HW, 0.134, -0.016, 0.0040)
    g.slab([(0.012, 0.0050, .002), (0.030, 0.0050, .002), (0.030, 0.0140, .002), (0.012, 0.0140, .002)], 0.018, 'accent', x=0.0345, bevel=0.0024) if False else None
    g.slab([(-0.120, -0.022), (-0.120, -0.042, .006), (0.018, -0.046, .004), (0.026, -0.066, .003), (0.134, -0.064, .003), (0.140, -0.026)], 0.0500, 'paintA', 0.85, bevel=0.0020, facets=edges(0.0250, 0, -0.065, 0, 0.006))
    selector(g, 0.0250, -0.060, -0.030)
    # shroud: armour over a fat barrel
    vents = [slot(a, a + 0.024, -0.010, 0.012, 0.010, .004) for a in (0.186, 0.226, 0.266, 0.306)]
    g.slab([(0.156, -0.038, .008), (0.330, -0.038, .014), (0.392, -0.022, .010), (0.396, 0.020, .008), (0.376, 0.036, .008), (0.156, 0.038, .006)], 0.056, 'paintB', bevel=0.0024, seg=3, facets=edges(0.028, 0.038, -0.038, 0.012, 0.011) + [((0.028, 0.330, 0), (1, 0.12, 0))], cuts=[bm_slab(v, 0.016, s * 0.028) for v in vents for s in (1, -1)])
    g.rod((0, 0.150, 0.006), (0, 0.40, 0.006), 0.0185, 'polymer', 0.7, segs=14, bevel=0)
    for s in (1, -1): g.flat(rect(0.182, 0.344, -0.0012, 0.0012, 0), s * 0.0188, 'glow', face=s)
    for i in range(9): g.box((0.032, 0.007, 0.006), (0, 0.206 + i * 0.0135, -0.0385 + max(0, i - 8) * 0.002), 'grip', 1.2, bevel=0.0015, seg=1)
    g.rod((0, 0.390, 0.006), (0, 0.510, 0.006), 0.0135, 'metal', 0.85, segs=22, bevel=0.001)
    # breaching muzzle with teeth
    teeth = []
    for i in range(8):
        a = 2 * math.pi * i / 8; c = bm_lathe([(0.048, 0.0046), (0.07, 0.0046)], 8)
        from mathutils import Matrix
        c.transform(Matrix.Translation((math.cos(a) * 0.0170, 0, math.sin(a) * 0.0170))); teeth.append(c)
    g.lathe([(0, 0.0150), (0.004, 0.0172), (0.054, 0.0172), (0.056, 0.0160), (0.056, 0.0100), (0.02, 0.0100), (0.02, 0)], 'polymer', 1.2, at=(0, 0.500, 0.006), segs=32, bevel=0.0008, cuts=teeth + [bm_slab(slot(a, a + 0.007, -0.008, 0.008, 0.002, .001), 0.016, s * 0.0172) for a in (0.014, 0.028) for s in (1, -1)])
    g.rod((0, 0.518, 0.006), (0, 0.522, 0.006), 0.0098, 'void', bevel=0)
    # rail with a ghost ring and a post
    g.rail(0.000, 0.148, 0.0500, 0.0215, 'polymer', 1.2)
    g.slab([(-0.100, 0.039), (-0.004, 0.039), (-0.004, 0.0470, .003), (-0.086, 0.0455, .005)], 0.024, 'paintA', 1.1, bevel=0.0018, facets=edges(0.012, 0.047, 0, 0.005, 0))
    aperture(g, SY, -0.040, 0.0445, 0.0128, 0.0158, 'polymer', 0.026)
    post(g, SY - 0.0005, 0.366, 0.034, 'polymer', 'glow', w=0.0036, ears=0.0100)
    grip(g, -0.032, -0.042, h=0.094, rake=0.34, w=0.033)
    trigger(g, -0.026, -0.043, guard=0.056, drop=0.031)
    g.slab([(-0.128, 0.030, .004), (-0.128, -0.026, .006), (-0.200, -0.034, .020), (-0.300, -0.070, .020), (-0.402, -0.074, .004), (-0.402, 0.036, .004), (-0.180, 0.038, .010)], 0.0440, 'paintA', bevel=0.0024, seg=3, facets=edges(0.022, 0.037, -0.074, 0.010, 0.008), cuts=[bm_slab([(-0.200, -0.014, .008), (-0.300, -0.044, .010), (-0.372, -0.046, .006), (-0.372, 0.004, .008), (-0.206, 0.010, .008)], 0.0085, s * 0.022) for s in (1, -1)])
    for s in (1, -1): g.slab([(-0.208, -0.010, .006), (-0.298, -0.037, .008), (-0.365, -0.039, .005), (-0.365, -0.002, .006), (-0.212, 0.004, .006)], 0.0030, 'paintB', x=s * 0.0190, bevel=0.0010)
    pad(g, -0.424, -0.076, 0.038, 0.046, t=0.022)
    for s in (1, -1):
        g.decal('BRAWLER', s * 0.0206, -0.350 if s > 0 else -0.268, -0.0240, 0.0120, 'paintA', 0.9)
        g.decal('hazard', s * 0.0250, 0.040 if s > 0 else 0.092, -0.0420, 0.0066, 'glow')
    g.to('mag'); g.mark('magWell', (0, -0.05, -0.08))
    mag(g, [(0.080, -0.050), (0.083, -0.100), (0.089, -0.156)], 0.0400, 0.080, 'polymer', 1.2, 'paintB', ribs=2, window=(0.26, 0.66), foot_h=0.014, rounds='shellRed')
    port(g, HW, -0.004, 0.072, 0.002, 0.026)
    g.to('action'); g.rod((HW - 0.004, 0.022, 0.0135), (HW + 0.0200, 0.022, 0.0135), 0.0056, 'accent', segs=16, bevel=0.0016)
    g.to('body')
    g.mark('gripR', (0, -0.090, 0.056), -0.34); g.mark('gripL', (0, -0.042, -0.262))
    g.meta = dict(sightY=SY, muzzle=[0, 0.006, -0.562], port=[0.032, 0.014, -0.034], action=0, pivot=[0, 0, 0], grab=[0.006, -0.10, 0.17])
    return g


# ---------------------------------------------------------------- long range

def verdict():
    """Verdict: a semi-auto marksman rifle. A long slab-sided handguard with stepped vents, a fluted barrel, a holographic box sight, a skeleton stock."""
    g = Gun('verdict')
    SY, HW = 0.0900, 0.0240
    g.slab([(-0.132, -0.020), (0.176, -0.020), (0.186, 0.006, .008), (0.176, 0.036, .005), (-0.118, 0.040, .006), (-0.134, 0.026, .006)], 2 * HW, 'paintA', bevel=0.0018, facets=edges(HW, 0.040, 0, 0.009, 0),
           cuts=[bm_slab(rect(0.006, 0.078, 0.004, 0.025, .003), 0.010, HW), *[bm_slab([(0.092, -0.008, .002), (0.160, -0.008, .002), (0.168, 0.004, .002), (0.160, 0.018, .002), (0.092, 0.018, .002)], 0.0034, s * HW) for s in (1, -1)], bm_slab(slot(-0.106, -0.014, 0.012, 0.0170, 0, .002), 0.005, HW), bm_slab(slot(-0.106, 0.070, 0.012, 0.0170, 0, .002), 0.005, -HW)])
    g.flat(rect(-0.102, -0.018, 0.0132, 0.0158, .001), HW - 0.0021, 'glow'); g.flat(rect(-0.102, 0.066, 0.0132, 0.0158, .001), -HW + 0.0021, 'glow', face=-1)
    g.slab([(-0.150, 0.030, .002), (-0.114, 0.030), (-0.114, 0.040), (-0.150, 0.040, .002)], 0.034, 'polymer', 1.2, bevel=0.0016, facets=[((0.012, -0.150, 0), (1, -0.8, 0))])
    g.slab([(-0.132, -0.018), (-0.132, -0.036, .006), (-0.094, -0.046, .006), (0.024, -0.046, .004), (0.036, -0.072, .003), (0.136, -0.070, .004), (0.142, -0.042, .006), (0.170, -0.034, .004), (0.170, -0.018)], 0.0450, 'paintA', 0.78, bevel=0.0018, facets=edges(0.0225, 0, -0.07, 0, 0.005))
    for s in (1, -1):
        for u, v in ((0.154, -0.027), (-0.114, -0.027)): g.bolt(s * 0.0225, u, v, 0.0040, h=0.0010)
        g.ribs(0.052, 0.122, 5, -0.064, -0.036, 0.0225, 0.0010, 'paintA', 1.05, lean=0.006, sides=(s,))
    selector(g, 0.0225, -0.066, -0.031)
    # handguard: long, square-shouldered, two rows of stepped slots
    hi = [slot(a, a + 0.030, 0.006, 0.0155, 0.004, .003) for a in [0.214 + i * 0.044 for i in range(6)]]
    lo = [slot(a, a + 0.030, -0.0195, -0.0100, 0.004, .003) for a in [0.236 + i * 0.044 for i in range(5)]]
    g.slab([(0.182, -0.036, .004), (0.196, -0.040, .004), (0.470, -0.034, .010), (0.506, -0.016, .006), (0.506, 0.018, .006), (0.486, 0.034, .006), (0.182, 0.038, .004)], 0.050, 'paintB', bevel=0.0020, seg=3, facets=edges(0.025, 0.038, -0.040, 0.010, 0.011) + [((0.025, 0.430, 0), (1, 0.10, 0))], cuts=[bm_slab(v, 0.014, s * 0.025) for v in hi + lo for s in (1, -1)])
    g.rod((0, 0.180, 0.004), (0, 0.500, 0.004), 0.0175, 'polymer', 0.75, segs=14, bevel=0)
    for i in range(10): g.box((0.029, 0.0065, 0.006), (0, 0.262 + i * 0.0135, -0.0395 + i * 0.0003), 'grip', 1.2, bevel=0.0014, seg=1)
    for s in (1, -1): g.bolt(s * 0.0249, 0.196, 0.0, 0.0036, h=0.0010)
    # fluted barrel, long brake
    fl = []
    from mathutils import Matrix
    for i in range(6):
        a = 2 * math.pi * i / 6; c = bm_lathe([(0.04, 0.0001), (0.05, 0.0030), (0.17, 0.0030), (0.18, 0.0001)], 8)
        c.transform(Matrix.Translation((math.cos(a) * 0.0118, 0, math.sin(a) * 0.0118))); fl.append(c)
    g.lathe([(0, 0.0128), (0.030, 0.0118), (0.236, 0.0106)], 'metal', 0.95, at=(0, 0.490, 0.006), segs=30, cuts=fl, bevel=0.0005, angle=30)
    brake(g, 0.006, 0.722, 0.070, 0.0155, 'polymer', 1.2, ports=4)
    g.rail(0.030, 0.176, 0.0500, 0.0215, 'polymer', 1.2); g.rail(0.196, 0.470, 0.0480, 0.0200, 'polymer', 1.2)
    g.slab([(-0.108, 0.038), (0.026, 0.038), (0.024, 0.0465, .003), (-0.098, 0.0450, .004)], 0.022, 'paintA', 1.05, bevel=0.0018, facets=edges(0.011, 0.0465, 0, 0.004, 0))
    # the holo sight: a deep box, open window, battery tube along the left
    foot(g, 0.034, 0.090, 0.0500, SY - 0.0215, 0.030, 'polymer', 1.1)
    window(g, SY, 0.040, 0.036, 0.040, 0.031, t=0.0034, e=8.0, flare=1.18, m='polymer', shade=1.15, hood=0.008, glass=0.45)
    g.slab([(0.034, SY - 0.0215, .003), (0.094, SY - 0.0215, .003), (0.090, SY - 0.0165, .002), (0.036, SY - 0.0165, .002)], 0.040, 'polymer', 1.1, bevel=0.0014)
    g.rod((-0.0225, 0.040, SY - 0.0165), (-0.0225, 0.090, SY - 0.0165), 0.0060, 'polymer', 1.3, segs=16, bevel=0.0012); g.rod((-0.0225, 0.086, SY - 0.0165), (-0.0225, 0.094, SY - 0.0165), 0.0066, 'accent', segs=18, bevel=0.0010)
    grip(g, -0.032, -0.042, h=0.096, rake=0.34)
    trigger(g, -0.026, -0.044, guard=0.060, drop=0.031)
    # stock: tube, skeleton frame, cheek riser on two posts
    g.rod((0, -0.130, 0.008), (0, -0.290, 0.008), 0.0140, 'polymer', 1.1, segs=20, bevel=0.001)
    g.slab([(-0.222, 0.030, .008), (-0.222, -0.014, .008), (-0.262, -0.028, .016), (-0.330, -0.072, .016), (-0.402, -0.082, .004), (-0.402, 0.036, .004), (-0.300, 0.036, .02)], 0.040, 'paintB', bevel=0.0024, seg=3, facets=edges(0.020, 0.036, -0.082, 0.009, 0.007), cuts=[bm_slab([(-0.288, -0.022, .008), (-0.340, -0.058, .008), (-0.386, -0.062, .006), (-0.386, -0.006, .006), (-0.300, -0.004, .008)], 0.1)])
    for u in (-0.270, -0.350): g.rod((0, u, 0.030), (0, u, 0.046), 0.0048, 'steel', segs=14)
    g.slab([(-0.244, 0.043, .003), (-0.382, 0.043, .003), (-0.376, 0.057, .006), (-0.256, 0.056, .006)], 0.032, 'paintA', 1.05, bevel=0.0024, facets=[((0.010, 0, 0.057), (1, 0, 1.5))])
    pad(g, -0.422, -0.082, 0.038, 0.044)
    for s in (1, -1):
        g.decal('VERDICT', s * 0.0200, -0.326 if s > 0 else -0.244, 0.0140, 0.0100, 'polymer', 0.8)
        g.decal('CAL 7.62', s * HW, 0.098 if s > 0 else 0.128, 0.0016, 0.0050, 'paintB', 1.3) if False else None
        g.decal('mark', s * (HW - 0.0014), 0.112 if s > 0 else 0.130, -0.0035, 0.0165, 'paintB', 1.2)
    g.to('mag'); g.mark('magWell', (0, -0.07, -0.09))
    mag(g, [(0.086, -0.050), (0.090, -0.105), (0.097, -0.158)], 0.0275, 0.070, 'polymer', 1.25, 'paintB', ribs=2, window=(0.28, 0.66))
    port(g, HW, 0.006, 0.078, 0.004, 0.025)
    g.to('body')
    g.mark('gripR', (0, -0.090, 0.054), -0.34); g.mark('gripL', (0, -0.042, -0.318))
    g.meta = dict(sightY=SY, muzzle=[0, 0.006, -0.798], port=[0.03, 0.015, -0.042], action=0, pivot=[0, 0, 0], grab=[0.006, -0.11, 0.225])
    return g


def saber():
    """Saber: the heavy full-auto. Pressed dark steel with rivets, a crimson spine, walnut, a deep curved magazine, a stubby delta prism."""
    g = Gun('saber')
    SY, HW = 0.0970, 0.0245
    g.slab([(-0.134, -0.042, .004), (0.030, -0.044), (0.164, -0.044, .004), (0.170, -0.010, .004), (0.164, 0.020, .003), (-0.134, 0.020, .003)], 2 * HW, 'paintA', bevel=0.0018, facets=edges(HW, 0, -0.044, 0, 0.005),
           cuts=[bm_slab(rect(0.012, 0.092, -0.004, 0.0165, .003), 0.010, HW), *[bm_slab([(-0.108, -0.026, .004), (0.020, -0.026, .004), (0.020, -0.008, .004), (-0.108, -0.008, .004)], 0.0032, s * HW) for s in (1, -1)], bm_slab([(0.040, -0.026, .003), (0.150, -0.026, .003), (0.150, 0.008, .003), (0.040, 0.008, .003)], 0.0032, -HW)])
    # dust cover: rounded, crimson, with pressed ribs
    g.slab([(-0.130, 0.0205), (0.162, 0.0205), (0.156, 0.044, .006), (-0.112, 0.047, .016), (-0.132, 0.036, .006)], 0.0455, 'paintB', bevel=0.0024, seg=3, facets=edges(0.02275, 0.046, 0, 0.012, 0))
    for i in range(6): g.box((0.0310, 0.0060, 0.0030), (0, -0.090 + i * 0.0150, 0.0462), 'paintB', 1.05, bevel=0.0014, seg=2)
    for s in (1, -1):
        for u, v in ((-0.120, -0.032), (-0.120, 0.010), (0.034, -0.036), (0.154, -0.034), (0.154, 0.012), (-0.040, -0.036)):
            g.lathe([(0, 0.0036), (0.0010, 0.0030), (0.0017, 0.0014)], 'metal', 1.15, at=(s * HW, u, v), to=(s * (HW + 1), u, v), segs=14, bevel=0)
        g.flat(rect(-0.102, 0.014, -0.0185, -0.0160, .001), s * (HW - 0.0014), 'glow', face=s)
    # selector: one long bar on the right
    g.slab([(-0.066, -0.002, .002), (0.040, 0.0055, .003), (0.040, 0.0125, .003), (-0.066, 0.0075, .003)], 0.0030, 'metal', 1.1, x=HW + 0.0016, bevel=0.0008); g.rod((HW, -0.060, 0.003), (HW + 0.0045, -0.060, 0.003), 0.0060, 'metal', 1.1, segs=18, bevel=0.0008)
    # walnut handguards with finger grooves, gas tube above, steel end caps
    gv = [bm_slab(slot(a, a + 0.006, -0.026, 0.0, 0.004, .002), 0.007, s * 0.027) for a in [0.200 + i * 0.018 for i in range(8)] for s in (1, -1)]
    g.slab([(0.176, -0.042, .008), (0.330, -0.042, .020), (0.366, -0.032, .008), (0.366, 0.006, .004), (0.176, 0.006, .004)], 0.050, 'wood', bevel=0.0024, seg=3, facets=edges(0.025, 0.006, -0.042, 0.004, 0.013), cuts=gv)
    g.slab([(0.176, 0.010, .003), (0.352, 0.010, .003), (0.352, 0.034, .006), (0.190, 0.040, .008), (0.176, 0.036, .004)], 0.038, 'wood', 0.95, bevel=0.0024, seg=3, facets=edges(0.019, 0.038, 0, 0.011, 0), cuts=[bm_slab(slot(a, a + 0.020, 0.0165, 0.0235, 0.004, .003), 0.010, s * 0.019) for a in (0.206, 0.240, 0.274, 0.308) for s in (1, -1)])
    for u in (0.168, 0.366): g.slab([(u, -0.044, .004), (u + 0.010, -0.044, .004), (u + 0.010, 0.038, .006), (u, 0.038, .006)], 0.0520 if u < 0.3 else 0.046, 'metal', 0.95, bevel=0.0016, facets=edges(0.026 if u < 0.3 else 0.023, 0.038, -0.044, 0.012, 0.012))
    g.rod((0, 0.37, 0.024), (0, 0.452, 0.024), 0.0085, 'metal', 0.95, segs=18)
    u = barrel(g, 0.0, 0.370, [(0.070, 0.0108), (0.004, 0.0108), (0.128, 0.0096), (0.006, 0.0118)])
    # gas block with a hooded post
    g.slab([(0.440, -0.014, .003), (0.474, -0.014, .003), (0.468, 0.030, .004), (0.462, 0.043, .003), (0.450, 0.043, .003), (0.440, 0.034, .004)], 0.024, 'metal', 0.95, bevel=0.0014, facets=edges(0.012, 0.043, -0.014, 0.002, 0.005))
    brake(g, 0.0, u, 0.062, 0.0155, 'metal', 0.85, ports=3)
    # delta prism on a side-rail bracket
    U0 = -0.030
    g.slab([(-0.022, 0.046), (0.030, 0.046), (0.020, 0.060, .006), (0.006, SY - 0.0275, .002), (-0.024, SY - 0.0217, .002), (-0.022, 0.060, .006)], 0.0230, 'polymer', 1.1, bevel=0.0014)
    for s in (1, -1): g.bolt(s * 0.0115, 0.004, 0.0535, 0.0040, h=0.0018)
    ring_sight(g, SY, U0, 0.034, 0.0205, 0.0228, 1.36, 'polymer', 1.2, wide=1.42)
    g.slab([(U0 + 0.012, SY + 0.0255), (U0 + 0.040, SY + 0.0305), (U0 + 0.044, SY + 0.0330, .002), (U0 + 0.016, SY + 0.0295, .003)], 0.018, 'paintB', bevel=0.0012)
    g.flat(rect(0, 0.001, 0, 0.001), 0.0, 'glow') if False else None
    turret(g, (0.0262, U0 + 0.018, SY), (0.0370, U0 + 0.018, SY), 0.0068, 'polymer', 'accent'); turret(g, (-0.0262, U0 + 0.018, SY), (-0.0345, U0 + 0.018, SY), 0.0068, 'polymer', 'paintB')
    lens(g, SY, U0 + 0.003, 0.0207)
    # walnut grip and stock, brass plate
    gk = [dict(at=(-0.034, -0.040), w=0.030, h=0.046, e=3.2, pinch=0.1), dict(at=(-0.046, -0.068), w=0.030, h=0.042, e=2.6, pinch=0.2), dict(at=(-0.060, -0.102), w=0.033, h=0.043, e=2.5, pinch=0.2), dict(at=(-0.074, -0.134), w=0.032, h=0.046, e=2.8, pinch=0.14)]
    g.loft(spline(gk, 4), 'wood', 0.95, n=26, bevel=0.0024)
    for i in range(6): g.box((0.0342, 0.020, 0.0024), (0, -0.0480 - i * 0.0040, -0.070 - i * 0.0092), 'wood', 0.6, rot=(0.15, 0, 0), bevel=0.0008, seg=1)
    trigger(g, -0.026, -0.043, guard=0.060, drop=0.031, m='metal')
    ks = [dict(at=(-0.124, -0.012), w=0.040, h=0.058, e=3.4), dict(at=(-0.180, -0.018), w=0.037, h=0.056, e=2.9, pinch=0.05), dict(at=(-0.280, -0.030), w=0.038, h=0.082, e=2.9, pinch=0.10), dict(at=(-0.396, -0.038), w=0.040, h=0.112, e=3.1, pinch=0.08)]
    g.loft(spline(ks, 5), 'wood', n=28, bevel=0.0020)
    g.slab([(-0.394, -0.095, .003), (-0.408, -0.092, .004), (-0.412, 0.016, .004), (-0.394, 0.020, .003)], 0.043, 'accent', bevel=0.0018, facets=edges(0.0215, 0.018, -0.095, 0.007, 0.007))
    for v in (-0.066, -0.010): g.lathe([(0, 0.0042), (0.0012, 0.0036)], 'steel', 0.8, at=(0, -0.4095, v), to=(0, -1, v), segs=16, bevel=0)
    for s in (1, -1): g.decal('SABER', s * 0.0208, -0.352 if s > 0 else -0.292, -0.0330, 0.0120, 'paintB', 0.8) if False else None
    g.decal('SABER', -(HW - 0.0014), 0.146, -0.0150, 0.0130, 'paintB', 1.25); g.decal('mark', -(HW - 0.0014), 0.068, -0.0155, 0.0140, 'paintB', 1.25)
    g.decal('AURAL ARMS WORKS', HW, 0.040, -0.0225, 0.0042, 'accent', 1.0)
    g.to('mag'); g.mark('magWell', (0, -0.044, -0.08))
    mag(g, [(0.080, -0.030), (0.083, -0.076), (0.093, -0.122), (0.112, -0.166), (0.138, -0.206)], 0.0280, 0.062, 'metal', 0.85, 'paintB', ribs=3, window=(0.30, 0.62))
    port(g, HW, 0.012, 0.092, -0.004, 0.0165)
    g.to('action'); g.rod((HW - 0.002, 0.074, 0.006), (HW + 0.0165, 0.074, 0.006), 0.0050, 'steel', segs=16, bevel=0.0014)
    g.to('body')
    g.mark('gripR', (0, -0.092, 0.056), -0.38); g.mark('gripL', (0, -0.044, -0.270))
    g.meta = dict(sightY=SY, muzzle=[0, 0.0, -(u + 0.068)], port=[0.03, 0.008, -0.052], action=0, pivot=[0, 0, 0], grab=[0.006, -0.13, 0.175])
    return g


def _bolt(g, r, u0, u1, v, x, knob):
    """The bolt of a bolt gun: body, handle out to the right, a round knob. Turns about the bore."""
    g.to('action')
    g.rod((0, u0, v), (0, u1, v), r, 'steel', 0.95, segs=22, bevel=0.0008)
    g.lathe([(0, r * 0.7), (0.004, r * 1.12), (0.016, r * 1.12), (0.018, r)], knob, at=(0, u0 - 0.014, v), segs=24, bevel=0.0008)
    g.rod((r * 0.6, u0 + 0.018, v), (x, u0 + 0.012, v - 0.020), 0.0045, 'steel', 1.0, segs=14)
    g.lathe([(0, 0.0052), (0.004, 0.0096), (0.013, 0.0112), (0.021, 0.0092), (0.024, 0.0050)], knob, at=(x - 0.002, u0 + 0.0123, v - 0.019), to=(x + 0.02, u0 + 0.006, v - 0.031), segs=22, bevel=0.0010, angle=50)
    g.to('body')


def kestrel():
    """Kestrel: a light bolt gun you can run with. A sand skeleton stock in one sweep, a thin fluted barrel, a slim scope."""
    g = Gun('kestrel')
    SY, HW = 0.0920, 0.0195
    # action: a round-shouldered receiver
    g.slab([(-0.116, 0.000), (0.160, 0.000), (0.160, 0.024, .004), (0.146, 0.034, .004), (-0.098, 0.034, .004), (-0.116, 0.020, .006)], 2 * HW, 'paintB', bevel=0.0018, facets=edges(HW, 0.034, 0, 0.011, 0), cuts=[bm_slab(rect(-0.034, 0.066, 0.006, 0.05, .004), 0.020, 0.0165), bm_lathe([(-0.13, 0.0112), (0.07, 0.0112)], 24) if False else bm_slab(rect(-0.13, -0.034, 0.003, 0.0215, .009), 0.0205)])
    # the stock
    out = [(0.440, -0.014, .006), (0.440, 0.006, .004), (0.176, 0.014, .004), (0.150, 0.004, .004), (-0.112, 0.002, .004), (-0.150, 0.018, .010), (-0.200, 0.030, .014), (-0.404, 0.034, .004), (-0.404, -0.086, .006), (-0.352, -0.088, .014), (-0.226, -0.062, .020), (-0.166, -0.098, .010), (-0.158, -0.128, .006), (-0.112, -0.126, .008), (-0.084, -0.066, .012), (-0.052, -0.042, .008), (0.030, -0.040, .006), (0.200, -0.040, .020), (0.330, -0.034, .020)]
    hole = [(-0.170, -0.004, .008), (-0.214, 0.008, .008), (-0.376, 0.012, .010), (-0.376, -0.056, .010), (-0.348, -0.060, .010), (-0.222, -0.032, .014), (-0.176, -0.048, .010)]
    g.slab(out, 0.0460, 'paintA', bevel=0.0028, seg=3, facets=edges(0.023, 0.034, -0.128, 0.008, 0.004) + [((0.023, 0.350, 0), (1, 0.10, 0))], cuts=[bm_slab(hole, 0.1), *[bm_slab(slot(a, a + 0.036, -0.018, -0.008, 0.006, .004), 0.012, s * 0.023) for a in (0.226, 0.276, 0.326) for s in (1, -1)]])
    for s in (1, -1):
        for a in (0.226, 0.276, 0.326): g.flat(slot(a + 0.004, a + 0.034, -0.0150, -0.0118, 0.002, .001), s * 0.0172, 'glow', face=s)
        for i in range(5): g.box((0.0014, 0.019, 0.0026), (s * 0.0232, -0.1105 - i * 0.0048, -0.076 - i * 0.0088), 'paintA', 0.7, rot=(0.2, 0, 0), bevel=0.0006, seg=1)
        g.bolt(s * 0.023, 0.104, -0.018, 0.0046); g.bolt(s * 0.023, -0.076, -0.018, 0.0046)
    g.slab([(-0.206, 0.028, .003), (-0.372, 0.031, .003), (-0.366, 0.045, .006), (-0.218, 0.043, .006)], 0.030, 'paintB', 1.1, bevel=0.0024, facets=[((0.009, 0, 0.045), (1, 0, 1.5))])
    pad(g, -0.424, -0.086, 0.034, 0.044, t=0.020)
    # barrel
    fl = []
    from mathutils import Matrix
    for i in range(6):
        a = 2 * math.pi * i / 6; c = bm_lathe([(0.10, 0.0001), (0.112, 0.0028), (0.33, 0.0028), (0.342, 0.0001)], 8)
        c.transform(Matrix.Translation((math.cos(a) * 0.0108, 0, math.sin(a) * 0.0108))); fl.append(c)
    g.lathe([(0, 0.0150), (0.050, 0.0140), (0.080, 0.0110), (0.450, 0.0094)], 'metal', 0.95, at=(0, 0.156, 0.010), segs=30, cuts=fl, bevel=0.0005, angle=30)
    brake(g, 0.010, 0.602, 0.056, 0.0140, 'paintB', 1.15, ports=3)
    g.rail(-0.076, 0.144, 0.0420, 0.0195, 'polymer', 1.2)
    scope(g, SY, -0.112, 0.196, r=0.0138, r_eye=0.0186, r_obj=0.0205, m='polymer', m2='paintA', rings=(0.33, 0.66), v0=0.0420)
    g.slab([(-0.052, -0.036), (0.012, -0.036), (0.012, -0.046, .003), (0.006, -0.066, .010), (-0.052, -0.068, .006), (-0.058, -0.060, .003)], 0.0120, 'polymer', bevel=0.0014, cuts=[bm_slab([(-0.050, -0.03), (0.0075, -0.03), (0.0075, -0.045, .002), (0.002, -0.0615, .007), (-0.050, -0.0635, .003)], 0.05)])
    g.slab([(-0.028, -0.034), (-0.019, -0.034), (-0.0205, -0.045, .01), (-0.0175, -0.057, .0025), (-0.0215, -0.0585, .002), (-0.0255, -0.046, .01)], 0.0066, 'accent', bevel=0.0012)
    for s in (1, -1): g.decal('KESTREL', s * 0.023, 0.018 if s > 0 else 0.092, -0.0300, 0.0100, 'polymer', 0.9)
    g.to('mag'); g.mark('magWell', (0, -0.028, -0.07))
    g.slab([(0.034, -0.030), (0.102, -0.030), (0.104, -0.070, .004), (0.034, -0.072, .004)], 0.0290, 'polymer', 1.2, bevel=0.0018, cuts=[bm_slab(slot(0.050 + i * 0.014, 0.058 + i * 0.014, -0.062, -0.046, 0.002, .002), 0.0030, s * 0.0145) for i in range(3) for s in (1, -1)])
    g.slab([(0.031, -0.068, .003), (0.106, -0.066, .003), (0.107, -0.078, .004), (0.031, -0.081, .004)], 0.0330, 'paintB', 1.1, bevel=0.0016)
    _bolt(g, 0.0100, -0.094, 0.064, 0.012, 0.046, 'paintA')
    g.mark('gripR', (0, -0.078, 0.112), -0.42); g.mark('gripL', (0, -0.041, -0.285))
    g.meta = dict(sightY=SY, muzzle=[0, 0.010, -0.664], port=[0.03, 0.02, 0.0], action=3, pivot=[0, 0.012, 0], grab=[0.004, -0.028, 0.215])
    return g


def longshot():
    """Longshot: one shot, one kill. A midnight chassis with bone armour, a long barrel under a slotted shroud, a big scope, a bipod."""
    g = Gun('sniper')
    SY, HW = 0.1020, 0.0250
    g.slab([(-0.142, -0.028, .004), (0.172, -0.030, .004), (0.180, 0.004, .008), (0.172, 0.028, .004), (0.156, 0.038, .005), (-0.120, 0.038, .006), (-0.144, 0.022, .008)], 2 * HW, 'paintA', bevel=0.0020, facets=edges(HW, 0.038, -0.030, 0.011, 0.006),
           cuts=[bm_slab(rect(-0.036, 0.082, 0.006, 0.06, .004), 0.024, 0.0195), bm_slab(rect(-0.16, -0.036, 0.0, 0.024, .010), 0.0235), *[bm_slab([(0.094, -0.020, .003), (0.160, -0.020, .003), (0.168, -0.004, .003), (0.160, 0.010, .003), (0.094, 0.010, .003)], 0.0036, s * HW) for s in (1, -1)], bm_slab(slot(-0.120, 0.078, -0.0120, -0.0070, 0, .002), 0.005, -HW), bm_slab(slot(-0.120, 0.078, -0.0120, -0.0070, 0, .002), 0.005, HW)])
    for s in (1, -1):
        g.flat(rect(-0.116, 0.074, -0.0108, -0.0082, .001), s * (HW - 0.0021), 'glow', face=s)
        g.bolt(s * (HW - 0.0018), 0.104, -0.011, 0.0040); g.bolt(s * HW, -0.126, -0.004, 0.0040)
    # shroud: open slots all the way along, bone nose armour
    sl = [slot(a, a + 0.034, -0.010, 0.010, 0.012, .005) for a in [0.204 + i * 0.046 for i in range(5)]]
    g.slab([(0.176, -0.040, .005), (0.440, -0.036, .010), (0.520, -0.022, .008), (0.520, 0.018, .006), (0.500, 0.030, .006), (0.176, 0.034, .005)], 0.052, 'polymer', 1.25, bevel=0.0022, seg=3, facets=edges(0.026, 0.034, -0.040, 0.011, 0.012), cuts=[bm_slab(v, 0.1) for v in sl])
    g.slab([(0.442, -0.0375, .006), (0.470, -0.033, .006), (0.530, -0.022, .008), (0.532, 0.016, .008), (0.510, 0.033, .008), (0.424, 0.0365, .004), (0.446, 0.000, .010)], 0.0565, 'paintB', bevel=0.0024, seg=3, facets=edges(0.02825, 0.036, -0.036, 0.012, 0.012) + [((0.02825, 0.486, 0), (1, 0.22, 0))])
    for s in (1, -1): g.bolt(s * 0.0281, 0.462, 0.0, 0.0044)
    g.lathe([(0, 0.0165), (0.060, 0.0150), (0.110, 0.0122), (0.560, 0.0108)], 'metal', 0.95, at=(0, 0.170, 0.006), segs=26, bevel=0.0006)
    # the brake: a big three-chamber block
    c = [bm_slab([(a, -0.020), (a + 0.012, -0.020), (a + 0.018, 0.030), (a + 0.006, 0.030)], 0.014, s * 0.0215) for a in (0.738, 0.760, 0.782) for s in (1, -1)]
    g.slab([(0.722, -0.010, .004), (0.812, -0.012, .004), (0.818, 0.006, .004), (0.812, 0.024, .004), (0.722, 0.022, .004)], 0.044, 'polymer', 1.2, bevel=0.0016, facets=edges(0.022, 0.024, -0.012, 0.007, 0.007) + [((0.022, 0.722, 0), (1, -0.7, 0))], cuts=c)
    g.lathe([(0, 0.0060), (0, 0.0100), (0.004, 0.0088), (0.004, 0.0060)], 'accent', at=(0, 0.8165, 0.006), segs=24, closed=True, bevel=0.0006); g.rod((0, 0.812, 0.006), (0, 0.8175, 0.006), 0.0064, 'void', bevel=0)
    bipod(g, 0.430, -0.036, L=0.185)
    g.rail(-0.100, 0.166, 0.0455, 0.0215, 'polymer', 1.2)
    scope(g, SY, -0.118, 0.262, r=0.0168, r_eye=0.0232, r_obj=0.0290, m='polymer', m2='accent', rings=(0.31, 0.65), v0=0.0455)
    # stock: bone, thumbhole, adjustable cheek piece
    out = [(-0.128, 0.026, .006), (-0.128, -0.026, .006), (-0.076, -0.036, .008), (-0.092, -0.078, .012), (-0.106, -0.128, .008), (-0.154, -0.132, .006), (-0.164, -0.098, .012), (-0.226, -0.066, .020), (-0.360, -0.092, .014), (-0.440, -0.094, .004), (-0.440, 0.026, .004), (-0.200, 0.030, .016)]
    hole = [(-0.166, -0.010, .010), (-0.176, -0.052, .012), (-0.226, -0.030, .014), (-0.232, -0.006, .010)]
    hole2 = [(-0.268, -0.006, .010), (-0.258, -0.040, .012), (-0.352, -0.064, .010), (-0.412, -0.066, .008), (-0.412, -0.004, .008)]
    g.slab(out, 0.0440, 'paintB', bevel=0.0028, seg=3, facets=edges(0.022, 0.029, -0.132, 0.009, 0.004), cuts=[bm_slab(hole, 0.1), bm_slab(hole2, 0.1)])
    for u in (-0.250, -0.350): g.rod((0, u, 0.020), (0, u, 0.044), 0.0052, 'steel', segs=14)
    g.slab([(-0.214, 0.039, .003), (-0.396, 0.039, .003), (-0.390, 0.055, .007), (-0.226, 0.053, .007)], 0.034, 'paintA', bevel=0.0026, seg=3, facets=[((0.010, 0, 0.055), (1, 0, 1.5))])
    pad(g, -0.462, -0.094, 0.028, 0.046, t=0.022)
    for s in (1, -1):
        for i in range(5): g.box((0.0014, 0.019, 0.0026), (s * 0.0222, -0.1195 - i * 0.0042, -0.078 - i * 0.0092), 'paintB', 0.62, rot=(0.2, 0, 0), bevel=0.0006, seg=1)
        g.decal('LONGSHOT', s * 0.026, 0.196 if s > 0 else 0.276, 0.0145, 0.0095, 'paintB', 1.0)
        g.decal('CAL .338', s * (HW - 0.0014), 0.110 if s > 0 else 0.146, -0.0060, 0.0052, 'paintB', 1.0) if False else None
        g.decal('mark', s * (HW - 0.0016), 0.126 if s > 0 else 0.144, -0.0135, 0.0165, 'paintB', 1.0)
    g.slab([(-0.058, -0.028), (0.014, -0.028), (0.014, -0.040, .003), (0.008, -0.062, .010), (-0.058, -0.064, .006), (-0.064, -0.056, .003)], 0.0130, 'polymer', bevel=0.0014, cuts=[bm_slab([(-0.056, -0.02), (0.0095, -0.02), (0.0095, -0.039, .002), (0.004, -0.0575, .007), (-0.056, -0.0595, .003)], 0.05)])
    g.slab([(-0.030, -0.028), (-0.021, -0.028), (-0.0225, -0.040, .01), (-0.0195, -0.053, .0025), (-0.0235, -0.0545, .002), (-0.0275, -0.041, .01)], 0.0070, 'accent', bevel=0.0012)
    g.to('mag'); g.mark('magWell', (0, -0.03, -0.075))
    g.slab([(0.038, -0.028), (0.114, -0.028), (0.117, -0.086, .004), (0.038, -0.090, .004)], 0.0340, 'polymer', 1.2, bevel=0.0020, cuts=[bm_slab(slot(0.052 + i * 0.016, 0.062 + i * 0.016, -0.076, -0.048, 0.002, .002), 0.0034, s * 0.0170) for i in range(3) for s in (1, -1)])
    g.slab([(0.035, -0.086, .003), (0.119, -0.082, .003), (0.120, -0.096, .004), (0.035, -0.101, .004)], 0.0385, 'paintB', bevel=0.0018)
    _bolt(g, 0.0112, -0.112, 0.080, 0.012, 0.052, 'accent')
    g.mark('gripR', (0, -0.082, 0.112), -0.36); g.mark('gripL', (0, -0.041, -0.315))
    g.meta = dict(sightY=SY, muzzle=[0, 0.006, -0.826], port=[0.03, 0.02, 0.0], action=3, pivot=[0, 0.012, 0], grab=[0.004, -0.036, 0.238])
    return g


def anvil():
    """Anvil: the machine gun. A stamped olive box with foundry-orange doors, a perforated jacket, a long belt hanging off the side, brass in the feed."""
    g = Gun('anvil')
    SY, HW = 0.1010, 0.0300
    door = [(-0.086, -0.036, .004), (0.140, -0.036, .004), (0.160, -0.018, .004), (0.160, 0.010, .004), (-0.070, 0.010, .004), (-0.086, -0.006, .004)]
    g.slab([(-0.142, -0.044, .006), (0.186, -0.046, .004), (0.192, -0.006, .006), (0.186, 0.022, .003), (-0.126, 0.022, .003), (-0.144, 0.006, .008)], 2 * HW, 'paintA', bevel=0.0022, seg=3, facets=edges(HW, 0, -0.046, 0, 0.008), cuts=[*[bm_slab(door, 0.0044, s * HW) for s in (1, -1)], ])
    for s in (1, -1):
        q = [(-0.0835, -0.0338, .003), (0.139, -0.0338, .003), (0.1575, -0.017, .003), (0.1575, 0.0078, .003), (-0.069, 0.0078, .003), (-0.0835, -0.007, .003)]
        g.slab(q, 0.0032, 'paintB', x=s * (HW - 0.0010), bevel=0.0010)
        for u, v in ((-0.072, -0.024), (-0.060, -0.002), (0.146, -0.004), (0.130, -0.026)): g.bolt(s * (HW + 0.0004), u, v, 0.0036)
        g.flat(rect(-0.110, 0.170, 0.0140, 0.0168, .001), s * (HW + 0.0002), 'glow', face=s)
    # the tray the belt lies on, seen with the cover up
    g.slab([(-0.060, 0.0215), (0.128, 0.0215), (0.128, 0.0232), (-0.060, 0.0232)], 0.046, 'steel', 0.55, bevel=0.0006)
    for u in (0.020, 0.104): g.slab([(u, 0.0225), (u + 0.006, 0.0225), (u + 0.006, 0.0262), (u, 0.0262)], 0.040, 'steel', 0.8, bevel=0.0008)
    # feed cover: hinged at its front end, stepped, with a latch (its own part: a reload lifts it, and the sight on it)
    g.to('cover')
    g.slab([(-0.110, 0.0225), (0.150, 0.0225), (0.150, 0.038, .004), (0.128, 0.054, .006), (-0.084, 0.054, .010), (-0.110, 0.038, .006)], 2 * HW - 0.006, 'paintA', 0.88, bevel=0.0024, seg=3, facets=edges(HW - 0.003, 0.054, 0, 0.012, 0), cuts=[bm_slab(rect(-0.050 + i * 0.030, -0.036 + i * 0.030, 0.051, 0.07, .003), 0.026) for i in range(4)] )
    # under it, only seen when it's up: the feed's two runners and its rollers
    for x in (-0.014, 0.014): g.slab([(-0.080, 0.0190), (0.132, 0.0190), (0.132, 0.0232), (-0.080, 0.0232)], 0.006, 'steel', 0.8, x=x, bevel=0.0008)
    for u in (0.030, 0.076): g.rod((-0.011, u, 0.0205), (0.011, u, 0.0205), 0.0042, 'accent', 1.0, segs=14, bevel=0.0006)
    g.to('body')
    g.rod((-0.022, 0.148, 0.030), (0.022, 0.148, 0.030), 0.0070, 'metal', segs=18, bevel=0.0008)
    g.to('cover')
    g.slab([(-0.106, 0.050, .002), (-0.086, 0.050, .002), (-0.086, 0.0595, .003), (-0.102, 0.0595, .003)], 0.024, 'accent', bevel=0.0014)
    # the belt of brass going in on the left (its own part: it comes and goes with the box); the last three lie on the tray
    g.to('belt')
    for i in range(-3, 6):
        c = (-(HW + 0.002) - 0.0075 * i * 0.8, 0.020 - 0.0095 * i * 0.9) if i >= 0 else (-0.0205 + 0.0125 * (-1 - i), 0.0292)
        g.rod((c[0], 0.034, c[1]), (c[0], 0.082, c[1]), 0.0056, 'brass', segs=12, bevel=0.0008); g.rod((c[0], 0.082, c[1]), (c[0], 0.096, c[1]), 0.0042, 'accent', 0.8, segs=12, r1=0.0014, bevel=0)
        g.box((0.0120, 0.012, 0.0125), (c[0], 0.052, c[1]), 'polymer', 0.8, bevel=0.0012, seg=1)
    g.to('body')
    # jacket: round perforations, barrel, hider
    hol = []
    for r_, v in enumerate((-0.012, 0.010)):
        for i in range(6 - (r_ % 2)):
            u = 0.232 + i * 0.038 + (r_ % 2) * 0.019
            for s in (1, -1):
                c = bm_lathe([(0, 0.0082), (0.012, 0.0082)], 14); from kit import aim; c.transform(aim((s * 0.0220, u, v), (s * 0.05, u, v))); hol.append(c)
    g.slab([(0.190, -0.034, .008), (0.462, -0.030, .010), (0.474, -0.010, .006), (0.474, 0.020, .006), (0.462, 0.034, .008), (0.190, 0.038, .006)], 0.052, 'polymer', 1.25, bevel=0.0018, seg=2, facets=edges(0.026, 0.037, -0.034, 0.012, 0.012), cuts=hol)
    g.rod((0, 0.190, 0.003), (0, 0.470, 0.003), 0.0160, 'metal', 0.8, segs=18, bevel=0)
    u = barrel(g, 0.003, 0.470, [(0.020, 0.0190), (0.120, 0.0130), (0.012, 0.0165), (0.034, 0.0126)], segs=22)
    brake(g, 0.003, u, 0.066, 0.0180, 'polymer', 1.2, ports=3, bore=0.0070)
    # carry handle
    for a in (0.230, 0.350): g.slab([(a, 0.034), (a + 0.016, 0.034), (a + (0.020 if a < 0.3 else 0.004), 0.052, .003), (a + (0.008 if a < 0.3 else -0.008), 0.052, .003)], 0.012, 'paintA', bevel=0.0016)
    g.loft(spline([dict(at=(0.228, 0.055), w=0.018, h=0.016, e=2.6), dict(at=(0.262, 0.056), w=0.021, h=0.018, e=2.5), dict(at=(0.318, 0.056), w=0.021, h=0.018, e=2.5), dict(at=(0.362, 0.055), w=0.018, h=0.016, e=2.6)], 3), 'grip', n=20, bevel=0.0024)
    bipod(g, 0.470, -0.030, L=0.200)
    # sight: a wide open window behind steel ears, on the cover
    g.to('cover')
    g.rail(-0.020, 0.080, 0.0590, 0.0225, 'polymer', 1.2)
    foot(g, 0.006, 0.050, 0.0590, SY - 0.0205, 0.030, 'polymer', 1.1)
    window(g, SY, 0.010, 0.030, 0.042, 0.029, t=0.0030, e=4.6, flare=1.16, m='polymer', shade=1.15, hood=0.006)
    for s in (1, -1): g.slab([(0.004, SY - 0.020, .002), (0.048, SY - 0.020, .002), (0.040, SY + 0.008, .006), (0.018, SY + 0.008, .006)], 0.0034, 'paintB', x=s * 0.0290, bevel=0.0012)
    g.to('body')
    grip(g, -0.032, -0.042, h=0.096, rake=0.34, w=0.033)
    trigger(g, -0.026, -0.044, guard=0.060, drop=0.031)
    # stock
    g.slab([(-0.140, 0.018, .004), (-0.140, -0.040, .006), (-0.230, -0.050, .020), (-0.330, -0.084, .018), (-0.422, -0.086, .004), (-0.422, 0.034, .004), (-0.200, 0.036, .016)], 0.046, 'paintA', bevel=0.0026, seg=3, facets=edges(0.023, 0.035, -0.086, 0.010, 0.008), cuts=[bm_slab([(-0.190, -0.024, .010), (-0.246, -0.032, .014), (-0.336, -0.060, .010), (-0.392, -0.062, .008), (-0.392, 0.006, .008), (-0.190, 0.008, .008)], 0.1)])
    g.slab([(-0.190, 0.030, .003), (-0.392, 0.030, .003), (-0.384, 0.046, .008), (-0.204, 0.046, .008)], 0.036, 'paintB', bevel=0.0024, facets=[((0.011, 0, 0.046), (1, 0, 1.5))])
    pad(g, -0.446, -0.088, 0.036, 0.050, t=0.024)
    for s in (1, -1):
        g.decal('ANVIL', s * (HW + 0.0006), -0.052 if s > 0 else -0.004, -0.0230, 0.0130, 'polymer', 0.8)
        g.decal('hazard', s * 0.026, 0.396 if s > 0 else 0.456, -0.0180, 0.0080, 'paintB') if False else None
    # the box
    g.to('mag'); g.mark('magWell', (0, -0.048, -0.06))
    bx = [(0.006, -0.050, .006), (0.118, -0.050, .006), (0.124, -0.140, .010), (0.112, -0.154, .008), (0.012, -0.154, .008), (0.000, -0.140, .010)]
    g.slab(bx, 0.074, 'paintB', x=-0.010, bevel=0.0026, seg=3, cuts=[bm_slab([(0.022, -0.068, .004), (0.102, -0.068, .004), (0.106, -0.134, .006), (0.018, -0.134, .006)], 0.0044, x) for x in (0.027, -0.047)])
    for x, s in ((0.0252, 1), (-0.0452, -1)):
        for i in range(4): g.slab(slot(0.032 + i * 0.018, 0.041 + i * 0.018, -0.126, -0.076, 0.004, .002), 0.0030, 'paintB', 0.8, x=x, bevel=0.0009)
    g.slab([(0.000, -0.047, .003), (0.124, -0.047, .003), (0.124, -0.060, .003), (0.000, -0.060, .003)], 0.079, 'polymer', 1.15, x=-0.010, bevel=0.0018)
    g.decal('120 RD BELT', -0.0474, 0.096, -0.1455, 0.0058, 'polymer', 0.8); g.decal('120 RD BELT', 0.0274, 0.028, -0.1455, 0.0058, 'polymer', 0.8)
    g.to('body')
    # the port stands proud of the door in its own steel frame
    g.slab(rect(0.0115, 0.0965, -0.0280, 0.0020, .004), 0.0060, 'polymer', 1.2, x=HW + 0.0010, bevel=0.0010, cuts=[bm_slab(rect(0.0160, 0.0920, -0.0240, -0.0020, .003), 0.02, HW)])
    port(g, HW + 0.0052, 0.016, 0.092, -0.024, -0.002)
    g.to('body')
    g.mark('gripR', (0, -0.092, 0.056), -0.34); g.mark('gripL', (0, -0.036, -0.300))
    g.meta = dict(sightY=SY, muzzle=[0, 0.003, -(u + 0.072)], port=[0.035, -0.012, -0.054], action=0, pivot=[0, 0, 0], grab=[-0.012, -0.068, 0.24], hinge=[0, 0.030, -0.148])
    return g


# in the order of the game's catalog
GUNS = dict(rifle=tempest, pistol=ember, smg=hornet, shotgun=bulwark, sniper=longshot, needle=needle, flicker=flicker, warden=warden, rattler=rattler, brawler=brawler,
            quill=quill, verdict=verdict, saber=saber, kestrel=kestrel, anvil=anvil)
