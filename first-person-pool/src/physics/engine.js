// Rigid-ball pool simulation. No rendering, input or rules in here.
//
// Each fixed step applies cloth friction exactly, then moves the balls and resolves every
// contact inside the step at its own time of impact, so fast balls never tunnel and the
// result does not depend on the display's frame rate.
import { G, R, M, I, TABLE, POCKET, PHYS, STEP, muBall, eCushion } from './constants.js';
import { SEGMENTS, POINTS, POCKETS, inHole } from './table.js';

const nearPocket = (x, y) => POCKETS.some((p) => Math.hypot(x - p.x, y - p.y) < p.r + 0.03);

export const ON = 0;        // in play (at rest, sliding, rolling, spinning or airborne)
export const SINKING = 1;   // dropping into a pocket
export const POCKETED = 2;
export const FLYING = 3;    // left the table, falling to the floor
export const OFF = 4;       // off the table

const HX = TABLE.L / 2, HY = TABLE.W / 2;
const D2 = 4 * R * R;
const REST_RC = Math.sqrt(R * R - (TABLE.noseZ - R) ** 2); // centre to nose, seen from above
const EPS = 1e-9;
// Hertz stiffness of two phenolic balls (E = 5.8 GPa, Poisson ratio 0.34), N/m^1.5.
const HERTZ = (4 / 3) * (5.8e9 / (2 * (1 - 0.34 ** 2))) * Math.sqrt(R / 2);

export function makeBall(id, x, y) {
  return {
    id, x, y, z: R, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0,
    state: ON, pocket: -1, over: false, frozen: -1,
    qx: 0, qy: 0, qz: 0, qw: 1,
    dx: 0, dy: 0, dz: 0 // displacement velocity used during the current step
  };
}

export class World {
  constructor(balls = []) {
    this.balls = balls;
    this.time = 0;
    this.events = [];
    this.cueMaxX = -Infinity; // furthest the cue ball has travelled, for the head-string rule
    this.trackSpin = true;    // integrate orientation (only needed for drawing)
  }

  clone() {
    const w = new World(this.balls.map((b) => ({ ...b })));
    w.time = this.time;
    return w;
  }

  ball(id) { return this.balls.find((b) => b.id === id); }

  // Call once before a shot: clears the log and notes balls already touching a cushion, because
  // the rules do not count that cushion as "driven to a rail" until the ball has left it.
  beginShot() {
    this.time = 0;
    this.events = [];
    for (const b of this.balls) {
      b.frozen = -1;
      if (b.state !== ON) continue;
      for (const s of SEGMENTS) {
        const px = b.x - s.ax, py = b.y - s.ay, along = px * s.tx + py * s.ty;
        if (along >= 0 && along <= s.len && px * s.nx + py * s.ny < REST_RC + 0.0006) b.frozen = s.cushion;
      }
    }
    const cue = this.ball(0);
    this.cueMaxX = cue ? cue.x : -Infinity;
  }

  moving() {
    for (const b of this.balls) {
      if (b.state === SINKING || b.state === FLYING) return true;
      if (b.state === ON && (b.vx || b.vy || b.vz || b.wx || b.wy || b.wz || b.z > R + EPS)) return true;
    }
    return false;
  }

  // Run until everything stops. Returns the simulated time.
  settle(limit = 60) {
    while (this.moving() && this.time < limit) this.step();
    return this.time;
  }

  step(h = STEP) {
    const active = [];
    for (const b of this.balls) {
      if (b.state === ON) { this.applyForces(b, h); active.push(b); }
      else if (b.state === SINKING) this.sink(b, h);
      else if (b.state === FLYING) this.fly(b, h);
    }
    this.advance(active, h);
    for (const b of active) {
      if (b.state !== ON) continue;
      this.checkBed(b);
      if (b.frozen >= 0) this.checkFrozen(b);
      if (this.trackSpin) spinOrientation(b, h);
    }
    const cue = this.balls[0];
    if (cue && cue.id === 0 && cue.state === ON && cue.x > this.cueMaxX) this.cueMaxX = cue.x;
    this.time += h;
  }

