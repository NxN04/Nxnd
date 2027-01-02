import { TABLE, POCKET } from './constants.js';

const { L, W } = TABLE;
const hx = L / 2, hy = W / 2;

export const POCKET_NAMES = [
  'head left corner', 'left side', 'foot left corner',
  'foot right corner', 'right side', 'head right corner'
];

// Pocket holes. "Left" and "right" are as seen by a player standing at the head of the table.
const ca = POCKET.cornerMouth / Math.SQRT2;             // jaw tip distance from the corner, along each rail
const cd = (POCKET.r + POCKET.cornerShelf - POCKET.cornerMouth / 2) / Math.SQRT2; // hole centre beyond the corner
const sy = hy + POCKET.sideShelf + POCKET.r;
const sh = POCKET.sideMouth / 2;

export const POCKETS = [
  { x: -hx - cd, y: hy + cd }, { x: 0, y: sy }, { x: hx + cd, y: hy + cd },
  { x: hx + cd, y: -hy - cd }, { x: 0, y: -sy }, { x: -hx - cd, y: -hy - cd }
].map((p, i) => ({ ...p, r: POCKET.r, id: i, name: POCKET_NAMES[i], corner: i !== 1 && i !== 4 }));

// Where a player aims for each pocket: the middle of the mouth.
export const POCKET_MOUTHS = POCKETS.map((p) => p.corner
  ? { x: Math.sign(p.x) * (hx - ca / 2), y: Math.sign(p.y) * (hy - ca / 2) }
  : { x: 0, y: Math.sign(p.y) * hy });

export const JAW = { corner: ca, side: sh };

// Six cushions. Each has a nose from a to b and an inward normal n.
const D = TABLE.cushionDepth;
const cShift = 1 / Math.tan(POCKET.cornerCut), sShift = 1 / Math.tan(POCKET.sideCut);
export const CUSHIONS = [
  { id: 0, a: [-hx + ca, hy], b: [-sh, hy], n: [0, -1], sa: cShift, sb: sShift },
  { id: 1, a: [sh, hy], b: [hx - ca, hy], n: [0, -1], sa: sShift, sb: cShift },
  { id: 2, a: [hx, hy - ca], b: [hx, -hy + ca], n: [-1, 0], sa: cShift, sb: cShift },
  { id: 3, a: [hx - ca, -hy], b: [sh, -hy], n: [0, 1], sa: cShift, sb: sShift },
  { id: 4, a: [-sh, -hy], b: [-hx + ca, -hy], n: [0, 1], sa: sShift, sb: cShift },
  { id: 5, a: [-hx, -hy + ca], b: [-hx, hy - ca], n: [1, 0], sa: cShift, sb: cShift }
];

// Collision shapes: nose lines, the two angled facings of each cushion, and the jaw points.
export const SEGMENTS = [];
export const POINTS = [];

function addSegment(ax, ay, bx, by, nx, ny, cushion, facing) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  SEGMENTS.push({ ax, ay, tx: dx / len, ty: dy / len, len, nx, ny, cushion, facing });
}

for (const c of CUSHIONS) {
  const [ax, ay] = c.a, [bx, by] = c.b, [nx, ny] = c.n;
  const len = Math.hypot(bx - ax, by - ay), tx = (bx - ax) / len, ty = (by - ay) / len;
  addSegment(ax, ay, bx, by, nx, ny, c.id, false);
  for (const [px, py, dir, shift] of [[ax, ay, -1, c.sa], [bx, by, 1, c.sb]]) {
    const ex = px - nx * D + dir * tx * D * shift, ey = py - ny * D + dir * ty * D * shift;
    // Normal of the facing points away from the rubber, towards the pocket throat.
    let fx = -(ey - py), fy = ex - px;
    const l = Math.hypot(fx, fy); fx /= l; fy /= l;
    if (fx * dir * tx + fy * dir * ty < 0) { fx = -fx; fy = -fy; }
    addSegment(px, py, ex, ey, fx, fy, c.id, true);
    POINTS.push({ x: px, y: py, cushion: c.id });
  }
}

export const inHole = (x, y) => {
  // Slightly forgiving capture zone; the rendered hole keeps its normal size.
  for (const p of POCKETS) if ((x - p.x) ** 2 + (y - p.y) ** 2 < (p.r * (1 + POCKET.forgiveness)) ** 2) return p;
  return null;
};
