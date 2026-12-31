// Physics uses z up; three.js uses y up. (x, y, z) in physics is (x, z, -y) on screen.
import * as THREE from '../../vendor/three.module.min.js';
export const toScene = (x, y, z, out = new THREE.Vector3()) => out.set(x, z, -y);
