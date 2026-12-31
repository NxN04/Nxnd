import * as THREE from '../../vendor/three.module.min.js';
import { TABLE, ROOM } from '../physics/constants.js';
import { floorTexture, plasterTexture, woodTexture, rugTexture, paintingTexture } from './textures.js';



export function buildRoom() {
  const g = new THREE.Group(), y0 = -TABLE.height;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const add = (geo, mat, x = 0, y = 0, z = 0, ry = 0, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y0 + y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  const floorMap = floorTexture(); floorMap.repeat.set(4, 3.3);
  add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2).rotateX(-Math.PI / 2), std({ map: floorMap, roughness: 0.5, envMapIntensity: 0.5 }));
  add(new THREE.PlaneGeometry(4.5, 3.2).rotateX(-Math.PI / 2), std({ map: rugTexture(), roughness: 1, envMapIntensity: 0.1 }), 0, 0.006);
  add(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2).rotateX(Math.PI / 2), std({ color: '#3a2f28', roughness: 1 }), 0, ROOM.h);

  const plaster = plasterTexture(); plaster.repeat.set(5, 2);
  const wall = std({ color: '#5b2723', map: plaster, roughness: 0.95, envMapIntensity: 0.3 });
  const panel = std({ map: woodTexture('#4a2817', '#170904', 17), roughness: 0.45 }), trim = std({ color: '#3a1e11', roughness: 0.4 });
  const brass = std({ color: '#b98a42', metalness: 0.9, roughness: 0.3 });
  for (const [w, x, z, ry] of [[ROOM.x * 2, 0, -ROOM.z, 0], [ROOM.x * 2, 0, ROOM.z, Math.PI], [ROOM.z * 2, -ROOM.x, 0, Math.PI / 2], [ROOM.z * 2, ROOM.x, 0, -Math.PI / 2]]) {
    add(new THREE.PlaneGeometry(w, ROOM.h), wall, x, ROOM.h / 2, z, ry);
    const sub = new THREE.Group(); sub.position.set(x, y0, z); sub.rotation.y = ry; g.add(sub);
    const put = (geo, mat, px, py, pz) => { const m = new THREE.Mesh(geo, mat); m.position.set(px, py, pz); m.receiveShadow = true; sub.add(m); };
    put(box(w, 0.95, 0.03), panel, 0, 0.475, 0.015); put(box(w, 0.05, 0.06), trim, 0, 0.97, 0.03); put(box(w, 0.12, 0.05), trim, 0, 0.06, 0.03);
    put(box(w, 0.09, 0.07), trim, 0, ROOM.h - 0.045, 0.035);
    const n = Math.round(w / 0.8);
    for (let i = 0; i < n; i++) put(box(w / n - 0.16, 0.6, 0.02), trim, (i + 0.5) * w / n - w / 2, 0.52, 0.035), put(box(w / n - 0.2, 0.56, 0.02), panel, (i + 0.5) * w / n - w / 2, 0.52, 0.04);
  }

  const frame = std({ color: '#1c120c', roughness: 0.35 });
  const picture = (k, x, y, z, ry, s = 1) => {
    add(box(0.62 * s, 0.8 * s, 0.035), frame, x, y, z, ry);
    const m = add(new THREE.PlaneGeometry(0.54 * s, 0.72 * s), std({ map: paintingTexture(k), roughness: 0.8 }), x, y, z, ry); m.translateZ(0.019);
  };
  picture(0, 2.2, 1.72, -ROOM.z + 0.03, 0); picture(1, 3.05, 1.72, -ROOM.z + 0.03, 0); picture(2, ROOM.x - 0.03, 1.72, 0, -Math.PI / 2, 1.25);
  picture(1, -ROOM.x + 0.03, 1.72, 1.3, Math.PI / 2); picture(0, 0.2, 1.72, ROOM.z - 0.03, Math.PI, 1.1);

  // Cue rack on the far wall.
  add(box(1.15, 0.09, 0.09), trim, -1.2, 0.6, -ROOM.z + 0.09); add(box(1.15, 0.06, 0.06), trim, -1.2, 1.75, -ROOM.z + 0.07);
  const shaft = std({ color: '#d9b27a', roughness: 0.35 }), butts = ['#1d1512', '#6e1f1b', '#20344f', '#3b2413', '#1b3a2c'];
  for (let i = 0; i < 7; i++) {
    const x = -1.65 + i * 0.15;
    add(new THREE.CylinderGeometry(0.0065, 0.011, 0.75, 10), shaft, x, 1.74, -ROOM.z + 0.09); add(new THREE.CylinderGeometry(0.011, 0.0148, 0.72, 10), std({ color: butts[i % 5], roughness: 0.25 }), x, 1.005, -ROOM.z + 0.09);
  }

  // Leather bench, pub table and two stools.
  const hide = std({ color: '#5a2d1c', roughness: 0.5 });
  add(box(0.62, 0.16, 2.1), hide, -ROOM.x + 0.42, 0.42, -0.9, 0, true); add(box(0.14, 0.5, 2.1), hide, -ROOM.x + 0.14, 0.72, -0.9); add(box(0.56, 0.3, 2.0), trim, -ROOM.x + 0.42, 0.18, -0.9);
  for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(0.014, 8, 6), brass, -ROOM.x + 0.215, 0.78, -1.65 + i * 0.5);
  add(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 32), panel, 3.35, 1.04, 2.5, 0, true); add(new THREE.CylinderGeometry(0.03, 0.03, 1.02, 14), brass, 3.35, 0.52, 2.5); add(new THREE.CylinderGeometry(0.24, 0.27, 0.03, 28), brass, 3.35, 0.02, 2.5);
  for (const [x, z] of [[2.72, 2.75], [3.6, 1.92]]) {
    add(new THREE.CylinderGeometry(0.18, 0.17, 0.07, 26), hide, x, 0.74, z, 0, true); add(new THREE.CylinderGeometry(0.02, 0.02, 0.7, 10), brass, x, 0.36, z); add(new THREE.CylinderGeometry(0.17, 0.2, 0.025, 24), brass, x, 0.015, z);
    add(new THREE.TorusGeometry(0.13, 0.008, 8, 28).rotateX(Math.PI / 2), brass, x, 0.28, z);
  }

  // Wall lights.
  const glow = new THREE.MeshBasicMaterial({ color: '#ffdca6' });
  for (const [x, z, ry] of [[0.6, -ROOM.z + 0.09, 0], [-2.9, -ROOM.z + 0.09, 0], [-1.6, ROOM.z - 0.09, 0], [2.0, ROOM.z - 0.09, 0], [ROOM.x - 0.09, -1.8, 0], [ROOM.x - 0.09, 1.8, 0], [-ROOM.x + 0.09, 2.5, 0]]) {
    add(new THREE.CylinderGeometry(0.075, 0.05, 0.17, 20, 1, true), glow, x, 1.85, z, ry); add(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 10), brass, x, 1.72, z);
  }

  // Table lamp: three metal shades on a brass bar.
  const lamp = new THREE.Group(), lampY = 1.02;
  const shade = std({ color: '#123528', roughness: 0.3, metalness: 0.2, side: THREE.FrontSide }), inner = new THREE.MeshBasicMaterial({ color: '#fff3dc', side: THREE.BackSide });
  const ladd = (geo, mat, x, y, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); lamp.add(m); return m; };
  ladd(new THREE.CylinderGeometry(0.014, 0.014, 2.0, 12).rotateZ(Math.PI / 2), brass, 0, lampY + 0.3);
  for (const x of [-0.8, 0, 0.8]) {
    const cone = new THREE.CylinderGeometry(0.055, 0.2, 0.17, 40, 1, true);
    ladd(cone, shade, x, lampY + 0.13); ladd(cone, inner, x, lampY + 0.13);
    ladd(new THREE.TorusGeometry(0.2, 0.006, 8, 44).rotateX(Math.PI / 2), brass, x, lampY + 0.045);
    ladd(new THREE.CylinderGeometry(0.03, 0.057, 0.06, 18), brass, x, lampY + 0.24); ladd(new THREE.SphereGeometry(0.05, 18, 12), new THREE.MeshBasicMaterial({ color: '#fff8ea' }), x, lampY + 0.1);
  }
  for (const x of [-0.6, 0.6]) ladd(new THREE.CylinderGeometry(0.004, 0.004, 0.7, 6), brass, x, lampY + 0.64);
  g.add(lamp);
  return { group: g, lamp };
}
