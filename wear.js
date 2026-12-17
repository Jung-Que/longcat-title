// THE CAT'S THINGS TO WEAR: small pictures laid over the head's frame (f_air_0, 14 × 14, the face to the right), at its own pixel
// scale — so they turn, mirror and stretch with the head as the skin draws it. One thing a place (on top, at an ear, on the face,
// round the neck). Each is rows of letters from (x, y) of the frame; y may be above it (the frame grows to hold it).

export const COLOURS = {
  Y: [240, 196, 64], y: [178, 122, 34], R: [214, 52, 60], r: [150, 30, 44], W: [248, 244, 232], P: [236, 120, 170],
  B: [74, 140, 226], G: [120, 196, 92], K: [5, 3, 5], S: [196, 206, 214],
};

export const PLACES = ['top', 'ear', 'face', 'neck'];

export const WEAR = [
  {
    id: 'crown', place: 'top', name: 'CROWN', x: 5, y: -2, rows: [
      'Y.Y.Y',
      'YYYYY',
      'YRYBY',
      'yyyyy',
    ],
  },
  {
    id: 'party', place: 'top', name: 'PARTY HAT', x: 6, y: -4, rows: [
      '.WW.',
      '.PP.',
      '.BB.',
      'PPPP',
      'BBBB',
      'PPPP',
    ],
  },
  {
    id: 'bow', place: 'ear', name: 'BOW', x: 2, y: -1, rows: [
      'RR.RR',
      'RRrRR',
      'R...R',
    ],
  },
  {
    id: 'flower', place: 'ear', name: 'FLOWER', x: 10, y: 0, rows: [
      '.P.',
      'PYP',
      '.P.',
    ],
  },
  {
    id: 'glasses', place: 'face', name: 'GLASSES', x: 3, y: 3, rows: [
      '...SS..SS.',
      'SSS..SS..S',
      '..S..SS..S',
      '...SS..SS.',
    ],
  },
  {
    id: 'bell', place: 'neck', name: 'BELL', x: 2, y: 8, rows: [
      'RRRRRRR',
      '....YY.',
      '....yy.',
    ],
  },
];

/** the pixels of a thing: [x, y, rgb] in the head frame's place */
export function pixels(w) {
  const out = [];
  w.rows.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') out.push([w.x + i, w.y + j, COLOURS[ch]]); }));
  return out;
}
