import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 公園の遊具（滑り台・ブランコ・シーソー・ベンチ・柵）の質感（ビジュアルアップデート計画書 5-3）。
 *
 * どれも単色の素材で、プラスチックの模型に見えていた。塗装・木・金属・コンクリート・砂の素材をここで 1 組だけ作り、
 * 全部の遊具で使い回す。塗装は色だけ替える（絵は同じ 1 枚なので、merge.js が色違いの部品も 1 つにまとめられる）。
 *
 * dressPlay() が、できあがった遊具をまとめて仕上げる：UV を実寸（メートル）に付け直し、地面に近い所へ土の跳ね返りの
 * 汚れを頂点の色で入れる。形・位置・当たり判定は変えない。
 */

/** 踏まれて土の出る所（線分 + 半径。世界座標）。芝の土（lawn.js）と草の束（grass.js）が読む */
export const WORN = [
  // ブランコ：席の下。足でこする所なので前後に長い
  { x: -13.675, z: -9.75, x2: -13.675, z2: -8.25, r: 0.42 },
  { x: -12.725, z: -9.75, x2: -12.725, z2: -8.25, r: 0.42 },
  // シーソー：両端の足をつく所と、支点の台
  { x: -10.95, z: -9.4, x2: -10.6, z2: -9.4, r: 0.5 },
  { x: -8.6, z: -9.4, x2: -8.25, z2: -9.4, r: 0.5 },
  { x: -9.6, z: -9.6, x2: -9.6, z2: -9.2, r: 0.28 },
  // 滑り台：はしごの上り口
  { x: 3.12, z: -10.75, x2: 3.3, z2: -11.05, r: 0.5 },
  // ベンチ：座った人の足もと
  { x: -3.05, z: -6.98, x2: -2.0, z2: -7.36, r: 0.3 },
];

/** (x, z) の、踏まれた度合い。1 = 土だけ、0 = 芝のまま */
export function wornAt(x, z) {
  let most = 0;
  const wobble = 0.12 * Math.sin(x * 5.1 + z * 2.3) + 0.1 * Math.sin(z * 6.7 - x * 3.1);   // きれいな丸にしない
  for (const w of WORN) {
    const dx = w.x2 - w.x;
    const dz = w.z2 - w.z;
    const t = Math.max(0, Math.min(1, ((x - w.x) * dx + (z - w.z) * dz) / Math.max(1e-6, dx * dx + dz * dz)));
    const d = Math.hypot(x - w.x - dx * t, z - w.z - dz * t) / w.r + wobble;
    most = Math.max(most, 1 - Math.max(0, Math.min(1, (d - 0.35) / 0.9)));
  }
  return most;
}

const made = new WeakMap();

/** 遊具の素材ひとそろい。tex ごとに 1 回だけ作る */
export function playMaterials(tex) {
  if (made.has(tex)) return made.get(tex);
  const make = (set, params) => {
    const m = tex.material(set, { uvInMeters: true, ...params });
    m.vertexColors = true;                 // 汚れ（dressPlay）
    m.userData.play = true;
    m.userData.bakedColors = true;         // merge.js：頂点の色つきのまま、まとめてよい
    return m;
  };
  const paintBase = make('paint', { normalScale: new THREE.Vector2(0.5, 0.5) });
  const paints = new Map();
  const set = {
    /** 塗った鉄・樹脂 */
    paint(color) {
      if (!paints.has(color)) {
        const m = paintBase.clone();       // 絵は共有したまま、色だけ替える
        m.color.setHex(color);
        paints.set(color, m);
      }
      return paints.get(color);
    },
    timber: make('timber', { normalScale: new THREE.Vector2(0.8, 0.8) }),
    whitewood: make('whitewood', { normalScale: new THREE.Vector2(0.6, 0.6) }),
    steel: make('brushedSteel', { color: 0xf2f4f6, metalness: 0.55, roughness: 1.3, normalScale: new THREE.Vector2(0.4, 0.4) }),
    concrete: make('concrete', { normalScale: new THREE.Vector2(0.7, 0.7) }),
    sand: make('sand', { normalScale: new THREE.Vector2(0.8, 0.8) }),
  };
  made.set(tex, set);
  return set;
}

/** 柱の根もとのコンクリートの基礎。地面から 2cm だけ出る */
export function footing(tex, x, z, r = 0.1) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.94, r, 0.06, 14), playMaterials(tex).concrete);
  mesh.position.set(x, -0.008, z);
  mesh.receiveShadow = true;
  return mesh;
}

