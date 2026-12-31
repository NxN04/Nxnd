// Draws predicted paths as thin ribbons on the cloth. Display only: it never touches the shot.
import * as THREE from '../../vendor/three.module.min.js';
import { R } from '../physics/constants.js';
import { POCKETS } from '../physics/table.js';
import { ballColor } from './textures.js';

export class Guide {
  constructor() {
    this.group = new THREE.Group(); this.group.visible = false;
    this.mats = new Map();
    this.ring = new THREE.RingGeometry(R * 0.93, R, 40).rotateX(-Math.PI / 2);
    // Shadow ball: a see-through cue ball with a bright rim, shown where it will be at the moment of contact.
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(R, 40, 28), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { fade: { value: 1 } },
      vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float fade; varying vec3 n; varying vec3 v; void main(){ float e = 1.0 - abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(1.0), fade * mix(0.2, 1.0, smoothstep(0.45, 0.85, e))); }'
    }));
    this.ghost.renderOrder = 7;
    this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.0042, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, depthTest: false, toneMapped: false }));
    this.dot.renderOrder = 8;
    this.tick = new THREE.CircleGeometry(0.009, 20).rotateX(-Math.PI / 2);
    this.hole = new THREE.RingGeometry(POCKETS[0].r * 0.8, POCKETS[0].r * 1.02, 40).rotateX(-Math.PI / 2);
  }
  mat(color, opacity) {
    const k = color + opacity;
    if (!this.mats.has(k)) this.mats.set(k, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    return this.mats.get(k);
  }
  clear() { for (const m of [...this.group.children]) { this.group.remove(m); if (m.userData.own) m.geometry.dispose(); } }
  put(geo, mat, x, y, h, order, own) { const m = new THREE.Mesh(geo, mat); m.position.set(x, h, -y); m.renderOrder = order; m.userData.own = own; this.group.add(m); }
  show(p) {
    this.clear();
    this.group.visible = true;
    for (const [id, pts] of p.paths) {
      if (id !== 0) continue; // cue ball only: working out the object ball is the player's job
      const col = id === 0 ? '#ffffff' : id === 8 ? '#0b0b0d' : ballColor(id), edge = id === 8 ? '#ffffff' : '#0a0f16';
      this.put(ribbon(pts, 0.0125, 0), this.mat(edge, 0.42), 0, 0, 0.0012, 2, true);
      this.put(ribbon(pts, 0.0072, id === 0 ? 0.055 : 0), this.mat(col, 0.95), 0, 0, 0.0016, 3, true);
      const n = pts.length, b = p.world.ball(id);
      if (b.pocket >= 0) { const q = POCKETS[b.pocket]; this.put(this.hole, this.mat(col, 0.9), q.x, q.y, 0.0445, 5); }
      else this.put(this.ring, this.mat(col, 0.85), pts[n - 3], pts[n - 2], 0.002, 4);
    }
    if (p.contact) {
      this.ghost.position.set(p.contact.x, R, -p.contact.y); this.dot.position.set(p.contact.touch[0], R, -p.contact.touch[1]);
      this.group.add(this.ghost, this.dot);
    }
    if (p.contact) this.put(this.ring, this.mat('#ffffff', 0.95), p.contact.x, p.contact.y, 0.0022, 4);
    let n = 0;
    for (const e of p.events) if (e.type === 'rail' && e.a === 0 && n++ < 40) this.put(this.tick, this.mat(e.a === 0 ? '#ffffff' : e.a === 8 ? '#0b0b0d' : ballColor(e.a), 0.9), e.x, e.y, 0.0024, 4);
  }
  hide() { this.group.visible = false; }
  dim(on) { this.ghost.material.uniforms.fade.value = on ? 0.45 : 1; for (const m of this.mats.values()) { m.userData.o ??= m.opacity; m.opacity = m.userData.o * (on ? 0.4 : 1); } }
}

function ribbon(p, w, dash) {
  const pos = [], idx = [], n = p.length / 3;
  let run = 0;
  for (let i = 0; i < n - 1; i++) {
    const x0 = p[i * 3], y0 = p[i * 3 + 1], x1 = p[i * 3 + 3], y1 = p[i * 3 + 4], len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-5) continue;
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len, ox = -uy * w / 2, oy = ux * w / 2;
    const quad = (a, b) => {
      const k = pos.length / 3, ax = x0 + ux * a, ay = y0 + uy * a, bx = x0 + ux * b, by = y0 + uy * b;
      pos.push(ax + ox, 0, -(ay + oy), ax - ox, 0, -(ay - oy), bx + ox, 0, -(by + oy), bx - ox, 0, -(by - oy)); idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    };
    if (!dash) quad(-w * 0.2, len + w * 0.2);
    else for (let a = 0; a < len;) { const ph = (run + a) % dash, on = ph < dash * 0.64, end = Math.min(len, a + (on ? dash * 0.64 - ph : dash - ph) + 1e-6); if (on) quad(a, end); a = end; }
    run += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}
