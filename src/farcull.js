import * as THREE from 'three';

/**
 * 遠くて見えないほど小さい物を描かない（ビジュアルアップデート計画書 3-4）。
 *
 * サーキットや高速道路を走っているあいだは、数百 m 先の丘の上の、家具や遊具の部品まで描いていた（車の向きによって
 * 描画命令が 1900 ほどになり、VR で引っかかる）。見える大きさ（半径 / 距離、rad）が SMALL より小さい部品だけを、
 * layers を外して描かないようにする。visible は遊びのコードが使うので触らない。終わったら元に戻す。
 */
const SMALL = 0.0045;   // 直径で約 0.5°
const EVERY = 0.5;      // 秒ごとに見直す

export function createFarCull(scene, { skip = () => [] } = {}) {
  let list = null;      // { mesh, x, y, z, r, mask, hidden }
  let wait = 0;
  const centre = new THREE.Vector3();

  function collect() {
    list = [];
    const keep = new Set(skip().filter(Boolean));
    const visit = (o) => {
      if (keep.has(o) || !o.visible) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.layers.mask !== 0 && o.geometry?.attributes?.position) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const { center, radius } = o.geometry.boundingSphere;
        centre.copy(center).applyMatrix4(o.matrixWorld);
        const r = radius * o.matrixWorld.getMaxScaleOnAxis();
        if (Number.isFinite(r) && r < 12) list.push({ mesh: o, x: centre.x, y: centre.y, z: centre.z, r, mask: o.layers.mask, hidden: false });
      }
      for (const child of o.children) visit(child);
    };
    visit(scene);
  }

  function restore() {
    if (!list) return;
    for (const item of list) if (item.hidden) item.mesh.layers.mask = item.mask;
    list = null;
  }

  return {
    /** 毎フレーム呼ぶ。active は遠くを走っているあいだ、eye は目の位置 */
    update(dt, active, eye) {
      if (!active) { restore(); return; }
      if (!list) { collect(); wait = 0; }
      wait -= dt;
      if (wait > 0) return;
      wait = EVERY;
      for (const item of list) {
        const d2 = (item.x - eye.x) ** 2 + (item.y - eye.y) ** 2 + (item.z - eye.z) ** 2;
        // 境目で点いたり消えたりしないよう、戻すときは少し大きくなってから
        const limit = SMALL * (item.hidden ? 1.15 : 1);
        const hide = item.r * item.r < limit * limit * d2;
        if (hide === item.hidden) continue;
        item.hidden = hide;
        item.mesh.layers.mask = hide ? 0 : item.mask;
      }
    },
    /** 検証用：いま描いていない数 */
    get hidden() { return list ? list.reduce((n, i) => n + (i.hidden ? 1 : 0), 0) : 0; },
  };
}
