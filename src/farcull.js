import * as THREE from 'three';

/**
 * 遠くて見えないほど小さい物を描かない（ビジュアルアップデート計画書 3-4）。
 *
 * サーキットや高速道路を走っているあいだは、数百 m 先の丘の上の、家具や遊具の部品まで描いていた（車の向きによって
 * 描画命令が 1900 ほどになり、VR で引っかかる）。見える大きさ（半径 / 距離、rad）が SMALL より小さい部品だけを、
 * layers を外して描かないようにする。visible は遊びのコードが使うので触らない。終わったら元に戻す。
 *
 * 歩いているあいだ（walk）は、もっと小さい物だけを、決めた入れ物の下（roots）に限って描かない。ボールや旗のように、
 * 遠くても目で追う物が消えないようにするため。動く物もあるので、位置は見直すたびに取り直す。
 *
 * 崖の下（砂浜）にいるときは、崖の縁（ridge：{ z, minX, maxX }、高さ 0）に隠れて見えない物も描かない。目と縁を結ぶ線より
 * 下にある物だけなので、沖へ出て見えるようになれば戻る。behind は、小ささでは消さず、隠れたときだけ描かない入れ物。
 */
const SMALL = 0.0045;   // 直径で約 0.5°
const EVERY = 0.5;      // 秒ごとに見直す
const RELIST = 20;      // 歩いているあいだ、この秒数ごとに一覧を作り直す（あとから読み込まれた車の部品なども入れる）
const JUMP = 2;         // 目がこれだけ（m）動いたら、すぐ見直す（場所を移ったとき、近くの物が欠けて見えないように）

export function createFarCull(scene, { skip = () => [], roots = () => [], behind = () => [], ridge = null } = {}) {
  let list = null;      // { mesh, x, y, z, r, mask, hidden }
  let wait = 0;
  let age = 0;
  let mode = '';        // 'drive' | 'walk' | ''
  const last = new THREE.Vector3(Infinity, 0, 0);
  const centre = new THREE.Vector3();

  /** 目 eye から見て、崖の縁の陰にすっかり隠れているか */
  function hiddenByRidge(item, eye) {
    const near = item.z - item.r;
    if (near < ridge.z) return false;
    const t = (ridge.z - eye.z) / (near - eye.z);   // 目から物までの、縁を越える所の割合
    const x = eye.x + (item.x - eye.x) * t;
    if (x - item.r < ridge.minX || x + item.r > ridge.maxX) return false;
    return item.y + item.r + 0.5 < eye.y - eye.y / t;   // 縁（高さ 0）を通る視線の、物の所での高さ
  }

  function collect() {
    list = [];
    const keep = new Set(skip().filter(Boolean));
    const visit = (o) => {
      if (keep.has(o) || !o.visible) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.layers.mask !== 0 && !o.userData.shadowProxy && o.geometry?.attributes?.position) {
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const { center, radius } = o.geometry.boundingSphere;
        centre.copy(center).applyMatrix4(o.matrixWorld);
        const r = radius * o.matrixWorld.getMaxScaleOnAxis();
        if (Number.isFinite(r) && r < 12) list.push({ mesh: o, center, radius, x: centre.x, y: centre.y, z: centre.z, r, mask: o.layers.mask, hidden: false });
      }
      for (const child of o.children) visit(child);
    };
    if (mode === 'walk') {
      for (const root of roots()) if (root) visit(root);
      const from = list.length;
      for (const root of behind()) if (root) visit(root);
      for (let i = from; i < list.length; i++) list[i].keep = true;
    } else visit(scene);
  }

  /** 動く物（かもめ・木馬・ゴンドラ）の、いまの位置 */
  function locate(item) {
    centre.copy(item.center).applyMatrix4(item.mesh.matrixWorld);
    item.x = centre.x; item.y = centre.y; item.z = centre.z;
  }

  function restore() {
    if (!list) return;
    for (const item of list) if (item.hidden) item.mesh.layers.mask = item.mask;
    list = null;
  }

  return {
    /** 毎フレーム呼ぶ。active は遠くを走っているあいだ、eye は目の位置、walk は歩いているときの小ささ（0 なら何もしない） */
    update(dt, active, eye, walk = 0) {
      const next = active ? 'drive' : walk ? 'walk' : '';
      if (next !== mode) { restore(); mode = next; }
      if (!mode) return;
      age += dt;
      if (mode === 'walk' && age > RELIST) restore();
      if (!list) { collect(); wait = 0; age = 0; }
      wait -= dt;
      if (wait > 0 && last.distanceToSquared(eye) < JUMP * JUMP) return;
      wait = EVERY;
      last.copy(eye);
      const below = mode === 'walk' && ridge && eye.y < -12 && eye.z < ridge.z - 10;
      const small = mode === 'walk' ? walk : SMALL;
      for (const item of list) {
        if (mode === 'walk') locate(item);
        const d2 = (item.x - eye.x) ** 2 + (item.y - eye.y) ** 2 + (item.z - eye.z) ** 2;
        // 境目で点いたり消えたりしないよう、戻すときは少し大きくなってから
        const limit = small * (item.hidden ? 1.15 : 1);
        const hide = (!item.keep && item.r * item.r < limit * limit * d2) || (below && hiddenByRidge(item, eye));
        if (hide === item.hidden) continue;
        item.hidden = hide;
        item.mesh.layers.mask = hide ? 0 : item.mask;
      }
    },
    /** 検証用：いま描いていない数 */
    get hidden() { return list ? list.reduce((n, i) => n + (i.hidden ? 1 : 0), 0) : 0; },
  };
}
