import { R, FOOT_X, HEAD_X, TABLE } from './constants.js';
import { makeBall, ON } from './engine.js';

// Small repeatable random generator, so a match can be replayed from its seed.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// WPA rack: apex on the foot spot, 8 in the middle, one solid and one stripe in the back corners.
export function rackEightBall(seed = 1) {
  const rand = rng(seed);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const solids = shuffle([1, 2, 3, 4, 5, 6, 7]), stripes = shuffle([9, 10, 11, 12, 13, 14, 15]);
  const corners = shuffle([solids.pop(), stripes.pop()]);
  const rest = shuffle([...solids, ...stripes]);
  const balls = [makeBall(0, HEAD_X, 0)];
  const pitch = 2 * R + 0.00012; // a hand-racked triangle always keeps hairline gaps
  for (let row = 0, n = 0; row < 5; row++) {
    for (let k = 0; k <= row; k++, n++) {
      const id = n === 4 ? 8 : n === 10 ? corners[0] : n === 14 ? corners[1] : rest.pop();
      const jit = () => (rand() - 0.5) * 0.00008;
      balls.push(makeBall(id, FOOT_X + row * pitch * Math.sqrt(3) / 2 + jit(), (k - row / 2) * pitch + jit()));
    }
  }
  for (const b of balls) { // random facing, so numbers do not all line up
    const u = rand(), v = rand() * 6.283, w = rand() * 6.283;
    b.qx = Math.sqrt(1 - u) * Math.sin(v); b.qy = Math.sqrt(1 - u) * Math.cos(v);
    b.qz = Math.sqrt(u) * Math.sin(w); b.qw = Math.sqrt(u) * Math.cos(w);
  }
  return balls;
}

export function isFree(balls, x, y, ignore) {
  return balls.every((b) => b.id === ignore || b.state !== ON || Math.hypot(b.x - x, b.y - y) >= 2 * R + 0.0005);
}

// area: 'head' = behind the head string, 'table' = anywhere on the bed.
export function canPlaceCue(balls, x, y, area) {
  const lx = TABLE.L / 2 - R - 0.001, ly = TABLE.W / 2 - R - 0.001;
  if (Math.abs(x) > lx || Math.abs(y) > ly) return false;
  if (area === 'head' && x > HEAD_X + 1e-9) return false;
  return isFree(balls, x, y, 0);
}

export function findCueSpot(balls, area) {
  for (let r = 0; r < 1.2; r += 0.02) {
    for (let k = 0; k < 16; k++) {
      const x = HEAD_X - r * Math.abs(Math.cos(k * 0.3927)), y = r * Math.sin(k * 0.3927);
      if (canPlaceCue(balls, x, y, area)) return { x, y };
    }
  }
  return { x: HEAD_X, y: 0 };
}

// Spot the 8 on the foot spot, or as near behind it as possible on the long string.
export function spotBall(balls, id) {
  const b = balls.find((o) => o.id === id);
  let x = FOOT_X;
  while (!isFree(balls, x, 0, id) && x < TABLE.L / 2 - R) x += 0.0005;
  if (x >= TABLE.L / 2 - R) { x = FOOT_X; while (!isFree(balls, x, 0, id)) x -= 0.0005; }
  Object.assign(b, makeBall(id, x, 0), { qx: b.qx, qy: b.qy, qz: b.qz, qw: b.qw });
}