/** 鎖。原点から下へ length m。輪を 90° ずつ回してつなぐ */
export function chainGeometry(length, x = 0) {
  const link = new THREE.TorusGeometry(0.0125, 0.0036, 4, 8);
  link.scale(1, 1.65, 1);
  const pitch = 0.0335;
  const n = Math.floor(length / pitch);
  const parts = [];
  for (let i = 0; i < n; i++) {
    const g = link.clone();
    if (i % 2) g.rotateY(Math.PI / 2);
    g.translate(x, -(i + 0.5) * (length / n), 0);
    parts.push(g);
  }
  const chain = mergeGeometries(parts);
  for (const g of [link, ...parts]) g.dispose();
  return chain;
}

// --- 仕上げ -----------------------------------------------------------------

const DIRT_TOP = 0.34;                     // 土の跳ね返りの高さ（m）
const DIRT = new THREE.Color(0.5, 0.4, 0.3);
const AXES = ['x', 'y', 'z'];

/** 三角ごとに、いちばん向いている面へ実寸で投影する。u は部材の長い向き（木目が長手に走る） */
function boxUV(g, offset) {
  g.computeBoundingBox();
  const size = g.boundingBox.getSize(new THREE.Vector3());
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const main = AXES.reduce((m, k) => (Math.abs(n[k]) > Math.abs(n[m]) ? k : m), 'x');
    const [s, t] = AXES.filter((k) => k !== main).sort((k, l) => size[l] - size[k]);
    [a, b, c].forEach((v, k) => { uv[(i + k) * 2] = v[s] + offset; uv[(i + k) * 2 + 1] = v[t] + offset * 0.37; });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** 高さ cut（部品の座標の平面 dot(n, p) = cut）で三角を割る。長い柱でも、根もとだけに汚れを入れられる */
function splitAt(g, height, cut) {
  const names = Object.keys(g.attributes);
  const out = Object.fromEntries(names.map((k) => [k, []]));
  const read = (i) => names.map((k) => { const at = g.attributes[k]; return Array.from({ length: at.itemSize }, (_, j) => at.getComponent(i, j)); });
  const mix = (v, w, t) => v.map((x, k) => x.map((e, j) => e + (w[k][j] - e) * t));
  const emit = (...vs) => vs.forEach((v) => names.forEach((k, i) => out[k].push(...v[i])));
  const count = g.attributes.position.count;
  for (let i = 0; i < count; i += 3) {
    const v = [read(i), read(i + 1), read(i + 2)];
    const h = [height(i), height(i + 1), height(i + 2)].map((y) => y - cut);
    const over = h.filter((y) => y > 0).length;
    if (over === 0 || over === 3 || h.some((y) => Math.abs(y) < 1e-5)) { emit(...v); continue; }
    const lone = h.findIndex((y) => (y > 0) === (over === 1));    // 1 つだけ反対側にある頂点
    const [A, B, C] = [0, 1, 2].map((k) => (lone + k) % 3);
    const ab = mix(v[A], v[B], h[A] / (h[A] - h[B]));
    const ac = mix(v[A], v[C], h[A] / (h[A] - h[C]));
    emit(v[A], ab, ac); emit(ab, v[B], v[C]); emit(ab, v[C], ac);
  }
  const next = new THREE.BufferGeometry();
  names.forEach((k) => next.setAttribute(k, new THREE.Float32BufferAttribute(out[k], g.attributes[k].itemSize)));
  return next;
}

/**
 * 遊具 root の、playMaterials の素材を使った部品を仕上げる（実寸の UV と、根もとの汚れ）。
 * root の原点が地面の高さ。組み立て終わってから 1 回呼ぶ。dirt は汚れの強さ（水の上の桟橋などは弱める）
 */
export function dressPlay(root, { dirt = 1 } = {}) {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  let index = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.material.userData?.play || o.geometry.userData.dressed) return;
    const source = o.geometry;
    let g = source.index ? source.toNonIndexed() : source.clone();
    const size = source.parameters ?? {};
    const uv = g.attributes.uv;
    const shift = (index++ * 0.377) % 1;       // 部品ごとに絵をずらす（同じはげ方が並ばない）
    if (source.type === 'CylinderGeometry') {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * size.radiusBottom + shift, uv.getY(i) * size.height + shift);
    } else if (source.type === 'TorusGeometry') {
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size.arc * size.radius + shift, uv.getY(i) * Math.PI * 2 * size.tube);
    } else if (!source.userData.metric) boxUV(g, shift);
    m.multiplyMatrices(inv, o.matrixWorld);
    const height = (i) => v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m).y;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < g.attributes.position.count; i++) { const y = height(i); low = Math.min(low, y); high = Math.max(high, y); }
    for (const cut of [DIRT_TOP * 0.35, DIRT_TOP]) if (low < cut && high > cut) g = splitAt(g, height, cut);
    const color = new Float32Array(g.attributes.position.count * 3);
    const shade = g.attributes.color;          // GLB の、すみの暗がり。汚れと掛け合わせる
    for (let i = 0; i < color.length / 3; i++) {
      const k = Math.pow(Math.max(0, Math.min(1, 1 - height(i) / DIRT_TOP)), 1.4) * 0.75 * dirt;
      color[i * 3] = 1 + (DIRT.r - 1) * k; color[i * 3 + 1] = 1 + (DIRT.g - 1) * k; color[i * 3 + 2] = 1 + (DIRT.b - 1) * k;
      if (shade) { color[i * 3] *= shade.getX(i); color[i * 3 + 1] *= shade.getY(i); color[i * 3 + 2] *= shade.getZ(i); }
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.userData = { dressed: true };            // clone() は userData を元と共有するので、新しく作る（元の形は使い回し）
    o.geometry = g;
  });
  return root;
}

