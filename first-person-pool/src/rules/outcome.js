// Turns the physics event log of one shot into the facts the rules need.

export function readOutcome(events) {
  const o = { firstHit: null, railAfterHit: false, railed: 0, pocketed: [], off: [], scratch: false, cueOff: false };
  const railed = new Set();
  for (const e of events) {
    if (e.type === 'ball' && o.firstHit === null && (e.a === 0 || e.b === 0)) {
      o.firstHit = e.a === 0 ? e.b : e.a;
    } else if (e.type === 'rail') {
      if (e.frozen) continue; // a cushion the ball was already touching does not count
      if (o.firstHit !== null) o.railAfterHit = true;
      if (e.a !== 0) railed.add(e.a);
    } else if (e.type === 'pocket') {
      if (e.a === 0) o.scratch = true; else { o.pocketed.push({ id: e.a, pocket: e.pocket }); railed.add(e.a); }
    } else if (e.type === 'off') {
      if (e.a === 0) o.cueOff = true; else { o.off.push(e.a); railed.add(e.a); }
    }
  }
  o.railed = railed.size;
  return o;
}
