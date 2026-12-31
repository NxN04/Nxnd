// One-player game: hit any ball, pocket any ball, in any order. Clear all fifteen.
// A shot only goes wrong if the cue ball is lost or a ball leaves the table.
export const newGame = () => ({ broken: false, shots: 0, scratches: 0, hand: 'head' });

// o comes from outcome.js. Returns the new state, what to tell the player, and balls to put back.
export function afterShot(prev, o, ballsLeft) {
  const g = { ...prev, broken: true, shots: prev.shots + 1, hand: null }, lost = o.scratch || o.cueOff, n = o.pocketed.length;
  if (lost) { g.hand = 'table'; g.scratches++; }
  const down = n === 1 ? `${o.pocketed[0].id} ball down` : n ? `${n} balls down` : '';
  const text = lost ? `${o.scratch ? 'Scratch' : 'Cue ball off the table'}. Place it anywhere` : o.off.length ? 'Ball off the table, respotted' : down;
  return { game: g, text, bad: lost || o.off.length > 0, respot: o.off, cleared: ballsLeft === 0 && !o.off.length };
}
