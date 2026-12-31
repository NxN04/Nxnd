import test from 'node:test';
import assert from 'node:assert/strict';
import { R, M, I, TABLE, G, PHYS, STEP, HEAD_X, FOOT_X } from '../src/physics/constants.js';
import { World, makeBall, ON, POCKETED, OFF } from '../src/physics/engine.js';
import { strike, minElevation, clampTip, LIMITS, maxCueSpeed, needsRest } from '../src/physics/cue.js';
import { rackEightBall, spotBall, canPlaceCue } from '../src/physics/rack.js';
import { predict } from '../src/physics/predict.js';
import { SEGMENTS, POCKETS, POCKET_MOUTHS, CUSHIONS } from '../src/physics/table.js';

const deg = 180 / Math.PI;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const roll = (b, vx, vy = 0) => { b.vx = vx; b.vy = vy; b.wy = vx / R; b.wx = -vy / R; return b; };
// Balls dropping into a pocket or off the table are left out: they only gain falling energy.
const energy = (w) => w.balls.filter((b) => b.state === ON).reduce((e, b) => e + 0.5 * M * (b.vx ** 2 + b.vy ** 2 + b.vz ** 2) + 0.5 * I * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2) + M * G * Math.max(0, b.z - R), 0);
const shot = (o = {}) => ({ aim: 0, elev: 0.03, a: 0, b: 0, speed: 2, ...o });
const run = (balls, s, limit) => { const w = new World(balls); w.beginShot(); strike(w.ball(0), s); w.settle(limit); return w; };

test('1. a stationary ball stays exactly where it is', () => {
  const w = new World(rackEightBall(3)), before = w.balls.map((b) => [b.x, b.y, b.z]);
  for (let i = 0; i < 5000; i++) w.step();
  assert.deepEqual(w.balls.map((b) => [b.x, b.y, b.z]), before);
  assert.equal(w.events.length, 0);
});

test('2. a rolling ball stops after v^2 / (2 mu g)', () => {
  for (const v of [0.3, 0.5, 0.6]) {
    const w = new World([roll(makeBall(0, -1.1, 0.2), v)]);
    w.settle();
    near(w.balls[0].x + 1.1, v * v / (2 * PHYS.muRoll * G), 0.002, `v=${v}`);
  }
});

test('2b. a sliding ball starts rolling at 5/7 of its speed', () => {
  const w = new World([makeBall(0, -1, 0)]), b = w.balls[0];
  b.vx = 2;
  while (Math.abs(b.vx - R * b.wy) > 1e-6) w.step();
  near(b.vx, 10 / 7, 0.005);
  near(w.time, 2 * 2 / (7 * PHYS.muSlide * G), 0.003);
});

test('3. head-on: momentum is kept and the object ball takes (1+e)/2 of the speed', () => {
  const a = makeBall(0, 0, 0), b = makeBall(1, 2 * R + 0.001, 0);
  a.vx = 2;
  const w = new World([a, b]);
  while (!w.events.length) w.step();
  near(a.vx + b.vx, 2, 0.01);
  near(b.vx, 2 * (1 + PHYS.eBall) / 2, 0.02);
  near(a.vx, 2 * (1 - PHYS.eBall) / 2, 0.02);
});

test('4. stun cut shots separate at about 90 degrees; rolling shots deflect about 34 at half ball', () => {
  const cut = (rolling, frac) => {
    const off = 2 * R * frac, a = makeBall(0, -0.3, 0), b = makeBall(1, 0, off);
    const w = new World([a, b]);
    a.x = -Math.sqrt(4 * R * R - off * off) - 0.0005;
    if (rolling) roll(a, 1.5); else a.vx = 1.5;
    while (!w.events.length) w.step();
    const obj = Math.atan2(b.vy, b.vx), stun = Math.atan2(a.vy, a.vx);
    while (Math.hypot(a.vx - R * a.wy, a.vy + R * a.wx) > 1e-5) w.step();
    return { sep: (obj - stun) * deg, cue: -Math.atan2(a.vy, a.vx) * deg, obj: obj * deg };
  };
  // 90 degrees for ideal balls. Real balls lose energy (e < 1), which closes the angle by a known amount,
  // and friction throws the object ball a few degrees more.
  for (const f of [0.3, 0.5, 0.7]) {
    const phi = Math.asin(f), inelastic = Math.atan((1 - PHYS.eBall) / 2 / Math.tan(phi)) * deg, sep = cut(false, f).sep;
    assert.ok(sep <= 90 - inelastic + 0.5 && sep >= 90 - inelastic - 6, `offset ${f}: ${sep}`);
  }
  near(cut(true, 0.5).cue, 34, 2.5, 'natural angle');
  // Throw: friction drags the object ball off the 30 degree geometric line, by a few degrees at most.
  const o = cut(false, 0.5).obj;
  assert.ok(o < 30 && o > 24, `object ball angle ${o}`);
});

