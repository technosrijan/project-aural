"""Cuts the agents' pictures (public/agents/face-0..3.webp) out of the pictures the "portraits" test takes.
python3 scripts/faces.py <folder with portrait-0..3.png>"""
import sys
import numpy as np
from PIL import Image, ImageEnhance
for k in range(4):
    im = Image.open(f'{sys.argv[1]}/portrait-{k}.png').convert('RGB')
    w, h = im.size
    # the head: from the top of the hair down, about its own middle
    full = np.asarray(im).astype(float)
    solid = np.abs(full - full[4, 4]).sum(2) > 40
    top = int(np.where(solid[:, w // 4: w * 3 // 4].sum(1) > 6)[0][0])
    band = np.where(solid[top + int(h * 0.12): top + int(h * 0.3), w // 4: w * 3 // 4])[1] + w // 4
    s, cx = int(h * 0.6), int(np.median(band))
    y0 = max(0, top - int(s * 0.09))
    c = im.crop((cx - s // 2, y0, cx - s // 2 + s, y0 + s))
    a = np.asarray(c).astype(float)
    bg = full[4, 4]
    al = np.clip((np.abs(a - bg).sum(2) - 8) / 14, 0, 1)[..., None]
    # the plain backdrop becomes a soft light behind the shoulders
    yy, xx = np.mgrid[0:s, 0:s] / s
    g = (1.9 * np.exp(-((xx - 0.5) ** 2 + (yy - 0.42) ** 2) / 0.16) + 0.45)[..., None]
    out = Image.fromarray((a * al + np.clip(bg * g, 0, 255) * (1 - al)).clip(0, 255).astype('uint8'))
    ImageEnhance.Brightness(out.resize((256, 256), Image.LANCZOS)).enhance(1.18).save(f'public/agents/face-{k}.webp', quality=86, method=6)
