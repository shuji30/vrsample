import * as THREE from 'three';
import { glowMap } from './nightglow.js';

/**
 * 庭の足もと灯（ビジュアルアップデート計画書 1-3）。夜、明かりのない庭の道をたどれるように、小道の両わきへ低い灯りを並べる。
 *
 * 本物の光源は使わない。柱・電球・地面の光だまりを、それぞれ 1 つの InstancedMesh にまとめる（描画命令は昼 1 回・夜 3 回）。
 * 芝の上にだけ置く（道・コース・砂場・遊具の上には置かない）。
 */

/** 道すじ（x, z の折れ線）。家の前から、コート・池・メリーゴーランド・カート場へ */
const PATHS = [
  [[0, -6.4], [-0.4, -9.5], [0.9, -13.4]],
  [[0.9, -13.4], [6.5, -13.6], [10.5, -12.2]],
  [[-0.4, -11.6], [-8.5, -10.6], [-17.5, -11.4]],
  [[-3.4, -5.4], [-6.2, -7.6], [-15.5, -7.4], [-20.5, -6.4]],
];
const STEP = 2.6;          // 灯りの間隔（m）
const SIDE = 0.75;         // 道の中心からの離れ（m）。左右交互に置く
const HEIGHT = 0.42;

export function createGardenLights(scene, { isLawn, height = () => 0 }) {
  const spots = [];
  for (const path of PATHS) {
    let left = true;
    let carry = STEP / 2;
    for (let i = 0; i + 1 < path.length; i++) {
      const [ax, az] = path[i];
      const [bx, bz] = path[i + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      for (let t = carry; t < length; t += STEP) {
        const s = left ? SIDE : -SIDE;
        const x = ax + dx * t - dz * s;
        const z = az + dz * t + dx * s;
        if (isLawn(x, z) && spots.every(([px, pz]) => Math.hypot(px - x, pz - z) > 1.6)) spots.push([x, z]);
        left = !left;
        carry = t + STEP - length;
      }
    }
  }
  const group = new THREE.Group();
  group.name = 'gardenLights';
  if (!spots.length) { scene.add(group); return { group, count: 0, setNight() {} }; }

  const post = new THREE.CylinderGeometry(0.028, 0.034, HEIGHT, 8).translate(0, HEIGHT / 2, 0);
  const cap = new THREE.CylinderGeometry(0.075, 0.085, 0.03, 12).translate(0, HEIGHT + 0.09, 0);
  const metal = new THREE.MeshStandardMaterial({ color: 0x3a3d3c, roughness: 0.55, metalness: 0.4 });
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0xf6efe0, roughness: 0.4, emissive: 0xffc27a, emissiveIntensity: 0 });
  const poolMaterial = new THREE.MeshBasicMaterial({ map: glowMap(), color: 0xffb872, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const parts = [
    new THREE.InstancedMesh(post, metal, spots.length),
    new THREE.InstancedMesh(cap, metal, spots.length),
    new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.045, 0.075, 10).translate(0, HEIGHT + 0.0375, 0), lampMaterial, spots.length),
    new THREE.InstancedMesh(new THREE.PlaneGeometry(3.4, 3.4).rotateX(-Math.PI / 2).translate(0, 0.035, 0), poolMaterial, spots.length),
  ];
  const pool = parts[3];
  pool.renderOrder = 3;
  pool.visible = false;
  const m = new THREE.Matrix4();
  spots.forEach(([x, z], i) => { m.makeTranslation(x, height(x, z), z); for (const part of parts) part.setMatrixAt(i, m); });
  for (const part of parts) { part.instanceMatrix.needsUpdate = true; part.computeBoundingSphere(); group.add(part); }
  scene.add(group);
  return {
    group,
    count: spots.length,
    /** 夜の濃さ（0..1） */
    setNight(level) {
      lampMaterial.emissiveIntensity = level * 3.2;
      poolMaterial.opacity = level * 0.42;
      pool.visible = level > 0.01;
    },
  };
}
