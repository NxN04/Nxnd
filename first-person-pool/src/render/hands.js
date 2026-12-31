// Hands are modelled as smoothly blended capsules (a signed distance field) and turned into
// one continuous skin mesh with surface nets, so there are no visible joints or seams.
// Local frame: cue runs along -z, x is right, y is up, and the cue's centre line is the origin.
import * as THREE from '../../vendor/three.module.min.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

function capsule(a, b, ra, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2];
    let t = (px * dx + py * dy + pz * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - (ra + (rb - ra) * t);
  };
}

function chain(pts, k = 0.004) { // pts: [x, y, z, r]
  const caps = pts.slice(1).map((p, i) => capsule(pts[i], p, pts[i][3], p[3]));
  return (x, y, z) => { let d = 1; for (const c of caps) d = smin(d, c(x, y, z), k); return d; };
}

function polygonize(sdf, min, max, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((max[i] - min[i]) / h) + 1), [nx, ny, nz] = n, f = new Float32Array(nx * ny * nz);
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let q = 0; q < nx; q++, i++) f[i] = sdf(min[0] + q * h, min[1] + j * h, min[2] + k * h);
  const at = (x, y, z) => x + nx * (y + ny * z), vert = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const v = corners.map((c) => f[at(x + c[0], y + c[1], z + c[2])]);
    let s = 0, px = 0, py = 0, pz = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]), A = corners[a], B = corners[b];
      px += A[0] + (B[0] - A[0]) * t; py += A[1] + (B[1] - A[1]) * t; pz += A[2] + (B[2] - A[2]) * t; s++;
    }
    if (!s) continue;
    vert[at(x, y, z)] = pos.length / 3;
    pos.push(min[0] + (x + px / s) * h, min[1] + (y + py / s) * h, min[2] + (z + pz / s) * h);
  }
  const quad = (a, b, c, d, inv) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; inv ? idx.push(a, c, b, a, d, c) : idx.push(a, b, c, a, c, d); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const s = f[at(x, y, z)] < 0;
    if (s !== f[at(x + 1, y, z)] < 0) quad(vert[at(x, y - 1, z - 1)], vert[at(x, y, z - 1)], vert[at(x, y, z)], vert[at(x, y - 1, z)], !s);
    if (s !== f[at(x, y + 1, z)] < 0) quad(vert[at(x - 1, y, z - 1)], vert[at(x - 1, y, z)], vert[at(x, y, z)], vert[at(x, y, z - 1)], !s);
    if (s !== f[at(x, y, z + 1)] < 0) quad(vert[at(x - 1, y - 1, z)], vert[at(x, y - 1, z)], vert[at(x, y, z)], vert[at(x - 1, y, z)], !s);
  }
  // Normals straight from the field keep the skin smooth at this resolution.
  const nor = new Float32Array(pos.length), e = 0.0012;
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
    const a = sdf(x + e, y, z) - sdf(x - e, y, z), b = sdf(x, y + e, z) - sdf(x, y - e, z), c = sdf(x, y, z + e) - sdf(x, y, z - e), l = Math.hypot(a, b, c) || 1;
    nor[i] = a / l; nor[i + 1] = b / l; nor[i + 2] = c / l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// Warmer knuckles, darker creases and paler nails, as multipliers on the skin colour.
