import * as THREE from 'three';

/**
 * 家の中にいるあいだ、壁に隠れて見えない外の物を描かない（ビジュアルアップデート計画書 第 3 段階の「部屋 600 命令以下」）。
 *
 * three.js は、画面の向きに入っている物は壁の向こうでも描く。部屋から東の壁を見ると、止めてある車 2 台だけで約 250 命令だった。
 * 目と開口（窓・出入り口）の縁を結ぶ四角すいの外にある物は、壁に隠れて見えないので描かない。
 *
 * 隠すのは、画面（VR なら両目）を描くために物を集めるあいだだけ。影を描く前に戻すので、外の物が落とす影は変わらない。
 * 環境マップ・地図・車のミラーのように、別の描き先へ描くときは何もしない。当たり判定にも影響しない。
 */
const EVERY = 6;        // 目が止まっていても、このコマ数ごとに見直す（外で動く物のため）
const MOVED = 0.03;     // 目がこれだけ（m）動いたら、すぐ見直す
const RELIST = 900;     // このコマ数ごとに一覧を作り直す（形が増えたときは、すぐ作り直す。車・馬はあとから読み込まれる）
const CLOSE = 0.4;      // 開口にこれより近いときは、ほとんど全部見えるので何もしない（m）
const MARGIN = 0.15;    // 開口をこれだけ広く見なす（m。両目の間隔と、見直すまでに目が動くぶん）
const TINY = 0.12;      // これより小さい物は除く（投げたボールのように速く動く物が、窓の端で遅れて出ないように）

/**
 * @param {object} options
 * @param {{ min: number[], max: number[], openings: { axis: 'x'|'z', at: number, lo: number, hi: number, sill: number, head: number }[] }[]} options.rooms
 *   部屋（室内の面。min・max は [x, y, z]）と、その開口。axis は開口の面に垂直な軸、at はその面の位置、lo・hi はもう一方の軸の範囲
 * @param {() => any[]} options.skip いつも描く物（女の子・手に持つ物など）
 * @param {() => { root: any, radius: number }[]} options.bodies 骨で動く物。形の大きさを測れないので、root の位置と半径で見る
 */
