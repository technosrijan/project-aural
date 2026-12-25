"""Makes the lobby's map cards (public/maps/*.webp) from the pictures the "lobby art" test takes.
python3 scripts/cards.py <folder with postcard-*.png> [map...]"""
import sys
from PIL import Image, ImageEnhance
# which picture, and where the 16:9 cut sits across it (0 left .. 1 right)
PICK = {'piazza': ('tower', 0.5), 'bazaar': ('souk', 0.5), 'relay': ('skyline', 1.0), 'kora': ('stupa', 0.35), 'cayo': ('lighthouse', 0.6), 'hanabi': ('tree', 0.75), 'jantar': ('hawa-mahal', 0.5), 'taj': ('tomb', 0.5)}
for m in sys.argv[2:] or PICK:
    n, at = PICK[m]
    im = Image.open(f'{sys.argv[1]}/postcard-{m}-{n}.png').convert('RGB')
    w, h = im.size
    cw = int(h * 16 / 9)
    x = int((w - cw) * at)
    c = im.crop((x, 0, x + cw, h)).resize((640, 360), Image.LANCZOS)
    ImageEnhance.Sharpness(ImageEnhance.Brightness(c).enhance(1.06)).enhance(1.25).save(f'public/maps/{m}.webp', quality=82, method=6)