  // Cloth friction and gravity. Sets the average velocity used to move the ball this step.
  applyForces(b, h) {
    const ox = b.vx, oy = b.vy, oz = b.vz;
    if (b.z > floorZ(b) + EPS || b.vz > 0) {
      b.vz -= G * h;
    } else if (ox || oy || b.wx || b.wy || b.wz) {
      // Velocity of the point touching the cloth.
      const ux = ox - R * b.wy, uy = oy + R * b.wx, u = Math.hypot(ux, uy);
      if (u > 1e-7) {
        const drop = 3.5 * PHYS.muSlide * G * h;            // slip lost this step
        const k = u <= drop ? 2 / 7 : (PHYS.muSlide * G * h) / u;
        const ax = -k * ux, ay = -k * uy;
        b.vx += ax; b.vy += ay;
        b.wx += (2.5 / R) * ay; b.wy -= (2.5 / R) * ax;
      }
      if (Math.hypot(b.vx - R * b.wy, b.vy + R * b.wx) <= 1e-7) {
        const v = Math.hypot(b.vx, b.vy), dv = PHYS.muRoll * G * h;
        if (v <= dv) { b.vx = b.vy = b.wx = b.wy = 0; }
        else {
          const f = (v - dv) / v;
          b.vx *= f; b.vy *= f;
          b.wy = b.vx / R; b.wx = -b.vy / R;
        }
      }
      const dw = PHYS.spinDecel * h;
      b.wz = Math.abs(b.wz) <= dw ? 0 : b.wz - Math.sign(b.wz) * dw;
    }
    b.dx = (ox + b.vx) / 2; b.dy = (oy + b.vy) / 2; b.dz = (oz + b.vz) / 2;
  }