test('5. cushions rebound predictably, lose speed, and act the same on opposite rails', () => {
  const bank = (vy) => {
    const b = makeBall(0, 0.5, 0);
    b.vx = 1; b.vy = vy; b.wy = b.vx / R; b.wx = -b.vy / R;
    const w = new World([b]);
    while (!w.events.some((e) => e.type === 'rail')) w.step();
    const inn = Math.hypot(1, vy);
    return { vx: b.vx, vy: b.vy, out: Math.hypot(b.vx, b.vy), inn };
  };
  const top = bank(1.2), bot = bank(-1.2);
  near(top.vy, -bot.vy, 1e-9); near(top.vx, bot.vx, 1e-9);
  assert.ok(top.vy < 0 && top.vx > 0);
  near(top.out / top.inn, 0.75, 0.12);
  const b = makeBall(0, 0.6, 0); roll(b, 0, 2);
  const w = new World([b]);
  while (!w.events.length) w.step();
  near(b.vx, 0, 1e-9, 'straight in comes straight out');
  near(-b.vy / 1.95, 0.7, 0.08, 'rolling rebound ratio, published value about 0.7');
});

test('5b. side spin changes the rebound angle', () => {
  const kick = (a) => { const w = run([makeBall(0, 0.6, 0.3)], shot({ aim: Math.PI / 2, a, speed: 1.4 }), 0.8); return w.balls[0].x - 0.6; };
  const left = kick(-0.4), none = kick(0), right = kick(0.4);
  near(none, 0, 1e-6);
  assert.ok(right > 0.05 && left < -0.05, `left ${left}, right ${right}`); // right english leaves to the shooter's right (+x)
  near(left, -right, 1e-6);
});

test('6. follow, stun and draw end in different places', () => {
  const end = (b, speed = 2) => {
    const w = new World([makeBall(0, -0.45, 0), makeBall(1, 0, 0)]);
    w.beginShot(); strike(w.ball(0), shot({ b, speed }));
    let x = 0; const c = w.ball(0);
    while (!w.events.some((e) => e.type === 'ball')) w.step();
    for (let i = 0; i < 1200; i++) { w.step(); x = c.x; }
    return x + 2 * R;
  };
  const follow = end(0.35), stun = end(-0.09), draw = end(-0.45, 3);
  assert.ok(follow > 0.15, `follow ${follow}`);
  assert.ok(Math.abs(stun) < 0.12, `stun ${stun}`);
  assert.ok(draw < -0.15, `draw ${draw}`);
});

test('6b. a hit 0.4 R above centre rolls at once; squirt goes away from the english', () => {
  const b = strike(makeBall(0, 0, 0), { aim: 0, elev: 0, a: 0, b: 0.4, speed: 2 });
  near(b.vx, R * b.wy, 1e-9);
  const r = strike(makeBall(0, 0, 0), { aim: 0, elev: 0, a: 0.4, b: 0, speed: 2 });
  assert.ok(r.vy > 0 && Math.atan2(r.vy, r.vx) * deg < 3 && r.wz > 0);
});

test('6c. an elevated cue with side spin swerves towards the english', () => {
  const w = new World([makeBall(0, -1, 0)]);
  w.beginShot(); strike(w.ball(0), shot({ elev: 35 / deg, a: 0.35, speed: 2.2 }));
  const y0 = w.balls[0].vy; for (let i = 0; i < 900; i++) w.step();
  assert.ok(w.balls[0].vy < y0 && w.balls[0].vy < -0.02, `vy ${w.balls[0].vy}`);
});