export function createWallCull(renderer, scene, { rooms, skip = () => [], bodies = () => [] }) {
  let list = null;       // { mesh, sphere, root, radius }
  let hidden = [];       // いま隠す物
  let masks = [];        // 隠しているあいだの、もとの layers
  let applied = false;
  let frame = 0;
  let listed = 0;
  let shapes = 0;
  let room = null;
  const eye = new THREE.Vector3();
  const last = new THREE.Vector3(Infinity, 0, 0);
  const centre = new THREE.Vector3();
  const corners = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const middle = new THREE.Vector3();

  function collect() {
    list = [];
    const keep = new Set(skip().filter(Boolean));
    const moving = new Map(bodies().filter((b) => b.root).map((b) => [b.root, b]));
    const visit = (o, body) => {
      if (keep.has(o)) return;
      body = moving.get(o) ?? body;
      if (o.isMesh && !o.userData.shadowProxy && o.geometry?.attributes?.position) {
        if (body) list.push({ mesh: o, sphere: null, root: body.root, radius: body.radius });
        // frustumCulled を切った物は、シェーダーなどで形が動くので、大きさを信用できない
        else if (!o.isSkinnedMesh && o.frustumCulled) {
          const owner = o.isInstancedMesh ? o : o.geometry;
          if (!owner.boundingSphere) owner.computeBoundingSphere();
          const { radius } = owner.boundingSphere;
          if (Number.isFinite(radius) && radius * o.matrixWorld.getMaxScaleOnAxis() > TINY) list.push({ mesh: o, sphere: owner, root: null, radius: 0 });
        }
      }
      for (const child of o.children) visit(child, body);
    };
    visit(scene, null);
  }

  /** 目と開口の縁を通る 4 つの面（法線は開口の側）と、開口の面。近すぎれば null */
  function pyramid(o) {
    const depth = Math.abs(o.at - eye[o.axis]);
    if (depth < CLOSE) return null;
    const side = o.axis === 'x' ? 'z' : 'x';
    // 斜めから見るほど、目が少し動いたときのずれが大きい
    const m = MARGIN + 0.04 * Math.max(Math.abs(o.lo - eye[side]), Math.abs(o.hi - eye[side])) / depth;
    [[o.lo - m, o.sill - m], [o.hi + m, o.sill - m], [o.hi + m, o.head + m], [o.lo - m, o.head + m]].forEach(([u, y], i) => { corners[i][o.axis] = o.at; corners[i][side] = u; corners[i].y = y; });
    middle.copy(corners[0]).add(corners[2]).multiplyScalar(0.5);
    const planes = corners.map((c, i) => {
      const p = new THREE.Plane().setFromCoplanarPoints(eye, c, corners[(i + 1) % 4]);
      return p.distanceToPoint(middle) < 0 ? p.negate() : p;
    });
    const n = new THREE.Vector3();
    n[o.axis] = Math.sign(o.at - eye[o.axis]);
    planes.push(new THREE.Plane().setFromNormalAndCoplanarPoint(n, middle));
    return planes;
  }

  function decide() {
    hidden = [];
    const views = room.openings.map(pyramid);
    if (views.some((v) => !v)) return;
    const [x0, y0, z0] = room.min;
    const [x1, y1, z1] = room.max;
    for (const item of list) {
      if (item.mesh.layers.mask === 0) continue;   // まとめたあとの元の部品（merge.js）や、小さくて省いた物（farcull.js）
      let r = item.radius;
      if (item.root) centre.setFromMatrixPosition(item.root.matrixWorld);
      else {
        const s = item.sphere.boundingSphere;
        if (!s) continue;
        centre.copy(s.center).applyMatrix4(item.mesh.matrixWorld);
        r = s.radius * item.mesh.matrixWorld.getMaxScaleOnAxis();
      }
      const dx = Math.max(x0 - centre.x, 0, centre.x - x1);
      const dy = Math.max(y0 - centre.y, 0, centre.y - y1);
      const dz = Math.max(z0 - centre.z, 0, centre.z - z1);
      const near = r + 0.3;   // 壁の厚みと、開口の枠のぶん
      if (dx * dx + dy * dy + dz * dz < near * near) continue;
      if (views.some((planes) => planes.every((p) => p.distanceToPoint(centre) > -r))) continue;
      hidden.push(item.mesh);
    }
  }

  function restore() {
    if (!applied) return;
    applied = false;
    for (let i = 0; i < hidden.length; i++) hidden[i].layers.mask = masks[i];
  }

  const beforeRender = scene.onBeforeRender;
  scene.onBeforeRender = function (r, s, camera, target) {
    beforeRender.call(this, r, s, camera, target);
    restore();
    // 画面か、VR の両目を描くときだけ
    if (target && !(camera.isArrayCamera && renderer.xr.isPresenting)) return;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const now = rooms.find(({ min, max }) => eye.x > min[0] && eye.x < max[0] && eye.y > min[1] && eye.y < max[1] && eye.z > min[2] && eye.z < max[2]) ?? null;
    frame += 1;
    if (!now) { room = null; list = null; return; }
    const { geometries } = renderer.info.memory;
    if (!list || frame - listed > RELIST || (geometries !== shapes && frame - listed > 30)) { collect(); listed = frame; shapes = geometries; room = null; }
    if (now !== room || frame % EVERY === 0 || last.distanceToSquared(eye) > MOVED * MOVED) { room = now; last.copy(eye); decide(); }
    masks.length = hidden.length;
    for (let i = 0; i < hidden.length; i++) { masks[i] = hidden[i].layers.mask; hidden[i].layers.mask = 0; }
    applied = true;
  };
  // 物を集め終わると、影を描く。そこで戻す（影は、もとのまま全部の物で描く）
  const renderShadows = renderer.shadowMap.render;
  renderer.shadowMap.render = function (...args) { restore(); return renderShadows.apply(this, args); };

  return {
    /** 検証用：いま隠している数 */
    get hidden() { return room ? hidden.length : 0; },
    get meshes() { return room ? hidden : []; },
  };
}
