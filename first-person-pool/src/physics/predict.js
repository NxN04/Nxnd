// The guide runs the real engine on a copy of the table, so it cannot disagree with the shot.
import { R } from './constants.js';
import { ON } from './engine.js';
import { strike } from './cue.js';

// mode 'simple': cue ball to first contact, plus a short start of each path after it.
// mode 'full': every ball until everything stops.
export function predict(world, shot, { mode = 'full', budgetMs = Infinity, after = 0.35, limit = 40 } = {}) {
  const w = world.clone();
  w.trackSpin = false;
  w.beginShot();
  strike(w.ball(0), shot);
  const paths = new Map(), last = new Map();
  const add = (b) => {
    const p = paths.get(b.id) || paths.set(b.id, []).get(b.id);
    p.push(b.x, b.y, b.z);
    last.set(b.id, [b.x, b.y]);
  };
  for (const b of w.balls) if (b.state === ON) last.set(b.id, [b.x, b.y]);
  add(w.ball(0));
  let contact = null, stopAt = Infinity, seen = 0, complete = true, cut = false;
  const start = globalThis.performance ? performance.now() : 0;
  for (let n = 0; w.moving() && w.time < limit; n++) {
    w.step();
    for (; seen < w.events.length; seen++) {
      const e = w.events[seen];
      if (!contact && e.type === 'ball') {
        contact = { x: e.a === 0 ? e.ax : e.bx, y: e.a === 0 ? e.ay : e.by, ball: e.a === 0 ? e.b : e.a, touch: [(e.ax + e.bx) / 2, (e.ay + e.by) / 2] };
        if (mode === 'simple') stopAt = w.time + after;
      }
      if (e.type === 'ball' || e.type === 'rail' || e.type === 'pocket') {
        for (const id of [e.a, e.b]) if (id !== undefined && w.ball(id).state === ON) startPath(w.ball(id), paths, last, add);
      }
    }
    for (const b of w.balls) {
      if (b.state !== ON || !(b.vx || b.vy)) continue;
      const l = last.get(b.id);
      if (Math.hypot(b.x - l[0], b.y - l[1]) > R * 0.35) startPath(b, paths, last, add);
    }
    if (w.time >= stopAt) break;
    if ((n & 63) === 0 && performance.now() - start > budgetMs) { complete = false; cut = true; break; }
  }
  for (const b of w.balls) if (b.state === ON && paths.has(b.id)) add(b);
  return { paths, contact, events: w.events, world: w, cut, complete: complete && !w.moving() };
}

function startPath(b, paths, last, add) {
  if (!paths.has(b.id)) { const l = last.get(b.id); paths.set(b.id, [l[0], l[1], R]); }
  add(b);
}
