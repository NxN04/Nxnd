// Two-player 8-ball. The break is uncalled; subsequent shots require a legal ball and pocket.
export const groupOf = id => id >= 1 && id <= 7 ? 'solids' : id >= 9 && id <= 15 ? 'stripes' : null;
const opposite = group => group === 'solids' ? 'stripes' : 'solids';
export const newMatch = (player = 0) => ({ mode: 'versus', broken: false, shots: 0, scratches: 0, hand: 'head', player, groups: [null, null], fouls: [0, 0], playerShots: [0, 0], winner: null });
export function legalBalls(g, onTable) {
  if (!g.broken) return [];
  const group = g.groups[g.player];
  if (group) { const balls = onTable.filter(id => groupOf(id) === group); return balls.length ? balls : onTable.filter(id => id === 8); }
  const balls = onTable.filter(id => groupOf(id));
  return balls.length ? balls : onTable.filter(id => id === 8);
}
export function validCall(g, onTable, call) {
  return !g.broken || !!call && legalBalls(g, onTable).includes(call.ball) && Number.isInteger(call.pocket) && call.pocket >= 0 && call.pocket < 6;
}
export function afterVersusShot(prev, o, beforeTable, call, strict = true) {
  const p = prev.player, next = 1 - p;
  const g = { ...prev, groups: [...prev.groups], fouls: [...prev.fouls], playerShots: [...prev.playerShots], broken: true, hand: null, shots: prev.shots + 1 };
  g.playerShots[p]++;
  const respot = [], eightDown = o.pocketed.some(b => b.id === 8), eightOff = o.off.includes(8);
  const scratch = o.scratch || o.cueOff;
  if (scratch) g.scratches++;
  const foul = (why, hand = 'table') => { g.player = next; g.hand = hand; g.fouls[p]++; return { game: g, text: why + '. Player ' + (next + 1) + ' has ball in hand.', bad: true, respot }; };
  if (!prev.broken) {
    if (eightDown || eightOff) respot.push(8);
    if (scratch || o.off.length || o.firstHit === null) return foul(scratch ? 'Break scratch' : o.off.length ? 'Ball off table on break' : 'No ball contacted on break', 'head');
    if (!o.pocketed.length && o.railed < 4) return { ...foul('Illegal break: fewer than four object balls reached rails', 'head'), rerack: true };
    if (!o.pocketed.length) g.player = next;
    return { game: g, text: 'Open table. Player ' + (g.player + 1) + ' to shoot.', bad: false, respot };
  }
  const legal = legalBalls(prev, beforeTable), called = validCall(prev, beforeTable, call);
  const firstLegal = prev.groups[p] ? legal.includes(o.firstHit) : o.firstHit !== null && (groupOf(o.firstHit) !== null || legal.includes(8) && o.firstHit === 8);
  const made = called && o.pocketed.some(b => b.id === call.ball && b.pocket === call.pocket);
  let why = scratch ? 'Scratch' : o.off.length ? 'Ball off table' : !called ? 'Invalid call' : !firstLegal ? 'Wrong first contact' : !o.railAfterHit && !o.pocketed.length ? 'No rail or pocket after contact' : null;
  if (!why && strict && !made && o.pocketed.some(b => b.id === call.ball)) why = 'Called ball entered the wrong pocket';
  if (eightDown || eightOff) {
    const win = eightDown && !why && made && call.ball === 8 && legal.includes(8);
    g.winner = win ? p : next; if(!win)g.fouls[p]++;
    return {game:g, text: win ? 'Legal 8-ball' : 'Illegal 8-ball', bad: !win, respot};
  }
  if (why) return foul(why);
  if (made) {
    if (!g.groups[p]) { g.groups[p] = groupOf(call.ball); if (g.groups[p]) g.groups[next] = opposite(g.groups[p]); }
    return { game:g, text: 'Called shot made. Player ' + (p + 1) + ' continues.', bad:false, respot };
  }
  g.player = next;
  return {game:g, text:'Turn passes to Player ' + (next + 1), bad:false, respot};
}