test('6d. follow leaves a pocketed straight shot chasing the ball, draw does not', () => {
  const p = POCKET_MOUTHS[1], mk = () => [makeBall(0, 0, 0), makeBall(1, 0, 0.35)];
  const f = run(mk(), shot({ aim: Math.PI / 2, b: 0.45, speed: 2.2 })), d = run(mk(), shot({ aim: Math.PI / 2, b: -0.45, speed: 2.2 }));
  assert.equal(f.ball(1).state, POCKETED); assert.equal(d.ball(1).state, POCKETED);
  assert.equal(f.ball(0).state, POCKETED); assert.equal(d.ball(0).state, ON);
  assert.equal(p.x, 0);
});

test('7. the guide and the real shot agree exactly', () => {
  for (let i = 0; i < 6; i++) {
    const w = new World(rackEightBall(i + 1));
    run(w.balls, shot({ speed: 6.5, aim: 0.02 * i }));
    if (w.ball(0).state !== ON) Object.assign(w.ball(0), makeBall(0, -0.9, 0.1));
    const s = shot({ aim: i, a: 0.2 - i * 0.07, b: 0.25 - i * 0.1, speed: 2.5, elev: 0.06 + i * 0.05 });
    const g = predict(w, s);
    w.beginShot(); strike(w.ball(0), s); w.settle();
    for (const b of w.balls) {
      const p = g.world.ball(b.id);
      assert.deepEqual([p.x, p.y, p.state, p.pocket], [b.x, b.y, b.state, b.pocket]);
    }
    assert.equal(g.complete, true);
  }
});

test('9. the same shot gives the same result at 24, 60, 144 and uneven frame rates', () => {
  const play = (dts) => {
    const w = new World(rackEightBall(7)); w.beginShot(); strike(w.ball(0), shot({ speed: 6.8, aim: 0.01 }));
    let acc = 0, k = 0;
    while (w.moving()) { acc += dts[k++ % dts.length]; while (acc >= STEP && w.moving()) { w.step(); acc -= STEP; } }
    return w.balls.map((b) => [b.id, b.x, b.y, b.state]);
  };
  const ref = play([1 / 60]);
  for (const d of [[1 / 24], [1 / 144], [0.004, 0.05, 0.011, 0.09]]) assert.deepEqual(play(d), ref);
});

test('stability: 60 full-power breaks never gain energy, overlap, escape or hang', () => {
  let railed = 0, potted = 0, off = 0;
  for (let i = 0; i < 60; i++) {
    const w = new World(rackEightBall(100 + i));
    w.ball(0).y = (i % 7 - 3) * 0.05;
    const c = w.ball(0);
    w.beginShot(); strike(c, shot({ speed: 7, aim: Math.atan2(-c.y, FOOT_X - c.x), elev: 0.05, b: 0.05 }));
    let e = energy(w);
    while (w.moving() && w.time < 60) {
      for (let k = 0; k < 20; k++) w.step();
      const n = energy(w); assert.ok(n <= e + 1e-4, `energy rose ${e} -> ${n}`); e = n;
      for (const b of w.balls) assert.ok(Number.isFinite(b.x + b.y + b.z + b.wx + b.wz));
    }
    assert.ok(w.time < 40, `settled in ${w.time}`);
    const on = w.balls.filter((b) => b.state === ON);
    for (const p of on) {
      assert.ok(Math.abs(p.x) < TABLE.L / 2 + 0.06 && Math.abs(p.y) < TABLE.W / 2 + 0.06);
      for (const q of on) if (p.id < q.id) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 2 * R - 2e-4, 'overlap');
    }
    railed += new Set(w.events.filter((v) => v.type === 'rail' && v.a).map((v) => v.a)).size;
    potted += w.balls.filter((b) => b.id && b.state === POCKETED).length; off += w.balls.filter((b) => b.state === OFF).length;
  }
  console.log(`   breaks: ${(railed / 60).toFixed(1)} balls to a rail, ${(potted / 60).toFixed(2)} potted, ${(off / 60).toFixed(2)} off the table on average`);
  assert.ok(railed / 60 > 7 && potted / 60 > 0.4 && potted / 60 < 4);
});

test('a hard lag travels a believable number of table lengths', () => {
  const w = new World([roll(makeBall(0, 0, 0.1), 5.36)]); // 12 mph
  let d = 0, x = 0; while (w.moving()) { w.step(); d += Math.abs(w.balls[0].x - x); x = w.balls[0].x; }
  console.log(`   12 mph rolling ball: ${(d / TABLE.L).toFixed(2)} table lengths`);
  assert.ok(d / TABLE.L > 2.4 && d / TABLE.L < 5);
});

