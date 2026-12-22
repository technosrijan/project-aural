import type { SignLook } from './signs';
import type { Kind, Town } from './fronts';

/** The shops of each town: what they sell is written on the sign, with a picture of it. All invented. */
const n = (text: string, icon: string, bg: number, fg = 0xf7eed8): SignLook => ({ text, icon, bg, fg });
const SHOPS: Record<Town, SignLook[]> = {
  hill: [n('CAFFÈ', 'cup', 0x5a2f22), n('PANETTERIA', 'bread', 0x8a5a24), n('GELATO', 'cone', 0xf3e4cf, 0xb6455a), n('FARMACIA', 'cross', 0x1f6b4c), n('LIBRI', 'book', 0x27405e), n('FIORI', 'flower', 0xe9efe0, 0x2f6b46), n('VINO', 'glass', 0x5b1f33), n('BICICLETTE', 'wheel', 0x23545c), n('TRATTORIA', 'fork', 0x3b3a2c), n('SARTORIA', 'scissors', 0x2c2f3c), n('FORMAGGI', 'cheese', 0xe6c56a, 0x4a3014), n('PESCE', 'fish', 0x2b6d86)],
  harbour: [n('BOAT HIRE', 'boat', 0x1f5f7a), n('FISH MARKET', 'fish', 0x2c7f78), n('ICE CREAM', 'cone', 0xfbeed6, 0xd4503c), n('DIVE SHOP', 'wave', 0x173f5f), n('CAFÉ SOL', 'cup', 0xe2a03a, 0x3a2412), n('ROPE & SAIL', 'anchor', 0x24435a), n('BAKERY', 'bread', 0xf0dcb2, 0x7a4320), n('FRUIT', 'flower', 0x4d8a3f), n('MAPS', 'compass', 0x7a3b2c), n('BIKES', 'wheel', 0xd9573a)],
  market: [n('SPICES', 'bowl', 0xb8482a), n('TEA HOUSE', 'pot', 0x23594f), n('CARPETS', 'rug', 0x7d2436), n('BRASS', 'lamp', 0x3a2b1c, 0xf0bd55), n('POTTERY', 'vase', 0xe8d3a8, 0x8a3d22), n('SILK', 'scissors', 0x31447a), n('DATES', 'palm', 0x5d6b2a), n('PERFUME', 'flask', 0x5a3466), n('LAMPS', 'lamp', 0x1f4256, 0xffd98a), n('BOOKS', 'book', 0x6a4322), n('BREAD', 'bread', 0xd99a44, 0x3a2010)],
  transit: [n('NOODLES', 'noodles', 0xc92f3f, 0xfff2dc), n('24H MARKET', 'clock', 0x0f8f7e, 0xf2fff8), n('COFFEE', 'cup', 0x3a2a4a, 0xffcf8a), n('ARCADE', 'pad', 0x2430a8, 0x8ff4ff), n('LAUNDRY', 'drum', 0x1d6fb8, 0xf2fbff), n('PHARMACY', 'cross', 0x0d7a4d, 0xeafff2), n('HOTEL', 'bed', 0x7a1f6a, 0xffd9f2), n('RECORDS', 'disc', 0x1a1c26, 0xff8f5a), n('BIKE FIX', 'wheel', 0xe07a1f, 0x20140a), n('PHONES', 'phone', 0x1c2f52, 0x9fe8ff), n('DUMPLINGS', 'bowl', 0xf0b43a, 0x5a1a18)],
  monastery: [n('TEA HOUSE', 'pot', 0x6e2420, 0xf3cf7a), n('GUEST HOUSE', 'bed', 0x24405f, 0xf4e6c4), n('LIBRARY', 'book', 0x5a2a1c, 0xf3cf7a), n('WOOL', 'yarn', 0x2f5a46, 0xf6ead0), n('PRAYER HALL', 'bell', 0x7a2a1f, 0xf6d27c), n('BUTTER LAMPS', 'lamp', 0x3a2620, 0xf6c25a)],
  festival: [n('RAMEN', 'noodles', 0xb8302a, 0xfff0d8), n('SAKE', 'flask', 0x223a5c, 0xf4ecd8), n('TEA', 'pot', 0x2f5a3c, 0xf4ecd8), n('DANGO', 'dango', 0xf4e6cc, 0xa8323a), n('KIMONO', 'fan', 0x5a2b5c, 0xffe2ea), n('MASKS', 'mask', 0x2a2024, 0xf2b84a), n('SWEETS', 'cone', 0xe88aa0, 0x5a1a2a), n('GRILL', 'fish', 0x3a2018, 0xffb45a), n('LANTERNS', 'lamp', 0xc8542a, 0xfff0c8), n('TOYS', 'pad', 0x2c6a78, 0xfdf0d0)],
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
/** each street gets the next name along, so the same shop doesn't stand twice in one place */
export function namer(town: Town): (kind: Kind) => SignLook {
  const at = new Map<string, number>();
  return (kind) => { const list = SPECIAL[kind] ?? SHOPS[town], k = SPECIAL[kind] ? kind : 'shop', i = at.get(k) ?? 0; at.set(k, i + 1); return list[(i * (list.length > 7 ? 5 : 1) + Math.floor(i / list.length)) % list.length]; };
}

/** a printed poster for the side of a kiosk or a cover wall: what the shops here sell, or the transit district's own adverts */
export const posterFor = (town: Town, r: number): SignLook => { const l = town === 'transit' ? [...POSTERS, ...SHOPS.transit] : SHOPS[town]; return { ...l[Math.floor(r * l.length * 0.9999)], poster: true }; };