/**
 * GLB の遊具（blender/craft/）の部品 o の材質を、名前で遊具の素材に替えて仕上げる。表に無い名前は GLB の材質のまま。
 * @param {Record<string, number | 'steel' | 'concrete'>} looks 材質の名前 → 塗装の色か、素材の名前
 */
export function dressModel(tex, o, looks, options) {
  const set = playMaterials(tex);
  o.traverse((m) => {
    const look = m.isMesh ? looks[m.material.name] : undefined;
    if (look !== undefined) m.material = typeof look === 'number' ? set.paint(look) : set[look];
  });
  return dressPlay(o, options);
}

/** 板の色の濃淡 3 種（1 枚ごとに色が違って見える。絵は共有なので 1 つにまとまる） */
export function plankTones(tex, tones) {
  const { timber } = playMaterials(tex);
  return tones.map((hex) => { const m = timber.clone(); m.color.setHex(hex); m.normalScale.setScalar(0.3); return m; });   // 広い板壁では、夕方の低い光で凹凸が荒く見えるので弱める
}

/**
 * 板を並べた面。中心 (x, y, z)、size = [幅 x, 高さ y, 奥行 z]。row = 板を並べる向きの軸、pitch = 板の幅。
 * すき間から向こうが見えないよう、少し薄い芯を 1 枚入れる
 */
export function boards(tones, [x, y, z], size, row, pitch, core = tones[0]) {
  const group = new THREE.Group();
  const k = AXES.indexOf(row);
  const thin = size.indexOf(Math.min(...size));
  const n = Math.max(1, Math.round(size[k] / pitch));
  const step = size[k] / n;
  const add = (dims, offset, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...dims), material);
    mesh.position.set(x, y, z);
    mesh.position[row] += offset;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const inner = size.map((v, i) => (i === thin ? v * 0.6 : v - 0.01));
  add(inner, 0, core);
  for (let i = 0; i < n; i++) {
    const dims = [...size];
    dims[k] = step - 0.007;
    add(dims, (i + 0.5) * step - size[k] / 2, tones[(i * 7 + (i >> 2)) % tones.length]);
  }
  return group.children.slice();
}

/** 砂場の面。ふちを少しうねらせ、外へ向かって土の色になじませる */
export function sandPatch(tex, r) {
  const g = new THREE.RingGeometry(0.01, r, 72, 8);
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  const color = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const a = Math.atan2(y, x);
    const t = Math.hypot(x, y) / r;
    const wave = 1 + t * t * (0.022 * Math.sin(a * 5 + 1.3) + 0.016 * Math.sin(a * 9 + 0.4) + 0.01 * Math.sin(a * 17));
    p.setXY(i, x * wave, y * wave);
    uv.setXY(i, x * wave, y * wave);
    const k = Math.max(0, (t - 0.72) / 0.28) ** 1.6 * 0.8;
    color[i * 3] = 1 - 0.55 * k; color[i * 3 + 1] = 1 - 0.62 * k; color[i * 3 + 2] = 1 - 0.68 * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  g.userData.dressed = true;
  const mesh = new THREE.Mesh(g, playMaterials(tex).sand);
  mesh.receiveShadow = true;
  return mesh;
}
