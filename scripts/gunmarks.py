"""Flat white marks of every gun (kill feed, ammo, swap button), one under another in catalogue order:
   python3 scripts/gunmarks.py   reads public/guns/<key>.webp, writes public/guns/marks.webp"""
import re, os
from PIL import Image, ImageFilter
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
keys = re.findall(r"^\s*key: '(\w+)'", open(f'{R}/src/arsenal/catalog.ts').read(), re.M) or re.findall(r"key: '(\w+)'", open(f'{R}/src/arsenal/catalog.ts').read())
W, H = 204, 60                       # one cell; the sheet is drawn at up to a third of this
LEN = dict(pistol=.5, flicker=.52, warden=.6, needle=.66, smg=.76, rattler=.82)   # how long each looks beside a rifle
sheet = Image.new('RGBA', (W, H * len(keys)))
for i, k in enumerate(keys):
    a = Image.open(f'{R}/public/guns/{k}.webp').convert('RGBA').getchannel('A')
    a = a.crop(a.getbbox())
    s = min(W * LEN.get(k, 1) / a.width, (H - 4) / a.height)
    a = a.resize((max(1, round(a.width * s)), max(1, round(a.height * s))), Image.LANCZOS)
    # thin parts (a barrel, a sight post) hold up at a dozen pixels high
    a = a.filter(ImageFilter.MaxFilter(3)).point(lambda v: min(255, int(v * 1.25)))
    m = Image.new('RGBA', a.size, (255, 255, 255, 0)); m.putalpha(a)
    sheet.alpha_composite(m, ((W - a.width) // 2, i * H + (H - a.height) // 2))
sheet.save(f'{R}/public/guns/marks.webp', lossless=True, method=6)
print(len(keys), keys, sheet.size, os.path.getsize(f'{R}/public/guns/marks.webp'))