  advance(active, h) {
    let left = h;
    for (let guard = 0; guard < 200 && left > 0; guard++) {
      let t = left, hit = null;
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        if (a.state !== ON) continue;
        const aMoves = a.dx || a.dy || a.dz;
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          if (b.state !== ON || !(aMoves || b.dx || b.dy || b.dz)) continue;
          const tc = pairTime(a, b, t);
          if (tc < t) { t = tc; hit = { a, b }; }
        }
        if (aMoves) {
          const c = cushionTime(a, t);
          if (c) { t = c.t; hit = { a, c }; }
        }
      }
      for (const b of active) {
        if (b.state !== ON) continue;
        b.x += b.dx * t; b.y += b.dy * t; b.z += b.dz * t;
      }
      left -= t;
      for (const b of active) if (b.state === ON && (b.dx || b.dy)) this.checkPocket(b);
      if (!hit) { left = 0; break; }
      if (hit.a.state !== ON || (hit.b && hit.b.state !== ON)) continue;
      if (hit.b) {
        // Gentle touches are resolved as pairs; only a real impact needs the contact solver.
        const group = approach(hit.a, hit.b) > 0.02 ? cluster(active, hit.a, hit.b) : [];
        if (group.length > 2) left -= this.hitCluster(group, hit.a, hit.b); else this.hitBalls(hit.a, hit.b);
      } else this.hitCushion(hit.a, hit.c);
    }
    if (left > 0) this.stalls = (this.stalls || 0) + 1; // reported by the tests; should stay at zero
  }

  hitBalls(a, b) {
    let nx = b.x - a.x, ny = b.y - a.y, nz = b.z - a.z;
    const d = Math.hypot(nx, ny, nz); nx /= d; ny /= d; nz /= d;
    const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
    if (vn <= 0) { sync(a); sync(b); return; }
    const jn = 0.5 * (1 + PHYS.eBall) * vn; // impulse / mass
    // Relative velocity of the two surfaces at the contact point.
    const sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
    let tx = a.vx - b.vx + R * (sy * nz - sz * ny);
    let ty = a.vy - b.vy + R * (sz * nx - sx * nz);
    let tz = a.vz - b.vz + R * (sx * ny - sy * nx);
    const tn = tx * nx + ty * ny + tz * nz;
    tx -= tn * nx; ty -= tn * ny; tz -= tn * nz;
    const slip = Math.hypot(tx, ty, tz);
    let jt = 0;
    if (slip > 1e-9) { jt = Math.min(muBall(slip) * jn, slip / 7); tx /= slip; ty /= slip; tz /= slip; }
    const px = -jn * nx - jt * tx, py = -jn * ny - jt * ty, pz = -jn * nz - jt * tz;
    // Both balls receive the same change of spin.
    const k = 2.5 / R * jt;
    const wx = -k * (ny * tz - nz * ty), wy = -k * (nz * tx - nx * tz), wz = -k * (nx * ty - ny * tx);
    this.logHit(a, b, vn);
    a.vx += px; a.vy += py; a.vz += pz;
    b.vx -= px; b.vy -= py; b.vz -= pz;
    a.wx += wx; a.wy += wy; a.wz += wz;
    b.wx += wx; b.wy += wy; b.wz += wz;
    this.settleVertical(a); this.settleVertical(b);
    sync(a); sync(b);
  }

  // Three or more balls touching (the rack, frozen combinations) push on each other at the same
  // time, so two-ball impulses are wrong there. This integrates Hertzian contact forces between
  // the balls in 2 microsecond steps for the millisecond or so that the impact lasts.
  hitCluster(group, first, second) {
    const dt = 2e-6, e2 = PHYS.eBall ** 2, k = HERTZ / M;
    const pairs = [], hitV = new Map();
    let t = 0, near = [];
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) pairs.push([group[i], group[j]]);
    this.logHit(first, second, approach(first, second));
    hitV.set(first, new Set([second])); hitV.set(second, new Set([first]));
    for (let n = 0; n < 4000; n++, t += dt) {
      if (n % 50 === 0) near = pairs.filter(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 2 * R + 0.0025);
      let busy = false;
      for (const [a, b] of near) {
        let nx = b.x - a.x, ny = b.y - a.y, nz = b.z - a.z;
        const d2 = nx * nx + ny * ny + nz * nz;
        const vx = a.vx - b.vx, vy = a.vy - b.vy, vz = a.vz - b.vz;
        if (d2 >= D2) {
          const vn = (vx * nx + vy * ny + vz * nz) / (2 * R);
          if (vn > 0 && Math.sqrt(d2) - 2 * R < vn * 1e-4) busy = true;
          continue;
        }
        const d = Math.sqrt(d2); nx /= d; ny /= d; nz /= d;
        const vn = vx * nx + vy * ny + vz * nz, depth = 2 * R - d;
        // Less force on the way out than on the way in: this is what makes restitution < 1.
        const j = k * depth * Math.sqrt(depth) * (vn > 0 ? 1 : e2) * dt;
        if (depth > 1e-7 || vn > 0.005) busy = true;
        const seen = hitV.get(a) || hitV.set(a, new Set()).get(a);
        if (!seen.has(b) && !(hitV.get(b) && hitV.get(b).has(a)) && vn > 0.005) { seen.add(b); this.logHit(a, b, vn); }
        const sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
        let tx = vx - vn * nx + R * (sy * nz - sz * ny), ty = vy - vn * ny + R * (sz * nx - sx * nz), tz = vz - vn * nz + R * (sx * ny - sy * nx);
        const slip = Math.hypot(tx, ty, tz);
        let jt = 0;
        if (slip > 1e-9) { jt = Math.min(muBall(slip) * j, slip / 7); tx /= slip; ty /= slip; tz /= slip; }
        const px = j * nx + jt * tx, py = j * ny + jt * ty, pz = j * nz + jt * tz;
        a.vx -= px; a.vy -= py; a.vz -= pz; b.vx += px; b.vy += py; b.vz += pz;
        const q = 2.5 / R * jt, wx = q * (ny * tz - nz * ty), wy = q * (nz * tx - nx * tz), wz = q * (nx * ty - ny * tx);
        a.wx -= wx; a.wy -= wy; a.wz -= wz; b.wx -= wx; b.wy -= wy; b.wz -= wz;
      }
      if (!busy) break;
      for (const b of group) {
        if (b.vz < 0 && b.z <= R) b.vz = 0; // the slate holds the balls up
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      }
    }
    for (const b of group) { this.settleVertical(b); sync(b); }
    return t;
  }

  logHit(a, b, v) {
    this.events.push({ type: 'ball', t: this.time, a: a.id, b: b.id, v, ax: a.x, ay: a.y, bx: b.x, by: b.y, cueMaxX: this.cueMaxX });
  }

  // Impulse against the cushion nose, which touches the ball above its centre.
  hitCushion(b, c) {
    const s = clamp((TABLE.noseZ - b.z) / R, -0.95, 0.95), cs = Math.sqrt(1 - s * s);
    const nx = -c.nx * cs, ny = -c.ny * cs, nz = s; // from ball centre to contact
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn <= 0) { sync(b); return; }
    const jn = (1 + eCushion(vn)) * vn;
    let tx = b.vx + R * (b.wy * nz - b.wz * ny);
    let ty = b.vy + R * (b.wz * nx - b.wx * nz);
    let tz = b.vz + R * (b.wx * ny - b.wy * nx);
    const tn = tx * nx + ty * ny + tz * nz;
    tx -= tn * nx; ty -= tn * ny; tz -= tn * nz;
    const slip = Math.hypot(tx, ty, tz);
    let jt = 0;
    if (slip > 1e-9) { jt = Math.min(PHYS.muCushion * jn, slip * 2 / 7); tx /= slip; ty /= slip; tz /= slip; }
    this.events.push({ type: 'rail', t: this.time, a: b.id, v: vn, cushion: c.cushion, facing: c.facing, frozen: b.frozen === c.cushion, x: b.x, y: b.y });
    b.vx += -jn * nx - jt * tx; b.vy += -jn * ny - jt * ty; b.vz += -jn * nz - jt * tz;
    const k = 2.5 / R * jt;
    b.wx -= k * (ny * tz - nz * ty); b.wy -= k * (nz * tx - nx * tz); b.wz -= k * (nx * ty - ny * tx);
    // Rubber is soft: it squeezes a grounded ball into the cloth instead of bouncing it off the slate.
    if (b.z <= R + 1e-6 && b.vz < 0) b.vz = 0; else this.settleVertical(b);
    sync(b);
  }

  // A grounded ball cannot be pushed into the slate, and hops under a tenth of a millimetre are dropped.
  settleVertical(b) {
    if (b.z > floorZ(b) + 1e-6) return;
    if (b.vz < 0) bounce(b); else if (b.vz < 0.06) b.vz = 0;
  }

  checkBed(b) {
    const beyond = Math.max(Math.abs(b.x) - HX, Math.abs(b.y) - HY);
    if (!b.over && beyond > 0.004 && !nearPocket(b.x, b.y)) {
      b.over = true;
      // Climbing onto the rail top costs speed, so no energy appears from nowhere.
      const lift = TABLE.railZ + R - b.z, v2 = b.vx * b.vx + b.vy * b.vy;
      if (lift > 0 && v2 > 0) { const f = Math.sqrt(Math.max(0, 1 - 2 * G * lift / v2)); b.vx *= f; b.vy *= f; }
    } else if (b.over && beyond <= 0) b.over = false;
    if (Math.abs(b.x) > HX + TABLE.outer || Math.abs(b.y) > HY + TABLE.outer) {
      b.state = FLYING;
      this.events.push({ type: 'off', t: this.time, a: b.id });
      return;
    }
    const f = floorZ(b);
    if (b.z < f) {
      b.z = f;
      if (b.vz < 0) {
        if (b.vz < -0.3) this.events.push({ type: 'cloth', t: this.time, a: b.id, v: -b.vz });
        bounce(b);
      }
    }
    // A ball that comes to rest on top of the rail counts as driven off the table.
    if (b.over && !b.vx && !b.vy && !b.vz) {
      b.state = OFF;
      this.events.push({ type: 'off', t: this.time, a: b.id });
    }
  }

  checkFrozen(b) {
    for (const s of SEGMENTS) {
      if (s.cushion === b.frozen && !s.facing && (b.x - s.ax) * s.nx + (b.y - s.ay) * s.ny > REST_RC + 0.002) { b.frozen = -1; return; }
    }
  }

  checkPocket(b) {
    if (b.z > TABLE.noseZ + 0.5 * R) return;
    if (Math.abs(b.x) < HX - 0.05 && Math.abs(b.y) < HY) return;
    const p = inHole(b.x, b.y);
    if (!p) return;
    b.state = SINKING; b.pocket = p.id;
    this.events.push({ type: 'pocket', t: this.time, a: b.id, pocket: p.id, v: Math.hypot(b.vx, b.vy), x: b.x, y: b.y });
  }

  sink(b, h) {
    const p = POCKETS[b.pocket], lim = p.r - R * 0.92;
    b.vz -= G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
    // The liner stops the far side; the near side is open until the ball is below the slate.
    if (d > lim) {
      const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
      if (vn > 0) { b.vx = (b.vx - 1.25 * vn * nx) * 0.6; b.vy = (b.vy - 1.25 * vn * ny) * 0.6; }
      const back = Math.min(d - lim, 0.6 * h + (vn > 0 ? d : 0));
      b.x -= nx * back; b.y -= ny * back;
    }
    if (this.trackSpin) spinOrientation(b, h);
    if (b.z < -0.1) { b.state = POCKETED; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
  }

  fly(b, h) {
    b.vz -= G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    if (this.trackSpin) spinOrientation(b, h);
    if (b.z < -TABLE.height + R) { b.state = OFF; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; }
  }
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const floorZ = (b) => (b.over ? TABLE.railZ + R : R);
const sync = (b) => { b.dx = b.vx; b.dy = b.vy; b.dz = b.vz; };

const approach = (a, b) => {
  const nx = b.x - a.x, ny = b.y - a.y, nz = b.z - a.z;
  return ((a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz) / Math.hypot(nx, ny, nz);
};

// Every ball linked to the pair by gaps small enough to close while the impact lasts.
function cluster(active, a, b) {
  const group = [a, b];
  for (let i = 0; i < group.length; i++) {
    for (const o of active) {
      if (o.state !== ON || group.includes(o)) continue;
      const g = group[i];
      if (Math.hypot(o.x - g.x, o.y - g.y, o.z - g.z) < 2 * R + 0.0004) group.push(o);
    }
  }
  return group;
}

// Vertical impact with the slate, including the friction kick that makes masse shots curve.
export function bounce(b) {
  const vz = -b.vz, jn = (1 + PHYS.eCloth) * vz;
  const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx, u = Math.hypot(ux, uy);
  if (u > 1e-9) {
    const k = Math.min(PHYS.muSlide * jn, u * 2 / 7) / u;
    b.vx -= k * ux; b.vy -= k * uy;
    b.wx -= (2.5 / R) * k * uy; b.wy += (2.5 / R) * k * ux;
  }
  b.vz = PHYS.eCloth * vz;
  if (b.vz < 0.06) b.vz = 0;
}

// Time until two balls touch, or `max` if they do not touch before then.
function pairTime(a, b, max) {
  const rx = b.x - a.x, ry = b.y - a.y, rz = b.z - a.z;
  const vx = b.dx - a.dx, vy = b.dy - a.dy, vz = b.dz - a.dz;
  const br = rx * vx + ry * vy + rz * vz;
  if (br >= -1e-9) return max;
  const c = rx * rx + ry * ry + rz * rz - D2;
  if (c <= 0) return 0;
  const vv = vx * vx + vy * vy + vz * vz, disc = br * br - vv * c;
  if (disc < 0) return max;
  const t = (-br - Math.sqrt(disc)) / vv;
  return t < max ? Math.max(0, t) : max;
}

// First cushion contact within `max` seconds.
function cushionTime(b, max) {
  if (b.over) return null;
  const reach = R + (Math.abs(b.dx) + Math.abs(b.dy)) * max + 0.001;
  if (Math.abs(b.x) < HX - reach && Math.abs(b.y) < HY - reach) return null;
  const s = (TABLE.noseZ - b.z) / R;
  if (Math.abs(s) >= 0.9) return null; // well above the nose: it flies over
  const rc = R * Math.sqrt(1 - s * s);
  // Give pocket facings/jaw tips the same tiny clearance as the capture zone.
  // The normal cushion noses retain their exact collision geometry.
  const jawRc = Math.max(0, rc - POCKET.r * POCKET.forgiveness);
  let best = null, t = max;
  for (const g of SEGMENTS) {
    const vn = b.dx * g.nx + b.dy * g.ny;
    if (vn >= -1e-12) continue;
    const px = b.x - g.ax, py = b.y - g.ay, gap = px * g.nx + py * g.ny - (g.facing ? jawRc : rc);
    if (gap < -rc) continue; // behind the line
    const tc = gap <= 0 ? 0 : gap / -vn;
    if (tc >= t) continue;
    const along = (px + b.dx * tc) * g.tx + (py + b.dy * tc) * g.ty;
    if (along < 0 || along > g.len) continue;
    t = tc; best = { t, nx: g.nx, ny: g.ny, cushion: g.cushion, facing: g.facing };
  }
  for (const p of POINTS) {
    const rx = b.x - p.x, ry = b.y - p.y, br = rx * b.dx + ry * b.dy;
    if (br >= -1e-12) continue;
    const c = rx * rx + ry * ry - jawRc * jawRc, vv = b.dx * b.dx + b.dy * b.dy, disc = br * br - vv * c;
    if (disc < 0) continue;
    const tc = c <= 0 ? 0 : (-br - Math.sqrt(disc)) / vv;
    if (tc >= t) continue;
    const nx = rx + b.dx * tc, ny = ry + b.dy * tc, l = Math.hypot(nx, ny);
    t = tc; best = { t, nx: nx / l, ny: ny / l, cushion: p.cushion, facing: true };
  }
  return best;
}

function spinOrientation(b, h) {
  const w = Math.hypot(b.wx, b.wy, b.wz);
  if (w < 1e-6) return;
  const s = Math.sin(w * h / 2) / w, c = Math.cos(w * h / 2);
  const x = b.wx * s, y = b.wy * s, z = b.wz * s, { qx, qy, qz, qw } = b;
  b.qx = c * qx + x * qw + y * qz - z * qy;
  b.qy = c * qy - x * qz + y * qw + z * qx;
  b.qz = c * qz + x * qy - y * qx + z * qw;
  b.qw = c * qw - x * qx - y * qy - z * qz;
  const n = 1 / Math.hypot(b.qx, b.qy, b.qz, b.qw);
  b.qx *= n; b.qy *= n; b.qz *= n; b.qw *= n;
}
