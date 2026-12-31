// Cue impact, and what a person can physically do with a cue at this table.
import { R, M, TABLE, PHYS } from './constants.js';
import { ON, bounce } from './engine.js';

export const CUE = { length: 1.47, tipR: 0.0065, buttR: 0.0148 };
export const LIMITS = {
  maxSpeed: 7,                          // m/s of cue, about a 21 mph break
  restSpeed: 3.2,                       // with the mechanical bridge
  maxElev: 60 * Math.PI / 180,
  reach: 1.3                            // cue ball to table edge before the rest is needed
};

export const cueRadius = (s) => CUE.tipR + (CUE.buttR - CUE.tipR) * Math.min(1, Math.max(0, s / CUE.length));

// Unit vectors for a cue pointing at `aim` (radians, from +x towards +y), raised by `elev`.
export function cueFrame(aim, elev) {
  const ca = Math.cos(aim), sa = Math.sin(aim), ce = Math.cos(elev), se = Math.sin(elev);
  return { d: [ce * ca, ce * sa, -se], s: [sa, -ca, 0], u: [se * ca, se * sa, ce] };
}

// The struck point as an offset in ball radii: a = right, b = up. Held inside the miscue limit.
export function clampTip(a, b) {
  const r = Math.hypot(a, b), m = PHYS.maxOffset;
  return r > m ? { a: a * m / r, b: b * m / r } : { a, b };
}

export function tipPoint(ball, shot) {
  const { d, s, u } = cueFrame(shot.aim, shot.elev), c = Math.sqrt(1 - shot.a ** 2 - shot.b ** 2);
  return [0, 1, 2].map((i) => [ball.x, ball.y, ball.z][i] + R * (-c * d[i] + shot.a * s[i] + shot.b * u[i]));
}

// Strike the cue ball. shot = { aim, elev, a, b, speed }.
export function strike(ball, shot) {
  const { a, b } = clampTip(shot.a, shot.b);
  const { d, s, u } = cueFrame(shot.aim, shot.elev);
  // Impulse of an off-centre hit from a cue of finite mass, with tip restitution.
  const j = (1 + PHYS.eTip) * shot.speed / (1 + M / PHYS.cueMass + 2.5 * (a * a + b * b));
  // Squirt: the tip pushes the ball slightly away from the side it strikes.
  const tan = 2.5 * a * Math.sqrt(1 - a * a) / (1 + PHYS.tipMassRatio + 2.5 * (1 - a * a));
  ball.vx = j * (d[0] - tan * s[0]); ball.vy = j * (d[1] - tan * s[1]); ball.vz = j * d[2];
  // spin = r x J / I, with (s x d) = u and (u x d) = -s
  const k = 2.5 * j / R;
  ball.wx = k * (a * u[0] - b * s[0]); ball.wy = k * (a * u[1] - b * s[1]); ball.wz = k * (a * u[2] - b * s[2]);
  if (ball.vz < 0) bounce(ball); // the slate answers at once
  return ball;
}

// Lowest elevation at which the cue clears the rails and every other ball.
// Returns { elev, blockedBy } where blockedBy is a ball id, 'rail' or null.
export function minElevation(balls, cue, aim, a = 0, b = 0) {
  const cx = Math.cos(aim), cy = Math.sin(aim);
  let elev = 1.5 * Math.PI / 180, by = null;
  const tipZ = cue.z + R * b, clear = 0.001;
  const need = (dist, top, id) => {
    const e = Math.atan2(top + cueRadius(dist) + clear - tipZ, dist);
    if (e > elev) { elev = e; by = id; }
  };
  const ox = cue.x + R * a * cy, oy = cue.y - R * a * cx;
  // Rail edge behind the cue ball: the first point of the cue line past the cushion nose.
  const hx = TABLE.L / 2, hy = TABLE.W / 2;
  const tx = cx > 1e-9 ? (ox + hx) / cx : cx < -1e-9 ? (ox - hx) / cx : Infinity;
  const ty = cy > 1e-9 ? (oy + hy) / cy : cy < -1e-9 ? (oy - hy) / cy : Infinity;
  const edge = Math.max(R, Math.min(tx, ty));
  if (edge < CUE.length) { need(edge, TABLE.noseZ + 0.001, 'rail'); need(edge + TABLE.cushionDepth, TABLE.railZ, 'rail'); }
  for (const o of balls) {
    if (o === cue || o.id === cue.id || o.state !== ON) continue;
    const dx = ox - o.x, dy = oy - o.y, along = dx * cx + dy * cy, side = Math.abs(dx * cy - dy * cx);
    if (along < -R || along > CUE.length) continue;
    const w = R + cueRadius(Math.max(along, 0)) + clear;
    if (side >= w) continue;
    const half = Math.sqrt(Math.max(0, R * R - Math.min(side, R) ** 2));
    // Clear the ball's silhouette: tangent from the tip over a circle of radius `half`.
    const dist = Math.max(along, half + 0.004), rr = half + cueRadius(dist) + clear, dz = o.z - tipZ;
    const hyp = Math.hypot(dist, dz);
    const e = rr >= hyp ? Math.PI / 2 : Math.atan2(dz, dist) + Math.asin(rr / hyp);
    if (e > elev) { elev = e; by = o.id; }
  }
  return { elev, blockedBy: by, possible: elev <= LIMITS.maxElev };
}

// Distance from the cue ball back to the outside edge of the table along the shot line.
export function reachDistance(cue, aim) {
  const cx = -Math.cos(aim), cy = -Math.sin(aim), hx = TABLE.L / 2 + TABLE.outer, hy = TABLE.W / 2 + TABLE.outer;
  const tx = Math.abs(cx) < 1e-9 ? Infinity : (Math.sign(cx) * hx - cue.x) / cx;
  const ty = Math.abs(cy) < 1e-9 ? Infinity : (Math.sign(cy) * hy - cue.y) / cy;
  return Math.min(tx, ty);
}

export const needsRest = (cue, aim) => reachDistance(cue, aim) > LIMITS.reach;

// Fastest stroke a person can deliver: less when the butt is raised or on the rest.
export function maxCueSpeed(elev, rest) {
  return (rest ? LIMITS.restSpeed : LIMITS.maxSpeed) * (1 - 0.65 * Math.min(1, elev / LIMITS.maxElev));
}

// Slider position (0..1) to cue speed. Squared so soft shots get the finest control.
export const powerToSpeed = (p, max) => 0.12 + (max - 0.12) * p * p;
