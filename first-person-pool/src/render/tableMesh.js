import * as THREE from '../../vendor/three.module.min.js';
import { TABLE, POCKET, HEAD_X, FOOT_X, R } from '../physics/constants.js';
import { CUSHIONS, POCKETS } from '../physics/table.js';
import { clothTexture, woodTexture } from './textures.js';

const hx = TABLE.L / 2, hy = TABLE.W / 2, D = TABLE.cushionDepth, OUT = TABLE.outer;
const HOLE = POCKET.r + 0.004;

export function buildTable() {
  const group = new THREE.Group();
  const clothMap = clothTexture(); clothMap.repeat.set(14, 14);
  const cloth = new THREE.MeshStandardMaterial({ map: clothMap, roughness: 0.95, envMapIntensity: 0.25 });
  const cushionCloth = cloth.clone();
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#6b3a1f', '#1f0c05', 5), roughness: 0.32, envMapIntensity: 0.9 });
  wood.map.repeat.set(0.9, 3.4);
  const metal = new THREE.MeshStandardMaterial({ color: '#746353', metalness: 0.55, roughness: 0.46 });
  const leather = new THREE.MeshStandardMaterial({ color: '#49443d', roughness: 0.86, side: THREE.DoubleSide, envMapIntensity: 0.4, emissive: '#38332d', emissiveIntensity: 0.35 });
  const pocketFloor = new THREE.MeshStandardMaterial({ color: '#292724', roughness: 0.95, emissive: '#292724', emissiveIntensity: 0.18 });
  // A muted leather lip catches the eye without a bright outline or extra lights.
  const pocketLip = new THREE.MeshStandardMaterial({ color: '#8b7862', roughness: 0.72, emissive: '#625342', emissiveIntensity: 0.32 });
  const add = (geo, mat, { cast = false, receive = true } = {}) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; group.add(m); return m; };

  // Slate and cloth, with six real holes.
  const bed = new THREE.Shape();
  const e = 0.14;
  bed.moveTo(-hx - e, -hy - e).lineTo(hx + e, -hy - e).lineTo(hx + e, hy + e).lineTo(-hx - e, hy + e).closePath();
  for (const p of POCKETS) { const h = new THREE.Path(); h.absarc(p.x, p.y, p.r, 0, Math.PI * 2, true); bed.holes.push(h); }
  add(new THREE.ShapeGeometry(bed, 40).rotateX(-Math.PI / 2), cloth);

  for (const c of CUSHIONS) add(cushionGeometry(c), cushionCloth, { cast: true });

  // Six wooden rails between the pocket castings.
  const extrude = (shape) => new THREE.ExtrudeGeometry(shape, { depth: 0.047, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelOffset: -0.005, bevelSegments: 3, curveSegments: 28 })
    .translate(0, 0, TABLE.railZ - 0.052);
  const c0 = 0.034, s0 = 0.078;
  const rect = (x0, y0, x1, y1) => new THREE.Shape().moveTo(x0, y0).lineTo(x1, y0).lineTo(x1, y1).lineTo(x0, y1).closePath();
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) {
      const [a, b] = q < 0 ? [-hx + c0, -s0] : [s0, hx - c0], [y0, y1] = s < 0 ? [-hy - OUT, -hy - D] : [hy + D, hy + OUT];
      add(extrude(rect(a, y0, b, y1)).rotateX(-Math.PI / 2), wood, { cast: true });
    }
    // End rails are built along x so the grain runs with the wood, then turned.
    const end = extrude(rect(-hy + c0, hx + D, hy - c0, hx + OUT)).rotateZ(s * Math.PI / 2);
    add(end.rotateX(-Math.PI / 2), wood, { cast: true });
  }

  // Pocket castings, liners and floors.
  for (const p of POCKETS) {
    const sh = new THREE.Shape(), sx = Math.sign(p.x), sy = Math.sign(p.y);
    const half = (d) => Math.sqrt(HOLE ** 2 - d ** 2);
    if (p.corner) {
      const cx = Math.abs(p.x), cy = Math.abs(p.y), a = half(hy + D - cy), r = 0.05;
      sh.moveTo(hx - c0, hy + D).lineTo(hx - c0, hy + OUT).lineTo(hx + OUT - r, hy + OUT).quadraticCurveTo(hx + OUT, hy + OUT, hx + OUT, hy + OUT - r).lineTo(hx + OUT, hy - c0).lineTo(hx + D, hy - c0);
      sh.lineTo(hx + D, cy - a);
      const t0 = Math.atan2(-a, hx + D - cx), t1 = Math.atan2(hy + D - cy, -a);
      sh.absarc(cx, cy, HOLE, t0, t1, false);
    } else {
      const cy = Math.abs(p.y), a = half(hy + D - cy);
      sh.moveTo(-s0, hy + D).lineTo(-s0, hy + OUT).lineTo(s0, hy + OUT).lineTo(s0, hy + D).lineTo(a, hy + D);
      sh.absarc(0, cy, HOLE, Math.atan2(hy + D - cy, a), Math.PI - Math.atan2(hy + D - cy, a), false);
    }
    const g = extrude(sh), kx = p.corner ? sx : 1;
    g.scale(kx, sy, 1);
    if (kx * sy < 0) flip(g);
    add(g.rotateX(-Math.PI / 2), metal, { cast: true });
    add(new THREE.CylinderGeometry(p.r, p.r * 0.93, 0.16, 36, 1, true).translate(p.x, -0.08, -p.y), leather);
    add(new THREE.CircleGeometry(p.r, 24).rotateX(-Math.PI / 2).translate(p.x, -0.155, -p.y), pocketFloor);
    add(new THREE.TorusGeometry(p.r + 0.001, p.corner ? 0.0022 : 0.003, 8, 44).rotateX(Math.PI / 2).translate(p.x, -0.0012, -p.y), pocketLip);
  }

  // Sights: inlaid diamonds at every eighth of the length and quarter of the width.
  const pearl = new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.25 });
  const diamond = (x, y, long) => add(new THREE.CircleGeometry(0.0085, 4).scale(long ? 0.55 : 1, long ? 1 : 0.55, 1).rotateX(-Math.PI / 2).translate(x, TABLE.railZ + 0.0004, -y), pearl);
  for (const s of [-1, 1]) {
    for (const k of [-3, -2, -1, 1, 2, 3]) diamond(k * TABLE.L / 8, s * (hy + 0.112), true);
    for (const k of [-1, 0, 1]) diamond(s * (hx + 0.112), k * TABLE.W / 4, false);
  }

  // Cloth markings: head string, foot spot, rack outline.
  const chalk = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.2, depthWrite: false });
  const spot = new THREE.MeshBasicMaterial({ color: '#0c0c0c', transparent: true, opacity: 0.6, depthWrite: false });
  const flat = (geo, mat, y = 0.0004) => { const m = add(geo.rotateX(-Math.PI / 2), mat, { receive: false }); m.position.y = y; m.renderOrder = 1; return m; };
  flat(new THREE.PlaneGeometry(0.0022, TABLE.W - 0.004).translate(HEAD_X, 0, 0), chalk);
  flat(new THREE.CircleGeometry(0.007, 24).translate(FOOT_X, 0, 0), spot);
  flat(new THREE.CircleGeometry(0.005, 24).translate(HEAD_X, 0, 0), spot);

  // Body, apron and legs.
  const body = new THREE.MeshStandardMaterial({ map: woodTexture('#4d2815', '#160803', 9), roughness: 0.42 });
  body.map.repeat.set(1, 1);
  const box = (w, h, d, x, y, z) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), body, { cast: true });
  const ox = hx + OUT - 0.02, oy = hy + OUT - 0.02;
  for (const s of [-1, 1]) { box(2 * ox, 0.2, 0.03, 0, -0.112, s * oy); box(0.03, 0.2, 2 * oy, s * ox, -0.112, 0); }
  const under = add(new THREE.PlaneGeometry(2 * ox, 2 * oy).rotateX(Math.PI / 2).translate(0, -0.2, 0), body);
  under.castShadow = false;
  for (const s of [-1, 1]) {
    box(2 * ox + 0.016, 0.018, 0.044, 0, -0.205, s * oy); box(0.044, 0.018, 2 * oy + 0.016, s * ox, -0.205, 0);
    for (const q of [-1, 1]) {
      const pts = [[0.085, -0.21], [0.085, -0.26], [0.062, -0.28], [0.078, -0.33], [0.068, -0.46], [0.047, -0.66], [0.06, -0.69], [0.066, -0.73], [0.052, -TABLE.height]].map((v) => new THREE.Vector2(...v));
      add(new THREE.LatheGeometry(pts.reverse(), 28).translate(q * (ox - 0.14), 0, s * (oy - 0.14)), body, { cast: true });
    }
  }

  return {
    group,
    setCloth(color) { cloth.color.set(color); cushionCloth.color.set(color).multiplyScalar(0.93); }
  };
}

