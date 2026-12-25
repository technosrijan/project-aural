import type { SignLook, SignPlate } from './signs';
import type { Kind, Town } from './fronts';

/** The shops of each town: what they sell is written on the sign, with a picture of it. All invented. */
const n = (text: string, icon: string, bg: number, fg = 0xf7eed8): SignLook => ({ text, icon, bg, fg });
const SHOPS: Record<Town, SignLook[]> = {
  hill: [n('CAFFÈ', 'cup', 0x5a2f22), n('PANETTERIA', 'bread', 0x8a5a24), n('GELATO', 'cone', 0xf3e4cf, 0xb6455a), n('FARMACIA', 'cross', 0x1f6b4c), n('LIBRI', 'book', 0x27405e), n('FIORI', 'flower', 0xe9efe0, 0x2f6b46), n('VINO', 'glass', 0x5b1f33), n('BICICLETTE', 'wheel', 0x23545c), n('TRATTORIA', 'fork', 0x3b3a2c), n('SARTORIA', 'scissors', 0x2c2f3c), n('FORMAGGI', 'cheese', 0xe6c56a, 0x4a3014), n('PESCE', 'fish', 0x2b6d86)],
  harbour: [n('BOAT HIRE', 'boat', 0x1f5f7a), n('FISH MARKET', 'fish', 0x2c7f78), n('ICE CREAM', 'cone', 0xfbeed6, 0xd4503c), n('DIVE SHOP', 'wave', 0x173f5f), n('CAFÉ SOL', 'cup', 0xe2a03a, 0x3a2412), n('ROPE & SAIL', 'anchor', 0x24435a), n('BAKERY', 'bread', 0xf0dcb2, 0x7a4320), n('FRUIT', 'flower', 0x4d8a3f), n('MAPS', 'compass', 0x7a3b2c), n('BIKES', 'wheel', 0xd9573a)],
  market: [n('SPICES', 'bowl', 0xb8482a), n('TEA HOUSE', 'pot', 0x23594f), n('CARPETS', 'rug', 0x7d2436), n('BRASS', 'lamp', 0x3a2b1c, 0xf0bd55), n('POTTERY', 'vase', 0xe8d3a8, 0x8a3d22), n('SILK', 'scissors', 0x31447a), n('DATES', 'palm', 0x5d6b2a), n('PERFUME', 'flask', 0x5a3466), n('LAMPS', 'lamp', 0x1f4256, 0xffd98a), n('BOOKS', 'book', 0x6a4322), n('BREAD', 'bread', 0xd99a44, 0x3a2010)],
  transit: [n('NOODLES', 'noodles', 0xc92f3f, 0xfff2dc), n('24H MARKET', 'clock', 0x0f8f7e, 0xf2fff8), n('COFFEE', 'cup', 0x3a2a4a, 0xffcf8a), n('ARCADE', 'pad', 0x2430a8, 0x8ff4ff), n('LAUNDRY', 'drum', 0x1d6fb8, 0xf2fbff), n('PHARMACY', 'cross', 0x0d7a4d, 0xeafff2), n('HOTEL', 'bed', 0x7a1f6a, 0xffd9f2), n('RECORDS', 'disc', 0x1a1c26, 0xff8f5a), n('BIKE FIX', 'wheel', 0xe07a1f, 0x20140a), n('PHONES', 'phone', 0x1c2f52, 0x9fe8ff), n('DUMPLINGS', 'bowl', 0xf0b43a, 0x5a1a18)],
  monastery: [n('TEA HOUSE', 'pot', 0x6e2420, 0xf3cf7a), n('GUEST HOUSE', 'bed', 0x24405f, 0xf4e6c4), n('LIBRARY', 'book', 0x5a2a1c, 0xf3cf7a), n('WOOL', 'yarn', 0x2f5a46, 0xf6ead0), n('PRAYER HALL', 'bell', 0x7a2a1f, 0xf6d27c), n('BUTTER LAMPS', 'lamp', 0x3a2620, 0xf6c25a), n('MOMOS', 'bowl', 0x9a4a24, 0xfbe9c4), n('INCENSE', 'flask', 0x4a2a4e, 0xf0d8a0), n('HERBS', 'flower', 0x3f5a2c, 0xf4ecc8), n('MAPS', 'compass', 0x274a55, 0xf3dca0), n('BARLEY BREAD', 'bread', 0xb98438, 0x3a2010)],
  festival: [{ ...n('RAMEN', 'noodles', 0xb8302a, 0xfff0d8), own: 'ラーメン' }, { ...n('SAKE', 'flask', 0x223a5c, 0xf4ecd8), own: '酒' }, { ...n('TEA', 'pot', 0x2f5a3c, 0xf4ecd8), own: 'お茶' }, { ...n('DANGO', 'dango', 0xf4e6cc, 0xa8323a), own: '団子' }, { ...n('KIMONO', 'fan', 0x5a2b5c, 0xffe2ea), own: '着物' }, { ...n('MASKS', 'mask', 0x2a2024, 0xf2b84a), own: 'お面' }, { ...n('SWEETS', 'cone', 0xe88aa0, 0x5a1a2a), own: '甘味' }, { ...n('GRILL', 'fish', 0x3a2018, 0xffb45a), own: '焼魚' }, { ...n('LANTERNS', 'lamp', 0xc8542a, 0xfff0c8), own: '提灯' }, { ...n('TOYS', 'pad', 0x2c6a78, 0xfdf0d0), own: '玩具' }],
  agra: [{ ...n('PETHA', 'bowl', 0xf4e8cc, 0x8a3a1c), own: 'पेठा' }, { ...n('MARBLE INLAY', 'flower', 0xf7f2ea, 0x2f4f8f) }, { ...n('SHOES', 'fan', 0x6a2f1c, 0xffe2b8), own: 'जूते' }, { ...n('PERFUME', 'flask', 0x2d5a4c, 0xf6e6b8), own: 'इत्र' }, { ...n('CARPETS', 'rug', 0x7d2436, 0xffe0c0), own: 'कालीन' }, { ...n('CHAI', 'cup', 0x4a2a20, 0xffd99a), own: 'चाय' }, { ...n('ZARDOZI', 'scissors', 0x2a2f5c, 0xf6cf78), own: 'ज़रदोज़ी' }, { ...n('DALMOTH', 'bowl', 0xd98a24, 0x4a1f10), own: 'दालमोठ' }, { ...n('SILK', 'yarn', 0x8a2458, 0xffe2ec), own: 'रेशम' }, { ...n('STONE WORK', 'spanner', 0x5a4a44, 0xfff0e0) }, { ...n('JALEBI', 'disc', 0xe8a02c, 0x5a1f14), own: 'जलेबी' }, { ...n('BANGLES', 'disc', 0x1f6a6a, 0xfff0c0), own: 'चूड़ियाँ' }],
  pinkcity: [{ ...n('JEWELS', 'sun', 0x1c3f78, 0xffe6a8), own: 'गहने' }, { ...n('JUTTIS', 'fan', 0xb3283a, 0xffe9c8), own: 'जूतियाँ' }, { ...n('KITES', 'kite', 0xf2b233, 0x7a1f2a), own: 'पतंग' }, { ...n('BLUE POTTERY', 'vase', 0x1d6fae, 0xf4faff) }, { ...n('LASSI', 'vase', 0xf6ead2, 0xa8432c), own: 'लस्सी' }, { ...n('KACHORI', 'bowl', 0xc8641e, 0xfff0d0), own: 'कचौरी' }, { ...n('RAZAI', 'rug', 0x7d2458, 0xffe2ec), own: 'रजाई' }, { ...n('LAC BANGLES', 'disc', 0x1f7a5c, 0xfff0c0) }, { ...n('CHAI', 'cup', 0x5a2f22, 0xffd99a), own: 'चाय' }, { ...n('BLOCK PRINT', 'scissors', 0x274a7a, 0xffe9d0) }, { ...n('SWEETS', 'bowl', 0xf0dcb2, 0x8a2f3f), own: 'मिठाई' }, { ...n('SPICES', 'bowl', 0x9a3a1c, 0xffe0a0), own: 'मसाले' }, { ...n('PUPPETS', 'mask', 0x3a2458, 0xffc861) }],
};
const SPECIAL: Partial<Record<Kind, SignLook[]>> = {
  customs: [n('HARBOUR OFFICE', 'anchor', 0x20344a), n('CUSTOMS HOUSE', 'key', 0x5a3a24), n('OLD STORES', 'crate', 0x3c4a34)],
  depot: [n('PARCELS', 'crate', 0xe2b13c, 0x1c1c22), n('WORKSHOP', 'spanner', 0x2a3446, 0xffd36a), n('GOODS IN', 'crate', 0x33404f, 0xf2f2ea), n('TOOL HIRE', 'spanner', 0xb84a28)],
  gompa: [n('PRAYER HALL', 'bell', 0x7a2a1f, 0xf6d27c), n('LIBRARY', 'book', 0x5a2a1c, 0xf3cf7a), n('GUEST HOUSE', 'bed', 0x24405f, 0xf4e6c4), n('TEA HOUSE', 'pot', 0x6e2420, 0xf3cf7a)],
};
/** what's on the big boards on the roofs of the transit district */
export const POSTERS: SignLook[] = [
  { text: 'NIGHT LINE', icon: 'train', bg: 0x1b1c5a, fg: 0xffc46a, poster: true }, { text: 'KITE AIR', icon: 'kite', bg: 0xe8603a, fg: 0xfff4e2, poster: true },
  { text: 'LUMEN', icon: 'sun', bg: 0xf0b63a, fg: 0x3a1a3a, poster: true }, { text: 'BRAMBLE SODA', icon: 'can', bg: 0x1f7a56, fg: 0xf4ffe6, poster: true }, { text: 'VESPER FM', icon: 'disc', bg: 0x5a1f7a, fg: 0xffd2f0, poster: true },
];
/** each street gets the next name along, passing over any already on a sign within a few houses of it */
export function namer(town: Town): (kind: Kind, x: number, z: number) => SignLook {
  const at = new Map<string, number>(), put: { text: string; x: number; z: number }[] = [];
  let turn = 0;
  return (kind, x, z) => {
    const list = SPECIAL[kind] ?? SHOPS[town], k = SPECIAL[kind] ? kind : 'shop', i0 = at.get(k) ?? 0, step = list.length > 7 ? 5 : 1;
    let best = list[0], far = -1, i = i0;
    for (let n = 0; n < list.length; n++) {
      const j = i0 + n, l = list[(j * step + Math.floor(j / list.length)) % list.length], d = Math.min(99, ...put.map((q) => (q.text === l.text ? Math.hypot(q.x - x, q.z - z) : 99)));
      if (d > far) { far = d; best = l; i = j; }
      if (far > 18) break;
    }
    at.set(k, i + 1); put.push({ text: best.text, x, z });
    return { ...best, turn: turn++ };
  };
}

/** a printed poster for the side of a kiosk or a cover wall: what the shops here sell, or the transit district's own adverts */
export const posterFor = (town: Town, r: number): SignLook => { const l = town === 'transit' ? [...POSTERS, ...SHOPS.transit] : SHOPS[town]; return { ...l[Math.floor(r * l.length * 0.9999)], poster: true }; };

/** the same print shouldn't hang twice in one view: a poster near another sign for the same thing gets the town's least-seen one there instead */
export function spreadPosters(plates: SignPlate[], town: Town): void {
  const pool = town === 'transit' ? [...POSTERS, ...SHOPS.transit] : SHOPS[town], done = plates.filter((p) => p.look && !p.look.poster);
  for (const p of plates) {
    if (!p.look?.poster) continue;
    const near = (text: string) => { let d = 99; for (const q of done) if (q.text === text) d = Math.min(d, Math.hypot(q.x - p.x, q.z - p.z)); return d; };
    if (near(p.text) < 16) {
      let best = p.look, far = near(p.text);
      for (const l of pool) { const d = near(l.text); if (d > far) { far = d; best = l; } }
      p.look = { ...best, poster: true }; p.text = best.text;
    }
    done.push(p);
  }
}
