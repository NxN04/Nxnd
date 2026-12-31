// Renderer, lights, quality levels and the meshes that follow the simulation.
import * as THREE from '../../vendor/three.module.min.js';
import { R, TABLE } from '../physics/constants.js';
import { POCKETS } from '../physics/table.js';
import { ON, SINKING, POCKETED, FLYING } from '../physics/engine.js';
import { cueFrame, tipPoint } from '../physics/cue.js';
import { buildTable } from './tableMesh.js';
import { buildRoom } from './room.js';
import { buildHands, buildCue, buildRest } from './hands.js';
import { ballTexture, blobTexture } from './textures.js';
import { Guide } from './guide.js';

export const CLOTHS = { blue: '#084f8e', green: '#0c6138', wine: '#7a1328', slate: '#46545e' };
export const SKINS = ['#dfae8a', '#b9815a', '#8a5433', '#56301c'];
const QUALITY = {
  low: { ratio: 1, shadow: 0, lights: 0 },
  medium: { ratio: 1.5, shadow: 1024, lights: 1 },
  high: { ratio: 2, shadow: 2048, lights: 2 }
};

export class Stage {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#140b09');
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.04, 30);
    this.scene.environment = this.environment();

    this.table = buildTable(); this.room = buildRoom();
    this.scene.add(this.table.group, this.room.group);
    this.scene.add(new THREE.HemisphereLight('#ffe9cc', '#5a3524', 0.75));
    this.spots = [-0.75, 0.75].map((x) => {
      const l = new THREE.SpotLight('#fff0d6', 5, 8, 1.02, 0.75, 1.7);
      l.position.set(x, 1.95, 0); l.target.position.set(x * 0.75, 0, 0);
      l.shadow.camera.near = 0.6; l.shadow.camera.far = 3.4; l.shadow.bias = -0.0003; l.shadow.normalBias = 0.004; l.shadow.radius = 5;
      this.scene.add(l, l.target);
      return l;
    });
    for (const [x, z] of [[-3.4, -2.6], [3.4, 2.6], [3.2, -2.6], [-3.2, 2.6]]) { const p = new THREE.PointLight('#ffb870', 4.2, 7, 1.7); p.position.set(x, 1.1, z); this.scene.add(p); }

    this.balls = new Map(); this.slots = new Map(); this.blob = blobTexture();
    const geo = new THREE.SphereGeometry(R, 48, 32), shade = new THREE.PlaneGeometry(R * 4.2, R * 4.2).rotateX(-Math.PI / 2);
    for (let id = 0; id < 16; id++) {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ballTexture(id), roughness: 0.09, envMapIntensity: 1.05 }));
      m.castShadow = m.receiveShadow = true;
      const s = new THREE.Mesh(shade, new THREE.MeshBasicMaterial({ map: this.blob, transparent: true, depthWrite: false, opacity: 0.6 })); s.renderOrder = 1;
      this.scene.add(m, s); this.balls.set(id, { m, s });
    }
    this.cue = buildCue(); this.hands = buildHands(); this.rest = buildRest();
    this.rig = new THREE.Group(); this.rig.add(this.cue, this.hands.grip, this.rest, ...Object.values(this.hands.bridge));
    this.scene.add(this.rig);
    this.guide = new Guide(); this.scene.add(this.guide.group);

    const mark = (color, r0, r1) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 44).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })); m.visible = false; m.renderOrder = 6; this.scene.add(m); return m; };
    this.placeRing = mark('#ffffff', R * 1.5, R * 1.75);
    this.ray = new THREE.Raycaster();
    this.setQuality('high');
  }

  environment() { // a small lamp-lit room, baked once for ball and wood reflections
    const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(this.renderer);
    s.add(new THREE.Mesh(new THREE.BoxGeometry(8, 3, 7), new THREE.MeshBasicMaterial({ color: '#2a1611', side: THREE.BackSide })));
    const panel = (w, d, x, y, z, c, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); s.add(m); };
    for (const x of [-0.8, 0, 0.8]) panel(0.42, 0.42, x, 1.05, 0, '#fff0d2', 16);
    for (const [x, z] of [[-3.6, -2.8], [3.6, 2.8], [3.6, -2.8], [-3.6, 2.8]]) panel(0.3, 0.3, x, 0.7, z, '#ffc37a', 6);
    panel(7, 6, 0, -1.4, 0, '#3a2318', 1);
    const t = pm.fromScene(s, 0.02).texture; pm.dispose();
    return t;
  }

  setQuality(name) {
    const q = QUALITY[name]; this.quality = name;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
    this.renderer.shadowMap.enabled = q.shadow > 0;
    this.spots.forEach((l, i) => {
      l.castShadow = i < q.lights;
      if (l.castShadow && l.shadow.mapSize.x !== q.shadow) { l.shadow.mapSize.set(q.shadow, q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; }
    });
    for (const b of this.balls.values()) b.s.material.opacity = q.lights ? 0.6 : 0.95;
    this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    this.resize();
  }

  setCloth(name) { this.table.setCloth(CLOTHS[name] || CLOTHS.blue); }
  setSkin(i) { this.hands.skin.color.set(SKINS[i] || SKINS[1]); }

  resize() {
    const c = this.renderer.domElement, w = c.clientWidth || innerWidth, h = c.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep a usable horizontal view on tall phone screens.
    this.camera.fov = Math.min(68, Math.max(46, 2 * Math.atan(Math.tan(20 * Math.PI / 180) / this.camera.aspect) * 180 / Math.PI));
    // Slide the picture up a little so the buttons cover the floor, not the shot.
    this.camera.setViewOffset(w, h, 0, h * (w < h ? 0.1 : 0.07), w, h);
    this.camera.updateProjectionMatrix();
  }

  resetSlots() { this.slots.clear(); }

  syncBalls(world, dt) {
    let settling = false;
    for (const { m, s } of this.balls.values()) { m.visible = false; s.visible = false; }
    for (const b of world.balls) {
      const { m, s } = this.balls.get(b.id);
      if (b.state === ON || b.state === SINKING || b.state === FLYING) {
        m.visible = true; m.position.set(b.x, b.z, -b.y); m.quaternion.set(b.qx, b.qz, -b.qy, b.qw);
        if (b.state === ON && !b.over) { s.visible = true; const up = b.z - R; s.position.set(b.x, 0.0008 + b.id * 1e-5, -b.y); s.scale.setScalar(1 + up * 8); }
      } else if (b.state === POCKETED && b.id !== 0) {
        if (!this.slots.has(b.id)) this.slots.set(b.id, { pocket: b.pocket, k: [...this.slots.values()].filter((q) => q.pocket === b.pocket).length });
        const q = this.slots.get(b.id), p = POCKETS[b.pocket];
        if (q.k > 3) continue; // a full pocket hides its oldest view of extra balls
        const ang = 0.6 + Math.PI * q.k + (q.k > 1 ? Math.PI / 2 : 0), rr = 0.0285, y = q.k > 1 ? -0.083 : -0.125;
        const tx = p.x + Math.cos(ang) * rr, tz = -p.y + Math.sin(ang) * rr;
        m.visible = true;
        if (q.done) m.position.set(tx, y, tz);
        else {
          const f = Math.min(1, dt * 12); m.position.x += (tx - m.position.x) * f; m.position.y += (y - m.position.y) * f; m.position.z += (tz - m.position.z) * f;
          if (Math.hypot(tx - m.position.x, y - m.position.y, tz - m.position.z) < 0.0008) q.done = true; else settling = true;
        }
      }
    }
    return settling;
  }

  // Place cue, grip hand and bridge for the current shot. pose comes from player.js.
  poseCue(ball, shot, pose, { gap = 0.012, lift = 0, left = false }) {
    const { d, s, u } = cueFrame(shot.aim, shot.elev), t = tipPoint(ball, shot), mir = left ? -1 : 1;
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(s[0], s[2], -s[1]), new THREE.Vector3(u[0], u[2], -u[1]), new THREE.Vector3(-d[0], -d[2], d[1]));
    const q = new THREE.Quaternion().setFromRotationMatrix(basis);
    const at = (dist) => new THREE.Vector3(t[0] - d[0] * dist, t[2] - d[2] * dist + lift, -(t[1] - d[1] * dist));
    this.cue.position.copy(at(gap)); this.cue.quaternion.copy(q);
    const grip = this.hands.grip; grip.position.copy(at(gap + pose.grip)); grip.quaternion.copy(q); grip.scale.set(mir, 1, 1);
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), shot.aim - Math.PI / 2);
    const b = at(pose.bridge), names = Object.keys(this.hands.bridge);
    for (const n of names) this.hands.bridge[n].visible = false;
    if (pose.rest) { this.rest.visible = true; this.rest.position.copy(b); this.rest.quaternion.copy(yaw); this.rest.scale.set(1, (b.y - lift) / 0.05, 1); }
    else {
      this.rest.visible = false;
      const h = this.hands.bridge[pose.hand], base = h.userData.h, need = b.y - lift - pose.surface;
      h.visible = true; h.quaternion.copy(yaw);
      const k = pose.hand === 'flat' ? 1 : Math.min(1.35, Math.max(0.8, need / base));
      h.scale.set(mir, k, 1); h.position.set(b.x, pose.surface + base * k + lift, b.z);
    }
    grip.visible = this.cue.visible = true;
  }
  showRig(on) { this.rig.visible = on; }

  pick(nx, ny) { // screen point to a spot on the cloth, in physics coordinates
    this.ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.y > -1e-4) return null;
    const t = (R * 0.6 - o.y) / d.y;
    return { x: o.x + d.x * t, y: -(o.z + d.z * t), rayGap: (x, y, z) => this.ray.ray.distanceToPoint(new THREE.Vector3(x, z, -y)) };
  }

  pocketTargets() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return POCKETS.map(p => {
      const v = new THREE.Vector3(p.x, TABLE.railZ, -p.y).project(this.camera);
      const edge = new THREE.Vector3(p.x+p.r, TABLE.railZ, -p.y).project(this.camera);
      return { id:p.id, x:rect.left+(v.x+1)*rect.width/2, y:rect.top+(1-v.y)*rect.height/2,
        size:Math.max(34,Math.min(76,Math.hypot((edge.x-v.x)*rect.width,(edge.y-v.y)*rect.height))),
        visible:v.z>=-1 && v.z<=1 && Math.abs(v.x)<1 && Math.abs(v.y)<1 };
    });
  }

  render(eye, look) {
    this.camera.position.set(eye[0], eye[2], -eye[1]); this.camera.lookAt(look[0], look[2], -look[1]);
    this.room.lamp.visible = eye[2] < 0.99 && !(Math.abs(eye[1]) < 0.5 && Math.abs(eye[0]) < 1.3 && eye[2] > 0.8);
    this.renderer.render(this.scene, this.camera);
  }
}
