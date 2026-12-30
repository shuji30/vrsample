import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { VERSION } from './version.js';

/**
 * Blender で作った動物（models/<名前>.glb。作り方は blender/<名前>/）を読む。同じ動物を何頭置いても、ファイルは 1 回だけ読む。
 *
 * 骨ごとに、骨の付け根に置いた台（joints[名前]）を挟む。台の向きは、どれも動物の体の向き（+X が左・+Y が上・+Z が前）に
 * そろっているので、joints.neck.rotation.x のように、体から見た角度でそのまま回せる（0 が元の姿勢）
 */
const files = new Map();

export async function loadAnimal(name) {
  if (!files.has(name)) files.set(name, new GLTFLoader().loadAsync(`./models/${name}.glb?v=${encodeURIComponent(VERSION)}`));
  const gltf = await files.get(name);
  const root = clone(gltf.scene);
  root.updateMatrixWorld(true);
  const bones = [];
  const meshes = [];
  root.traverse((o) => {
    if (o.isBone) bones.push(o);
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; meshes.push(o); }
  });
  const at = new Map(bones.map((b) => [b, { p: b.getWorldPosition(new THREE.Vector3()), q: b.getWorldQuaternion(new THREE.Quaternion()) }]));
  const joints = {};
  for (const b of bones) {
    const joint = new THREE.Group();
    joint.name = `${b.name}Joint`;
    const parentQ = at.get(b.parent)?.q ?? b.parent.getWorldQuaternion(new THREE.Quaternion());
    joint.position.copy(b.position);
    joint.quaternion.copy(parentQ).invert();
    const holder = new THREE.Group();       // 元の向き（体の向きへそろえる）。回すのは、この中の台
    holder.position.copy(joint.position);
    holder.quaternion.copy(joint.quaternion);
    joint.position.set(0, 0, 0);
    joint.quaternion.identity();
    b.parent.add(holder);
    holder.add(joint);
    joint.add(b);
    b.position.set(0, 0, 0);
    b.quaternion.copy(at.get(b).q);
    joints[b.name] = joint;
  }
  for (const m of meshes) {
    if (!m.isSkinnedMesh) continue;
    // 首・脚を動かしても、見えなくならないよう、少し大きい球で見る
    m.computeBoundingSphere();
    m.boundingSphere.radius *= 1.5;
  }
  return { root, joints, meshes };
}
