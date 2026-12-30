import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * 角を丸めた部品（売り物の水準 A7）。
 *
 * 素の BoxGeometry は角が鋭く、光が当たっても縁が光らないので、柵やベンチが紙を切り抜いた板に見える。
 * 本物の木や金属の部材は面取りしてあり、縁に細い照り返しが出る。半径 1〜1.5cm の丸みで十分に効く。
 * 同じ寸法の形は使い回す（柵の柱はみな同じ形なので、形は 1 つで足りる）。
 */
const cache = new Map();

/** 角を丸めた箱。r は丸みの半径（m）。いちばん薄い辺の半分より大きくはしない */
export function roundedBox(w, h, d, r = 0.012, segments = 2) {
  const radius = Math.min(r, Math.min(w, h, d) / 2 - 1e-4);
  const key = `${w.toFixed(4)}|${h.toFixed(4)}|${d.toFixed(4)}|${radius.toFixed(4)}|${segments}`;
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = new RoundedBoxGeometry(w, h, d, segments, radius);
    cache.set(key, geometry);
  }
  return geometry;
}

/**
 * 詰め物をした箱（クッション・座面）や、曲げた板。面の途中にも頂点があるので、ふくらませたり曲げたりできる。
 * w・h・d はいちばんふくらんだ所の寸法。r は縁の丸み、n は辺の分割。
 * puff（m）… axis の向きの厚みを、縁へ向かってこれだけ減らす。pillow … 四隅へ向かって薄くする。
 * wrinkle（m）… 布のゆるいしわ。shape(p) … 最後に頂点を好きに動かす。
 * UV はメートル（素材は uvInMeters で作る）。どの面でも布目や木目の大きさがそろう
 */
export function softBox(w, h, d, r, n = 12, { puff = 0, axis = 'y', pillow = false, wrinkle = 0, seed = 0, shape = null } = {}) {
  const K = 3;                           // 縁の丸みに使う分割
  const seg = Math.max(n, K * 2 + 1);
  const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const half = new THREE.Vector3(w / 2, h / 2, d / 2);
  const v = new THREE.Vector3();
  const inner = new THREE.Vector3();
  const spread = (t, a) => {             // -0.5..0.5 の等間隔 → 縁に頂点を寄せる
    const i = (t + 0.5) * seg;
    if (i <= K) return -a + r * (i / K);
    if (i >= seg - K) return a - r * ((seg - i) / K);
    return -a + r + (2 * a - 2 * r) * ((i - K) / (seg - 2 * K));
  };
  const main = pillow ? 'z' : axis;
  const [s, t] = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] }[main];
  for (let i = 0; i < p.count; i++) {
    v.set(spread(p.getX(i), half.x), spread(p.getY(i), half.y), spread(p.getZ(i), half.z));
    inner.set(THREE.MathUtils.clamp(v.x, r - half.x, half.x - r), THREE.MathUtils.clamp(v.y, r - half.y, half.y - r), THREE.MathUtils.clamp(v.z, r - half.z, half.z - r));
    v.sub(inner).normalize().multiplyScalar(r).add(inner);
    const a = Math.min(1, Math.abs(v[s]) / half[s]);
    const b = Math.min(1, Math.abs(v[t]) / half[t]);
    const bulge = (1 - a ** 4) * (1 - b ** 4);          // まん中 1、縁 0
    const depth = v[main] / half[main];
    if (pillow) {
      v[main] *= 0.16 + 0.84 * Math.sqrt(Math.max(0, (1 - a ** 3) * (1 - b ** 3)));
      v[s] *= 1 - 0.09 * (1 - b * b) * a;               // 辺のまん中が内へ引かれ、角が立つ
      v[t] *= 1 - 0.09 * (1 - a * a) * b;
    } else if (puff) v[main] -= depth * puff * (1 - bulge);
    if (wrinkle) {
      const x = v[s] * 13 + seed * 5.1;
      const y = v[t] * 13 + seed * 2.7;
      v[main] -= Math.sign(depth) * Math.abs(depth) * wrinkle * (1 + Math.sin(x + Math.sin(y * 0.7) * 1.6) * Math.cos(y * 0.8 + x * 0.3));
    }
    if (shape) shape(v);
    p.setXYZ(i, v.x, v.y, v.z);
    const side = Math.floor(i / ((seg + 1) ** 2) / 2);     // 0 = 左右、1 = 上下、2 = 前後の面
    uv.setXY(i, side === 0 ? v.z : v.x, side === 1 ? v.z : v.y);
  }
  g.computeVertexNormals();
  // 箱は面ごとに頂点が分かれているので、同じ位置の法線をそろえて縁の線を消す
  const sums = new Map();
  const normal = g.attributes.normal;
  const key = (i) => `${Math.round(p.getX(i) * 1e5)},${Math.round(p.getY(i) * 1e5)},${Math.round(p.getZ(i) * 1e5)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    if (!sums.has(k)) sums.set(k, new THREE.Vector3());
    sums.get(k).add(v.fromBufferAttribute(normal, i));
  }
  for (let i = 0; i < p.count; i++) { v.copy(sums.get(key(i))).normalize(); normal.setXYZ(i, v.x, v.y, v.z); }
  g.computeBoundingSphere();
  return g;
}

/**
 * 角柱の頭にのせる四角錐の笠（雨を切る形）。柱の太さ w に合わせる。y は柱の上端に置く高さの中心
 */
export function postCap(w, height = w * 0.45) {
  const key = `cap|${w.toFixed(4)}|${height.toFixed(4)}`;
  let geometry = cache.get(key);
  if (!geometry) {
    // 4 角の円錐を 45° 回すと、角柱の面にそろう。底の外接円の半径は w/√2
    geometry = new THREE.ConeGeometry(w / Math.SQRT2 * 1.04, height, 4, 1);
    geometry.rotateY(Math.PI / 4);
    geometry.translate(0, height / 2, 0);
    cache.set(key, geometry);
  }
  return geometry;
}