test('table is symmetrical and every pocket takes a centred ball and rejects a wide one', () => {
  for (const q of POCKETS) assert.ok(POCKETS.some((o) => Math.abs(o.x + q.x) < 1e-12 && Math.abs(o.y - q.y) < 1e-12) && POCKETS.some((o) => Math.abs(o.y + q.y) < 1e-12 && Math.abs(o.x - q.x) < 1e-12));
  assert.equal(SEGMENTS.length, 18); assert.equal(CUSHIONS.length, 6);
  POCKET_MOUTHS.forEach((m, i) => {
    const p = POCKETS[i], fire = (off) => {
      const ux = p.corner ? Math.sign(p.x) / Math.SQRT2 : 0, uy = p.corner ? Math.sign(p.y) / Math.SQRT2 : Math.sign(p.y);
      const b = makeBall(1, m.x - ux * 0.5 - uy * off, m.y - uy * 0.5 + ux * off); roll(b, ux * 1.5, uy * 1.5);
      const w = new World([b]); w.settle(); return b.state;
    };
    assert.equal(fire(0), POCKETED, p.name);
    assert.equal(fire(0.05), ON, p.name + ' wide');
  });
});

test('the cue cannot pass through a rail or ball, and strokes stay human', () => {
  const c = makeBall(0, -TABLE.L / 2 + R, 0);
  const rail = minElevation([c], c, 0);
  assert.ok(rail.elev * deg > 5 && rail.blockedBy === 'rail');
  assert.ok(minElevation([c], c, 0, 0, 0.4).elev < rail.elev);
  const m = makeBall(0, 0, 0), behind = makeBall(5, -0.09, 0), touch = makeBall(6, -2 * R - 0.0005, 0);
  const over = minElevation([m, behind], m, 0);
  assert.ok(over.elev * deg > 20 && over.blockedBy === 5 && over.possible);
  assert.ok(minElevation([m, touch], m, 0).elev * deg > 38, 'a touching ball forces a steep cue');
  assert.ok(minElevation([m, touch], m, 0, 0, -0.5).elev * deg > 50, 'and low hits need it steeper still');
  assert.ok(maxCueSpeed(LIMITS.maxElev, false) < LIMITS.maxSpeed / 2);
  near(Math.hypot(...Object.values(clampTip(0.9, 0.9))), 0.5, 1e-12);
  assert.equal(needsRest(makeBall(0, 0.6, 0), 0), true); assert.equal(needsRest(makeBall(0, -0.8, 0), 0), false);
});

test('spotting and cue ball placement', () => {
  const balls = rackEightBall(1); spotBall(balls, 8);
  assert.ok(balls.every((b) => b.id === 8 || Math.hypot(b.x - balls.find((o) => o.id === 8).x, b.y) >= 2 * R));
  assert.equal(canPlaceCue(balls, HEAD_X - 0.1, 0, 'head'), true);
  assert.equal(canPlaceCue(balls, HEAD_X + 0.1, 0, 'head'), false);
  assert.equal(canPlaceCue(balls, FOOT_X, 0, 'table'), false);
});

test('the shadow ball sits where the cue ball really makes contact', () => {
  for (const off of [-0.05, -0.03, 0, 0.02, 0.045]) {
    const w = new World([makeBall(0, -0.6, 0), makeBall(1, 0.3, 0.1)]), s = shot({ aim: Math.atan2(0.1 + off, 0.9), a: 0.2, speed: 2 });
    const g = predict(w, s, { mode: 'simple' }).contact, o = w.ball(1);
    near(Math.hypot(g.x - o.x, g.y - o.y), 2 * R, 1e-6); near(Math.hypot(g.touch[0] - o.x, g.touch[1] - o.y), R, 1e-6);
    w.beginShot(); strike(w.ball(0), s); w.settle();
    const e = w.events.find((v) => v.type === 'ball'); assert.deepEqual([e.ax, e.ay], [g.x, g.y]);
  }
});

test('a guide that runs out of time says so, in both modes, and finishes when given time', () => {
  for (const mode of ['simple', 'full']) {
    const w = new World([makeBall(0, -1.1, 0), makeBall(1, 1, 0)]), s = shot({ speed: 0.9 });
    const short = predict(w, s, { mode, budgetMs: 0 }), done = predict(w, s, { mode });
    assert.equal(short.cut, true); assert.equal(short.contact, null);
    assert.equal(done.cut, false); assert.ok(done.contact);
  }
});