function shade(g, { joints, nails }) {
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let r = 1, gr = 1, b = 1;
    for (const j of joints) { const d = Math.hypot(x - j[0], y - j[1], z - j[2]), w = Math.max(0, 1 - d / 0.013); gr -= 0.16 * w; b -= 0.18 * w; r -= 0.03 * w; }
    for (const [c, dir, n] of nails) {
      const dx = x - c[0], dy = y - c[1], dz = z - c[2], along = dx * dir[0] + dy * dir[1] + dz * dir[2], up = dx * n[0] + dy * n[1] + dz * n[2];
      const side = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along - up * up));
      if (up > 0.003 && Math.hypot(along / 0.0075, side / 0.0052) < 1) { r = 1.12; gr = 1.1; b = 1.12; }
    }
    col.set([r, gr, b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const unit = (a, b) => { const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...v); return v.map((c) => c / l); };
const lerp = (a, b, t) => a + (b - a) * t;

// Left hand. h: cue centre above the surface. lift: how far the wrist is raised (to clear a rail).
function bridgeHand(h, lift, flat = false) {
  const g = -h, tuck = Math.min(1, Math.max(0, (h - 0.04) / 0.08));
  const tipZ = (z) => z * lerp(1, 0.55, tuck) + 0.012 * tuck;
  const mcp = flat
    ? [[-0.021, g + 0.019, 0.02], [-0.042, g + 0.021, 0.018], [-0.061, g + 0.019, 0.025], [-0.077, g + 0.016, 0.037]]
    : [[-0.0185, -0.0125, 0.012], [-0.039, -0.0125, 0.013], [-0.058, -0.017, 0.021], [-0.074, -0.023, 0.034]];
  const tips = flat
    ? [[-0.0165, g + 0.009, -0.058], [-0.042, g + 0.008, -0.07], [-0.069, g + 0.008, -0.058], [-0.096, g + 0.007, -0.026]]
    : [[-0.022, g + 0.0078, tipZ(-0.062)], [-0.05, g + 0.008, tipZ(-0.074)], [-0.08, g + 0.0078, tipZ(-0.058)], [-0.108, g + 0.007, tipZ(-0.02)]];
  const rad = [0.0088, 0.0092, 0.0087, 0.0076], fingers = [], joints = [], nails = [];
  mcp.forEach((m, i) => {
    const t = tips[i], r = rad[i], arch = flat ? 0.006 : 0.012 + 0.014 * tuck;
    const pip = [lerp(m[0], t[0], 0.46), lerp(m[1], t[1], 0.42) + arch, lerp(m[2], t[2], 0.46)], dip = [lerp(m[0], t[0], 0.77), lerp(m[1], t[1], 0.8) + arch * 0.55, lerp(m[2], t[2], 0.77)];
    fingers.push(chain([[...m, r * 1.16], [...pip, r * 1.02], [...dip, r * 0.9], [...t, r * 0.8]]));
    joints.push(pip, m);
    const d = unit(dip, t), up = [0, 1, 0], k = d[1], n = unit([0, 0, 0], up.map((u, q) => u - k * d[q]));
    nails.push([[lerp(dip[0], t[0], 0.8), lerp(dip[1], t[1], 0.8), lerp(dip[2], t[2], 0.8)], d, n]);
  });
  const wr = [-0.05, g + 0.032 + lift, 0.118];
  const thumb = flat
    ? chain([[-0.02, g + 0.02, 0.072, 0.0135], [0.012, g + 0.013, 0.04, 0.0112], [0.0185, g + 0.0105, 0.012, 0.0098], [0.0175, g + 0.0095, -0.012, 0.0085]])
    : chain([[-0.02, lerp(g + 0.026, -0.03, 0.5) + lift * 0.3, 0.074, 0.0145], [0.008, -0.0245, 0.044, 0.0118], [0.0195, -0.0135, 0.016, 0.01], [0.0185, 0.0005, -0.008, 0.0086]]);
  const palm = mcp.map((m, i) => capsule(m, [wr[0] + (1.5 - i) * 0.0085, wr[1], wr[2]], 0.0118, 0.0165));
  const heel = capsule([-0.062, lerp(g + 0.0165, wr[1] - 0.01, Math.min(1, lift * 12)), 0.082], [-0.056, wr[1] - 0.012, 0.105], 0.0165, 0.018);
  const arm1 = capsule([wr[0] + 0.009, wr[1] + 0.002, wr[2]], [-0.098, 0.022 + lift * 0.9, 0.33], 0.0195, 0.031), arm2 = capsule([wr[0] - 0.009, wr[1] + 0.001, wr[2]], [-0.118, 0.018 + lift * 0.9, 0.33], 0.0195, 0.031);
  const cueCut = (x, y) => Math.hypot(x, y) - 0.0082; // the skin yields to the shaft
  const sdf = (x, y, z) => {
    let d = 1;
    if (z > -0.01) { for (const p of palm) d = smin(d, p(x, y, z), 0.014); d = smin(d, heel(x, y, z), 0.016); if (z > 0.06) d = smin(smin(d, arm1(x, y, z), 0.02), arm2(x, y, z), 0.02); }
    let f = 1; for (const q of fingers) f = Math.min(f, q(x, y, z));
    d = smin(d, f, 0.01); d = smin(d, thumb(x, y, z), 0.01);
    return Math.max(d, -cueCut(x, y));
  };
  const geo = shade(polygonize(sdf, [-0.155, g - 0.004, -0.09], [0.036, Math.max(0.03, wr[1] + 0.065), 0.27], 0.0036), { joints, nails });
  return { geo, h, arm: { from: [-0.09, 0.018 + lift * 0.8, 0.245], to: [-0.36, 0.2 + lift, 1.05] } };
}

function gripHand() { // right hand wrapped around the butt
  const rc = 0.0128, joints = [], nails = [], fingers = [];
  const ring = (deg, r, z) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r, z];
  [-0.032, -0.0115, 0.009, 0.028].forEach((z, i) => {
    const r = [0.0086, 0.009, 0.0086, 0.0076][i], a = rc + r, open = i === 3 ? 0.004 : 0;
    const p = [ring(38, a + 0.017, z), ring(-18, a + 0.011, z - 0.001), ring(-78, a + 0.003 + open, z), ring(-140, a + 0.0008 + open, z), ring(172 + (i > 1 ? 14 : 0), a + open, z + 0.001)];
    fingers.push(chain(p.map((q, k) => [...q, r * [1.2, 1.08, 1, 0.92, 0.8][k]])));
    joints.push(p[0], p[1], p[2]);
    const d = unit(p[3], p[4]), n = unit([0, 0, 0], [p[4][0], p[4][1], 0]);
    nails.push([[lerp(p[3][0], p[4][0], 0.75), lerp(p[3][1], p[4][1], 0.75), p[4][2]], d, n]);
  });
  const wrist = [0.036, 0.074, 0.062];
  const palm = [-0.03, -0.0115, 0.008, 0.026].map((z, i) => capsule(ring(40, rc + 0.0225, z), [wrist[0] - 0.002 + i * 0.001, wrist[1], wrist[2] - 0.014 + i * 0.009], 0.0118, 0.0165));
  const thumb = chain([[0.018, 0.052, 0.002, 0.015], [-0.002, 0.034, -0.016, 0.0118], [-0.0165, 0.0225, -0.034, 0.0102], [-0.0235, 0.004, -0.044, 0.0085]]);
  joints.push([-0.0165, 0.0225, -0.034]);
  const a1 = capsule([wrist[0] - 0.008, wrist[1], wrist[2]], [0.082, 0.13, 0.31], 0.0185, 0.031), a2 = capsule([wrist[0] + 0.009, wrist[1], wrist[2]], [0.102, 0.13, 0.31], 0.0185, 0.031);
  const sdf = (x, y, z) => {
    let d = 1;
    for (const p of palm) d = smin(d, p(x, y, z), 0.014);
    if (z > 0.02) d = smin(smin(d, a1(x, y, z), 0.02), a2(x, y, z), 0.02);
    let f = 1; for (const q of fingers) f = Math.min(f, q(x, y, z));
    d = smin(d, f, 0.009); d = smin(d, thumb(x, y, z), 0.011);
    return Math.max(d, rc - 0.0002 - Math.hypot(x, y));
  };
  return { geo: shade(polygonize(sdf, [-0.05, -0.05, -0.07], [0.14, 0.17, 0.24], 0.0036), { joints, nails }), arm: { from: [0.078, 0.113, 0.215], to: [0.2, 0.2, 0.62] } };
}