function flip(g) { // mirrored shapes need their triangle order reversed
  const n = g.attributes.position.count, at = Object.values(g.attributes);
  for (let i = 0; i < n; i += 3) for (const a of at) for (let k = 0; k < a.itemSize; k++) {
    const j = (i + 1) * a.itemSize + k, m = (i + 2) * a.itemSize + k, t = a.array[j]; a.array[j] = a.array[m]; a.array[m] = t;
  }
  g.computeVertexNormals();
}

// Rubber profile swept along the nose, cut at the pocket facing angles used by the physics.
function cushionGeometry(c) {
  const prof = [[0.022, 0], [0.006, 0.0285], [0.0008, 0.0335], [0, TABLE.noseZ], [0.0012, 0.0382], [0.006, 0.0397], [D + 0.001, TABLE.railZ - 0.0002]];
  const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]), tx = (c.b[0] - c.a[0]) / len, ty = (c.b[1] - c.a[1]) / len, steps = 24;
  const pos = [], uv = [], idx = [];
  const point = (d, z, s0) => {
    const from = -d * c.sa, to = len + d * c.sb, s = from + (to - from) * s0;
    return [c.a[0] + tx * s - c.n[0] * d, c.a[1] + ty * s - c.n[1] * d, z];
  };
  const push = (p, u, v) => { pos.push(p[0], p[2], -p[1]); uv.push(u, v); return pos.length / 3 - 1; };
  prof.forEach(([d, z]) => { for (let i = 0; i <= steps; i++) push(point(d, z, i / steps), (i / steps) * len, d + z); });
  const w = steps + 1;
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < steps; i++) { const a = j * w + i; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  for (const s of [0, 1]) {
    const back = [[D + 0.001, 0], ...prof], base = pos.length / 3;
    back.forEach(([d, z]) => push(point(d, z, s), d, z));
    for (let k = 1; k < back.length - 1; k++) s ? idx.push(base, base + k + 1, base + k) : idx.push(base, base + k, base + k + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
