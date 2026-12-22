"""
The decal sheet: every mark printed on the guns, in one alpha-only picture (public/guns/decals.webp).
python scripts/guns/decals.py writes it; SHEET maps a name to its place (u0, v0, u1, v1, width / height).
"""
import io
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
W, H, S = 1024, 256, 4
NAMES = ['TEMPEST', 'EMBER', 'HORNET', 'BULWARK', 'LONGSHOT', 'NEEDLE', 'FLICKER', 'WARDEN', 'RATTLER', 'BRAWLER', 'QUILL', 'VERDICT', 'SABER', 'KESTREL', 'ANVIL']
SMALL = ['AURAL ARMS WORKS', 'CAL 5.7 / 24 RD', 'CAL .45 AUTO', '12 GAUGE', 'CAL 7.62', 'CAL .338', 'SAFE', 'BURST', 'AUTO', 'SEMI', 'NO STEP', 'LOT 07-22 K', 'PROOFED', '100 RD BELT', 'MK II', 'MK IV', 'PUSH', 'OPEN']


def _font(size, wght=700):
    from fontTools.ttLib import TTFont
    f = TTFont(ROOT / f'public/fonts/chakra-petch-latin-{wght}-normal.woff2'); f.flavor = None
    b = io.BytesIO(); f.save(b); b.seek(0)
    return ImageFont.truetype(b, size)


def _text(t, px, wght=700, track=0.06):
    f = _font(px * S, wght)
    x = 0; gl = []
    for ch in t:
        gl.append((ch, x)); x += f.getlength(ch) + px * S * track
    im = Image.new('L', (int(x) + 8, int(px * S * 1.4)), 0); d = ImageDraw.Draw(im)
    for ch, a in gl: d.text((a, 0), ch, font=f, fill=255)
    return im.crop(im.getbbox())


def _shapes():
    def poly(w, h, ps):
        im = Image.new('L', (w * S, h * S), 0); d = ImageDraw.Draw(im)
        for p in ps: d.polygon([(x * S, y * S) for x, y in p], fill=255)
        return im
    yield 'arrows', poly(60, 22, [[(i * 18, 0), (i * 18 + 9, 0), (i * 18 + 20, 11), (i * 18 + 9, 22), (i * 18, 22), (i * 18 + 11, 11)] for i in range(3)])
    yield 'hazard', poly(150, 20, [[(i * 20 + 10, 0), (i * 20 + 20, 0), (i * 20 + 10, 20), (i * 20, 20)] for i in range(7)])
    yield 'slashes', poly(46, 20, [[(i * 12 + 10, 0), (i * 12 + 16, 0), (i * 12 + 6, 20), (i * 12, 20)] for i in range(3)])
    # the maker's mark: a split peak over a bar
    yield 'mark', poly(40, 36, [[(18, 0), (18, 13), (7, 30), (0, 30)], [(22, 0), (40, 30), (33, 30), (22, 13)], [(9, 33), (31, 33), (31, 36), (9, 36)]])
    im = Image.new('L', (90 * S, 22 * S), 0); d = ImageDraw.Draw(im); x = 0
    for i, w in enumerate([2, 1, 3, 1, 1, 2, 4, 1, 2, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 4, 1, 2]):
        d.rectangle([x * S, 0, (x + w) * S - 1, 22 * S], fill=255); x += w + 1 + (i % 3 == 0)
    yield 'code', im.crop(im.getbbox())
    im = Image.new('L', (110 * S, 34 * S), 0); d = ImageDraw.Draw(im)
    for i in range(13):
        for j in range(4):
            r = (3.4 - i * 0.24) * S; cx, cy = (5 + i * 8.2) * S, (5 + j * 8 + (i % 2) * 3) * S
            if r > 0.4 * S: d.regular_polygon((cx, cy, r), 6, fill=255)
    yield 'fade', im.crop(im.getbbox())
    im = Image.new('L', (24 * S, 24 * S), 0); d = ImageDraw.Draw(im)
    d.ellipse([S, S, 23 * S, 23 * S], outline=255, width=2 * S); d.ellipse([9 * S, 9 * S, 15 * S, 15 * S], fill=255)
    yield 'target', im


def make():
    items = [(n, _text(n, 40, 700, 0.1)) for n in NAMES] + [(n, _text(n, 17, 600, 0.12)) for n in SMALL] + list(_shapes())
    sheet = Image.new('L', (W, H), 0); at = {}
    x = y = 6; row = 0
    for n, im in sorted(items, key=lambda i: -i[1].height):
        im = im.resize((max(1, round(im.width / S)), max(1, round(im.height / S))), Image.LANCZOS)
        if x + im.width + 6 > W: x = 6; y += row + 8; row = 0
        assert y + im.height < H, n
        sheet.paste(im, (x, y)); at[n] = (x / W, y / H, (x + im.width) / W, (y + im.height) / H, im.width / im.height)
        x += im.width + 8; row = max(row, im.height)
    return sheet, at


_im, SHEET = make()

if __name__ == '__main__':
    out = Image.new('RGBA', _im.size, (255, 255, 255, 0)); out.putalpha(_im)
    f = ROOT / 'public/guns/decals.webp'
    out.save(f, 'WEBP', lossless=True, method=6, exact=True)
    print(f.stat().st_size)