function sleeve({ from, to }, mat) {
  const len = Math.hypot(...from.map((v, i) => to[i] - v)), prof = [[0.034, -0.012], [0.0425, -0.013], [0.0435, 0.03], [0.041, 0.034], [0.047, 0.1], [0.054, len * 0.6], [0.064, len]].map((v) => new THREE.Vector2(...v));
  const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 30), mat);
  m.position.set(...from); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...unit(from, to))); m.castShadow = true;
  return m;
}

export function buildHands() {
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, envMapIntensity: 0.35, side: THREE.DoubleSide });
  const shirt = new THREE.MeshStandardMaterial({ color: '#26303f', roughness: 0.92, envMapIntensity: 0.2, side: THREE.DoubleSide });
  const wrap = (h) => { const g = new THREE.Group(), m = new THREE.Mesh(h.geo, skin); m.castShadow = m.receiveShadow = true; g.add(m, sleeve(h.arm, shirt)); g.visible = false; return g; };
  const poses = { flat: bridgeHand(0.013, 0, true), low: bridgeHand(0.042, 0), over: bridgeHand(0.05, 0.05), high: bridgeHand(0.082, 0.05), tall: bridgeHand(0.125, 0.07) };
  const bridge = {}; for (const k in poses) { bridge[k] = wrap(poses[k]); bridge[k].userData.h = poses[k].h; }
  return { bridge, grip: wrap(gripHand()), skin };
}

