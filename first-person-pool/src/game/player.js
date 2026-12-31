// Where the player's eyes, bridge hand and feet can be. Plain geometry, no rendering.
import { R, TABLE, ROOM } from '../physics/constants.js';
import { ON } from '../physics/engine.js';

const HX = TABLE.L / 2, HY = TABLE.W / 2;

// Walking path: a rounded rectangle around the table. th is the player's bearing from the centre.
export function standPose(st, cue) {
  const a = HX + TABLE.outer + st.away, b = HY + TABLE.outer + st.away, c = Math.cos(st.th), s = Math.sin(st.th);
  const r = 1 / Math.pow(Math.abs(c / a) ** 5 + Math.abs(s / b) ** 5, 1 / 5);
  const x = clamp(c * r, ROOM.x - 0.35), y = clamp(s * r, ROOM.z - 0.35);
  const f = cue ? 0.45 : 0;
  return { eye: [x, y, st.height], look: [cue ? cue.x * f : 0, cue ? cue.y * f : 0, -0.02] };
}

// Eyes over the cue. low..high goes from chin-on-cue to upright, where both hands are in view.
export function downPose(cue, shot, rise, rest, left = false) {
  const cx = Math.cos(shot.aim), cy = Math.sin(shot.aim), back = 0.92 + 0.56 * rise + (rest ? 0.25 : 0);
  const line = cue.z + Math.tan(shot.elev) * back * 0.8, z = Math.min(0.97, line + 0.2 + 0.48 * rise);
  const ahead = 0.55 - 0.68 * rise;
  // With a steep cue the head moves to the bridge side, so the grip hand does not hide the ball.
  const k = Math.min(1, Math.max(0, (shot.elev - 0.42) / 0.3)), side = 0.42 * k * k * (3 - 2 * k) * (left ? -1 : 1);
  return { eye: [cue.x - cx * back - cy * side, cue.y - cy * back + cx * side, z], look: [cue.x + cx * ahead, cue.y + cy * ahead, 0.02] };
}

// After the stroke the player stays put and straightens up.
export function watchPose(from, focus) {
  const k = 1.08;
  return { eye: [from.eye[0] * k, from.eye[1] * k, Math.min(0.93, Math.max(from.eye[2], 0.86))], look: [focus.x * 0.5, focus.y * 0.5, -0.05] };
}

// The bearing from which the player would naturally walk into this shot line.
export function bearingBehind(cue, aim) {
  let lo = 0, hi = 6; const cx = -Math.cos(aim), cy = -Math.sin(aim);
  for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, x = cue.x + cx * m, y = cue.y + cy * m; Math.abs(x) > HX + 0.5 || Math.abs(y) > HY + 0.5 ? (hi = m) : (lo = m); }
  return Math.atan2(cue.y + cy * hi, cue.x + cx * hi);
}

const clamp = (v, m) => Math.max(-m, Math.min(m, v));
const beyond = (x, y) => Math.max(Math.abs(x) - HX, Math.abs(y) - HY);

// Choose a bridge length and hand shape that rests on cloth or rail without touching any ball.
export function bridgePose(balls, cue, shot, rest, leftHanded, minLen = 0.13) {
  const cx = Math.cos(shot.aim), cy = Math.sin(shot.aim), sx = sy(cy, leftHanded), syy = -cx * (leftHanded ? -1 : 1);
  if (rest) return { rest: true, bridge: 0.2, grip: 1.12, surface: 0 };
  let best = null;
  const others = balls.filter((b) => b.id !== 0 && b.state === ON);
  for (const s of [0.24, 0.22, 0.26, 0.2, 0.28, 0.18, 0.3, 0.16, 0.33, 0.14, 0.36]) {
    if (s < minLen) continue;
    // Points on the hand as [towards the ball, towards the player's right], relative to the bridge.
    const pts = [[0, 0], [0.066, -0.025], [0.07, -0.05], [0.045, -0.085], [0.01, -0.105], [-0.05, -0.06], [-0.1, -0.055], [0, 0.02]]
      .map(([f, r]) => [cue.x + cx * (f - s) + sx * r, cue.y + cy * (f - s) + syy * r]);
    const depth = pts.map(([x, y]) => beyond(x, y)), v = depth[0], tips = Math.max(...depth.slice(1, 5)), heel = Math.max(depth[5], depth[6]);
    let score = Math.abs(s - 0.24) * 2, surface = 0, hand;
    const line = cue.z + R * shot.b + Math.tan(shot.elev) * s;
    if (v > 0.015) {
      surface = TABLE.railZ; const h = line - surface;
      hand = h < 0.03 ? 'flat' : h < 0.062 ? 'low' : h < 0.1 ? 'high' : 'tall';
      if (v > 0.16) score += 2;
      if (Math.min(...depth.slice(1, 5)) < -0.03) score += 0.3;
    } else {
      hand = line > 0.1 ? 'tall' : line > 0.063 ? 'high' : heel > -0.02 ? 'over' : 'low';
      if (Math.max(v, tips) > -0.008) score += 0.8;
      if (heel > -0.02) score += 0.15;
    }
    for (const b of others) for (const [x, y] of pts) if (Math.hypot(b.x - x, b.y - y) < R + 0.012) score += 1;
    if (s < R + 0.09) score += 0.4;
    if (!best || score < best.score) best = { score, bridge: s - R, surface, hand, grip: 0.8 };
  }
  return best;
}
const sy = (c, left) => c * (left ? -1 : 1);
