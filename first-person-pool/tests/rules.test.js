import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, afterShot } from '../src/rules/solo.js';
import { readOutcome } from '../src/rules/outcome.js';
import { World, makeBall, ON } from '../src/physics/engine.js';
import { strike } from '../src/physics/cue.js';
import { rackEightBall, spotBall, findCueSpot } from '../src/physics/rack.js';

const out = (o = {}) => ({ firstHit: 1, railAfterHit: true, railed: 6, pocketed: [], off: [], scratch: false, cueOff: false, ...o });

test('any ball may be hit or pocketed first, the 8 included', () => {
  for (let id = 1; id < 16; id++) {
    const r = afterShot({ ...newGame(), broken: true, hand: null }, out({ firstHit: id, pocketed: [{ id, pocket: 1 }] }), 9);
    assert.equal(r.bad, false); assert.equal(r.game.hand, null); assert.equal(r.cleared, false); assert.equal(r.game.shots, 1);
  }
});
test('misses only cost a shot', () => {
  const r = afterShot(newGame(), out({ firstHit: null, railAfterHit: false }), 15);
  assert.deepEqual([r.bad, r.game.shots, r.game.hand], [false, 1, null]);
});
test('losing the cue ball gives it back anywhere', () => {
  for (const o of [{ scratch: true }, { cueOff: true }]) { const r = afterShot(newGame(), out(o), 15); assert.equal(r.game.hand, 'table'); assert.equal(r.game.scratches, 1); }
});
test('a ball off the table is respotted, so the rack is not cleared by it', () => {
  const r = afterShot(newGame(), out({ off: [8] }), 0); assert.deepEqual(r.respot, [8]); assert.equal(r.cleared, false);
});
test('the game ends when every ball is down', () => assert.equal(afterShot(newGame(), out({ pocketed: [{ id: 3, pocket: 0 }] }), 0).cleared, true));
test('real shots drive a game all the way to a cleared table', () => {
  let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const w = new World(rackEightBall(3)), left = () => w.balls.filter((b) => b.id && b.state === ON); let g = newGame(), done = false;
  while (!done && g.shots < 700) {
    const c = w.ball(0); if (c.state !== ON) { const s = findCueSpot(w.balls, 'table'); Object.assign(c, makeBall(0, s.x, s.y)); }
    const t = left()[Math.floor(rnd() * left().length)];
    w.beginShot(); strike(c, { aim: Math.atan2(t.y - c.y, t.x - c.x) + (rnd() - 0.5) * 0.05, elev: 0.05, a: 0, b: 0, speed: 2.5 + rnd() * 3.5 }); w.settle();
    const r = afterShot(g, readOutcome(w.events), left().length); g = r.game; done = r.cleared; for (const id of r.respot) spotBall(w.balls, id);
  }
  assert.ok(done, `cleared in ${g.shots}`);
});
