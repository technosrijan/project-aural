"""
The light the guns are shown in. The same few soft boxes are painted for the game by
src/render/gunStudio.ts; keep the two in step. Directions are the game's: x right, y up, -z ahead.
"""
import numpy as np

# (azimuth from straight behind the eye, elevation, half width, half height, softness) in degrees, then colour and strength
BOXES = [
    ((-62, 52, 34, 13, 9), (1.0, 0.97, 0.92), 9.0),    # the big key, up and to the left
    ((58, 30, 7, 30, 6), (0.74, 0.88, 1.0), 5.0),      # a cool strip on the right
    ((180, 16, 60, 5, 5), (0.80, 0.90, 1.0), 2.6),     # a long low strip ahead: the glint along top edges
    ((-150, 40, 12, 12, 8), (1.0, 0.90, 0.78), 3.0),   # a warm kick from ahead left
    ((0, 4, 34, 14, 26), (0.94, 0.97, 1.0), 0.55),     # a soft fill from the eye, so faces turned to you still read
]


def radiance(d):
    x, y, z = d[..., 0], d[..., 1], d[..., 2]
    t = np.clip(y * 0.5 + 0.5, 0, 1)[..., None]
    k = np.clip((t - 0.5) * 2, 0, 1)
    sky = np.array([0.50, 0.60, 0.74]); hor = np.array([0.42, 0.43, 0.45]); gnd = np.array([0.13, 0.11, 0.10])
    c = np.where(t > 0.5, hor + (sky - hor) * k, gnd + (hor - gnd) * np.clip(t * 2, 0, 1) ** 2.2)
    az = np.degrees(np.arctan2(x, z)); el = np.degrees(np.arcsin(np.clip(y, -1, 1)))
    ss = lambda e: np.clip(e, 0, 1) ** 2 * (3 - 2 * np.clip(e, 0, 1))
    for (a, e, w, h, s), col, k in BOXES:
        da = np.abs((az - a + 180) % 360 - 180) * np.cos(np.radians(el))
        m = ss((w + s - da) / s) * ss((h + s - np.abs(el - e)) / s)
        c = c + m[..., None] * np.array(col) * k
    return c