export function buildCue() {
  const g = new THREE.Group(), pt = (list) => list.map(([r, z]) => new THREE.Vector2(r, z));
  const part = (list, o) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pt(list), 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial(o)); m.castShadow = true; m.material.side = THREE.DoubleSide; g.add(m); return m; };
  const r = (z) => 0.0065 + (0.0148 - 0.0065) * z / 1.47;
  part([[0, 0], [0.003, 0.0003], [0.0052, 0.0014], [0.0063, 0.003], [0.0064, 0.006]], { color: '#2f6ea8', roughness: 1 });       // chalked tip
  part([[0.0065, 0.006], [0.0066, 0.03]], { color: '#f3eee2', roughness: 0.35 });                                                 // ferrule
  part([[r(0.03), 0.03], [r(0.74), 0.74]], { color: '#e0bd86', roughness: 0.34 });                                               // maple shaft
  part([[r(0.74) + 0.0004, 0.74], [r(0.75) + 0.0004, 0.752]], { color: '#c9ccd0', metalness: 0.9, roughness: 0.2 });              // joint
  part([[r(0.752), 0.752], [r(1.0), 1.0]], { color: '#3c1d12', roughness: 0.22 });
  for (const z of [0.765, 0.985, 1.31]) part([[r(z) + 0.0003, z], [r(z) + 0.0003, z + 0.008]], { color: '#e9ddc2', roughness: 0.3 });
  part([[r(1.0) + 0.0004, 1.0], [r(1.3) + 0.0004, 1.3]], { color: '#17181b', roughness: 0.85 });                                 // linen wrap
  part([[r(1.3), 1.3], [r(1.45), 1.45]], { color: '#3c1d12', roughness: 0.22 });
  part([[r(1.45), 1.45], [0.0146, 1.465], [0.011, 1.47], [0, 1.47]], { color: '#101010', roughness: 0.8 });
  return g;
}

export function buildRest() { // mechanical bridge for shots out of reach; origin at the notch, handle towards +z
  const g = new THREE.Group(), brass = new THREE.MeshStandardMaterial({ color: '#b98a42', metalness: 0.9, roughness: 0.3 });
  const s = new THREE.Shape(); s.moveTo(-0.045, -0.05); s.lineTo(0.045, -0.05); s.lineTo(0.05, -0.012); s.absarc(0.036, -0.004, 0.0095, -0.4, Math.PI + 0.4, true); s.lineTo(0.012, 0.004); s.absarc(0, -0.002, 0.0098, 0.4, Math.PI - 0.4, true); s.lineTo(-0.012, 0.004); s.lineTo(-0.05, -0.012); s.closePath();
  const head = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2 }), brass); head.castShadow = true;
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.013, 1.5, 16).rotateX(-Math.PI / 2).translate(0, 0, 0.75), new THREE.MeshStandardMaterial({ color: '#8a5a2f', roughness: 0.4 })); stick.castShadow = true;
  stick.position.set(0, -0.036, 0.003); stick.rotation.y = -0.09; stick.rotation.x = -0.02;
  g.add(head, stick); g.visible = false;
  return g;
}
