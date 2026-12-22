"""Cuts the agents' pictures (public/agents/face-0..3.webp) out of the pictures the "portraits" test takes.
python3 scripts/faces.py <folder with portrait-0..3.png>"""
import sys
import numpy as np
from PIL import Image
S = 520
for k in range(4):
    im = Image.open(f'{sys.argv[1]}/portrait-{k}.png').convert('RGB')
    w, h = im.size
    s = h
    c = im.crop((w // 2 - s // 2, 0, w // 2 - s // 2 + s, s))
    a = np.asarray(c).astype(float)
    bg = a[4, 4]
    al = np.clip((np.abs(a - bg).sum(2) - 8) / 14, 0, 1)[..., None]
    # the plain backdrop becomes a soft light behind the shoulders
    yy, xx = np.mgrid[0:s, 0:s] / s
    g = (1.9 * np.exp(-((xx - 0.5) ** 2 + (yy - 0.42) ** 2) / 0.16) + 0.45)[..., None]
    out = Image.fromarray((a * al + np.clip(bg * g, 0, 255) * (1 - al)).clip(0, 255).astype('uint8'))
    out.resize((256, 256), Image.LANCZOS).save(f'public/agents/face-{k}.webp', quality=86, method=6)
